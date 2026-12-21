"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Landmark, Lock, Pencil, Plus, Trash2, TrendingUp, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { parseYmd } from "@/lib/installments";
import { compareLoanMethods, normalizeLoanRateChanges, summarizeLoan } from "@/lib/loans";
import { getTodayLocalYmd } from "@/lib/recurring";
import {
  getBackdropMotionClass,
  getSheetMotionClass,
  useAnimatedPresence,
} from "@/lib/use-animated-presence";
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
import { AnimatedBar } from "@/components/ui/animated-bar";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];
const RC_SINGLE_ACTION_WIDTH = 72;
const RC_DUAL_ACTION_WIDTH = 136;

function SwipeableRateRow({
  date,
  rate,
  subtitle,
  isInitial = false,
  isEditing = false,
  editLabel,
  deleteLabel,
  isOpen,
  onOpenChange,
  onEdit,
  onRemove,
}: {
  date: string;
  rate: number;
  subtitle?: string;
  isInitial?: boolean;
  isEditing?: boolean;
  editLabel: string;
  deleteLabel: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onRemove?: () => void;
}) {
  const actionWidth = onRemove ? RC_DUAL_ACTION_WIDTH : RC_SINGLE_ACTION_WIDTH;
  const openThreshold = onRemove ? 42 : 30;

  const [offsetX, setOffsetX] = useState(isOpen ? -actionWidth : 0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!dragging) {
      setOffsetX(isOpen ? -actionWidth : 0);
    }
  }, [isOpen, dragging, actionWidth]);

  const handleStart = (clientX: number, clientY: number) => {
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -actionWidth : 0;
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
    setOffsetX(Math.min(0, Math.max(-actionWidth - 12, startOffsetRef.current + dx)));
  };

  const handleEnd = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -openThreshold;
      setDragging(false);
      setOffsetX(shouldOpen ? -actionWidth : 0);
      onOpenChange(shouldOpen);
    }
    lockRef.current = null;
  };

  const showActions = dragging || offsetX < -1;

  return (
    <div className="relative overflow-hidden select-none">
      <div
        aria-hidden={!showActions}
        className={cn(
          "absolute inset-y-0 right-0 flex items-stretch transition-opacity duration-150",
          showActions ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        style={{ width: actionWidth }}
      >
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onEdit();
          }}
          className="flex h-full flex-1 items-center justify-center gap-1 bg-amber-500 text-[11px] font-semibold text-white active:brightness-90"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>{editLabel}</span>
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={() => {
              setOffsetX(0);
              onOpenChange(false);
              onRemove();
            }}
            className="flex h-full flex-1 items-center justify-center gap-1 bg-[var(--fl-danger)] text-[11px] font-semibold text-white active:brightness-90"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{deleteLabel}</span>
          </button>
        )}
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
        className={cn(
          "relative z-10 flex items-center justify-between gap-2 bg-[var(--fl-surface)] px-3 py-2.5 text-xs",
          isEditing && "shadow-[inset_3px_0_0_0_var(--fl-accent)]"
        )}
      >
        <div className="flex min-w-0 items-center">
          <span className="shrink-0 font-mono text-[11px] text-[var(--fl-text-muted)]">
            {date}
          </span>
          {subtitle && (
            <span className="ml-2 truncate text-[11px] text-[var(--fl-text-subtle)]">
              · {subtitle}
            </span>
          )}
        </div>
        <span
          className={cn(
            "shrink-0 font-bold",
            isInitial ? "text-[var(--fl-text)]" : "text-[var(--fl-warning)]"
          )}
        >
          {rate}%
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
  const [annualRate, setAnnualRate] = useState("");
  const [hasInitialRateSaved, setHasInitialRateSaved] = useState(Boolean(editingLoan));
  const [rateChanges, setRateChanges] = useState<LoanRateChange[]>([]);
  const [editingRateTarget, setEditingRateTarget] = useState<null | "new" | "initial" | string>(
    null
  );
  const [draftEffDate, setDraftEffDate] = useState(() => getTodayLocalYmd());
  const [draftRateVal, setDraftRateVal] = useState("");
  const [draftRateNote, setDraftRateNote] = useState("");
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
      setHasInitialRateSaved(true);
      setRateChanges(normalizeLoanRateChanges(editingLoan.rateChanges));
      setEditingRateTarget(null);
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
      setAnnualRate("");
      setHasInitialRateSaved(false);
      setRateChanges([]);
      setEditingRateTarget(null);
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

  const { rendered, visible } = useAnimatedPresence(open, 210);

  if (!rendered || !mounted) return null;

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

  const isInitialRateValid =
    annualRate.trim() !== "" &&
    Number.isFinite(parseFloat(annualRate)) &&
    parseFloat(annualRate) >= 0;

  const handleSaveFirstRate = () => {
    const parsed = parseFloat(annualRate);
    if (annualRate.trim() === "" || !Number.isFinite(parsed) || parsed < 0) return;
    setAnnualRate(String(Math.round(parsed * 10000) / 10000));
    setHasInitialRateSaved(true);
  };

  const openAddRateForm = () => {
    if (!hasInitialRateSaved) return;
    if (editingRateTarget === "new") {
      setEditingRateTarget(null);
      return;
    }
    const todayStr = getTodayLocalYmd();
    setDraftEffDate(todayStr >= startDate ? todayStr : startDate);
    setDraftRateVal(
      String(
        rateChanges.length > 0
          ? rateChanges[rateChanges.length - 1].annualRate
          : numericAnnualRate
      )
    );
    setDraftRateNote("");
    setEditingRateTarget("new");
  };

  const openEditInitialRateForm = () => {
    setDraftEffDate(startDate);
    setDraftRateVal(String(numericAnnualRate));
    setDraftRateNote("");
    setEditingRateTarget("initial");
  };

  const openEditRateChangeForm = (rc: LoanRateChange) => {
    setDraftEffDate(rc.effectiveDate);
    setDraftRateVal(String(rc.annualRate));
    setDraftRateNote(rc.note ?? "");
    setEditingRateTarget(rc.id);
  };

  const handleSaveRateDraft = () => {
    const parsedRate = parseFloat(draftRateVal);
    if (!draftEffDate || !Number.isFinite(parsedRate) || parsedRate < 0) return;
    const roundedRate = Math.round(parsedRate * 10000) / 10000;

    if (editingRateTarget === "initial") {
      setAnnualRate(String(roundedRate));
      setStartDate(draftEffDate);
    } else if (editingRateTarget === "new") {
      const entry: LoanRateChange = {
        id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        effectiveDate: draftEffDate,
        annualRate: roundedRate,
        ...(draftRateNote.trim() ? { note: draftRateNote.trim() } : {}),
      };
      setRateChanges((prev) => normalizeLoanRateChanges([...prev, entry]));
    } else if (editingRateTarget) {
      setRateChanges((prev) =>
        normalizeLoanRateChanges(
          prev.map((rc) =>
            rc.id === editingRateTarget
              ? {
                  ...rc,
                  effectiveDate: draftEffDate,
                  annualRate: roundedRate,
                  note: draftRateNote.trim() || undefined,
                }
              : rc
          )
        )
      );
    }

    setEditingRateTarget(null);
    setDraftRateVal("");
    setDraftRateNote("");
  };

  const handleRemoveRateChange = (id: string) => {
    setRateChanges((prev) => prev.filter((rc) => rc.id !== id));
    if (editingRateTarget === id) {
      setEditingRateTarget(null);
    }
  };

  const principalSharePct =
    previewSummary && previewSummary.totalRepayment > 0
      ? Math.round((numericPrincipal / previewSummary.totalRepayment) * 100)
      : 100;

  return createPortal(
    <div
      onClick={onClose}
      className={cn(
        "fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:items-center",
        getBackdropMotionClass(visible)
      )}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "max-h-[92dvh] w-full max-w-[440px] overflow-y-auto rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]",
          getSheetMotionClass(visible)
        )}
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

          {/* Unified Interest Rate & Rate Changes */}
          <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fl-text)]">
                <TrendingUp className="h-3.5 w-3.5 text-[var(--fl-warning)]" />
                {t.loan.annualRate}
                {rateChanges.length > 0 && (
                  <span className="rounded-full bg-[var(--fl-warning-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fl-warning)]">
                    +{rateChanges.length}
                  </span>
                )}
              </span>
              <button
                type="button"
                disabled={!hasInitialRateSaved}
                onClick={openAddRateForm}
                className={cn(
                  "inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] border px-2.5 py-1 text-[11px] font-semibold transition",
                  hasInitialRateSaved
                    ? "border-[var(--fl-accent)] bg-[var(--fl-accent)] text-[var(--fl-accent-fg)] shadow-xs active:scale-95"
                    : "cursor-not-allowed border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-subtle)] opacity-45"
                )}
              >
                <Plus className="h-3 w-3" />
                {t.loan.addRateChange}
              </button>
            </div>

            {!hasInitialRateSaved ? (
              <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/30 bg-[var(--fl-surface)] p-2.5">
                <p className="text-[11px] font-semibold text-[var(--fl-accent)]">
                  {t.loan.initialRate}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {t.loan.startDate}
                    </span>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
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
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSaveFirstRate();
                        }
                      }}
                      placeholder="2.185"
                      className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    disabled={!isInitialRateValid || !startDate}
                    onClick={handleSaveFirstRate}
                    className="rounded bg-[var(--fl-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)] transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t.loan.saveRateEdit}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
                  <SwipeableRateRow
                    date={startDate}
                    rate={numericAnnualRate}
                    subtitle={t.loan.initialRate}
                    isInitial
                    isEditing={editingRateTarget === "initial"}
                    editLabel={t.loan.editRateBtn}
                    deleteLabel={t.expense.delete}
                    isOpen={openRateSwipeId === "__initial__"}
                    onOpenChange={(open) =>
                      setOpenRateSwipeId(
                        open
                          ? "__initial__"
                          : openRateSwipeId === "__initial__"
                            ? null
                            : openRateSwipeId
                      )
                    }
                    onEdit={openEditInitialRateForm}
                  />
                  {rateChanges.map((rc) => (
                    <SwipeableRateRow
                      key={rc.id}
                      date={rc.effectiveDate}
                      rate={rc.annualRate}
                      subtitle={rc.note}
                      isEditing={editingRateTarget === rc.id}
                      editLabel={t.loan.editRateBtn}
                      deleteLabel={t.expense.delete}
                      isOpen={openRateSwipeId === rc.id}
                      onOpenChange={(open) =>
                        setOpenRateSwipeId(
                          open ? rc.id : openRateSwipeId === rc.id ? null : openRateSwipeId
                        )
                      }
                      onEdit={() => openEditRateChangeForm(rc)}
                      onRemove={() => handleRemoveRateChange(rc.id)}
                    />
                  ))}
                </div>

                {editingRateTarget !== null ? (
                  <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/30 bg-[var(--fl-surface)] p-2.5">
                    <p className="text-[11px] font-semibold text-[var(--fl-accent)]">
                      {editingRateTarget === "initial"
                        ? t.loan.editInitialRate
                        : editingRateTarget === "new"
                          ? t.loan.addRateChange
                          : t.loan.editRateChange}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                          {editingRateTarget === "initial" ? t.loan.startDate : t.loan.effectiveDate}
                        </span>
                        <input
                          type="date"
                          min={editingRateTarget === "initial" ? undefined : startDate}
                          value={draftEffDate}
                          onChange={(e) => setDraftEffDate(e.target.value)}
                          className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                          {editingRateTarget === "initial" ? t.loan.annualRate : t.loan.newRate}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          min="0"
                          max="100"
                          value={draftRateVal}
                          onChange={(e) => setDraftRateVal(e.target.value)}
                          placeholder="2.435"
                          className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                        />
                      </label>
                    </div>
                    {editingRateTarget !== "initial" && (
                      <>
                        <input
                          type="text"
                          value={draftRateNote}
                          onChange={(e) => setDraftRateNote(e.target.value)}
                          placeholder={t.loan.rateNotePlaceholder}
                          className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
                        />
                        <p className="text-[10px] leading-relaxed text-[var(--fl-text-subtle)]">
                          {t.loan.rateChangeHint}
                        </p>
                      </>
                    )}
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingRateTarget(null)}
                        className="rounded border border-[var(--fl-border)] px-3 py-1 text-[11px] font-medium text-[var(--fl-text-muted)]"
                      >
                        {t.ai.cancel}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveRateDraft}
                        className="rounded bg-[var(--fl-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)]"
                      >
                        {editingRateTarget === "new"
                          ? t.loan.saveRateChange
                          : t.loan.saveRateEdit}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[10px] text-[var(--fl-text-subtle)]">
                    {t.loan.rateSwipeHint}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Term + Grace Period */}
          <div className="grid grid-cols-2 gap-2.5">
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
          </div>

          {/* Billing Day + Handling Fee */}
          <div className="grid grid-cols-2 gap-2.5">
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
                  <AnimatedBar
                    percent={principalSharePct}
                    delayMs={120}
                    className="bg-[var(--fl-accent)]"
                  />
                  <AnimatedBar
                    percent={100 - principalSharePct}
                    delayMs={200}
                    className="bg-[var(--fl-warning)]"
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
            disabled={saving || !name.trim() || numericPrincipal <= 0 || !isInitialRateValid}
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
