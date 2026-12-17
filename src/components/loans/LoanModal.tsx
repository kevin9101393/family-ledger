"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Landmark, Lock, Plus, Trash2, TrendingUp, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { parseYmd } from "@/lib/installments";
import { compareLoanMethods, normalizeLoanRateChanges, summarizeLoan } from "@/lib/loans";
import { getTodayLocalYmd } from "@/lib/recurring";
import {
  DEFAULT_PAYMENT_METHOD,
  getPaymentMethodEmoji,
} from "@/lib/payment-methods";
import { FALLBACK_RATES_TO_TWD } from "@/lib/rates";
import type {
  Category,
  Loan,
  LoanFormInput,
  LoanRateChange,
  LoanRepaymentMethod,
  MemberProfile,
  PaymentMethodItem,
} from "@/types/ledger";
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];
const RC_ACTION_WIDTH = 74;
const RC_OPEN_THRESHOLD = 34;

function SwipeableRateChangeRow({
  item,
  deleteLabel,
  isOpen,
  onOpenChange,
  onRemove,
}: {
  item: LoanRateChange;
  deleteLabel: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const [offsetX, setOffsetX] = useState(isOpen ? -RC_ACTION_WIDTH : 0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!dragging) {
      setOffsetX(isOpen ? -RC_ACTION_WIDTH : 0);
    }
  }, [isOpen, dragging]);

  const handleStart = (clientX: number, clientY: number) => {
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -RC_ACTION_WIDTH : 0;
    lockRef.current = null;
    pointerActiveRef.current = true;
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!pointerActiveRef.current) return;
    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;
    if (lockRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      if (lockRef.current === "horizontal") setDragging(true);
    }
    if (lockRef.current !== "horizontal") return;
    setOffsetX(Math.min(0, Math.max(-RC_ACTION_WIDTH - 12, startOffsetRef.current + dx)));
  };

  const handleEnd = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -RC_OPEN_THRESHOLD;
      setDragging(false);
      setOffsetX(shouldOpen ? -RC_ACTION_WIDTH : 0);
      onOpenChange(shouldOpen);
    }
    lockRef.current = null;
  };

  return (
    <div className="relative overflow-hidden select-none">
      <div
        className="absolute inset-y-0 right-0 flex items-stretch"
        style={{ width: RC_ACTION_WIDTH }}
      >
        <button
          type="button"
          onClick={() => {
            onOpenChange(false);
            onRemove(item.id);
          }}
          className="flex h-full w-full items-center justify-center gap-1 bg-[var(--fl-danger)] text-[11px] font-semibold text-white active:brightness-90"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>{deleteLabel}</span>
        </button>
      </div>

      <div
        onTouchStart={(e) => handleStart(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => handleMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handleEnd}
        onTouchCancel={handleEnd}
        onMouseDown={(e) => {
          if (e.button === 0) handleStart(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => handleMove(e.clientX, e.clientY)}
        onMouseUp={handleEnd}
        onMouseLeave={handleEnd}
        onClick={() => {
          if (isOpen) onOpenChange(false);
        }}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? "none" : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
        className="relative z-10 flex items-center justify-between gap-2 bg-[var(--fl-surface)] px-3 py-2 text-xs"
      >
        <div className="min-w-0">
          <span className="font-mono text-[11px] text-[var(--fl-text-muted)]">
            {item.effectiveDate}
          </span>
          {item.note && (
            <span className="ml-2 truncate text-[11px] text-[var(--fl-text-subtle)]">
              · {item.note}
            </span>
          )}
        </div>
        <span className="shrink-0 font-bold text-[var(--fl-warning)]">
          {item.annualRate}%
        </span>
      </div>
    </div>
  );
}

interface LoanModalProps {
  open: boolean;
  hasFamily: boolean;
  baseCurrency?: CurrencyCode;
  categories: Category[];
  payers: MemberProfile[];
  paymentMethods: PaymentMethodItem[];
  currentUserId?: string;
  editingLoan?: Loan | null;
  onClose: () => void;
  onSave: (input: LoanFormInput, editingId?: string) => Promise<void> | void;
}

export function LoanModal({
  open,
  hasFamily,
  baseCurrency = "TWD",
  categories,
  payers,
  paymentMethods,
  currentUserId,
  editingLoan,
  onClose,
  onSave,
}: LoanModalProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [ratesMap, setRatesMap] = useState<Record<string, number>>(FALLBACK_RATES_TO_TWD);

  const defaultLoanCatId = useMemo(() => {
    return (
      categories.find((c) => c.slug === "loan")?.id ??
      categories.find((c) => c.slug === "bills")?.id ??
      categories[0]?.id ??
      "loan"
    );
  }, [categories]);

  const [isShared, setIsShared] = useState(hasFamily);
  const [name, setName] = useState("");
  const [principal, setPrincipal] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("TWD");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [annualRate, setAnnualRate] = useState("2.185");
  const [rateChanges, setRateChanges] = useState<LoanRateChange[]>([]);
  const [addingRate, setAddingRate] = useState(false);
  const [newEffDate, setNewEffDate] = useState(() => getTodayLocalYmd());
  const [newRateVal, setNewRateVal] = useState("");
  const [newRateNote, setNewRateNote] = useState("");
  const [openRateSwipeId, setOpenRateSwipeId] = useState<string | null>(null);
  const [termValue, setTermValue] = useState("20");
  const [termUnit, setTermUnit] = useState<"years" | "months">("years");
  const [graceValue, setGraceValue] = useState("0");
  const [graceUnit, setGraceUnit] = useState<"years" | "months">("years");
  const [repaymentMethod, setRepaymentMethod] =
    useState<LoanRepaymentMethod>("equal_payment");
  const [startDate, setStartDate] = useState(() => getTodayLocalYmd());
  const [billingDay, setBillingDay] = useState(() => String(new Date().getDate()));
  const [handlingFee, setHandlingFee] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>(DEFAULT_PAYMENT_METHOD);
  const [categoryId, setCategoryId] = useState(defaultLoanCatId);
  const [paidById, setPaidById] = useState(currentUserId ?? payers[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch(`/api/rates?base=${encodeURIComponent(baseCurrency)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ratesToBase?: Record<string, number> } | null) => {
        if (cancelled || !data?.ratesToBase) return;
        setRatesMap(data.ratesToBase);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, baseCurrency]);

  useEffect(() => {
    if (!open) return;
    if (editingLoan) {
      setIsShared(editingLoan.isShared);
      setName(editingLoan.name);
      setPrincipal(String(editingLoan.principal));
      setCurrency(editingLoan.currency);
      setExchangeRate(String(editingLoan.exchangeRate));
      setAnnualRate(String(editingLoan.annualRate));
      setRateChanges(normalizeLoanRateChanges(editingLoan.rateChanges));
      setAddingRate(false);
      setOpenRateSwipeId(null);
      if (editingLoan.termMonths % 12 === 0 && editingLoan.termMonths >= 12) {
        setTermUnit("years");
        setTermValue(String(editingLoan.termMonths / 12));
      } else {
        setTermUnit("months");
        setTermValue(String(editingLoan.termMonths));
      }
      if (editingLoan.graceMonths > 0 && editingLoan.graceMonths % 12 === 0) {
        setGraceUnit("years");
        setGraceValue(String(editingLoan.graceMonths / 12));
      } else {
        setGraceUnit("months");
        setGraceValue(String(editingLoan.graceMonths));
      }
      setRepaymentMethod(editingLoan.repaymentMethod);
      setStartDate(editingLoan.startDate);
      setBillingDay(String(editingLoan.billingDay));
      setHandlingFee(editingLoan.handlingFee > 0 ? String(editingLoan.handlingFee) : "");
      setPaymentMethod(editingLoan.paymentMethod || DEFAULT_PAYMENT_METHOD);
      setCategoryId(editingLoan.categoryId || defaultLoanCatId);
      const matchedPayer =
        payers.find((p) => p.id === editingLoan.paidById || p.displayName === editingLoan.paidBy) ??
        payers[0];
      if (matchedPayer) setPaidById(matchedPayer.id);
      setNote(editingLoan.note || "");
    } else {
      const todayStr = getTodayLocalYmd();
      const parsed = parseYmd(todayStr);
      setIsShared(hasFamily);
      setName("");
      setPrincipal("");
      setCurrency(baseCurrency);
      setExchangeRate("1");
      setAnnualRate("2.185");
      setRateChanges([]);
      setAddingRate(false);
      setOpenRateSwipeId(null);
      setTermUnit("years");
      setTermValue("20");
      setGraceUnit("years");
      setGraceValue("0");
      setRepaymentMethod("equal_payment");
      setStartDate(todayStr);
      setBillingDay(String(parsed.day));
      setHandlingFee("");
      setPaymentMethod(DEFAULT_PAYMENT_METHOD);
      setCategoryId(defaultLoanCatId);
      setPaidById(currentUserId ?? payers[0]?.id ?? "");
      setNote("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingLoan]);

  const numericPrincipal = Math.max(0, parseFloat(principal) || 0);
  const numericAnnualRate = Math.max(0, parseFloat(annualRate) || 0);
  const numericRate = currency === baseCurrency ? 1 : parseFloat(exchangeRate) || 1;
  const numericFee = Math.max(0, parseFloat(handlingFee) || 0);
  const rawTerm = Math.max(1, parseInt(termValue, 10) || 1);
  const termMonths = Math.min(600, termUnit === "years" ? rawTerm * 12 : rawTerm);
  const rawGrace = Math.max(0, parseInt(graceValue, 10) || 0);
  const graceMonths = Math.min(
    Math.max(0, termMonths - 1),
    graceUnit === "years" ? rawGrace * 12 : rawGrace
  );

  const previewSummary = useMemo(() => {
    if (numericPrincipal <= 0) return null;
    return summarizeLoan(
      {
        principal: numericPrincipal,
        currency,
        exchangeRate: numericRate,
        annualRate: numericAnnualRate,
        rateChanges,
        termMonths,
        graceMonths,
        repaymentMethod,
        startDate,
        billingDay: parseInt(billingDay, 10) || 1,
        handlingFee: numericFee,
      },
      baseCurrency
    );
  }, [
    numericPrincipal,
    currency,
    numericRate,
    numericAnnualRate,
    rateChanges,
    termMonths,
    graceMonths,
    repaymentMethod,
    startDate,
    billingDay,
    numericFee,
    baseCurrency,
  ]);

  const methodComparison = useMemo(() => {
    if (numericPrincipal <= 0 || numericAnnualRate <= 0) return null;
    return compareLoanMethods(
      {
        principal: numericPrincipal,
        currency,
        exchangeRate: numericRate,
        annualRate: numericAnnualRate,
        rateChanges,
        termMonths,
        graceMonths,
        repaymentMethod,
        startDate,
        billingDay: parseInt(billingDay, 10) || 1,
      },
      baseCurrency
    );
  }, [
    numericPrincipal,
    currency,
    numericRate,
    numericAnnualRate,
    rateChanges,
    termMonths,
    graceMonths,
    repaymentMethod,
    startDate,
    billingDay,
    baseCurrency,
  ]);

  if (!open || !mounted) return null;

  const hasCustomOrLegacyMethod =
    paymentMethod !== DEFAULT_PAYMENT_METHOD &&
    !paymentMethods.some((m) => m.name === paymentMethod);

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    const nextRate =
      nextCurrency === baseCurrency
        ? 1
        : (ratesMap[nextCurrency] ?? FALLBACK_RATES_TO_TWD[nextCurrency] ?? 1);
    setExchangeRate(String(nextRate));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || numericPrincipal <= 0) return;

    setSaving(true);
    try {
      const payer = payers.find((p) => p.id === paidById) ?? payers[0];
      await onSave(
        {
          isShared: hasFamily && isShared,
          categoryId,
          name: name.trim(),
          principal: numericPrincipal,
          currency,
          exchangeRate: numericRate,
          annualRate: numericAnnualRate,
          rateChanges,
          termMonths,
          graceMonths,
          repaymentMethod,
          startDate,
          billingDay: Math.min(31, Math.max(1, parseInt(billingDay, 10) || 1)),
          handlingFee: numericFee,
          paymentMethod: paymentMethod || DEFAULT_PAYMENT_METHOD,
          paidBy: payer?.displayName ?? "Me",
          paidById: payer?.id,
          note: note.trim(),
        },
        editingLoan?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleAddRateChange = () => {
    const parsedRate = parseFloat(newRateVal);
    if (!newEffDate || !Number.isFinite(parsedRate) || parsedRate < 0) return;
    const entry: LoanRateChange = {
      id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      effectiveDate: newEffDate,
      annualRate: Math.round(parsedRate * 10000) / 10000,
      ...(newRateNote.trim() ? { note: newRateNote.trim() } : {}),
    };
    setRateChanges((prev) => normalizeLoanRateChanges([...prev, entry]));
    setAddingRate(false);
    setNewRateVal("");
    setNewRateNote("");
  };

  const handleRemoveRateChange = (id: string) => {
    setRateChanges((prev) => prev.filter((rc) => rc.id !== id));
  };

  const principalSharePct =
    previewSummary && previewSummary.totalRepayment > 0
      ? Math.round((numericPrincipal / previewSummary.totalRepayment) * 100)
      : 100;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-[440px] overflow-y-auto rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-[var(--fl-accent)]" />
            <h2 className="text-base font-bold">
              {editingLoan ? t.loan.editLoan : t.loan.addLoan}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Loan Name */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.loan.name} <span className="text-[var(--fl-danger)]">*</span>
            </span>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.loan.namePlaceholder}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          {/* Principal + Currency */}
          <div className="grid grid-cols-3 gap-2.5">
            <label className="col-span-2 block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.loan.principal} <span className="text-[var(--fl-danger)]">*</span>
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                required
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                placeholder="10000000"
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-base font-bold outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.currency}
              </span>
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2.5 text-sm font-semibold outline-none focus:border-[var(--fl-accent)]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {currency !== baseCurrency && (
            <div className="flex items-center justify-between gap-2 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-xs">
              <label className="flex items-center gap-2">
                <span className="text-[var(--fl-text-muted)]">{t.expense.exchangeRate}</span>
                <input
                  type="number"
                  step="any"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                  className="w-24 rounded border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1 text-xs font-medium"
                />
              </label>
              <span className="text-[var(--fl-text-muted)]">{baseCurrency}</span>
            </div>
          )}

          {/* Interest Rate + Term */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.loan.annualRate}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.001"
                min="0"
                max="100"
                required
                value={annualRate}
                onChange={(e) => setAnnualRate(e.target.value)}
                placeholder="2.185"
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm font-semibold outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <div className="space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.loan.term}
              </span>
              <div className="flex gap-1">
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max={termUnit === "years" ? 50 : 600}
                  required
                  value={termValue}
                  onChange={(e) => setTermValue(e.target.value)}
                  className="w-full min-w-0 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-sm font-semibold outline-none focus:border-[var(--fl-accent)]"
                />
                <select
                  value={termUnit}
                  onChange={(e) => setTermUnit(e.target.value as "years" | "months")}
                  className="shrink-0 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] px-2 py-2 text-xs font-semibold outline-none"
                >
                  <option value="years">{t.loan.yearsUnit}</option>
                  <option value="months">{t.loan.monthsUnit}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Grace Period + Billing Day */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.loan.gracePeriod}
              </span>
              <div className="flex gap-1">
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max={graceUnit === "years" ? 15 : 180}
                  value={graceValue}
                  onChange={(e) => setGraceValue(e.target.value)}
                  className="w-full min-w-0 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-sm font-semibold outline-none focus:border-[var(--fl-accent)]"
                />
                <select
                  value={graceUnit}
                  onChange={(e) => setGraceUnit(e.target.value as "years" | "months")}
                  className="shrink-0 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] px-2 py-2 text-xs font-semibold outline-none"
                >
                  <option value="years">{t.loan.yearsUnit}</option>
                  <option value="months">{t.loan.monthsUnit}</option>
                </select>
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.loan.billingDay}
              </span>
              <select
                value={billingDay}
                onChange={(e) => setBillingDay(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-sm font-medium outline-none focus:border-[var(--fl-accent)]"
              >
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={String(d)}>
                    {locale === "zh-TW" ? `每月 ${d} 號` : `Day ${d}`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Repayment Method */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.loan.repaymentMethod}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["equal_payment", "equal_principal"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setRepaymentMethod(m)}
                  className={cn(
                    "rounded-[var(--fl-radius-sm)] border px-2.5 py-2 text-xs font-semibold transition",
                    repaymentMethod === m
                      ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                      : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                  )}
                >
                  {m === "equal_payment" ? t.loan.equalPayment : t.loan.equalPrincipal}
                </button>
              ))}
            </div>
          </div>

          {/* Dynamic Interest Rate Changes */}
          <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fl-text)]">
                <TrendingUp className="h-3.5 w-3.5 text-[var(--fl-warning)]" />
                {t.loan.rateChangesTitle}
                {rateChanges.length > 0 && (
                  <span className="rounded-full bg-[var(--fl-warning-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fl-warning)]">
                    {rateChanges.length}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAddingRate((v) => !v);
                  if (!addingRate) {
                    setNewEffDate(getTodayLocalYmd());
                    setNewRateVal(
                      String(
                        rateChanges.length > 0
                          ? rateChanges[rateChanges.length - 1].annualRate
                          : numericAnnualRate
                      )
                    );
                    setNewRateNote("");
                  }
                }}
                className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)]/40 bg-[var(--fl-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-accent)] transition active:scale-95"
              >
                <Plus className="h-3 w-3" />
                {t.loan.addRateChange}
              </button>
            </div>

            {addingRate && (
              <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/30 bg-[var(--fl-surface)] p-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {t.loan.effectiveDate}
                    </span>
                    <input
                      type="date"
                      min={startDate}
                      value={newEffDate}
                      onChange={(e) => setNewEffDate(e.target.value)}
                      className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {t.loan.newRate}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      min="0"
                      max="100"
                      value={newRateVal}
                      onChange={(e) => setNewRateVal(e.target.value)}
                      placeholder="2.435"
                      className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={newRateNote}
                  onChange={(e) => setNewRateNote(e.target.value)}
                  placeholder={t.loan.rateNotePlaceholder}
                  className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
                />
                <p className="text-[10px] leading-relaxed text-[var(--fl-text-subtle)]">
                  {t.loan.rateChangeHint}
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAddingRate(false)}
                    className="rounded border border-[var(--fl-border)] px-3 py-1 text-[11px] font-medium text-[var(--fl-text-muted)]"
                  >
                    {t.ai.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleAddRateChange}
                    className="rounded bg-[var(--fl-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)]"
                  >
                    {t.loan.saveRateChange}
                  </button>
                </div>
              </div>
            )}

            {rateChanges.length > 0 && (
              <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
                <div className="flex items-center justify-between bg-[var(--fl-surface)] px-3 py-2 text-xs">
                  <span className="text-[11px] text-[var(--fl-text-muted)]">
                    {startDate} · {t.loan.initialRate}
                  </span>
                  <span className="font-semibold text-[var(--fl-text)]">
                    {numericAnnualRate}%
                  </span>
                </div>
                {rateChanges.map((rc) => (
                  <SwipeableRateChangeRow
                    key={rc.id}
                    item={rc}
                    deleteLabel={t.expense.delete}
                    isOpen={openRateSwipeId === rc.id}
                    onOpenChange={(open) =>
                      setOpenRateSwipeId(
                        open ? rc.id : openRateSwipeId === rc.id ? null : openRateSwipeId
                      )
                    }
                    onRemove={handleRemoveRateChange}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Live Calculated Side-Info Preview */}
          {previewSummary && (
            <div className="space-y-2 rounded-[var(--fl-radius-md)] border border-[var(--fl-accent)]/30 bg-[var(--fl-accent-soft)]/50 p-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                {previewSummary.graceMonthlyPayment !== null ? (
                  <>
                    <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)] px-2.5 py-2">
                      <p className="text-[10px] text-[var(--fl-text-subtle)]">
                        {t.loan.gracePayment}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[var(--fl-warning)]">
                        {formatMoney(previewSummary.graceMonthlyPayment, currency, locale)}
                      </p>
                    </div>
                    <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)] px-2.5 py-2">
                      <p className="text-[10px] text-[var(--fl-text-subtle)]">
                        {t.loan.afterGracePayment}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[var(--fl-accent)]">
                        {repaymentMethod === "equal_payment"
                          ? formatMoney(previewSummary.firstAmortPayment, currency, locale)
                          : `${formatMoney(previewSummary.firstAmortPayment, currency, locale)} → ${formatMoney(previewSummary.lastAmortPayment, currency, locale)}`}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="col-span-2 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)] px-2.5 py-2">
                    <p className="text-[10px] text-[var(--fl-text-subtle)]">
                      {t.loan.monthlyPayment}
                    </p>
                    <p className="mt-0.5 text-base font-bold text-[var(--fl-accent)]">
                      {repaymentMethod === "equal_payment"
                        ? formatMoney(previewSummary.firstAmortPayment, currency, locale)
                        : `${formatMoney(previewSummary.firstAmortPayment, currency, locale)} → ${formatMoney(previewSummary.lastAmortPayment, currency, locale)}`}
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)] px-2.5 py-1.5">
                  <p className="text-[10px] text-[var(--fl-text-subtle)]">
                    {t.loan.totalInterest}
                  </p>
                  <p className="font-bold text-[var(--fl-text)]">
                    {formatMoney(previewSummary.totalInterest, currency, locale)}
                  </p>
                </div>
                <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)] px-2.5 py-1.5">
                  <p className="text-[10px] text-[var(--fl-text-subtle)]">
                    {t.loan.totalRepayment}
                  </p>
                  <p className="font-bold text-[var(--fl-text)]">
                    {formatMoney(previewSummary.totalRepayment, currency, locale)}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[10px] text-[var(--fl-text-muted)]">
                  <span>
                    {locale === "zh-TW"
                      ? `本金 ${principalSharePct}% · 利息 ${100 - principalSharePct}%`
                      : `Principal ${principalSharePct}% · Interest ${100 - principalSharePct}%`}
                  </span>
                  <span>
                    {t.loan.payoffDate}: {previewSummary.payoffDate.slice(0, 7)}
                  </span>
                </div>
                <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-[var(--fl-surface)]">
                  <div
                    className="h-full bg-[var(--fl-accent)]"
                    style={{ width: `${principalSharePct}%` }}
                  />
                  <div
                    className="h-full bg-[var(--fl-warning)]"
                    style={{ width: `${100 - principalSharePct}%` }}
                  />
                </div>
              </div>

              {methodComparison && methodComparison.savings > 10 && (
                <p className="text-[11px] font-medium text-[var(--fl-success)]">
                  {repaymentMethod === "equal_payment"
                    ? locale === "zh-TW"
                      ? `💡 改用本金平均攤還約可省下 ${formatMoney(methodComparison.savings, currency, locale)} 利息`
                      : `💡 Equal Principal saves ~${formatMoney(methodComparison.savings, currency, locale)} in interest`
                    : locale === "zh-TW"
                      ? `✓ 比本息平均攤還省下約 ${formatMoney(methodComparison.savings, currency, locale)} 利息`
                      : `✓ Saves ~${formatMoney(methodComparison.savings, currency, locale)} vs. Equal Payment`}
                </p>
              )}
            </div>
          )}

          {/* Start Date + Handling Fee */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.loan.startDate}
              </span>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.loan.handlingFee}
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={handlingFee}
                onChange={(e) => setHandlingFee(e.target.value)}
                placeholder="0"
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              />
            </label>
          </div>

          {/* Payment Account + Paid By */}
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
                  <option value={paymentMethod}>🏦 {paymentMethod}</option>
                )}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.paidBy}
              </span>
              <select
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              >
                {payers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Category + Note */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.category}
              </span>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-accent)]"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.emoji} {locale === "zh-TW" ? cat.nameZh : cat.nameEn}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.expense.note}
              </span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t.expense.notePlaceholder}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-xs outline-none focus:border-[var(--fl-accent)]"
              />
            </label>
          </div>

          {/* Family Sync Toggle */}
          <div className="flex items-center justify-between gap-3 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 px-3 py-2.5">
            <div className="flex items-center gap-2">
              {isShared && hasFamily ? (
                <Users className="h-4 w-4 text-[var(--fl-success)]" />
              ) : (
                <Lock className="h-4 w-4 text-[var(--fl-text-muted)]" />
              )}
              <div>
                <p className="text-xs font-semibold text-[var(--fl-text)]">
                  {t.ledger.syncToggle}
                </p>
                {!hasFamily && (
                  <p className="text-[10px] text-[var(--fl-text-subtle)]">
                    {t.ledger.needFamilyFirst}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={hasFamily && isShared}
              disabled={!hasFamily}
              onClick={() => setIsShared((prev) => !prev)}
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-40",
                hasFamily && isShared ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                  hasFamily && isShared ? "translate-x-4" : "translate-x-0.5"
                )}
              />
            </button>
          </div>

          <button
            type="submit"
            disabled={saving || !name.trim() || numericPrincipal <= 0}
            className="w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-[0.99] disabled:opacity-50"
          >
            {saving ? "..." : t.loan.save}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
