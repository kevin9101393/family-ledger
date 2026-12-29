"use client";

import React, { useEffect, useRef, useState } from "react";
import { CalendarClock, Repeat, Sparkles, Send, Check, X, HelpCircle, Loader2, Mic, MicOff, Plus, Square } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { convertToBase, formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  generateInstallmentSchedule,
  normalizeInstallmentPlan,
  parseYmd,
} from "@/lib/installments";
import {
  formatRecurringRule,
  formatRecurringUnit,
  normalizeRecurringPlan,
} from "@/lib/recurring";
import {
  DEFAULT_PAYMENT_METHOD,
  getPaymentMethodEmoji,
} from "@/lib/payment-methods";
import { FALLBACK_RATES_TO_TWD } from "@/lib/rates";
import { cn } from "@/lib/utils";
import {
  computeIncomeTotals,
  getIncomeTypeCopy,
  INCOME_TYPES,
  makeLineItemId,
} from "@/lib/incomes";
import type {
  Category,
  Expense,
  IncomeType,
  InstallmentFrequency,
  InstallmentPlan,
  Ledger,
  MemberProfile,
  PaymentMethodItem,
  ProposedExpense,
  ProposedIncome,
  RecurringFrequency,
  RecurringPlan,
} from "@/types/ledger";
import { Card } from "@/components/ui/card";

interface AiQuickBarProps {
  activeLedger: Ledger;
  isCentral?: boolean;
  allLedgers: Ledger[];
  includedLedgerIds: string[];
  includeLoansInCentral?: boolean;
  paymentMethods: PaymentMethodItem[];
  categories: Category[];
  payers: MemberProfile[];
  currentUserId?: string;
  expenses: Expense[];
  isOnline?: boolean;
  onConfirmExpense: (proposal: ProposedExpense) => Promise<void> | void;
  onConfirmIncome?: (proposal: ProposedIncome) => Promise<void> | void;
  onManualAdd?: () => void;
}

const MAX_RECORD_SECONDS = 30;

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function extractFrequentLocations(expenses: Expense[], limit = 30): string[] {
  const counts = new Map<string, { label: string; count: number; latestDate: string }>();
  for (const exp of expenses) {
    if (exp.deletedAt) continue;
    const raw = (exp.location ?? "").trim();
    if (!raw || raw.length > 60) continue;
    const key = raw.toLowerCase();
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
      if (exp.expenseDate > existing.latestDate) {
        existing.latestDate = exp.expenseDate;
        existing.label = raw;
      }
    } else {
      counts.set(key, { label: raw, count: 1, latestDate: exp.expenseDate });
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.latestDate.localeCompare(a.latestDate);
    })
    .slice(0, limit)
    .map((entry) => entry.label);
}

function resolveCategoryId(slugOrHint: string, categories: Category[]): string {
  const match = categories.find((c) => c.slug === slugOrHint || c.id === slugOrHint);
  return (
    match?.id ??
    categories.find((c) => c.slug === "other")?.id ??
    categories[categories.length - 1]?.id ??
    "other"
  );
}

function parseFallbackPrompt(
  raw: string,
  activeLedger: Ledger,
  isCentral: boolean,
  allLedgers: Ledger[],
  includedLedgerIds: string[],
  categories: Category[],
  payers: MemberProfile[],
  currentUserId: string | undefined,
  expenses: Expense[],
  locale: "zh-TW" | "en"
): { type: "proposals"; proposals: ProposedExpense[] } | { type: "answer"; text: string } {
  const trimmed = raw.trim();
  const isQuestion = /[？?]|多少|花|how much|total|spent/i.test(trimmed) && !/\d+/.test(trimmed);

  const defaultTargetLedger = isCentral
    ? allLedgers.find((l) => includedLedgerIds.includes(l.id)) ?? allLedgers[0] ?? activeLedger
    : activeLedger;

  if (isQuestion) {
    const includedSet = new Set(includedLedgerIds);
    const ledgerExpenses = isCentral
      ? expenses.filter((e) => includedSet.has(e.ledgerId))
      : expenses.filter((e) => e.ledgerId === activeLedger.id);
    const isIngredientsQ = /食材|買菜|蔬菜|ingredient/i.test(trimmed);
    const isFood = !isIngredientsQ && /外食|餐|吃|飯|food|dining|lunch|dinner/i.test(trimmed);
    const foodIds = new Set(
      categories
        .filter((c) =>
          isIngredientsQ
            ? c.slug === "ingredients" || c.id === "ingredients"
            : c.slug === "food" || c.slug === "coffee" || c.id === "food" || c.id === "coffee"
        )
        .map((c) => c.id)
    );
    const filtered = isIngredientsQ || isFood
      ? ledgerExpenses.filter((e) => foodIds.has(e.categoryId))
      : ledgerExpenses;
    const sum = filtered.reduce((acc, item) => acc + item.baseAmount, 0);
    const formatted = formatMoney(sum, activeLedger.baseCurrency, locale);
    const ledgerName = locale === "zh-TW" ? activeLedger.nameZh : activeLedger.nameEn;

    if (locale === "zh-TW") {
      return {
        type: "answer",
        text: isIngredientsQ
          ? `在「${ledgerName}」中，食材目前累計支出 ${formatted}（共 ${filtered.length} 筆）。`
          : isFood
            ? `在「${ledgerName}」中，外食與飲品目前累計支出 ${formatted}（共 ${filtered.length} 筆）。`
            : `在「${ledgerName}」中，目前累計總支出為 ${formatted}（共 ${filtered.length} 筆）。`,
      };
    }
    return {
      type: "answer",
      text: isIngredientsQ
        ? `In "${ledgerName}", Ingredients total ${formatted} across ${filtered.length} entries.`
        : isFood
          ? `In "${ledgerName}", Dining Out & Drinks total ${formatted} across ${filtered.length} entries.`
          : `In "${ledgerName}", total spending is ${formatted} across ${filtered.length} entries.`,
    };
  }

  const amountMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
  const amount = amountMatch ? parseFloat(amountMatch[1]) : 100;

  let currency: CurrencyCode = defaultTargetLedger.defaultEntryCurrency;
  if (/人民幣|rmb|cny/i.test(trimmed)) currency = "RMB";
  else if (/日圓|日幣|jpy|yen/i.test(trimmed)) currency = "JPY";
  else if (/美金|美元|usd/i.test(trimmed)) currency = "USD";
  else if (/歐元|eur/i.test(trimmed)) currency = "EUR";
  else if (/台幣|元|twd/i.test(trimmed)) currency = "TWD";

  let categorySlug = "other";
  if (/netflix|spotify|youtube|icloud|chatgpt|訂閱|會員|subscription/i.test(trimmed)) categorySlug = "subscription";
  else if (/手續費|規費|稅|罰單|管理費|年費|fee|tax/i.test(trimmed)) categorySlug = "fees";
  else if (/中華電信|遠傳|台灣大哥大|電信|網路|手機費|月租|telecom|internet/i.test(trimmed)) categorySlug = "telecom";
  else if (/保險|保費|insurance/i.test(trimmed)) categorySlug = "insurance";
  else if (/裝潢|家具|修繕|油漆|木工|水電工|ikea|home|renovation/i.test(trimmed)) categorySlug = "home";
  else if (/紅包|禮金|禮物|送禮|gift/i.test(trimmed)) categorySlug = "gifts";
  else if (/食材|買菜|蔬菜|青菜|水果|豬肉|牛肉|雞肉|魚|海鮮|雞蛋|牛奶|鮮奶|吐司|白米|調味|醬油|ingredient|vegetable|fruit|meat|milk|egg/i.test(trimmed)) categorySlug = "ingredients";
  else if (/外食|中餐|午餐|晚餐|早餐|宵夜|便當|拉麵|餐廳|火鍋|燒肉|壽司|飯|吃|麵|lunch|dinner|breakfast|ramen|restaurant|dining|takeout|food/i.test(trimmed)) categorySlug = "food";
  else if (/點心|甜點|零食|蛋糕|餅乾|麵包|雞排|鹹酥雞|鹽酥雞|手搖|珍奶|咖啡|飲料|奶茶|snack|dessert|cake|pastry|boba|drink|coffee|latte|tea/i.test(trimmed)) categorySlug = "coffee";
  else if (/捷運|計程車|車|suica|交通|uber|train|taxi/i.test(trimmed)) categorySlug = "transport";
  else if (/全聯|超市|日用|grocer/i.test(trimmed)) categorySlug = "groceries";
  else if (/飯店|住宿|hotel/i.test(trimmed)) categorySlug = "hotel";
  else if (/買|購物|shop/i.test(trimmed)) categorySlug = "shopping";

  const defaultPayer =
    payers.find((p) => p.id === currentUserId) ?? payers[0] ?? { id: "kevin", displayName: "Kevin" };
  const partnerPayer = payers.find((p) => p.id !== defaultPayer.id);
  const mentionedPartner = /老婆|太太|wife|partner/i.test(trimmed);
  const chosenPayer = mentionedPartner && partnerPayer ? partnerPayer : defaultPayer;

  const todayStr = new Date().toISOString().slice(0, 10);
  const instCountMatch = trimmed.match(/分\s*(\d+)\s*期|(\d+)\s*installments?/i);
  const instDayMatch = trimmed.match(/每月\s*(\d{1,2})\s*[號日]?|day\s*(\d{1,2})/i);
  const instYearly = /每年|yearly|annual/i.test(trimmed);
  const parsedInstCount = instCountMatch ? Number(instCountMatch[1] || instCountMatch[2]) : 0;
  const parsedInstDay = instDayMatch ? Number(instDayMatch[1] || instDayMatch[2]) : undefined;
  const installment: InstallmentPlan | null =
    parsedInstCount >= 2
      ? normalizeInstallmentPlan(
          {
            count: parsedInstCount,
            frequency: instYearly ? "yearly" : "monthly",
            billingDay: parsedInstDay,
            startOffset: /下個月|下期|next\s*month/i.test(trimmed) ? 1 : 0,
          },
          todayStr
        )
      : null;

  const recurringMatch =
    !installment &&
    /定期|固定|訂閱|月租|月費|年費|每月|每年|recurring|subscription|monthly|yearly/i.test(
      trimmed
    );
  const recurring: RecurringPlan | null = recurringMatch
    ? normalizeRecurringPlan(
        {
          frequency: instYearly || /年費/i.test(trimmed) ? "yearly" : "monthly",
          billingDay: parsedInstDay,
          endDate: null,
        },
        todayStr
      )
    : null;

  const cleanedNote = trimmed
    .replace(
      /幫我記帳|記帳|人民幣|日圓|日幣|台幣|美金|美元|元|分\s*\d+\s*期|每月\s*\d{1,2}\s*[號日]?|定期扣款|定期|TWD|RMB|CNY|JPY|USD|EUR|\d+(?:\.\d+)?/gi,
      ""
    )
    .trim();

  return {
    type: "proposals",
    proposals: [
      {
        ledgerId: defaultTargetLedger.id,
        categoryId: resolveCategoryId(categorySlug, categories),
        amount,
        currency,
        exchangeRate:
          currency === defaultTargetLedger.baseCurrency ? 1 : (FALLBACK_RATES_TO_TWD[currency] ?? 1),
        title: cleanedNote || (locale === "zh-TW" ? "消費紀錄" : "Expense"),
        note: "",
        location: "",
        paymentMethod: DEFAULT_PAYMENT_METHOD,
        expenseDate: todayStr,
        paidBy: chosenPayer.displayName,
        paidById: chosenPayer.id,
        installment,
        recurring,
      },
    ],
  };
}

export function AiQuickBar({
  activeLedger,
  isCentral = false,
  allLedgers,
  includedLedgerIds,
  includeLoansInCentral = true,
  paymentMethods,
  categories,
  payers,
  currentUserId,
  expenses,
  isOnline = true,
  onConfirmExpense,
  onConfirmIncome,
  onManualAdd,
}: AiQuickBarProps) {
  const { locale, t } = useI18n();
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [provider, setProvider] = useState<"gemini" | "local">("local");
  const [proposalQueue, setProposalQueue] = useState<ProposedExpense[]>([]);
  const [incomeProposal, setIncomeProposal] = useState<ProposedIncome | null>(null);
  const [queueTotal, setQueueTotal] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordStartedAtRef = useRef<number>(0);
  const discardOnStopRef = useRef<boolean>(false);

  const currentProposal = proposalQueue[0] ?? null;
  const hasProposal = Boolean(currentProposal) || Boolean(incomeProposal);
  const currentStep = queueTotal > 0 ? queueTotal - proposalQueue.length + 1 : 1;

  // Lock background ledger scroll while the AI confirmation card is open
  useEffect(() => {
    if (!hasProposal) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [hasProposal]);

  const stopTracksAndTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      discardOnStopRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      stopTracksAndTimer();
    };
  }, []);

  const enqueueProposals = (items: ProposedExpense[]) => {
    setAnswer(null);
    setIncomeProposal(null);
    setProposalQueue(items);
    setQueueTotal(items.length);
  };

  const updateCurrentProposal = (patch: Partial<ProposedExpense>) => {
    setProposalQueue((prev) =>
      prev.length === 0 ? prev : [{ ...prev[0], ...patch }, ...prev.slice(1)]
    );
  };

  const popQueue = () => {
    setProposalQueue((prev) => {
      const next = prev.slice(1);
      if (next.length === 0) setQueueTotal(0);
      return next;
    });
  };

  const clearQueue = () => {
    setProposalQueue([]);
    setQueueTotal(0);
  };

  const handleApiResponse = (
    data: {
      configured?: boolean;
      fallback?: boolean;
      provider?: "gemini";
      type?: "proposals" | "proposal" | "income_proposal" | "answer";
      proposals?: ProposedExpense[];
      proposal?: ProposedExpense;
      incomeProposal?: ProposedIncome;
      text?: string;
      error?: string;
    },
    fallbackText?: string
  ) => {
    if (data.error) {
      setErrorMsg(data.error);
      return;
    }

    if ((data.fallback || !data.type) && fallbackText) {
      const localResult = parseFallbackPrompt(
        fallbackText,
        activeLedger,
        isCentral,
        allLedgers,
        includedLedgerIds,
        categories,
        payers,
        currentUserId,
        expenses,
        locale
      );
      setProvider("local");
      if (localResult.type === "proposals") {
        enqueueProposals(localResult.proposals);
      } else {
        clearQueue();
        setIncomeProposal(null);
        setAnswer(localResult.text);
      }
      return;
    }

    setProvider("gemini");
    if (data.type === "income_proposal" && data.incomeProposal) {
      clearQueue();
      setAnswer(null);
      setIncomeProposal(data.incomeProposal);
    } else if (data.type === "proposals" && data.proposals && data.proposals.length > 0) {
      enqueueProposals(data.proposals);
    } else if (data.type === "proposal" && data.proposal) {
      enqueueProposals([data.proposal]);
    } else if (data.type === "answer" && data.text) {
      clearQueue();
      setIncomeProposal(null);
      setAnswer(data.text);
    }
  };

  const sendAudioToGemini = async (audioBlob: Blob, mimeType: string) => {
    setErrorMsg(null);
    setThinking(true);
    try {
      const form = new FormData();
      const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
      form.append("audio", audioBlob, `voice.${ext}`);
      form.append("mimeType", mimeType);
      form.append(
        "payload",
        JSON.stringify({
          locale,
          activeLedger,
          isCentral,
          allLedgers,
          includedLedgerIds,
          includeLoansInCentral,
          paymentMethods,
          categories,
          payers,
          currentUserId,
          frequentLocations: extractFrequentLocations(expenses),
        })
      );

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      handleApiResponse(data);
    } catch {
      setErrorMsg(
        locale === "zh-TW"
          ? "語音傳送失敗，請確認網路連線後再試一次。"
          : "Failed to upload voice clip. Please check your connection."
      );
    } finally {
      setThinking(false);
    }
  };

  const startRecording = async () => {
    if (thinking || recording) return;
    setErrorMsg(null);

    if (!isOnline) {
      setErrorMsg(t.offline.voiceOfflineHint);
      return;
    }

    if (
      typeof window === "undefined" ||
      !window.isSecureContext ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg(
        locale === "zh-TW"
          ? "語音錄音需要 HTTPS 安全連線（請使用 Vercel 正式網址或 localhost）。"
          : "Voice recording requires HTTPS (please use your Vercel URL or localhost)."
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: { ideal: 1 },
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: true },
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      streamRef.current = stream;

      const chosenMime = pickSupportedAudioMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          audioBitsPerSecond: 24000,
          ...(chosenMime ? { mimeType: chosenMime } : {}),
        });
      } catch {
        recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);
      }

      chunksRef.current = [];
      discardOnStopRef.current = false;
      recordStartedAtRef.current = Date.now();
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || chosenMime || "audio/webm";
        const elapsedMs = Date.now() - recordStartedAtRef.current;
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        stopTracksAndTimer();
        setRecording(false);
        setRecordSeconds(0);

        if (discardOnStopRef.current) return;
        if (elapsedMs < 400 || blob.size === 0) {
          setErrorMsg(
            locale === "zh-TW"
              ? "錄音時間太短，請點擊麥克風說話後再點擊停止。"
              : "Recording was too short. Tap mic, speak, then tap stop."
          );
          return;
        }
        void sendAudioToGemini(blob, finalMime);
      };

      recorder.start();
      setRecording(true);
      setRecordSeconds(0);

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS) {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
              mediaRecorderRef.current.stop();
            }
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      stopTracksAndTimer();
      setRecording(false);
      const denied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      setErrorMsg(
        denied
          ? locale === "zh-TW"
            ? "未允許麥克風權限，請在瀏覽器或手機設定中開啟麥克風權限。"
            : "Microphone permission denied. Please allow mic access in browser/phone settings."
          : locale === "zh-TW"
            ? "無法啟動麥克風，請稍後再試。"
            : "Could not start microphone."
      );
    }
  };

  const stopAndSendRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      discardOnStopRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      discardOnStopRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      stopTracksAndTimer();
      setRecording(false);
      setRecordSeconds(0);
    }
  };

  const handleSubmit = async () => {
    const query = input.trim();
    if (!query || thinking || recording) return;

    setInput("");
    setErrorMsg(null);

    if (!isOnline) {
      const localResult = parseFallbackPrompt(
        query,
        activeLedger,
        isCentral,
        allLedgers,
        includedLedgerIds,
        categories,
        payers,
        currentUserId,
        expenses,
        locale
      );
      setProvider("local");
      if (localResult.type === "proposals") {
        enqueueProposals(localResult.proposals);
      } else {
        clearQueue();
        setAnswer(localResult.text);
      }
      return;
    }

    setThinking(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: query,
          locale,
          activeLedger,
          isCentral,
          allLedgers,
          includedLedgerIds,
          includeLoansInCentral,
          paymentMethods,
          categories,
          payers,
          currentUserId,
          frequentLocations: extractFrequentLocations(expenses),
        }),
      });
      const data = await res.json();
      handleApiResponse(data, query);
    } catch {
      const localResult = parseFallbackPrompt(
        query,
        activeLedger,
        isCentral,
        allLedgers,
        includedLedgerIds,
        categories,
        payers,
        currentUserId,
        expenses,
        locale
      );
      setProvider("local");
      if (localResult.type === "proposals") {
        enqueueProposals(localResult.proposals);
      } else {
        clearQueue();
        setAnswer(localResult.text);
      }
    } finally {
      setThinking(false);
    }
  };

  const handleConfirm = async () => {
    if (!currentProposal) return;
    setSaving(true);
    try {
      const targetLedger =
        allLedgers.find((l) => l.id === currentProposal.ledgerId) ?? activeLedger;
      const targetName =
        locale === "zh-TW" ? targetLedger.nameZh : targetLedger.nameEn;
      const savedText =
        locale === "zh-TW" ? `已儲存到「${targetName}」` : `Saved to ${targetName}`;

      await onConfirmExpense(currentProposal);
      const remainingAfter = proposalQueue.length - 1;
      popQueue();
      setToast(
        remainingAfter > 0
          ? locale === "zh-TW"
            ? `${savedText}（還有 ${remainingAfter} 筆待確認）`
            : `${savedText} (${remainingAfter} left to confirm)`
          : savedText
      );
      window.setTimeout(() => setToast(null), 2400);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmIncomeProposal = async () => {
    if (!incomeProposal || !onConfirmIncome) return;
    setSaving(true);
    try {
      const sanitized =
        incomeProposal.incomeType === "salary"
          ? incomeProposal
          : { ...incomeProposal, earnings: [], deductions: [] };
      await onConfirmIncome(sanitized);
      setIncomeProposal(null);
      setToast(locale === "zh-TW" ? "已儲存收入紀錄" : "Income saved");
      window.setTimeout(() => setToast(null), 2400);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Error Card */}
      {errorMsg && (
        <Card className="fl-pop-card border-[var(--fl-danger)]/40 bg-[var(--fl-danger-soft)] p-3 text-xs text-[var(--fl-danger)] shadow-[var(--fl-shadow-float)]">
          <div className="flex items-start justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </Card>
      )}

      {/* Income Confirmation Card (AI Voice/Text Income Proposal) */}
      {incomeProposal && onConfirmIncome && (() => {
        const isSalaryProposal = incomeProposal.incomeType === "salary";
        const incCopy = getIncomeTypeCopy(incomeProposal.incomeType, locale);
        const incTotals = computeIncomeTotals(
          incomeProposal.baseAmountRaw,
          isSalaryProposal ? incomeProposal.earnings : [],
          isSalaryProposal ? incomeProposal.deductions : [],
          incomeProposal.exchangeRate
        );
        return (
          <Card
            onTouchMove={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="fl-pop-card flex max-h-[68dvh] flex-col overflow-hidden overscroll-contain border-[var(--fl-success)]/45 shadow-[var(--fl-shadow-float)]"
          >
            <div className="flex shrink-0 touch-none items-center justify-between gap-2 px-4 pt-4 pb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--fl-success)]">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>{t.income.confirmIncomeTitle}</span>
                {provider === "gemini" && (
                  <span className="rounded-full bg-[var(--fl-success-soft)] px-2 py-0.5 text-[10px] font-semibold">
                    Gemini
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIncomeProposal(null)}
                className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                aria-label={t.ai.cancel}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-4 pb-2 text-sm">
              <div className="grid grid-cols-2 gap-2">
                {allLedgers.length > 0 && (
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className="text-xs text-[var(--fl-text-muted)]">
                      {t.ledger.targetLedger}
                    </span>
                    <select
                      value={incomeProposal.ledgerId || allLedgers[0]?.id || ""}
                      onChange={(e) => {
                        const chosen = allLedgers.find((l) => l.id === e.target.value);
                        setIncomeProposal({
                          ...incomeProposal,
                          ledgerId: e.target.value,
                          isShared: chosen?.isShared ?? false,
                        });
                      }}
                      className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-1.5 text-sm font-medium outline-none focus:border-[var(--fl-success)]"
                    >
                      {allLedgers.map((l) => (
                        <option key={l.id} value={l.id}>
                          {locale === "zh-TW" ? l.nameZh : l.nameEn}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="col-span-2 flex flex-col gap-1">
                  <span className="text-xs text-[var(--fl-text-muted)]">
                    {incCopy.titleLabel}
                  </span>
                  <input
                    type="text"
                    value={incomeProposal.title}
                    onChange={(e) =>
                      setIncomeProposal({ ...incomeProposal, title: e.target.value })
                    }
                    placeholder={incCopy.titlePlaceholder}
                    className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-1.5 text-sm outline-none focus:border-[var(--fl-success)]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-[var(--fl-text-muted)]">
                    {incCopy.amountLabel} ({incomeProposal.currency})
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={incomeProposal.baseAmountRaw}
                    onChange={(e) =>
                      setIncomeProposal({
                        ...incomeProposal,
                        baseAmountRaw: Number(e.target.value) || 0,
                      })
                    }
                    className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-1.5 text-sm font-semibold outline-none focus:border-[var(--fl-success)]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-[var(--fl-text-muted)]">
                    {t.income.typeLabel}
                  </span>
                  <select
                    value={incomeProposal.incomeType}
                    onChange={(e) =>
                      setIncomeProposal({
                        ...incomeProposal,
                        incomeType: e.target.value as IncomeType,
                      })
                    }
                    className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none focus:border-[var(--fl-success)]"
                  >
                    {INCOME_TYPES.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.emoji} {locale === "zh-TW" ? it.labelZh : it.labelEn}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-[var(--fl-text-muted)]">
                    {incCopy.dateLabel}
                  </span>
                  <input
                    type="date"
                    value={incomeProposal.incomeDate}
                    onChange={(e) =>
                      setIncomeProposal({ ...incomeProposal, incomeDate: e.target.value })
                    }
                    className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-[var(--fl-text-muted)]">
                    {incCopy.depositAccountLabel}
                  </span>
                  <input
                    type="text"
                    value={incomeProposal.depositAccount}
                    onChange={(e) =>
                      setIncomeProposal({ ...incomeProposal, depositAccount: e.target.value })
                    }
                    placeholder={incCopy.depositAccountPlaceholder}
                    className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none"
                  />
                </label>
              </div>

              {isSalaryProposal && (
                <>
                  {/* Earnings lines */}
                  <div className="space-y-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--fl-success)]">
                        + {t.income.earningsSection}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setIncomeProposal({
                            ...incomeProposal,
                            earnings: [
                              ...incomeProposal.earnings,
                              { id: makeLineItemId(), label: "", amount: 0 },
                            ],
                          })
                        }
                        className="text-[11px] font-semibold text-[var(--fl-success)]"
                      >
                        + {t.income.addItem}
                      </button>
                    </div>
                    {incomeProposal.earnings.map((row, idx) => (
                      <div key={row.id} className="grid grid-cols-[1fr_80px_22px] items-center gap-1">
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) =>
                            setIncomeProposal({
                              ...incomeProposal,
                              earnings: incomeProposal.earnings.map((it, i) =>
                                i === idx ? { ...it, label: e.target.value } : it
                              ),
                            })
                          }
                          placeholder={t.income.itemLabelPlaceholder}
                          className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1 text-xs outline-none"
                        />
                        <input
                          type="number"
                          value={row.amount || ""}
                          onChange={(e) =>
                            setIncomeProposal({
                              ...incomeProposal,
                              earnings: incomeProposal.earnings.map((it, i) =>
                                i === idx ? { ...it, amount: Number(e.target.value) || 0 } : it
                              ),
                            })
                          }
                          className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-right text-xs font-semibold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setIncomeProposal({
                              ...incomeProposal,
                              earnings: incomeProposal.earnings.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-center font-bold text-[var(--fl-danger)]"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Deductions lines */}
                  <div className="space-y-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--fl-danger)]">
                        - {t.income.deductionsSection}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setIncomeProposal({
                            ...incomeProposal,
                            deductions: [
                              ...incomeProposal.deductions,
                              { id: makeLineItemId(), label: "", amount: 0 },
                            ],
                          })
                        }
                        className="text-[11px] font-semibold text-[var(--fl-danger)]"
                      >
                        + {t.income.addItem}
                      </button>
                    </div>
                    {incomeProposal.deductions.map((row, idx) => (
                      <div key={row.id} className="grid grid-cols-[1fr_80px_22px] items-center gap-1">
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) =>
                            setIncomeProposal({
                              ...incomeProposal,
                              deductions: incomeProposal.deductions.map((it, i) =>
                                i === idx ? { ...it, label: e.target.value } : it
                              ),
                            })
                          }
                          placeholder={t.income.itemLabelPlaceholder}
                          className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1 text-xs outline-none"
                        />
                        <input
                          type="number"
                          value={row.amount || ""}
                          onChange={(e) =>
                            setIncomeProposal({
                              ...incomeProposal,
                              deductions: incomeProposal.deductions.map((it, i) =>
                                i === idx ? { ...it, amount: Number(e.target.value) || 0 } : it
                              ),
                            })
                          }
                          className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-right text-xs font-semibold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setIncomeProposal({
                              ...incomeProposal,
                              deductions: incomeProposal.deductions.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-center font-bold text-[var(--fl-danger)]"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Net Summary */}
                  <div className="flex items-center justify-between rounded-[var(--fl-radius-sm)] border border-[var(--fl-success)]/35 bg-[var(--fl-success-soft)] px-3 py-2 text-xs font-bold text-[var(--fl-success)] tabular-nums">
                    <span>
                      {t.income.netPay} ({t.income.grossPay}{" "}
                      {formatMoney(incTotals.grossAmount, incomeProposal.currency, locale)})
                    </span>
                    <span>+{formatMoney(incTotals.netAmount, incomeProposal.currency, locale)}</span>
                  </div>
                </>
              )}
            </div>

            <div className="flex shrink-0 touch-none items-center justify-end gap-2 border-t border-[var(--fl-border)]/70 px-4 pt-3 pb-4">
              <button
                type="button"
                onClick={() => setIncomeProposal(null)}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-3.5 py-2 text-xs font-medium text-[var(--fl-text-muted)]"
              >
                {t.ai.cancel}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmIncomeProposal}
                className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-success)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {saving ? "..." : t.ai.confirmSave}
              </button>
            </div>
          </Card>
        );
      })()}

      {/* Confirmation Card (One-by-One Queue for Single or Multiple Items) */}
      {currentProposal && (
        <Card
          onTouchMove={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="fl-pop-card flex max-h-[68dvh] flex-col overflow-hidden overscroll-contain border-[var(--fl-accent)]/40 shadow-[var(--fl-shadow-float)]"
        >
          <div className="flex shrink-0 touch-none items-center justify-between gap-2 px-4 pt-4 pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--fl-accent)]">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>{t.ai.confirmTitle}</span>
              {queueTotal > 1 && (
                <span className="rounded-full bg-[var(--fl-accent)] px-2 py-0.5 text-[11px] font-bold text-[var(--fl-accent-fg)]">
                  {currentStep} / {queueTotal}
                </span>
              )}
              {provider === "gemini" && (
                <span className="rounded-full bg-[var(--fl-accent-soft)] px-2 py-0.5 text-[10px] font-semibold">
                  Gemini
                </span>
              )}
              {provider === "local" && !isOnline && (
                <span className="rounded-full bg-[var(--fl-warning-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-warning)]">
                  {t.offline.localBadge}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={clearQueue}
              className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              aria-label={t.ai.cancel}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-1">
            <div className="grid grid-cols-2 gap-2.5 text-sm">
            {(isCentral || allLedgers.length > 1) && (
              <label className="col-span-2 flex flex-col gap-1">
                <span className="text-xs text-[var(--fl-text-muted)]">
                  {t.ledger.targetLedger} <span className="text-[var(--fl-danger)]">*</span>
                </span>
                <select
                  value={currentProposal.ledgerId}
                  onChange={(e) => updateCurrentProposal({ ledgerId: e.target.value })}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-sm font-medium outline-none focus:border-[var(--fl-accent)]"
                >
                  {allLedgers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {locale === "zh-TW" ? l.nameZh : l.nameEn}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">
                {t.expense.title}
              </span>
              <input
                type="text"
                value={currentProposal.title}
                onChange={(e) => updateCurrentProposal({ title: e.target.value })}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">
                {locale === "zh-TW" ? "金額" : "Amount"} ({currentProposal.currency})
              </span>
              <input
                type="number"
                step="any"
                value={currentProposal.amount}
                onChange={(e) =>
                  updateCurrentProposal({ amount: Number(e.target.value) || 0 })
                }
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm font-semibold outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">
                {locale === "zh-TW" ? "分類" : "Category"}
              </span>
              <select
                value={currentProposal.categoryId}
                onChange={(e) => updateCurrentProposal({ categoryId: e.target.value })}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.emoji} {locale === "zh-TW" ? cat.nameZh : cat.nameEn}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">
                {t.expense.paymentMethod}
              </span>
              <select
                value={currentProposal.paymentMethod || DEFAULT_PAYMENT_METHOD}
                onChange={(e) => updateCurrentProposal({ paymentMethod: e.target.value })}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-accent)]"
              >
                <option value={DEFAULT_PAYMENT_METHOD}>💵 {t.expense.cash}</option>
                {paymentMethods.map((m) => (
                  <option key={m.id} value={m.name}>
                    {getPaymentMethodEmoji(m.name, paymentMethods)} {m.name}
                  </option>
                ))}
                {currentProposal.paymentMethod &&
                  currentProposal.paymentMethod !== DEFAULT_PAYMENT_METHOD &&
                  !paymentMethods.some((m) => m.name === currentProposal.paymentMethod) && (
                    <option value={currentProposal.paymentMethod}>
                      💳 {currentProposal.paymentMethod}
                    </option>
                  )}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">
                {t.expense.location}
              </span>
              <input
                type="text"
                value={currentProposal.location}
                onChange={(e) => updateCurrentProposal({ location: e.target.value })}
                placeholder={t.expense.locationPlaceholder}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">{t.expense.date}</span>
              <input
                type="date"
                value={currentProposal.expenseDate}
                onChange={(e) => updateCurrentProposal({ expenseDate: e.target.value })}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">{t.expense.paidBy}</span>
              <select
                value={currentProposal.paidById ?? payers[0]?.id ?? ""}
                onChange={(e) => {
                  const chosen = payers.find((p) => p.id === e.target.value);
                  if (chosen) {
                    updateCurrentProposal({
                      paidBy: chosen.displayName,
                      paidById: chosen.id,
                    });
                  }
                }}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-accent)]"
              >
                {payers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">{t.expense.note}</span>
              <input
                type="text"
                value={currentProposal.note}
                onChange={(e) => updateCurrentProposal({ note: e.target.value })}
                placeholder={t.expense.notePlaceholder}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            {/* Editable Installment Section inside AI Confirmation Card */}
            <div className="col-span-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fl-text)]">
                  <CalendarClock className="h-3.5 w-3.5 text-[var(--fl-accent)]" />
                  {t.expense.installment}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(currentProposal.installment)}
                  onClick={() => {
                    if (currentProposal.installment) {
                      updateCurrentProposal({ installment: null });
                    } else {
                      const parsed = parseYmd(currentProposal.expenseDate);
                      updateCurrentProposal({
                        installment: {
                          count: 6,
                          frequency: "monthly",
                          billingDay: parsed.day,
                          startOffset: 0,
                        },
                        recurring: null,
                      });
                    }
                  }}
                  className={cn(
                    "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                    currentProposal.installment ? "bg-[var(--fl-accent)]" : "bg-[var(--fl-border)]"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                      currentProposal.installment ? "translate-x-4" : "translate-x-0.5"
                    )}
                  />
                </button>
              </div>

              {currentProposal.installment && (
                <div className="mt-2 space-y-2 border-t border-[var(--fl-border)] pt-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-[var(--fl-text-muted)]">
                        {t.expense.installmentCount}
                      </span>
                      <input
                        type="number"
                        min={2}
                        max={120}
                        value={currentProposal.installment.count}
                        onChange={(e) => {
                          const count = Math.min(120, Math.max(2, parseInt(e.target.value, 10) || 2));
                          updateCurrentProposal({
                            installment: { ...currentProposal.installment!, count },
                          });
                        }}
                        className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                      />
                    </label>

                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-[var(--fl-text-muted)]">
                        {t.expense.installmentFrequency}
                      </span>
                      <select
                        value={currentProposal.installment.frequency}
                        onChange={(e) => {
                          const frequency = e.target.value as InstallmentFrequency;
                          const parsed = parseYmd(currentProposal.expenseDate);
                          updateCurrentProposal({
                            installment: {
                              ...currentProposal.installment!,
                              frequency,
                              billingMonth:
                                frequency === "yearly"
                                  ? currentProposal.installment?.billingMonth ?? parsed.month
                                  : undefined,
                            },
                          });
                        }}
                        className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-xs outline-none focus:border-[var(--fl-accent)]"
                      >
                        <option value="monthly">{t.expense.installmentMonthly}</option>
                        <option value="yearly">{t.expense.installmentYearly}</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-[var(--fl-text-muted)]">
                        {t.expense.installmentBillingDay}
                      </span>
                      <select
                        value={currentProposal.installment.billingDay}
                        onChange={(e) =>
                          updateCurrentProposal({
                            installment: {
                              ...currentProposal.installment!,
                              billingDay: Number(e.target.value) || 1,
                            },
                          })
                        }
                        className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-xs outline-none focus:border-[var(--fl-accent)]"
                      >
                        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                          <option key={d} value={d}>
                            {locale === "zh-TW" ? `${d} 號` : `Day ${d}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {currentProposal.installment.frequency === "yearly" && (
                      <label className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[var(--fl-text-muted)]">
                          {t.expense.installmentBillingMonth}
                        </span>
                        <select
                          value={
                            currentProposal.installment.billingMonth ??
                            parseYmd(currentProposal.expenseDate).month
                          }
                          onChange={(e) =>
                            updateCurrentProposal({
                              installment: {
                                ...currentProposal.installment!,
                                billingMonth: Number(e.target.value) || 1,
                              },
                            })
                          }
                          className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-[11px] outline-none focus:border-[var(--fl-accent)]"
                        >
                          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                            <option key={m} value={m}>
                              {locale === "zh-TW" ? `${m} 月` : `M${m}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="flex items-center gap-1.5">
                      <span className="text-[10px] text-[var(--fl-text-muted)]">
                        {t.expense.installmentStart}
                      </span>
                      <select
                        value={currentProposal.installment.startOffset === 1 ? "1" : "0"}
                        onChange={(e) =>
                          updateCurrentProposal({
                            installment: {
                              ...currentProposal.installment!,
                              startOffset: e.target.value === "1" ? 1 : 0,
                            },
                          })
                        }
                        className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-[11px] outline-none focus:border-[var(--fl-accent)]"
                      >
                        <option value="0">{t.expense.installmentStartCurrent}</option>
                        <option value="1">{t.expense.installmentStartNext}</option>
                      </select>
                    </label>
                  </div>

                  {(() => {
                    const baseAmt = convertToBase(
                      currentProposal.amount,
                      currentProposal.exchangeRate
                    );
                    const preview = generateInstallmentSchedule(
                      {
                        amount: currentProposal.amount,
                        baseAmount: baseAmt,
                        currency: currentProposal.currency,
                        expenseDate: currentProposal.expenseDate,
                        installment: currentProposal.installment,
                      },
                      activeLedger.baseCurrency
                    );
                    if (preview.length === 0) return null;
                    return (
                      <p className="text-[11px] text-[var(--fl-text-muted)]">
                        {locale === "zh-TW"
                          ? `每期約 ${formatMoney(
                              preview[preview.length - 1].baseAmount,
                              activeLedger.baseCurrency,
                              locale
                            )}（${preview[0].date} → ${preview[preview.length - 1].date}）`
                          : `~${formatMoney(
                              preview[preview.length - 1].baseAmount,
                              activeLedger.baseCurrency,
                              locale
                            )}/period (${preview[0].date} → ${preview[preview.length - 1].date})`}
                      </p>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Editable Recurring Section inside AI Confirmation Card */}
            <div className="col-span-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fl-text)]">
                  <Repeat className="h-3.5 w-3.5 text-[var(--fl-success)]" />
                  {t.expense.recurring}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(currentProposal.recurring)}
                  onClick={() => {
                    if (currentProposal.recurring) {
                      updateCurrentProposal({ recurring: null });
                    } else {
                      const parsed = parseYmd(currentProposal.expenseDate);
                      updateCurrentProposal({
                        recurring: {
                          frequency: "monthly",
                          billingDay: parsed.day,
                          endDate: null,
                        },
                        installment: null,
                      });
                    }
                  }}
                  className={cn(
                    "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                    currentProposal.recurring ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                      currentProposal.recurring ? "translate-x-4" : "translate-x-0.5"
                    )}
                  />
                </button>
              </div>

              {currentProposal.recurring && (
                <div className="mt-2 space-y-2 border-t border-[var(--fl-border)] pt-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-[var(--fl-text-muted)]">
                        {t.expense.installmentFrequency}
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={currentProposal.recurring.interval ?? 1}
                          onChange={(e) =>
                            updateCurrentProposal({
                              recurring: {
                                ...currentProposal.recurring!,
                                interval: Math.max(1, Number(e.target.value) || 1),
                              },
                            })
                          }
                          aria-label={locale === "zh-TW" ? "間隔數量" : "Interval"}
                          className="w-11 shrink-0 rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1 py-1 text-center text-xs font-semibold tabular-nums outline-none focus:border-[var(--fl-success)]"
                        />
                        <select
                          value={currentProposal.recurring.frequency}
                          onChange={(e) => {
                            const frequency = e.target.value as RecurringFrequency;
                            const parsed = parseYmd(currentProposal.expenseDate);
                            updateCurrentProposal({
                              recurring: {
                                ...currentProposal.recurring!,
                                frequency,
                                billingMonth:
                                  frequency === "yearly"
                                    ? currentProposal.recurring?.billingMonth ?? parsed.month
                                    : undefined,
                              },
                            });
                          }}
                          className="min-w-0 flex-1 rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-xs outline-none focus:border-[var(--fl-success)]"
                        >
                          <option value="daily">{locale === "zh-TW" ? "天" : "Day(s)"}</option>
                          <option value="weekly">{locale === "zh-TW" ? "週" : "Week(s)"}</option>
                          <option value="monthly">{locale === "zh-TW" ? "個月" : "Month(s)"}</option>
                          <option value="yearly">{locale === "zh-TW" ? "年" : "Year(s)"}</option>
                        </select>
                      </div>
                    </label>

                    {(currentProposal.recurring.frequency === "monthly" ||
                      currentProposal.recurring.frequency === "yearly") && (
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-[var(--fl-text-muted)]">
                          {t.expense.installmentBillingDay}
                        </span>
                        <select
                          value={currentProposal.recurring.billingDay}
                          onChange={(e) =>
                            updateCurrentProposal({
                              recurring: {
                                ...currentProposal.recurring!,
                                billingDay: Number(e.target.value) || 1,
                              },
                            })
                          }
                          className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-xs outline-none focus:border-[var(--fl-success)]"
                        >
                          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                            <option key={d} value={d}>
                              {locale === "zh-TW" ? `${d} 號` : `Day ${d}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  {currentProposal.recurring.frequency === "yearly" && (
                    <label className="flex items-center gap-1.5">
                      <span className="text-[10px] text-[var(--fl-text-muted)]">
                        {t.expense.installmentBillingMonth}
                      </span>
                      <select
                        value={
                          currentProposal.recurring.billingMonth ??
                          parseYmd(currentProposal.expenseDate).month
                        }
                        onChange={(e) =>
                          updateCurrentProposal({
                            recurring: {
                              ...currentProposal.recurring!,
                              billingMonth: Number(e.target.value) || 1,
                            },
                          })
                        }
                        className="rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1 text-[11px] outline-none focus:border-[var(--fl-success)]"
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                          <option key={m} value={m}>
                            {locale === "zh-TW" ? `${m} 月` : `M${m}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <p className="text-[11px] text-[var(--fl-success)]">
                    {formatRecurringRule(currentProposal.recurring, locale)} ·{" "}
                    {formatMoney(
                      convertToBase(currentProposal.amount, currentProposal.exchangeRate),
                      activeLedger.baseCurrency,
                      locale
                    )}
                    /{formatRecurringUnit(currentProposal.recurring, locale)}
                  </p>
                </div>
              )}
            </div>
            </div>

            {currentProposal.currency !== activeLedger.baseCurrency && (
              <p className="mt-2 text-xs text-[var(--fl-text-muted)]">
                ≈{" "}
                {formatMoney(
                  convertToBase(currentProposal.amount, currentProposal.exchangeRate),
                  activeLedger.baseCurrency,
                  locale
                )}{" "}
                (rate {currentProposal.exchangeRate})
              </p>
            )}
          </div>

          <div className="flex shrink-0 touch-none items-center justify-between gap-2 border-t border-[var(--fl-border)]/70 px-4 pt-3 pb-4">
            {proposalQueue.length > 1 ? (
              <button
                type="button"
                onClick={clearQueue}
                className="text-xs font-medium text-[var(--fl-text-subtle)] hover:text-[var(--fl-danger)]"
              >
                {locale === "zh-TW" ? "全部取消" : "Cancel All"}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={popQueue}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-3.5 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              >
                {proposalQueue.length > 1
                  ? locale === "zh-TW"
                    ? "跳過此筆"
                    : "Skip"
                  : t.ai.cancel}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirm}
                className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] px-4 py-2 text-xs font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-[0.98] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {saving
                  ? "..."
                  : proposalQueue.length > 1
                    ? locale === "zh-TW"
                      ? "確認並下一筆"
                      : "Save & Next"
                    : t.ai.confirmSave}
              </button>
            </div>
          </div>
        </Card>
      )}

      {/* Q&A Answer Card */}
      {answer && (
        <Card
          onTouchMove={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="fl-pop-card max-h-[45dvh] overflow-y-auto overscroll-contain p-3.5 shadow-[var(--fl-shadow-float)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2.5 text-sm">
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fl-accent)]" />
              <div className="min-w-0 space-y-1">
                {provider === "gemini" && (
                  <span className="inline-block rounded-full bg-[var(--fl-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-accent)]">
                    Gemini
                  </span>
                )}
                {provider === "local" && !isOnline && (
                  <span className="inline-block rounded-full bg-[var(--fl-warning-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-warning)]">
                    {t.offline.localBadge}
                  </span>
                )}
                <p className="leading-relaxed whitespace-pre-line text-[var(--fl-text)]">
                  {answer}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAnswer(null)}
              className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </Card>
      )}

      {/* Saved Toast */}
      {toast && (
        <div className="rounded-[var(--fl-radius-full)] bg-[var(--fl-success)] px-4 py-1.5 text-center text-xs font-semibold text-white shadow">
          ✓ {toast}
        </div>
      )}

      {/* Floating Input Bar OR Active Recording Bar */}
      {recording ? (
        <div className="flex items-center justify-between gap-2 rounded-[var(--fl-radius-full)] border-2 border-[var(--fl-danger)]/75 bg-[var(--fl-surface)] py-2 pr-2 pl-2.5 shadow-[0_12px_32px_-6px_rgba(220,38,38,0.32),0_4px_12px_rgba(15,23,42,0.14)] ring-4 ring-[var(--fl-danger)]/10">
          <button
            type="button"
            onClick={cancelRecording}
            aria-label={t.ai.cancel}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)] transition active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[var(--fl-danger)]" />
            <span className="truncate text-xs font-semibold text-[var(--fl-danger)]">
              {locale === "zh-TW" ? "錄音中… 點右側停止送出" : "Recording… tap stop"}
            </span>
            <span className="shrink-0 font-mono text-xs text-[var(--fl-text-muted)]">
              {formatTimer(recordSeconds)}
            </span>
          </div>

          <button
            type="button"
            onClick={stopAndSendRecording}
            aria-label="Stop and send"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fl-danger)] text-white shadow-sm transition active:scale-95"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
          }}
          className="flex items-center gap-2 rounded-[var(--fl-radius-full)] border-2 border-[var(--fl-accent)]/60 bg-[var(--fl-surface)] py-2 pr-2 pl-2.5 shadow-[0_12px_30px_-6px_rgba(37,99,235,0.28),0_4px_14px_rgba(15,23,42,0.12)] ring-4 ring-[var(--fl-accent)]/10 transition focus-within:border-[var(--fl-accent)] focus-within:ring-[var(--fl-accent)]/20"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]">
            <Sparkles className="h-4 w-4" />
          </span>
          <input
            type="text"
            value={input}
            disabled={thinking}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              thinking
                ? locale === "zh-TW"
                  ? "AI 辨識與思考中..."
                  : "AI processing..."
                : !isOnline
                  ? t.offline.inputPlaceholder
                  : t.ai.placeholder
            }
            className="w-full bg-transparent text-sm font-medium text-[var(--fl-text)] placeholder:font-normal placeholder:text-[var(--fl-text-muted)] focus:outline-none disabled:opacity-60"
          />

          {input.trim().length > 0 ? (
            <button
              type="submit"
              disabled={thinking}
              aria-label="Send"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent)] text-[var(--fl-accent-fg)] shadow-sm transition active:scale-95 disabled:opacity-60"
            >
              {thinking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={thinking}
              onClick={startRecording}
              aria-label={locale === "zh-TW" ? "語音輸入" : "Voice input"}
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-sm transition active:scale-95 disabled:opacity-60",
                isOnline
                  ? "bg-[var(--fl-accent)] text-[var(--fl-accent-fg)]"
                  : "border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)]"
              )}
            >
              {thinking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isOnline ? (
                <Mic className="h-4 w-4" />
              ) : (
                <MicOff className="h-4 w-4" />
              )}
            </button>
          )}
          {onManualAdd && (
            <button
              type="button"
              onClick={onManualAdd}
              aria-label={t.expense.addManual}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--fl-accent)]/35 bg-[var(--fl-accent-soft)] text-[var(--fl-accent)] shadow-xs transition active:scale-95"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </form>
      )}
    </div>
  );
}
