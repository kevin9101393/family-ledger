"use client";

import React, { useEffect, useRef, useState } from "react";
import { Sparkles, Send, Check, X, HelpCircle, Loader2, Mic, Square } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { convertToBase, formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  DEFAULT_PAYMENT_METHOD,
  getPaymentMethodEmoji,
} from "@/lib/payment-methods";
import { FALLBACK_RATES_TO_TWD } from "@/lib/rates";
import type {
  Category,
  Expense,
  Ledger,
  MemberProfile,
  PaymentMethodItem,
  ProposedExpense,
} from "@/types/ledger";
import { Card } from "@/components/ui/card";

interface AiQuickBarProps {
  activeLedger: Ledger;
  isCentral?: boolean;
  allLedgers: Ledger[];
  includedLedgerIds: string[];
  paymentMethods: PaymentMethodItem[];
  categories: Category[];
  payers: MemberProfile[];
  currentUserId?: string;
  expenses: Expense[];
  onConfirmExpense: (proposal: ProposedExpense) => Promise<void> | void;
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

function resolveCategoryId(slugOrHint: string, categories: Category[]): string {
  const match = categories.find((c) => c.slug === slugOrHint || c.id === slugOrHint);
  return match?.id ?? categories[categories.length - 1]?.id ?? "other";
}

function parseFallbackPrompt(
  raw: string,
  activeLedger: Ledger,
  categories: Category[],
  payers: MemberProfile[],
  currentUserId: string | undefined,
  expenses: Expense[],
  locale: "zh-TW" | "en"
): { type: "proposals"; proposals: ProposedExpense[] } | { type: "answer"; text: string } {
  const trimmed = raw.trim();
  const isQuestion = /[？?]|多少|花|how much|total|spent/i.test(trimmed) && !/\d+/.test(trimmed);

  if (isQuestion) {
    const ledgerExpenses = expenses.filter((e) => e.ledgerId === activeLedger.id);
    const isFood = /餐|吃|飯|food|dining|lunch|dinner/i.test(trimmed);
    const foodIds = new Set(
      categories
        .filter((c) => c.slug === "food" || c.slug === "coffee" || c.id === "food" || c.id === "coffee")
        .map((c) => c.id)
    );
    const filtered = isFood
      ? ledgerExpenses.filter((e) => foodIds.has(e.categoryId))
      : ledgerExpenses;
    const sum = filtered.reduce((acc, item) => acc + item.baseAmount, 0);
    const formatted = formatMoney(sum, activeLedger.baseCurrency, locale);
    const ledgerName = locale === "zh-TW" ? activeLedger.nameZh : activeLedger.nameEn;

    if (locale === "zh-TW") {
      return {
        type: "answer",
        text: isFood
          ? `在「${ledgerName}」中，餐飲與飲品目前累計支出 ${formatted}（共 ${filtered.length} 筆）。`
          : `在「${ledgerName}」中，目前累計總支出為 ${formatted}（共 ${filtered.length} 筆）。`,
      };
    }
    return {
      type: "answer",
      text: isFood
        ? `In "${ledgerName}", Food & Drinks total ${formatted} across ${filtered.length} entries.`
        : `In "${ledgerName}", total spending is ${formatted} across ${filtered.length} entries.`,
    };
  }

  const amountMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
  const amount = amountMatch ? parseFloat(amountMatch[1]) : 100;

  let currency: CurrencyCode = activeLedger.defaultEntryCurrency;
  if (/人民幣|rmb|cny/i.test(trimmed)) currency = "RMB";
  else if (/日圓|日幣|jpy|yen/i.test(trimmed)) currency = "JPY";
  else if (/美金|美元|usd/i.test(trimmed)) currency = "USD";
  else if (/歐元|eur/i.test(trimmed)) currency = "EUR";
  else if (/台幣|元|twd/i.test(trimmed)) currency = "TWD";

  let categorySlug = "other";
  if (/中餐|午餐|晚餐|早餐|拉麵|飯|吃|麵|lunch|dinner|ramen|food/i.test(trimmed)) categorySlug = "food";
  else if (/咖啡|飲料|奶茶|coffee|latte|tea/i.test(trimmed)) categorySlug = "coffee";
  else if (/捷運|計程車|車|suica|交通|uber|train|taxi/i.test(trimmed)) categorySlug = "transport";
  else if (/全聯|超市|日用|grocer/i.test(trimmed)) categorySlug = "groceries";
  else if (/飯店|住宿|hotel/i.test(trimmed)) categorySlug = "hotel";
  else if (/買|購物|shop/i.test(trimmed)) categorySlug = "shopping";

  const defaultPayer =
    payers.find((p) => p.id === currentUserId) ?? payers[0] ?? { id: "kevin", displayName: "Kevin" };
  const partnerPayer = payers.find((p) => p.id !== defaultPayer.id);
  const mentionedPartner = /老婆|太太|wife|partner/i.test(trimmed);
  const chosenPayer = mentionedPartner && partnerPayer ? partnerPayer : defaultPayer;

  const cleanedNote = trimmed
    .replace(/幫我記帳|記帳|人民幣|日圓|日幣|台幣|美金|美元|元|TWD|RMB|CNY|JPY|USD|EUR|\d+(?:\.\d+)?/gi, "")
    .trim();

  return {
    type: "proposals",
    proposals: [
      {
        ledgerId: activeLedger.id,
        categoryId: resolveCategoryId(categorySlug, categories),
        amount,
        currency,
        exchangeRate:
          currency === activeLedger.baseCurrency ? 1 : (FALLBACK_RATES_TO_TWD[currency] ?? 1),
        title: cleanedNote || (locale === "zh-TW" ? "消費紀錄" : "Expense"),
        note: "",
        location: "",
        paymentMethod: DEFAULT_PAYMENT_METHOD,
        expenseDate: new Date().toISOString().slice(0, 10),
        paidBy: chosenPayer.displayName,
        paidById: chosenPayer.id,
      },
    ],
  };
}

export function AiQuickBar({
  activeLedger,
  isCentral = false,
  allLedgers,
  includedLedgerIds,
  paymentMethods,
  categories,
  payers,
  currentUserId,
  expenses,
  onConfirmExpense,
}: AiQuickBarProps) {
  const { locale, t } = useI18n();
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [provider, setProvider] = useState<"gemini" | "local">("local");
  const [proposalQueue, setProposalQueue] = useState<ProposedExpense[]>([]);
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
  const currentStep = queueTotal > 0 ? queueTotal - proposalQueue.length + 1 : 1;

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
      type?: "proposals" | "proposal" | "answer";
      proposals?: ProposedExpense[];
      proposal?: ProposedExpense;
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

    setProvider("gemini");
    if (data.type === "proposals" && data.proposals && data.proposals.length > 0) {
      enqueueProposals(data.proposals);
    } else if (data.type === "proposal" && data.proposal) {
      enqueueProposals([data.proposal]);
    } else if (data.type === "answer" && data.text) {
      clearQueue();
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
          paymentMethods,
          categories,
          payers,
          currentUserId,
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const chosenMime = pickSupportedAudioMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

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
          paymentMethods,
          categories,
          payers,
          currentUserId,
        }),
      });
      const data = await res.json();
      handleApiResponse(data, query);
    } catch {
      const localResult = parseFallbackPrompt(
        query,
        activeLedger,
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

  return (
    <div className="space-y-2.5">
      {/* Error Card */}
      {errorMsg && (
        <Card className="border-[var(--fl-danger)]/40 bg-[var(--fl-danger-soft)] p-3 text-xs text-[var(--fl-danger)] shadow-[var(--fl-shadow-float)]">
          <div className="flex items-start justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </Card>
      )}

      {/* Confirmation Card (One-by-One Queue for Single or Multiple Items) */}
      {currentProposal && (
        <Card className="border-[var(--fl-accent)]/40 p-4 shadow-[var(--fl-shadow-float)]">
          <div className="mb-3 flex items-center justify-between gap-2">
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

          <div className="mt-3.5 flex items-center justify-between gap-2">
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
        <Card className="p-3.5 shadow-[var(--fl-shadow-float)]">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 text-sm">
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fl-accent)]" />
              <div className="space-y-1">
                {provider === "gemini" && (
                  <span className="inline-block rounded-full bg-[var(--fl-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-accent)]">
                    Gemini
                  </span>
                )}
                <p className="leading-relaxed text-[var(--fl-text)]">{answer}</p>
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
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent)] text-[var(--fl-accent-fg)] shadow-sm transition active:scale-95 disabled:opacity-60"
            >
              {thinking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          )}
        </form>
      )}
    </div>
  );
}
