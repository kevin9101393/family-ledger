"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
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
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];

interface AddExpenseModalProps {
  open: boolean;
  activeLedger: Ledger;
  ledgers: Ledger[];
  requireLedgerSelection?: boolean;
  categories: Category[];
  payers: MemberProfile[];
  paymentMethods: PaymentMethodItem[];
  currentUserId?: string;
  editingExpense?: Expense | null;
  onClose: () => void;
  onSave: (expense: ProposedExpense, editingId?: string) => Promise<void> | void;
}

export function AddExpenseModal({
  open,
  activeLedger,
  ledgers,
  requireLedgerSelection = false,
  categories,
  payers,
  paymentMethods,
  currentUserId,
  editingExpense,
  onClose,
  onSave,
}: AddExpenseModalProps) {
  const { locale, t } = useI18n();
  const [ratesMap, setRatesMap] = useState<Record<string, number>>(FALLBACK_RATES_TO_TWD);
  const [ratesSource, setRatesSource] = useState<"live" | "fallback">("fallback");

  const [selectedLedgerId, setSelectedLedgerId] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(activeLedger.defaultEntryCurrency);
  const [rate, setRate] = useState<string>("1");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "food");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>(DEFAULT_PAYMENT_METHOD);
  const [note, setNote] = useState("");
  const [paidById, setPaidById] = useState(currentUserId ?? payers[0]?.id ?? "kevin");
  const [saving, setSaving] = useState(false);

  const effectiveLedger =
    ledgers.find((l) => l.id === selectedLedgerId) ?? activeLedger;

  // Fetch live exchange rates for effective ledger's base currency
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    fetch(`/api/rates?base=${encodeURIComponent(effectiveLedger.baseCurrency)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ratesToBase?: Record<string, number>; source?: "live" | "fallback" } | null) => {
        if (cancelled || !data?.ratesToBase) return;
        setRatesMap(data.ratesToBase);
        setRatesSource(data.source === "live" ? "live" : "fallback");
        if (!editingExpense) {
          const defCur = effectiveLedger.defaultEntryCurrency;
          const liveRate =
            defCur === effectiveLedger.baseCurrency ? 1 : (data.ratesToBase[defCur] ?? 1);
          setRate(String(liveRate));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [open, effectiveLedger.baseCurrency, effectiveLedger.defaultEntryCurrency, editingExpense]);

  // Populate fields when opening for Add vs Edit
  useEffect(() => {
    if (!open) return;
    if (editingExpense) {
      setSelectedLedgerId(editingExpense.ledgerId);
      setAmount(String(editingExpense.amount));
      setCurrency(editingExpense.currency);
      setRate(String(editingExpense.exchangeRate));
      setCategoryId(editingExpense.categoryId);
      setDate(editingExpense.expenseDate);
      setTitle(editingExpense.title);
      setLocation(editingExpense.location || "");
      setPaymentMethod(editingExpense.paymentMethod || DEFAULT_PAYMENT_METHOD);
      setNote(editingExpense.note || "");
      const matchedPayer =
        payers.find((p) => p.id === editingExpense.paidById || p.displayName === editingExpense.paidBy) ??
        payers[0];
      if (matchedPayer) setPaidById(matchedPayer.id);
    } else {
      const initialLedgerId = requireLedgerSelection ? "" : activeLedger.id;
      setSelectedLedgerId(initialLedgerId);
      const defCur = activeLedger.defaultEntryCurrency;
      setAmount("");
      setCurrency(defCur);
      setRate(
        String(defCur === activeLedger.baseCurrency ? 1 : (ratesMap[defCur] ?? 1))
      );
      if (categories.length > 0 && !categories.some((c) => c.id === categoryId)) {
        setCategoryId(categories[0].id);
      }
      setDate(new Date().toISOString().slice(0, 10));
      setTitle("");
      setLocation("");
      setPaymentMethod(DEFAULT_PAYMENT_METHOD);
      setNote("");
      if (currentUserId) {
        setPaidById(currentUserId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingExpense, activeLedger.id, requireLedgerSelection]);

  if (!open) return null;

  const numericAmount = parseFloat(amount) || 0;
  const numericRate = parseFloat(rate) || 1;
  const basePreview = convertToBase(numericAmount, numericRate);

  const hasCustomOrLegacyMethod =
    paymentMethod !== DEFAULT_PAYMENT_METHOD &&
    !paymentMethods.some((m) => m.name === paymentMethod);

  const handleLedgerSelect = (nextLedgerId: string) => {
    setSelectedLedgerId(nextLedgerId);
    const chosen = ledgers.find((l) => l.id === nextLedgerId);
    if (chosen && !editingExpense) {
      const nextCur = chosen.defaultEntryCurrency;
      setCurrency(nextCur);
      const nextRate =
        nextCur === chosen.baseCurrency
          ? 1
          : (ratesMap[nextCur] ?? FALLBACK_RATES_TO_TWD[nextCur] ?? 1);
      setRate(String(nextRate));
    }
  };

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    const nextRate =
      nextCurrency === effectiveLedger.baseCurrency
        ? 1
        : (ratesMap[nextCurrency] ?? FALLBACK_RATES_TO_TWD[nextCurrency] ?? 1);
    setRate(String(nextRate));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetLedgerId = requireLedgerSelection
      ? selectedLedgerId
      : selectedLedgerId || activeLedger.id;
    if (!targetLedgerId || numericAmount <= 0) return;

    setSaving(true);
    try {
      const payer = payers.find((p) => p.id === paidById) ?? payers[0];
      await onSave(
        {
          ledgerId: targetLedgerId,
          categoryId,
          amount: numericAmount,
          currency,
          exchangeRate: currency === effectiveLedger.baseCurrency ? 1 : numericRate,
          title: title.trim() || (locale === "zh-TW" ? "消費紀錄" : "Expense"),
          note: note.trim(),
          location: location.trim(),
          paymentMethod: paymentMethod || DEFAULT_PAYMENT_METHOD,
          expenseDate: date,
          paidBy: payer?.displayName ?? "Me",
          paidById: payer?.id,
        },
        editingExpense?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:items-center">
      <div className="max-h-[92dvh] w-full max-w-[440px] overflow-y-auto rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">
            {editingExpense
              ? locale === "zh-TW"
                ? "編輯消費"
                : "Edit Expense"
              : t.expense.addManual}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Required Target Ledger Selector (in Central Ledger or Edit Mode) */}
          {(requireLedgerSelection || Boolean(editingExpense)) && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.ledger.targetLedger} <span className="text-[var(--fl-danger)]">*</span>
              </span>
              <select
                required
                value={selectedLedgerId}
                onChange={(e) => handleLedgerSelect(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5 text-sm font-medium outline-none focus:border-[var(--fl-accent)]"
              >
                <option value="" disabled>
                  {t.ledger.selectLedgerPlaceholder}
                </option>
                {ledgers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {locale === "zh-TW" ? l.nameZh : l.nameEn} ({l.defaultEntryCurrency})
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Amount + Currency */}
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
                autoFocus={!requireLedgerSelection}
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
                onChange={(e) => handleCurrencyChange(e.target.value)}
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

          {currency !== effectiveLedger.baseCurrency && (
            <div className="flex items-center justify-between gap-2 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-xs">
              <label className="flex items-center gap-2">
                <span className="text-[var(--fl-text-muted)]">
                  {t.expense.exchangeRate}
                  {ratesSource === "live" && (
                    <span className="ml-1 text-[10px] font-semibold text-[var(--fl-success)]">
                      {locale === "zh-TW" ? "即時" : "Live"}
                    </span>
                  )}
                </span>
                <input
                  type="number"
                  step="any"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="w-24 rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1 text-xs font-medium"
                />
              </label>
              <span className="font-semibold text-[var(--fl-text)]">
                ≈ {formatMoney(basePreview, effectiveLedger.baseCurrency, locale)}
              </span>
            </div>
          )}

          {/* Expense Content / Item Name */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.expense.title}
            </span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.expense.titlePlaceholder}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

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

          {/* Payment Method + Where */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.paymentMethod}
              </span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              >
                <option value={DEFAULT_PAYMENT_METHOD}>💵 {t.expense.cash}</option>
                {paymentMethods.map((m) => (
                  <option key={m.id} value={m.name}>
                    {getPaymentMethodEmoji(m.name, paymentMethods)} {m.name}
                  </option>
                ))}
                {hasCustomOrLegacyMethod && (
                  <option value={paymentMethod}>💳 {paymentMethod}</option>
                )}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.location}
              </span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={t.expense.locationPlaceholder}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              />
            </label>
          </div>

          {/* Date + Paid By */}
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

          {/* Optional Extra Note */}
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
            disabled={saving || (requireLedgerSelection && !selectedLedgerId)}
            className="w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-[0.99] disabled:opacity-50"
          >
            {saving ? "..." : t.expense.save}
          </button>
        </form>
      </div>
    </div>
  );
}
