"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Bookmark, Lock, Plus, Repeat, Trash2, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { parseYmd } from "@/lib/installments";
import { getTodayLocalYmd } from "@/lib/recurring";
import { FALLBACK_RATES_TO_TWD } from "@/lib/rates";
import {
  computeIncomeTotals,
  DEDUCTION_PRESET_CHIPS,
  EARNING_PRESET_CHIPS,
  getIncomeTypeCopy,
  INCOME_TYPES,
  makeLineItemId,
  STARTER_INCOME_TEMPLATES,
} from "@/lib/incomes";
import type {
  Income,
  IncomeFormInput,
  IncomeLineItem,
  IncomeRecurringFrequency,
  IncomeRecurringPlan,
  IncomeTemplate,
  IncomeTemplateInput,
  IncomeType,
  Ledger,
  MemberProfile,
} from "@/types/ledger";
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];

interface IncomeFormProps {
  open: boolean;
  ledgers: Ledger[];
  activeLedger: Ledger;
  requireLedgerSelection?: boolean;
  baseCurrency: CurrencyCode;
  payers: MemberProfile[];
  currentUserId?: string;
  editingIncome?: Income | null;
  templates: IncomeTemplate[];
  ratesMap: Record<string, number>;
  ratesSource: "live" | "fallback";
  onSave: (input: IncomeFormInput, editingId?: string) => Promise<void> | void;
  onSaveTemplate: (input: IncomeTemplateInput) => Promise<void> | void;
  onDeleteTemplate: (templateId: string) => Promise<void> | void;
  onClose: () => void;
}

export function IncomeForm({
  open,
  ledgers,
  activeLedger,
  requireLedgerSelection = false,
  baseCurrency,
  payers,
  currentUserId,
  editingIncome,
  templates,
  ratesMap,
  ratesSource,
  onSave,
  onSaveTemplate,
  onDeleteTemplate,
  onClose,
}: IncomeFormProps) {
  const { locale, t } = useI18n();

  const [selectedLedgerId, setSelectedLedgerId] = useState<string>(
    requireLedgerSelection ? "" : activeLedger.id
  );
  const [incomeType, setIncomeType] = useState<IncomeType>("salary");
  const [title, setTitle] = useState("");
  const [incomeDate, setIncomeDate] = useState(() => getTodayLocalYmd());
  const [currency, setCurrency] = useState<CurrencyCode>("TWD");
  const [rate, setRate] = useState("1");
  const [baseAmountRaw, setBaseAmountRaw] = useState("");
  const [earnings, setEarnings] = useState<IncomeLineItem[]>([]);
  const [deductions, setDeductions] = useState<IncomeLineItem[]>([]);
  const [payer, setPayer] = useState("");
  const [depositAccount, setDepositAccount] = useState("");
  const [receivedById, setReceivedById] = useState<string>(
    currentUserId ?? payers[0]?.id ?? "me"
  );
  const [note, setNote] = useState("");

  const [isRecurring, setIsRecurring] = useState(false);
  const [recFrequency, setRecFrequency] = useState<IncomeRecurringFrequency>("monthly");
  const [recBillingDay, setRecBillingDay] = useState(() => String(new Date().getDate()));
  const [recBillingMonth, setRecBillingMonth] = useState(() =>
    String(new Date().getMonth() + 1)
  );
  const [recEndDate, setRecEndDate] = useState("");

  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingIncome) {
      setSelectedLedgerId(editingIncome.ledgerId || ledgers[0]?.id || "");
      setIncomeType(editingIncome.incomeType);
      setTitle(editingIncome.title);
      setIncomeDate(editingIncome.incomeDate);
      setCurrency(editingIncome.currency);
      setRate(String(editingIncome.exchangeRate));
      setBaseAmountRaw(String(editingIncome.baseAmountRaw));
      setEarnings(editingIncome.earnings.map((e) => ({ ...e })));
      setDeductions(editingIncome.deductions.map((d) => ({ ...d })));
      setPayer(editingIncome.payer || "");
      setDepositAccount(editingIncome.depositAccount || "");
      const matched =
        payers.find(
          (p) => p.id === editingIncome.receivedById || p.displayName === editingIncome.receivedBy
        ) ?? payers[0];
      if (matched) setReceivedById(matched.id);
      setNote(editingIncome.note || "");

      const parsed = parseYmd(editingIncome.incomeDate);
      if (editingIncome.recurring) {
        setIsRecurring(true);
        setRecFrequency(editingIncome.recurring.frequency);
        setRecBillingDay(String(editingIncome.recurring.billingDay));
        setRecBillingMonth(String(editingIncome.recurring.billingMonth ?? parsed.month));
        setRecEndDate(editingIncome.recurring.endDate || "");
      } else {
        setIsRecurring(false);
        setRecFrequency("monthly");
        setRecBillingDay(String(parsed.day));
        setRecBillingMonth(String(parsed.month));
        setRecEndDate("");
      }
      setSaveAsTemplate(false);
      setTemplateName("");
    } else {
      const todayStr = getTodayLocalYmd();
      const parsed = parseYmd(todayStr);
      const initialLedgerId = requireLedgerSelection
        ? (ledgers.length === 1 ? ledgers[0].id : "")
        : activeLedger.id;
      const initialLedger =
        ledgers.find((l) => l.id === initialLedgerId) ?? activeLedger;
      const initCurrency = initialLedger?.defaultEntryCurrency ?? "TWD";
      const initRate =
        initCurrency === baseCurrency
          ? 1
          : (ratesMap[initCurrency] ?? FALLBACK_RATES_TO_TWD[initCurrency] ?? 1);
      setSelectedLedgerId(initialLedgerId);
      setIncomeType("salary");
      setTitle("");
      setIncomeDate(todayStr);
      setCurrency(initCurrency);
      setRate(String(initRate));
      setBaseAmountRaw("");
      setEarnings([]);
      setDeductions([]);
      setPayer("");
      setDepositAccount("");
      setReceivedById(currentUserId ?? payers[0]?.id ?? "me");
      setNote("");
      setIsRecurring(false);
      setRecFrequency("monthly");
      setRecBillingDay(String(parsed.day));
      setRecBillingMonth(String(parsed.month));
      setRecEndDate("");
      setSaveAsTemplate(false);
      setTemplateName("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingIncome]);

  const chosenLedger = useMemo(
    () => ledgers.find((l) => l.id === selectedLedgerId) ?? null,
    [ledgers, selectedLedgerId]
  );

  const handleLedgerSelect = (nextLedgerId: string) => {
    setSelectedLedgerId(nextLedgerId);
    const target = ledgers.find((l) => l.id === nextLedgerId);
    if (target && !editingIncome) {
      handleCurrencyChange(target.defaultEntryCurrency);
    }
  };

  const isSalary = incomeType === "salary";
  const typeCopy = useMemo(
    () => getIncomeTypeCopy(incomeType, locale),
    [incomeType, locale]
  );
  const matchingTemplates = useMemo(
    () => templates.filter((tpl) => tpl.incomeType === incomeType),
    [templates, incomeType]
  );
  const showTemplatesBar =
    !editingIncome &&
    (matchingTemplates.length > 0 || (isSalary && STARTER_INCOME_TEMPLATES.length > 0));

  const numericBase = parseFloat(baseAmountRaw) || 0;
  const numericRate = parseFloat(rate) || 1;
  const effectiveRate = currency === baseCurrency ? 1 : numericRate;
  const activeEarnings = useMemo(() => (isSalary ? earnings : []), [isSalary, earnings]);
  const activeDeductions = useMemo(() => (isSalary ? deductions : []), [isSalary, deductions]);

  const totals = useMemo(
    () => computeIncomeTotals(numericBase, activeEarnings, activeDeductions, effectiveRate),
    [numericBase, activeEarnings, activeDeductions, effectiveRate]
  );

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    const nextRate =
      nextCurrency === baseCurrency
        ? 1
        : (ratesMap[nextCurrency] ?? FALLBACK_RATES_TO_TWD[nextCurrency] ?? 1);
    setRate(String(nextRate));
  };

  const applySavedTemplate = (tpl: IncomeTemplate) => {
    if (tpl.ledgerId && ledgers.some((l) => l.id === tpl.ledgerId)) {
      setSelectedLedgerId(tpl.ledgerId);
    }
    setIncomeType(tpl.incomeType);
    if (tpl.title) setTitle(tpl.title);
    setPayer(tpl.payer || "");
    setDepositAccount(tpl.depositAccount || "");
    handleCurrencyChange(tpl.currency);
    setBaseAmountRaw(String(tpl.baseAmountRaw));
    setEarnings(tpl.earnings.map((e) => ({ ...e, id: makeLineItemId() })));
    setDeductions(tpl.deductions.map((d) => ({ ...d, id: makeLineItemId() })));
  };

  const applyStarterTemplate = (starter: (typeof STARTER_INCOME_TEMPLATES)[number]) => {
    setIncomeType(starter.incomeType);
    setTitle(locale === "zh-TW" ? starter.titleZh : starter.titleEn);
    handleCurrencyChange(starter.currency);
    setBaseAmountRaw(String(starter.baseAmountRaw));
    setEarnings(
      starter.earnings.map((e) => ({
        id: makeLineItemId(),
        label: locale === "zh-TW" ? e.labelZh : e.labelEn,
        amount: e.amount,
      }))
    );
    setDeductions(
      starter.deductions.map((d) => ({
        id: makeLineItemId(),
        label: locale === "zh-TW" ? d.labelZh : d.labelEn,
        amount: d.amount,
      }))
    );
  };

  const addEarningRow = (label = "", amount = 0) => {
    setEarnings((prev) => [...prev, { id: makeLineItemId(), label, amount }]);
  };

  const addDeductionRow = (label = "", amount = 0) => {
    setDeductions((prev) => [...prev, { id: makeLineItemId(), label, amount }]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEarnings = isSalary
      ? earnings
          .map((r) => ({ ...r, label: r.label.trim() }))
          .filter((r) => r.label.length > 0 || r.amount > 0)
      : [];
    const cleanedDeductions = isSalary
      ? deductions
          .map((r) => ({ ...r, label: r.label.trim() }))
          .filter((r) => r.label.length > 0 || r.amount > 0)
      : [];

    const targetLedgerId = selectedLedgerId || ledgers[0]?.id || "";
    if (!targetLedgerId) return;
    if (numericBase <= 0 && cleanedEarnings.length === 0) return;

    setSaving(true);
    try {
      const targetLedger = ledgers.find((l) => l.id === targetLedgerId);
      const recipient = payers.find((p) => p.id === receivedById) ?? payers[0];
      const defaultTitle =
        locale === "zh-TW"
          ? INCOME_TYPES.find((it) => it.id === incomeType)?.labelZh ?? "收入"
          : INCOME_TYPES.find((it) => it.id === incomeType)?.labelEn ?? "Income";
      const parsedDate = parseYmd(incomeDate);
      const recurring: IncomeRecurringPlan | null = isRecurring
        ? {
            frequency: recFrequency,
            billingDay: Math.min(31, Math.max(1, Number(recBillingDay) || parsedDate.day)),
            ...(recFrequency === "yearly"
              ? {
                  billingMonth: Math.min(
                    12,
                    Math.max(1, Number(recBillingMonth) || parsedDate.month)
                  ),
                }
              : {}),
            endDate: recEndDate || null,
          }
        : null;

      const finalTitle = title.trim() || defaultTitle;
      const input: IncomeFormInput = {
        ledgerId: targetLedgerId,
        isShared: targetLedger?.isShared ?? false,
        incomeType,
        title: finalTitle,
        payer: payer.trim(),
        depositAccount: depositAccount.trim(),
        receivedBy: recipient?.displayName ?? "Me",
        receivedById: recipient?.id,
        incomeDate,
        currency,
        exchangeRate: effectiveRate,
        baseAmountRaw: numericBase,
        earnings: cleanedEarnings,
        deductions: cleanedDeductions,
        recurring,
        note: note.trim(),
      };

      await onSave(input, editingIncome?.id);

      if (saveAsTemplate) {
        const tplName = templateName.trim() || finalTitle;
        await onSaveTemplate({
          ledgerId: targetLedgerId,
          name: tplName,
          incomeType,
          title: finalTitle,
          payer: payer.trim(),
          depositAccount: depositAccount.trim(),
          currency,
          baseAmountRaw: numericBase,
          earnings: cleanedEarnings,
          deductions: cleanedDeductions,
          isShared: targetLedger?.isShared ?? false,
        });
      }

      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {/* Target Ledger Selector (inherits Family Sync from chosen ledger) */}
      {(requireLedgerSelection || Boolean(editingIncome) || ledgers.length > 1) && (
        <label className="block space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.ledger.targetLedger} <span className="text-[var(--fl-danger)]">*</span>
            </span>
            {chosenLedger && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--fl-text-subtle)]">
                {chosenLedger.isShared ? (
                  <>
                    <Users className="h-3 w-3 text-[var(--fl-success)]" />
                    {t.ledger.shared}
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" />
                    {t.ledger.private}
                  </>
                )}
              </span>
            )}
          </div>
          <select
            required
            value={selectedLedgerId}
            onChange={(e) => handleLedgerSelect(e.target.value)}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5 text-sm font-medium outline-none focus:border-[var(--fl-success)]"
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

      {/* Income Type Selector */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-[var(--fl-text-muted)]">
          {t.income.typeLabel}
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {INCOME_TYPES.map((it) => {
            const active = incomeType === it.id;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => setIncomeType(it.id)}
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-[var(--fl-radius-sm)] border px-1.5 py-2 text-[11px] font-medium transition active:scale-95",
                  active
                    ? "border-[var(--fl-success)] bg-[var(--fl-success-soft)] font-semibold text-[var(--fl-success)]"
                    : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                )}
              >
                <span className="text-base leading-none">{it.emoji}</span>
                <span className="w-full truncate text-center">
                  {locale === "zh-TW" ? it.labelZh : it.labelEn}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1-Tap Templates Bar (context-aware per income type) */}
      {showTemplatesBar && (
        <div className="space-y-1.5 rounded-[var(--fl-radius-md)] border border-[var(--fl-accent)]/25 bg-[var(--fl-accent-soft)]/45 p-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--fl-accent)]">
            <Bookmark className="h-3 w-3" />
            <span>{typeCopy.templatesTitle}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {matchingTemplates.map((tpl) => {
              const meta = INCOME_TYPES.find((it) => it.id === tpl.incomeType);
              return (
                <div
                  key={tpl.id}
                  className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)]/40 bg-[var(--fl-surface)] py-1 pr-1.5 pl-2.5 text-[11px] font-semibold text-[var(--fl-accent)] shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => applySavedTemplate(tpl)}
                    className="inline-flex items-center gap-1"
                  >
                    <span>{meta?.emoji ?? "💼"}</span>
                    <span className="max-w-[120px] truncate">{tpl.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteTemplate(tpl.id);
                    }}
                    aria-label={t.expense.delete}
                    className="rounded-full p-0.5 text-[var(--fl-accent)]/70 hover:bg-[var(--fl-danger-soft)] hover:text-[var(--fl-danger)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
            {matchingTemplates.length === 0 &&
              isSalary &&
              STARTER_INCOME_TEMPLATES.map((starter) => (
                <button
                  key={starter.key}
                  type="button"
                  onClick={() => applyStarterTemplate(starter)}
                  className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)]/40 bg-[var(--fl-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-accent)] shadow-2xs transition active:scale-95"
                >
                  <span>{INCOME_TYPES.find((it) => it.id === starter.incomeType)?.emoji}</span>
                  <span>{locale === "zh-TW" ? starter.nameZh : starter.nameEn}</span>
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Title & Amount */}
      <div className="grid grid-cols-2 gap-2.5">
        <label className="col-span-2 block space-y-1">
          <span className="text-xs font-medium text-[var(--fl-text-muted)]">
            {typeCopy.titleLabel}
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={typeCopy.titlePlaceholder}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-success)]"
          />
        </label>

        {/* Amount + Currency */}
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fl-text-muted)]">
            {typeCopy.amountLabel}
          </span>
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            required={!isSalary || earnings.length === 0}
            value={baseAmountRaw}
            onChange={(e) => setBaseAmountRaw(e.target.value)}
            placeholder="0"
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-base font-bold outline-none focus:border-[var(--fl-success)]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fl-text-muted)]">
            {t.expense.currency}
          </span>
          <select
            value={currency}
            onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2.5 text-sm font-semibold outline-none focus:border-[var(--fl-success)]"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Exchange Rate (foreign currency) */}
      {currency !== baseCurrency && (
        <div className="space-y-1 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[var(--fl-text-muted)]">
                1 {currency} =
              </span>
              <input
                type="number"
                step="any"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-20 rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-0.5 text-xs font-semibold outline-none focus:border-[var(--fl-success)]"
              />
              <span className="text-[var(--fl-text-muted)]">{baseCurrency}</span>
            </div>
            <span className="text-[10px] text-[var(--fl-text-subtle)]">
              {ratesSource === "live" ? "Live" : "Est."}
            </span>
          </div>
          {!isSalary && numericBase > 0 && (
            <p className="text-right text-[11px] font-semibold text-[var(--fl-success)] tabular-nums">
              ≈ +{formatMoney(totals.baseNetAmount, baseCurrency, locale)}
            </p>
          )}
        </div>
      )}

      {/* Salary-only Payslip Breakdown: Earnings (+), Deductions (-), and Gross -> Net Summary */}
      {isSalary && (
        <>
          {/* Customizable Earnings (+) Section */}
          <div className="space-y-2 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--fl-success)]">
                + {t.income.earningsSection}
              </span>
              <button
                type="button"
                onClick={() => addEarningRow("", 0)}
                className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-success)]/40 bg-[var(--fl-success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--fl-success)] active:scale-95"
              >
                <Plus className="h-3 w-3" />
                <span>{t.income.addItem}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {EARNING_PRESET_CHIPS.map((chip) => (
                <button
                  key={chip.labelEn}
                  type="button"
                  onClick={() =>
                    addEarningRow(locale === "zh-TW" ? chip.labelZh : chip.labelEn, 0)
                  }
                  className="rounded-[var(--fl-radius-full)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--fl-text-muted)] transition hover:border-[var(--fl-success)] hover:text-[var(--fl-success)] active:scale-95"
                >
                  + {locale === "zh-TW" ? chip.shortZh : chip.shortEn}
                </button>
              ))}
            </div>

            {earnings.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {earnings.map((row, idx) => (
                  <div key={row.id} className="grid grid-cols-[1fr_92px_28px] items-center gap-1.5">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEarnings((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, label: val } : item))
                        );
                      }}
                      placeholder={t.income.itemLabelPlaceholder}
                      className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--fl-success)]"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={row.amount || ""}
                      onChange={(e) => {
                        const num = parseFloat(e.target.value) || 0;
                        setEarnings((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, amount: num } : item))
                        );
                      }}
                      placeholder="0"
                      className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-right text-xs font-semibold tabular-nums outline-none focus:border-[var(--fl-success)]"
                    />
                    <button
                      type="button"
                      onClick={() => setEarnings((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex h-7 w-7 items-center justify-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger-soft)] text-[var(--fl-danger)] active:scale-95"
                      aria-label={t.expense.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Customizable Deductions (-) Section */}
          <div className="space-y-2 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--fl-danger)]">
                - {t.income.deductionsSection}
              </span>
              <button
                type="button"
                onClick={() => addDeductionRow("", 0)}
                className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-danger)]/40 bg-[var(--fl-danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--fl-danger)] active:scale-95"
              >
                <Plus className="h-3 w-3" />
                <span>{t.income.addItem}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {DEDUCTION_PRESET_CHIPS.map((chip) => (
                <button
                  key={chip.labelEn}
                  type="button"
                  onClick={() =>
                    addDeductionRow(locale === "zh-TW" ? chip.labelZh : chip.labelEn, 0)
                  }
                  className="rounded-[var(--fl-radius-full)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--fl-text-muted)] transition hover:border-[var(--fl-danger)] hover:text-[var(--fl-danger)] active:scale-95"
                >
                  - {locale === "zh-TW" ? chip.shortZh : chip.shortEn}
                </button>
              ))}
            </div>

            {deductions.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {deductions.map((row, idx) => (
                  <div key={row.id} className="grid grid-cols-[1fr_92px_28px] items-center gap-1.5">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDeductions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, label: val } : item))
                        );
                      }}
                      placeholder={t.income.itemLabelPlaceholder}
                      className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--fl-danger)]"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={row.amount || ""}
                      onChange={(e) => {
                        const num = parseFloat(e.target.value) || 0;
                        setDeductions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, amount: num } : item))
                        );
                      }}
                      placeholder="0"
                      className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1.5 text-right text-xs font-semibold tabular-nums outline-none focus:border-[var(--fl-danger)]"
                    />
                    <button
                      type="button"
                      onClick={() => setDeductions((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex h-7 w-7 items-center justify-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger-soft)] text-[var(--fl-danger)] active:scale-95"
                      aria-label={t.expense.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Gross -> Deductions -> Net Summary Card */}
          <div className="space-y-1 rounded-[var(--fl-radius-md)] border border-[var(--fl-success)]/35 bg-[var(--fl-success-soft)] px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between tabular-nums">
              <span className="text-[var(--fl-text-muted)]">{t.income.grossPay}</span>
              <span className="font-semibold text-[var(--fl-text)]">
                {formatMoney(totals.grossAmount, currency, locale)}
              </span>
            </div>
            <div className="flex items-center justify-between tabular-nums">
              <span className="text-[var(--fl-text-muted)]">{t.income.totalDeductions}</span>
              <span className="font-semibold text-[var(--fl-danger)]">
                -{formatMoney(totals.deductionsTotal, currency, locale)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--fl-success)]/30 pt-1.5 text-sm font-bold tabular-nums">
              <span className="text-[var(--fl-success)]">{t.income.netPay}</span>
              <span className="text-[var(--fl-success)]">
                +{formatMoney(totals.netAmount, currency, locale)}
              </span>
            </div>
            {currency !== baseCurrency && (
              <p className="text-right text-[11px] text-[var(--fl-text-muted)] tabular-nums">
                ≈ +{formatMoney(totals.baseNetAmount, baseCurrency, locale)}
              </p>
            )}
          </div>
        </>
      )}

      {/* Date, Received By, Payer, Deposit Account */}
      <div className="grid grid-cols-2 gap-2.5">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fl-text-muted)]">
            {typeCopy.dateLabel}
          </span>
          <input
            type="date"
            required
            value={incomeDate}
            onChange={(e) => {
              setIncomeDate(e.target.value);
              const parsed = parseYmd(e.target.value);
              if (!isRecurring) {
                setRecBillingDay(String(parsed.day));
                setRecBillingMonth(String(parsed.month));
              }
            }}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-success)]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fl-text-muted)]">
            {typeCopy.receivedByLabel}
          </span>
          <select
            value={receivedById}
            onChange={(e) => setReceivedById(e.target.value)}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-success)]"
          >
            {payers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fl-text-muted)]">
            {typeCopy.payerLabel}
          </span>
          <input
            type="text"
            value={payer}
            onChange={(e) => setPayer(e.target.value)}
            placeholder={typeCopy.payerPlaceholder}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-success)]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fl-text-muted)]">
            {typeCopy.depositAccountLabel}
          </span>
          <input
            type="text"
            value={depositAccount}
            onChange={(e) => setDepositAccount(e.target.value)}
            placeholder={typeCopy.depositAccountPlaceholder}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs outline-none focus:border-[var(--fl-success)]"
          />
        </label>
      </div>

      {/* Optional Recurring Monthly / Yearly Income */}
      <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fl-text)]">
            <Repeat className="h-3.5 w-3.5 text-[var(--fl-success)]" />
            {typeCopy.recurringLabel}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={isRecurring}
            onClick={() => setIsRecurring((v) => !v)}
            className={cn(
              "relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors",
              isRecurring ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
            )}
          >
            <span
              className={cn(
                "pointer-events-none mt-0.5 inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
                isRecurring ? "translate-x-4" : "translate-x-0.5"
              )}
            />
          </button>
        </div>

        {isRecurring && (
          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--fl-text-muted)]">
                {t.expense.installmentFrequency}
              </span>
              <select
                value={recFrequency}
                onChange={(e) => setRecFrequency(e.target.value as IncomeRecurringFrequency)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none"
              >
                <option value="monthly">{t.expense.installmentMonthly}</option>
                <option value="yearly">{t.expense.installmentYearly}</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--fl-text-muted)]">
                {typeCopy.recurringDayLabel}
              </span>
              <input
                type="number"
                min={1}
                max={31}
                value={recBillingDay}
                onChange={(e) => setRecBillingDay(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none"
              />
            </label>

            {recFrequency === "yearly" && (
              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--fl-text-muted)]">
                  {t.expense.installmentBillingMonth}
                </span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={recBillingMonth}
                  onChange={(e) => setRecBillingMonth(e.target.value)}
                  className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none"
                />
              </label>
            )}

            <label className={cn("block space-y-1", recFrequency === "monthly" && "col-span-2")}>
              <span className="text-[11px] text-[var(--fl-text-muted)]">
                {t.expense.recurringEndDate}
              </span>
              <input
                type="date"
                value={recEndDate}
                onChange={(e) => setRecEndDate(e.target.value)}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs outline-none"
              />
            </label>
          </div>
        )}
      </div>

      {/* Note */}
      <label className="block space-y-1">
        <span className="text-xs font-medium text-[var(--fl-text-muted)]">
          {t.expense.note}
        </span>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t.expense.notePlaceholder}
          className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-xs outline-none focus:border-[var(--fl-success)]"
        />
      </label>

      {/* Save as Template */}
      <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5 text-xs">
        <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--fl-accent)]">
          <input
            type="checkbox"
            checked={saveAsTemplate}
            onChange={(e) => setSaveAsTemplate(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--fl-accent)]"
          />
          <span>{typeCopy.saveAsTemplateLabel}</span>
        </label>

        {saveAsTemplate && (
          <input
            type="text"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            placeholder={typeCopy.templateNamePlaceholder}
            className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
          />
        )}
      </div>

      {/* Submit */}
      <button
        type="submit"
        disabled={
          saving ||
          !selectedLedgerId ||
          (numericBase <= 0 && activeEarnings.length === 0)
        }
        className="w-full rounded-[var(--fl-radius-md)] bg-[var(--fl-success)] py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-45"
      >
        {saving ? "..." : editingIncome ? t.ledger.saveChanges : typeCopy.saveButtonLabel}
      </button>
    </form>
  );
}
