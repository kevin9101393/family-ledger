"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, CalendarClock, Pencil, Plus, Repeat, Trash2, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import {
  getBackdropMotionClass,
  getSheetMotionClass,
  useAnimatedPresence,
} from "@/lib/use-animated-presence";
import { convertToBase, formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  generateInstallmentSchedule,
  normalizeInstallmentPlan,
  parseYmd,
} from "@/lib/installments";
import {
  formatRecurringRule,
  formatReminderRuleLabel,
  getNextBillingDateFromToday,
  getReminderTriggerDateTime,
  getTodayLocalYmd,
  normalizeRecurringPlan,
  normalizeRecurringReminders,
  normalizeReminderTime,
} from "@/lib/recurring";
import {
  DEFAULT_PAYMENT_METHOD,
  getPaymentMethodEmoji,
} from "@/lib/payment-methods";
import { FALLBACK_RATES_TO_TWD } from "@/lib/rates";
import type {
  Category,
  Expense,
  Income,
  IncomeFormInput,
  IncomeTemplate,
  IncomeTemplateInput,
  InstallmentFrequency,
  InstallmentPlan,
  Ledger,
  MemberProfile,
  PaymentMethodItem,
  ProposedExpense,
  RecurringFrequency,
  RecurringPlan,
  RecurringReminderRule,
} from "@/types/ledger";
import { IncomeForm } from "@/components/incomes/IncomeForm";
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];
const INSTALLMENT_PRESETS = [3, 6, 12, 24];
const REM_ACTION_WIDTH = 136;
const REM_OPEN_THRESHOLD = 42;

function SwipeableReminderRow({
  rule,
  label,
  nextFireText,
  isEditing,
  editLabel,
  deleteLabel,
  isOpen,
  onOpenChange,
  onEdit,
  onRemove,
}: {
  rule: RecurringReminderRule;
  label: string;
  nextFireText: string | null;
  isEditing: boolean;
  editLabel: string;
  deleteLabel: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [offsetX, setOffsetX] = useState(isOpen ? -REM_ACTION_WIDTH : 0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!dragging) {
      setOffsetX(isOpen ? -REM_ACTION_WIDTH : 0);
    }
  }, [isOpen, dragging]);

  const handleStart = (clientX: number, clientY: number) => {
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -REM_ACTION_WIDTH : 0;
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
    setOffsetX(Math.min(0, Math.max(-REM_ACTION_WIDTH - 12, startOffsetRef.current + dx)));
  };

  const handleEnd = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -REM_OPEN_THRESHOLD;
      setDragging(false);
      setOffsetX(shouldOpen ? -REM_ACTION_WIDTH : 0);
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
        style={{ width: REM_ACTION_WIDTH }}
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
          "relative z-10 flex items-center justify-between gap-2 bg-[var(--fl-surface)] px-3 py-2 text-xs",
          isEditing && "shadow-[inset_3px_0_0_0_var(--fl-accent)]"
        )}
      >
        <span className="truncate font-semibold text-[var(--fl-text)]" data-rule-id={rule.id}>
          {label}
        </span>
        {nextFireText && (
          <span className="shrink-0 font-mono text-[10px] text-[var(--fl-warning)]">
            {nextFireText}
          </span>
        )}
      </div>
    </div>
  );
}

interface AddExpenseModalProps {
  open: boolean;
  initialMode?: "expense" | "income";
  activeLedger: Ledger;
  ledgers: Ledger[];
  requireLedgerSelection?: boolean;
  hasFamily?: boolean;
  categories: Category[];
  payers: MemberProfile[];
  paymentMethods: PaymentMethodItem[];
  currentUserId?: string;
  editingExpense?: Expense | null;
  editingIncome?: Income | null;
  incomeTemplates?: IncomeTemplate[];
  selectedCategoryOverride?: string | null;
  onQuickAddCategory?: () => void;
  onClose: () => void;
  onSave: (expense: ProposedExpense, editingId?: string) => Promise<void> | void;
  onSaveIncome?: (income: IncomeFormInput, editingId?: string) => Promise<void> | void;
  onSaveIncomeTemplate?: (input: IncomeTemplateInput) => Promise<void> | void;
  onDeleteIncomeTemplate?: (templateId: string) => Promise<void> | void;
}

export function AddExpenseModal({
  open,
  initialMode = "expense",
  activeLedger,
  ledgers,
  requireLedgerSelection = false,
  hasFamily = false,
  categories,
  payers,
  paymentMethods,
  currentUserId,
  editingExpense,
  editingIncome,
  incomeTemplates = [],
  selectedCategoryOverride,
  onQuickAddCategory,
  onClose,
  onSave,
  onSaveIncome,
  onSaveIncomeTemplate,
  onDeleteIncomeTemplate,
}: AddExpenseModalProps) {
  const { locale, t } = useI18n();
  const [entryMode, setEntryMode] = useState<"expense" | "income">(initialMode);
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
  const [isInstallment, setIsInstallment] = useState(false);
  const [instCount, setInstCount] = useState("6");
  const [instFrequency, setInstFrequency] = useState<InstallmentFrequency>("monthly");
  const [instBillingDay, setInstBillingDay] = useState(() => String(new Date().getDate()));
  const [instBillingMonth, setInstBillingMonth] = useState(() =>
    String(new Date().getMonth() + 1)
  );
  const [instStartOffset, setInstStartOffset] = useState<0 | 1>(0);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recFrequency, setRecFrequency] = useState<RecurringFrequency>("monthly");
  const [recInterval, setRecInterval] = useState("1");
  const [recBillingDay, setRecBillingDay] = useState(() => String(new Date().getDate()));
  const [recBillingMonth, setRecBillingMonth] = useState(() =>
    String(new Date().getMonth() + 1)
  );
  const [recEndDate, setRecEndDate] = useState("");
  const [recReminders, setRecReminders] = useState<RecurringReminderRule[]>([]);
  const [editingReminderTarget, setEditingReminderTarget] = useState<null | "new" | string>(null);
  const [draftRemDays, setDraftRemDays] = useState("3");
  const [draftRemTime, setDraftRemTime] = useState("09:00");
  const [openRemSwipeId, setOpenRemSwipeId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingIncome) {
      setEntryMode("income");
    } else if (editingExpense) {
      setEntryMode("expense");
    } else {
      setEntryMode(initialMode);
    }
  }, [open, editingExpense, editingIncome, initialMode]);

  useEffect(() => {
    if (open && selectedCategoryOverride) {
      setCategoryId(selectedCategoryOverride);
    }
  }, [open, selectedCategoryOverride]);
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

      const parsedDate = parseYmd(editingExpense.expenseDate);
      if (editingExpense.installment) {
        setIsInstallment(true);
        setInstCount(String(editingExpense.installment.count));
        setInstFrequency(editingExpense.installment.frequency);
        setInstBillingDay(String(editingExpense.installment.billingDay));
        setInstBillingMonth(
          String(editingExpense.installment.billingMonth ?? parsedDate.month)
        );
        setInstStartOffset(editingExpense.installment.startOffset === 1 ? 1 : 0);
      } else {
        setIsInstallment(false);
        setInstCount("6");
        setInstFrequency("monthly");
        setInstBillingDay(String(parsedDate.day));
        setInstBillingMonth(String(parsedDate.month));
        setInstStartOffset(0);
      }

      if (editingExpense.recurring && !editingExpense.installment) {
        setIsRecurring(true);
        setRecFrequency(editingExpense.recurring.frequency);
        setRecInterval(String(editingExpense.recurring.interval ?? 1));
        setRecBillingDay(String(editingExpense.recurring.billingDay));
        setRecBillingMonth(
          String(editingExpense.recurring.billingMonth ?? parsedDate.month)
        );
        setRecEndDate(editingExpense.recurring.endDate || "");
        setRecReminders(
          normalizeRecurringReminders(
            editingExpense.recurring.reminders,
            editingExpense.recurring.reminderDaysBefore
          )
        );
        setEditingReminderTarget(null);
        setOpenRemSwipeId(null);
      } else {
        setIsRecurring(false);
        setRecFrequency("monthly");
        setRecInterval("1");
        setRecBillingDay(String(parsedDate.day));
        setRecBillingMonth(String(parsedDate.month));
        setRecEndDate("");
        setRecReminders([]);
        setEditingReminderTarget(null);
        setOpenRemSwipeId(null);
      }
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
      const todayStr = getTodayLocalYmd();
      const parsedToday = parseYmd(todayStr);
      setDate(todayStr);
      setTitle("");
      setLocation("");
      setPaymentMethod(DEFAULT_PAYMENT_METHOD);
      setNote("");
      setIsInstallment(false);
      setInstCount("6");
      setInstFrequency("monthly");
      setInstBillingDay(String(parsedToday.day));
      setInstBillingMonth(String(parsedToday.month));
      setInstStartOffset(0);
      setIsRecurring(false);
      setRecFrequency("monthly");
      setRecInterval("1");
      setRecBillingDay(String(parsedToday.day));
      setRecBillingMonth(String(parsedToday.month));
      setRecEndDate("");
      setRecReminders([]);
      setEditingReminderTarget(null);
      setOpenRemSwipeId(null);
      if (currentUserId) {
        setPaidById(currentUserId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingExpense, activeLedger.id, requireLedgerSelection]);

  const numericAmount = parseFloat(amount) || 0;
  const numericRate = parseFloat(rate) || 1;
  const effectiveRate = currency === effectiveLedger.baseCurrency ? 1 : numericRate;
  const basePreview = convertToBase(numericAmount, effectiveRate);

  const installmentPreviewPlan: InstallmentPlan | null = useMemo(() => {
    if (!isInstallment) return null;
    return normalizeInstallmentPlan(
      {
        count: parseInt(instCount, 10) || 2,
        frequency: instFrequency,
        billingDay: parseInt(instBillingDay, 10) || parseYmd(date).day,
        billingMonth:
          instFrequency === "yearly"
            ? parseInt(instBillingMonth, 10) || parseYmd(date).month
            : undefined,
        startOffset: instStartOffset,
      },
      date
    );
  }, [isInstallment, instCount, instFrequency, instBillingDay, instBillingMonth, instStartOffset, date]);

  const installmentPreviewSchedule = useMemo(() => {
    if (!installmentPreviewPlan || numericAmount <= 0) return [];
    return generateInstallmentSchedule(
      {
        amount: numericAmount,
        baseAmount: basePreview,
        currency,
        expenseDate: date,
        installment: installmentPreviewPlan,
      },
      effectiveLedger.baseCurrency
    );
  }, [installmentPreviewPlan, numericAmount, basePreview, currency, date, effectiveLedger.baseCurrency]);

  const recurringPreviewPlan: RecurringPlan | null = useMemo(() => {
    if (!isRecurring || isInstallment) return null;
    const prevRec = editingExpense?.recurring;
    const nextInterval = Math.max(1, parseInt(recInterval, 10) || 1);
    const nextBillingDay = parseInt(recBillingDay, 10) || parseYmd(date).day;
    const nextBillingMonth =
      recFrequency === "yearly"
        ? parseInt(recBillingMonth, 10) || parseYmd(date).month
        : undefined;
    const scheduleUnchanged =
      Boolean(prevRec) &&
      prevRec?.frequency === recFrequency &&
      (prevRec?.interval ?? 1) === nextInterval &&
      prevRec?.billingDay === nextBillingDay &&
      prevRec?.billingMonth === nextBillingMonth;

    return normalizeRecurringPlan(
      {
        frequency: recFrequency,
        interval: nextInterval,
        billingDay: nextBillingDay,
        billingMonth: nextBillingMonth,
        endDate: recEndDate.trim() || null,
        reminders: recReminders,
        notifiedReminderKeys: scheduleUnchanged
          ? prevRec?.notifiedReminderKeys ?? []
          : [],
        dismissedForDate: scheduleUnchanged ? prevRec?.dismissedForDate ?? null : null,
        lastNotifiedForDate: scheduleUnchanged ? prevRec?.lastNotifiedForDate ?? null : null,
      },
      date
    );
  }, [
    isRecurring,
    isInstallment,
    recFrequency,
    recInterval,
    recBillingDay,
    recBillingMonth,
    recEndDate,
    recReminders,
    date,
    editingExpense,
  ]);

  const [mounted, setMounted] = useState(false);
  const { rendered, visible } = useAnimatedPresence(open, 210);

  useEffect(() => {
    setMounted(true);
  }, []);

  const recurringNextBillingDate = useMemo(() => {
    if (!recurringPreviewPlan) return null;
    return getNextBillingDateFromToday({
      expenseDate: date,
      recurring: recurringPreviewPlan,
    });
  }, [recurringPreviewPlan, date]);

  if (!rendered || !mounted) return null;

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
          installment: installmentPreviewPlan,
          recurring: recurringPreviewPlan,
        },
        editingExpense?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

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
        <div className="mb-3.5 flex items-center justify-between">
          <h2 className="text-base font-bold">
            {editingIncome
              ? t.income.editIncome
              : editingExpense
                ? locale === "zh-TW"
                  ? "編輯消費"
                  : "Edit Expense"
                : entryMode === "income"
                  ? t.income.addIncome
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

        {/* Expense / Income Segmented Switch (shown when adding a new record) */}
        {!editingExpense && !editingIncome && Boolean(onSaveIncome) && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-[var(--fl-radius-md)] bg-[var(--fl-surface-subtle)] p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setEntryMode("expense")}
              className={cn(
                "rounded-[var(--fl-radius-sm)] py-2 transition",
                entryMode === "expense"
                  ? "bg-[var(--fl-accent)] text-[var(--fl-accent-fg)] shadow-xs"
                  : "text-[var(--fl-text-muted)] hover:text-[var(--fl-text)]"
              )}
            >
              {t.income.modeExpense}
            </button>
            <button
              type="button"
              onClick={() => setEntryMode("income")}
              className={cn(
                "rounded-[var(--fl-radius-sm)] py-2 transition",
                entryMode === "income"
                  ? "bg-[var(--fl-success)] text-white shadow-xs"
                  : "text-[var(--fl-text-muted)] hover:text-[var(--fl-text)]"
              )}
            >
              {t.income.modeIncome}
            </button>
          </div>
        )}

        {entryMode === "income" && onSaveIncome ? (
          <IncomeForm
            open={open}
            ledgers={ledgers}
            activeLedger={effectiveLedger}
            requireLedgerSelection={requireLedgerSelection}
            baseCurrency={effectiveLedger.baseCurrency}
            payers={payers}
            currentUserId={currentUserId}
            editingIncome={editingIncome}
            templates={incomeTemplates}
            ratesMap={ratesMap}
            ratesSource={ratesSource}
            onSave={onSaveIncome}
            onSaveTemplate={onSaveIncomeTemplate ?? (() => {})}
            onDeleteTemplate={onDeleteIncomeTemplate ?? (() => {})}
            onClose={onClose}
          />
        ) : (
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

          {/* Expense Content / Item Name */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.expense.title}
            </span>
            <input
              type="text"
              required
              autoFocus={!requireLedgerSelection}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.expense.titlePlaceholder}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          {/* Amount + Currency */}
          <div className="grid grid-cols-3 gap-2.5">
            <label className="col-span-2 block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {isRecurring ? t.expense.recurringAmount : t.expense.amount}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                required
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

          {/* Category Grid */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.expense.category}
            </span>
            <div className="grid max-h-52 grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">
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
                  <span className="max-w-full truncate px-1">
                    {locale === "zh-TW" ? cat.nameZh : cat.nameEn}
                  </span>
                </button>
              ))}
              {onQuickAddCategory && (
                <button
                  type="button"
                  onClick={onQuickAddCategory}
                  className="flex flex-col items-center justify-center gap-1 rounded-[var(--fl-radius-sm)] border border-dashed border-[var(--fl-accent)]/50 bg-[var(--fl-accent-soft)]/40 py-2 text-[11px] font-semibold text-[var(--fl-accent)] transition active:scale-95"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t.settings.categoryAddTile}</span>
                </button>
              )}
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

          {/* Installment Plan Toggle & Configuration */}
          <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[var(--fl-accent)]" />
                <span className="text-xs font-semibold text-[var(--fl-text)]">
                  {t.expense.installment}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isInstallment}
                onClick={() => {
                  const next = !isInstallment;
                  setIsInstallment(next);
                  if (next) {
                    setIsRecurring(false);
                    const parsed = parseYmd(date);
                    setInstBillingDay(String(parsed.day));
                    setInstBillingMonth(String(parsed.month));
                  }
                }}
                className={cn(
                  "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                  isInstallment ? "bg-[var(--fl-accent)]" : "bg-[var(--fl-border)]"
                )}
              >
                <span
                  className={cn(
                    "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                    isInstallment ? "translate-x-4" : "translate-x-0.5"
                  )}
                />
              </button>
            </div>

            {isInstallment && (
              <div className="mt-3 space-y-2.5 border-t border-[var(--fl-border)] pt-2.5">
                {/* Period Count Presets + Custom Input */}
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                    {t.expense.installmentCount}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {INSTALLMENT_PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setInstCount(String(n))}
                        className={cn(
                          "rounded-[var(--fl-radius-sm)] border px-2.5 py-1.5 text-xs font-semibold transition",
                          instCount === String(n)
                            ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                            : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-muted)]"
                        )}
                      >
                        {n}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={2}
                      max={120}
                      inputMode="numeric"
                      value={instCount}
                      onChange={(e) => setInstCount(e.target.value)}
                      aria-label={t.expense.installmentCount}
                      className="w-16 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-center text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                    />
                  </div>
                </div>

                {/* Frequency + Billing Date */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                      {t.expense.installmentFrequency}
                    </span>
                    <div className="grid grid-cols-2 gap-1">
                      {(["monthly", "yearly"] as const).map((freq) => (
                        <button
                          key={freq}
                          type="button"
                          onClick={() => setInstFrequency(freq)}
                          className={cn(
                            "rounded-[var(--fl-radius-sm)] border py-1.5 text-xs font-medium transition",
                            instFrequency === freq
                              ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                              : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-muted)]"
                          )}
                        >
                          {freq === "monthly"
                            ? t.expense.installmentMonthly
                            : t.expense.installmentYearly}
                        </button>
                      ))}
                    </div>
                  </div>

                  {instFrequency === "monthly" ? (
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                        {t.expense.installmentBillingDay}
                      </span>
                      <select
                        value={instBillingDay}
                        onChange={(e) => setInstBillingDay(e.target.value)}
                        className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-xs font-medium outline-none focus:border-[var(--fl-accent)]"
                      >
                        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                          <option key={d} value={String(d)}>
                            {locale === "zh-TW" ? `每月 ${d} 號` : `Day ${d}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <div className="grid grid-cols-2 gap-1">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                          {t.expense.installmentBillingMonth}
                        </span>
                        <select
                          value={instBillingMonth}
                          onChange={(e) => setInstBillingMonth(e.target.value)}
                          className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1.5 text-xs font-medium outline-none focus:border-[var(--fl-accent)]"
                        >
                          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                            <option key={m} value={String(m)}>
                              {locale === "zh-TW" ? `${m} 月` : `M${m}`}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                          {t.expense.installmentBillingDay}
                        </span>
                        <select
                          value={instBillingDay}
                          onChange={(e) => setInstBillingDay(e.target.value)}
                          className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-1.5 text-xs font-medium outline-none focus:border-[var(--fl-accent)]"
                        >
                          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                            <option key={d} value={String(d)}>
                              {locale === "zh-TW" ? `${d} 號` : `D${d}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                {/* First Cycle Start */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                    {t.expense.installmentStart}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {([0, 1] as const).map((offset) => (
                      <button
                        key={offset}
                        type="button"
                        onClick={() => setInstStartOffset(offset)}
                        className={cn(
                          "rounded-[var(--fl-radius-sm)] border px-2.5 py-1 text-[11px] font-medium transition",
                          instStartOffset === offset
                            ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                            : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-muted)]"
                        )}
                      >
                        {offset === 0
                          ? t.expense.installmentStartCurrent
                          : t.expense.installmentStartNext}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Schedule Preview */}
                {installmentPreviewSchedule.length > 0 && (
                  <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)] px-2.5 py-2 text-[11px] text-[var(--fl-text-muted)]">
                    <div className="flex items-center justify-between gap-2 font-medium text-[var(--fl-text)]">
                      <span>
                        {installmentPreviewSchedule[0].baseAmount !==
                        installmentPreviewSchedule[installmentPreviewSchedule.length - 1].baseAmount
                          ? locale === "zh-TW"
                            ? `首期 ${formatMoney(
                                installmentPreviewSchedule[0].baseAmount,
                                effectiveLedger.baseCurrency,
                                locale
                              )} · 其餘 ${formatMoney(
                                installmentPreviewSchedule[1].baseAmount,
                                effectiveLedger.baseCurrency,
                                locale
                              )}/期`
                            : `1st ${formatMoney(
                                installmentPreviewSchedule[0].baseAmount,
                                effectiveLedger.baseCurrency,
                                locale
                              )} · Rest ${formatMoney(
                                installmentPreviewSchedule[1].baseAmount,
                                effectiveLedger.baseCurrency,
                                locale
                              )}`
                          : locale === "zh-TW"
                            ? `每期 ${formatMoney(
                                installmentPreviewSchedule[0].baseAmount,
                                effectiveLedger.baseCurrency,
                                locale
                              )}`
                            : `${formatMoney(
                                installmentPreviewSchedule[0].baseAmount,
                                effectiveLedger.baseCurrency,
                                locale
                              )} / period`}
                      </span>
                      <span className="text-[10px] text-[var(--fl-text-subtle)]">
                        {installmentPreviewSchedule[0].date} →{" "}
                        {installmentPreviewSchedule[installmentPreviewSchedule.length - 1].date}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Recurring Expense Toggle & Configuration (Mutually Exclusive with Installment) */}
          <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Repeat className="h-4 w-4 text-[var(--fl-success)]" />
                <span className="text-xs font-semibold text-[var(--fl-text)]">
                  {t.expense.recurring}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isRecurring}
                onClick={() => {
                  const next = !isRecurring;
                  setIsRecurring(next);
                  if (next) {
                    setIsInstallment(false);
                    const parsed = parseYmd(date);
                    setRecBillingDay(String(parsed.day));
                    setRecBillingMonth(String(parsed.month));
                  }
                }}
                className={cn(
                  "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                  isRecurring ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
                )}
              >
                <span
                  className={cn(
                    "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                    isRecurring ? "translate-x-4" : "translate-x-0.5"
                  )}
                />
              </button>
            </div>

            {isRecurring && (
              <div className="mt-3 space-y-2.5 border-t border-[var(--fl-border)] pt-2.5">
                {/* Flexible Frequency: Every [N] [Day / Week / Month / Year] */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                    {t.expense.installmentFrequency}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="shrink-0 text-xs font-medium text-[var(--fl-text-muted)]">
                      {locale === "zh-TW" ? "每" : "Every"}
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={recFrequency === "daily" ? 365 : recFrequency === "weekly" ? 52 : recFrequency === "monthly" ? 60 : 20}
                      value={recInterval}
                      onChange={(e) => setRecInterval(e.target.value)}
                      aria-label={locale === "zh-TW" ? "間隔數量" : "Interval"}
                      className="w-14 shrink-0 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-center text-xs font-bold tabular-nums outline-none focus:border-[var(--fl-success)]"
                    />
                    <div className="grid flex-1 grid-cols-4 gap-1">
                      {(
                        [
                          { id: "daily", zh: "天", en: "Day" },
                          { id: "weekly", zh: "週", en: "Wk" },
                          { id: "monthly", zh: "個月", en: "Mo" },
                          { id: "yearly", zh: "年", en: "Yr" },
                        ] as const
                      ).map((unit) => (
                        <button
                          key={unit.id}
                          type="button"
                          onClick={() => setRecFrequency(unit.id)}
                          className={cn(
                            "rounded-[var(--fl-radius-sm)] border py-1.5 text-xs font-medium transition active:scale-95",
                            recFrequency === unit.id
                              ? "border-[var(--fl-success)] bg-[var(--fl-success-soft)] font-semibold text-[var(--fl-success)]"
                              : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-muted)]"
                          )}
                        >
                          {locale === "zh-TW" ? unit.zh : unit.en}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick 1-Tap Frequency Presets */}
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { freq: "weekly", interval: 1, zh: "每週", en: "Weekly" },
                        { freq: "monthly", interval: 1, zh: "每月", en: "Monthly" },
                        { freq: "monthly", interval: 3, zh: "每3個月", en: "Every 3m" },
                        { freq: "monthly", interval: 4, zh: "每4個月", en: "Every 4m" },
                        { freq: "monthly", interval: 6, zh: "每半年", en: "Every 6m" },
                        { freq: "yearly", interval: 1, zh: "每年", en: "Yearly" },
                      ] as const
                    ).map((preset) => {
                      const active =
                        recFrequency === preset.freq &&
                        (parseInt(recInterval, 10) || 1) === preset.interval;
                      return (
                        <button
                          key={`${preset.freq}-${preset.interval}`}
                          type="button"
                          onClick={() => {
                            setRecFrequency(preset.freq);
                            setRecInterval(String(preset.interval));
                          }}
                          className={cn(
                            "rounded-[var(--fl-radius-full)] border px-2 py-0.5 text-[10px] font-medium transition active:scale-95",
                            active
                              ? "border-[var(--fl-success)] bg-[var(--fl-success-soft)] font-semibold text-[var(--fl-success)]"
                              : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-muted)] hover:border-[var(--fl-success)]/50"
                          )}
                        >
                          {locale === "zh-TW" ? preset.zh : preset.en}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Billing Day / Month (for Monthly & Yearly) or Start-Date Anchor Hint (for Daily & Weekly) */}
                {recFrequency === "monthly" ? (
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                      {t.expense.installmentBillingDay}
                    </span>
                    <select
                      value={recBillingDay}
                      onChange={(e) => setRecBillingDay(e.target.value)}
                      className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-xs font-medium outline-none focus:border-[var(--fl-success)]"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={String(d)}>
                          {locale === "zh-TW" ? `${d} 號` : `Day ${d}`}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : recFrequency === "yearly" ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                        {t.expense.installmentBillingMonth}
                      </span>
                      <select
                        value={recBillingMonth}
                        onChange={(e) => setRecBillingMonth(e.target.value)}
                        className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-xs font-medium outline-none focus:border-[var(--fl-success)]"
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                          <option key={m} value={String(m)}>
                            {locale === "zh-TW" ? `${m} 月` : `M${m}`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                        {t.expense.installmentBillingDay}
                      </span>
                      <select
                        value={recBillingDay}
                        onChange={(e) => setRecBillingDay(e.target.value)}
                        className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-xs font-medium outline-none focus:border-[var(--fl-success)]"
                      >
                        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                          <option key={d} value={String(d)}>
                            {locale === "zh-TW" ? `${d} 號` : `Day ${d}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (
                  <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)]/80 px-2.5 py-1.5 text-[11px] text-[var(--fl-text-muted)]">
                    {locale === "zh-TW"
                      ? `將以起始日期（${date}）為基準，${
                          recFrequency === "weekly"
                            ? `每 ${Math.max(1, parseInt(recInterval, 10) || 1)} 週`
                            : `每 ${Math.max(1, parseInt(recInterval, 10) || 1)} 天`
                        }自動計算扣款日。`
                      : `Anchored to start date (${date}), repeating every ${Math.max(
                          1,
                          parseInt(recInterval, 10) || 1
                        )} ${recFrequency === "weekly" ? "week(s)" : "day(s)"}.`}
                  </p>
                )}

                {/* Optional End Date + Quick Stop / Ongoing Buttons */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
                      {t.expense.recurringEndDate}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {editingExpense && !recEndDate && (
                        <button
                          type="button"
                          onClick={() => setRecEndDate(getTodayLocalYmd())}
                          className="text-[11px] font-semibold text-[var(--fl-danger)] hover:underline"
                        >
                          {t.expense.recurringStopToday}
                        </button>
                      )}
                      {recEndDate && (
                        <button
                          type="button"
                          onClick={() => setRecEndDate("")}
                          className="text-[11px] font-semibold text-[var(--fl-success)] hover:underline"
                        >
                          {t.expense.recurringOngoing}
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="date"
                    value={recEndDate}
                    min={date}
                    onChange={(e) => setRecEndDate(e.target.value)}
                    className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--fl-success)]"
                  />
                </div>

                {/* Multi-Reminder Scheduler (Loan Rate Change Card Style) */}
                <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)]/70 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fl-text)]">
                        <Bell className="h-3 w-3 text-[var(--fl-warning)]" />
                        {t.expense.recurringReminderLabel}
                        {recReminders.length > 0 && (
                          <span className="rounded-full bg-[var(--fl-warning-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fl-warning)]">
                            {recReminders.length}
                          </span>
                        )}
                      </span>
                      {recurringNextBillingDate && (
                        <p className="text-[10px] text-[var(--fl-text-subtle)]">
                          {t.expense.recurringNextBill}: {recurringNextBillingDate}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingReminderTarget === "new") {
                          setEditingReminderTarget(null);
                          return;
                        }
                        setDraftRemDays(recReminders.length === 0 ? "3" : "1");
                        setDraftRemTime("09:00");
                        setEditingReminderTarget("new");
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)] bg-[var(--fl-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)] shadow-xs transition active:scale-95"
                    >
                      <Plus className="h-3 w-3" />
                      {t.expense.recurringReminderAdd}
                    </button>
                  </div>

                  {recReminders.length > 0 && (
                    <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
                      {recReminders.map((rule) => {
                        const trig = recurringNextBillingDate
                          ? getReminderTriggerDateTime(recurringNextBillingDate, rule)
                          : null;
                        return (
                          <SwipeableReminderRow
                            key={rule.id}
                            rule={rule}
                            label={formatReminderRuleLabel(rule, locale)}
                            nextFireText={trig ? `${trig.date} ${trig.time}` : null}
                            isEditing={editingReminderTarget === rule.id}
                            editLabel={t.loan.editRateBtn}
                            deleteLabel={t.expense.delete}
                            isOpen={openRemSwipeId === rule.id}
                            onOpenChange={(open) =>
                              setOpenRemSwipeId(
                                open ? rule.id : openRemSwipeId === rule.id ? null : openRemSwipeId
                              )
                            }
                            onEdit={() => {
                              setDraftRemDays(String(rule.daysBefore));
                              setDraftRemTime(rule.time);
                              setEditingReminderTarget(rule.id);
                            }}
                            onRemove={() => {
                              setRecReminders((prev) => prev.filter((r) => r.id !== rule.id));
                              if (editingReminderTarget === rule.id) {
                                setEditingReminderTarget(null);
                              }
                            }}
                          />
                        );
                      })}
                    </div>
                  )}

                  {editingReminderTarget !== null ? (
                    <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/35 bg-[var(--fl-surface)] p-2.5">
                      <p className="text-[11px] font-semibold text-[var(--fl-accent)]">
                        {editingReminderTarget === "new"
                          ? t.expense.recurringReminderAdd
                          : t.expense.recurringReminderEdit}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                            {t.expense.recurringReminderDaysBefore}
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            max="90"
                            value={draftRemDays}
                            onChange={(e) => setDraftRemDays(e.target.value)}
                            className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                            {t.expense.recurringReminderTime}
                          </span>
                          <input
                            type="time"
                            value={draftRemTime}
                            onChange={(e) => setDraftRemTime(e.target.value)}
                            className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                          />
                        </label>
                      </div>
                      {recurringNextBillingDate && (
                        <p className="font-mono text-[10px] text-[var(--fl-warning)]">
                          {(() => {
                            const d = Math.min(90, Math.max(0, parseInt(draftRemDays, 10) || 0));
                            const tm = normalizeReminderTime(draftRemTime);
                            const trig = getReminderTriggerDateTime(recurringNextBillingDate, {
                              id: "preview",
                              daysBefore: d,
                              time: tm,
                            });
                            return locale === "zh-TW"
                              ? `下次提醒時間：${trig.date} ${trig.time}`
                              : `Next alert: ${trig.date} ${trig.time}`;
                          })()}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingReminderTarget(null)}
                          className="rounded border border-[var(--fl-border)] px-3 py-1 text-[11px] font-medium text-[var(--fl-text-muted)]"
                        >
                          {t.ai.cancel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const parsedDays = parseInt(draftRemDays, 10);
                            if (!Number.isFinite(parsedDays) || parsedDays < 0) return;
                            const cleanDays = Math.min(90, Math.max(0, parsedDays));
                            const cleanTime = normalizeReminderTime(draftRemTime);
                            if (editingReminderTarget === "new") {
                              const nextRule: RecurringReminderRule = {
                                id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                daysBefore: cleanDays,
                                time: cleanTime,
                              };
                              setRecReminders((prev) =>
                                normalizeRecurringReminders([...prev, nextRule])
                              );
                            } else {
                              setRecReminders((prev) =>
                                normalizeRecurringReminders(
                                  prev.map((r) =>
                                    r.id === editingReminderTarget
                                      ? { ...r, daysBefore: cleanDays, time: cleanTime }
                                      : r
                                  )
                                )
                              );
                            }
                            setEditingReminderTarget(null);
                          }}
                          className="rounded bg-[var(--fl-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)]"
                        >
                          {t.expense.recurringReminderSave}
                        </button>
                      </div>
                    </div>
                  ) : recReminders.length === 0 ? (
                    <p className="text-[10px] text-[var(--fl-text-subtle)]">
                      {t.expense.recurringReminderEmpty}
                    </p>
                  ) : (
                    <p className="text-[10px] text-[var(--fl-text-subtle)]">
                      {t.expense.recurringReminderSwipeHint}
                    </p>
                  )}
                </div>

                {/* Live Recurring Summary */}
                {recurringPreviewPlan && numericAmount > 0 && (
                  <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface)] px-2.5 py-2 text-[11px] text-[var(--fl-text-muted)]">
                    <span className="font-medium text-[var(--fl-success)]">
                      {formatMoney(basePreview, effectiveLedger.baseCurrency, locale)}
                    </span>
                    {" · "}
                    <span>{formatRecurringRule(recurringPreviewPlan, locale)}</span>
                    {" · "}
                    <span>
                      {recEndDate
                        ? `${date} → ${recEndDate}`
                        : locale === "zh-TW"
                          ? `自 ${date} 起（無期限）`
                          : `From ${date} (Ongoing)`}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Date + Paid By */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {isRecurring ? t.expense.recurringStartDate : t.expense.date}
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
        )}
      </div>
    </div>,
    document.body
  );
}
