"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { convertToBase, formatMoney, type CurrencyCode } from "@/lib/currency";
import type { Category, Ledger, MemberProfile, ProposedExpense } from "@/types/ledger";
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];
const DEFAULT_RATES_TO_TWD: Record<string, number> = {
  TWD: 1,
  RMB: 4.5,
  JPY: 0.215,
  USD: 32.5,
  EUR: 35.0,
  KRW: 0.023,
  GBP: 41.2,
};

interface AddExpenseModalProps {
  open: boolean;
  activeLedger: Ledger;
  categories: Category[];
  payers: MemberProfile[];
  currentUserId?: string;
  onClose: () => void;
  onSave: (expense: ProposedExpense) => Promise<void> | void;
}

export function AddExpenseModal({
  open,
  activeLedger,
  categories,
  payers,
  currentUserId,
  onClose,
  onSave,
}: AddExpenseModalProps) {
  const { locale, t } = useI18n();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(activeLedger.defaultEntryCurrency);
  const [rate, setRate] = useState<string>(
    String(DEFAULT_RATES_TO_TWD[activeLedger.defaultEntryCurrency] ?? 1)
  );
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "food");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [paidById, setPaidById] = useState(currentUserId ?? payers[0]?.id ?? "kevin");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setCurrency(activeLedger.defaultEntryCurrency);
      setRate(String(DEFAULT_RATES_TO_TWD[activeLedger.defaultEntryCurrency] ?? 1));
      if (categories.length > 0 && !categories.some((c) => c.id === categoryId)) {
        setCategoryId(categories[0].id);
      }
      if (currentUserId) {
        setPaidById(currentUserId);
      }
    }
  }, [open, activeLedger.defaultEntryCurrency, categories, categoryId, currentUserId]);

  if (!open) return null;

  const numericAmount = parseFloat(amount) || 0;
  const numericRate = parseFloat(rate) || 1;
  const basePreview = convertToBase(numericAmount, numericRate);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) return;
    setSaving(true);
    try {
      const payer = payers.find((p) => p.id === paidById) ?? payers[0];
      await onSave({
        ledgerId: activeLedger.id,
        categoryId,
        amount: numericAmount,
        currency,
        exchangeRate: currency === activeLedger.baseCurrency ? 1 : numericRate,
        note: note.trim() || (locale === "zh-TW" ? "消費紀錄" : "Expense"),
        expenseDate: date,
        paidBy: payer?.displayName ?? "Kevin",
        paidById: payer?.id,
      });
      setAmount("");
      setNote("");
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:items-center">
      <div className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">{t.expense.addManual}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <label className="col-span-2 block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.amount}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                required
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="200"
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-lg font-bold outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.currency}
              </span>
              <select
                value={currency}
                onChange={(e) => {
                  const next = e.target.value;
                  setCurrency(next);
                  setRate(String(DEFAULT_RATES_TO_TWD[next] ?? 1));
                }}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-3 text-sm font-semibold outline-none focus:border-[var(--fl-accent)]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {currency !== activeLedger.baseCurrency && (
            <div className="flex items-center justify-between gap-3 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-xs">
              <label className="flex items-center gap-2">
                <span className="text-[var(--fl-text-muted)]">{t.expense.exchangeRate}</span>
                <input
                  type="number"
                  step="any"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="w-20 rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1 text-xs font-medium"
                />
              </label>
              <span className="font-semibold text-[var(--fl-text)]">
                ≈ {formatMoney(basePreview, activeLedger.baseCurrency, locale)}
              </span>
            </div>
          )}

          {/* Category Grid */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.expense.category}
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-[var(--fl-radius-sm)] border py-2 text-[11px] font-medium transition",
                    categoryId === cat.id
                      ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                      : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                  )}
                >
                  <span className="text-base">{cat.emoji}</span>
                  <span className="truncate px-1">
                    {locale === "zh-TW" ? cat.nameZh : cat.nameEn}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.date}
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.paidBy}
              </span>
              <select
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              >
                {payers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.expense.note}
            </span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.expense.notePlaceholder}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-[0.99] disabled:opacity-50"
          >
            {saving ? "..." : t.expense.save}
          </button>
        </form>
      </div>
    </div>
  );
}
