"use client";

import React, { useState } from "react";
import { Sparkles, Send, Check, X, HelpCircle, Loader2 } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { convertToBase, formatMoney, type CurrencyCode } from "@/lib/currency";
import { FALLBACK_RATES_TO_TWD } from "@/lib/rates";
import type { Category, Expense, Ledger, MemberProfile, ProposedExpense } from "@/types/ledger";
import { Card } from "@/components/ui/card";

interface AiQuickBarProps {
  activeLedger: Ledger;
  categories: Category[];
  payers: MemberProfile[];
  currentUserId?: string;
  expenses: Expense[];
  onConfirmExpense: (proposal: ProposedExpense) => Promise<void> | void;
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
        note: cleanedNote || (locale === "zh-TW" ? "消費紀錄" : "Expense"),
        expenseDate: new Date().toISOString().slice(0, 10),
        paidBy: chosenPayer.displayName,
        paidById: chosenPayer.id,
      },
    ],
  };
}

export function AiQuickBar({
  activeLedger,
  categories,
  payers,
  currentUserId,
  expenses,
  onConfirmExpense,
}: AiQuickBarProps) {
  const { locale, t } = useI18n();
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [provider, setProvider] = useState<"gemini" | "local">("local");
  const [proposalQueue, setProposalQueue] = useState<ProposedExpense[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const currentProposal = proposalQueue[0] ?? null;
  const currentStep = queueTotal > 0 ? queueTotal - proposalQueue.length + 1 : 1;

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

  const handleSubmit = async () => {
    const query = input.trim();
    if (!query || thinking) return;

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
          categories,
          payers,
          currentUserId,
        }),
      });

      const data = (await res.json()) as {
        configured?: boolean;
        fallback?: boolean;
        provider?: "gemini";
        type?: "proposals" | "proposal" | "answer";
        proposals?: ProposedExpense[];
        proposal?: ProposedExpense;
        text?: string;
        error?: string;
      };

      if (data.error) {
        setErrorMsg(data.error);
        return;
      }

      if (data.fallback || !data.type) {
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
      await onConfirmExpense(currentProposal);
      const remainingAfter = proposalQueue.length - 1;
      popQueue();
      setToast(
        remainingAfter > 0
          ? locale === "zh-TW"
            ? `${t.ai.saved}（還有 ${remainingAfter} 筆待確認）`
            : `${t.ai.saved} (${remainingAfter} left to confirm)`
          : t.ai.saved
      );
      window.setTimeout(() => setToast(null), 2200);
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
            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-xs text-[var(--fl-text-muted)]">
                {locale === "zh-TW" ? "品項 / 備註" : "Note"}
              </span>
              <input
                type="text"
                value={currentProposal.note}
                onChange={(e) => updateCurrentProposal({ note: e.target.value })}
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

      {/* Floating Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
        className="flex items-center gap-2 rounded-[var(--fl-radius-full)] border border-[var(--fl-border)] bg-[var(--fl-surface)] py-1.5 pr-1.5 pl-4 shadow-[var(--fl-shadow-float)] focus-within:border-[var(--fl-accent)]"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-[var(--fl-accent)]" />
        <input
          type="text"
          value={input}
          disabled={thinking}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            thinking
              ? locale === "zh-TW"
                ? "AI 思考中..."
                : "Thinking..."
              : t.ai.placeholder
          }
          className="w-full bg-transparent text-sm text-[var(--fl-text)] placeholder:text-[var(--fl-text-subtle)] focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={thinking}
          aria-label="Send"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent)] text-[var(--fl-accent-fg)] transition active:scale-95 disabled:opacity-60"
        >
          {thinking ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>
    </div>
  );
}
