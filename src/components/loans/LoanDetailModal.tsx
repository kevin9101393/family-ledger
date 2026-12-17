"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Landmark, Lock, Pencil, Plus, Trash2, TrendingUp, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { normalizeLoanRateChanges, summarizeLoan } from "@/lib/loans";
import { getTodayLocalYmd } from "@/lib/recurring";
import { Badge } from "@/components/ui/badge";
import type { Loan, LoanRateChange } from "@/types/ledger";
import { cn } from "@/lib/utils";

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

interface LoanDetailModalProps {
  loan: Loan | null;
  baseCurrency: CurrencyCode;
  onClose: () => void;
  onEdit: (loan: Loan) => void;
  onUpdateRateChanges: (loanId: string, nextChanges: LoanRateChange[]) => void;
}

export function LoanDetailModal({
  loan,
  baseCurrency,
  onClose,
  onEdit,
  onUpdateRateChanges,
}: LoanDetailModalProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [filter, setFilter] = useState<"upcoming" | "paid" | "all">("upcoming");
  const [addingRate, setAddingRate] = useState(false);
  const [newEffDate, setNewEffDate] = useState(() => getTodayLocalYmd());
  const [newRateVal, setNewRateVal] = useState("");
  const [newRateNote, setNewRateNote] = useState("");
  const [openRateSwipeId, setOpenRateSwipeId] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!loan) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [loan]);

  const summary = useMemo(
    () => (loan ? summarizeLoan(loan, baseCurrency) : null),
    [loan, baseCurrency]
  );

  useEffect(() => {
    if (!summary) return;
    setFilter(summary.isPaidOff ? "paid" : "upcoming");
  }, [summary]);

  useEffect(() => {
    if (!loan) {
      setAddingRate(false);
      setOpenRateSwipeId(null);
    }
  }, [loan]);

  if (!loan || !summary || !mounted) return null;

  const rateChanges = normalizeLoanRateChanges(loan.rateChanges);

  const handleAddRateChange = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRate = parseFloat(newRateVal);
    if (!newEffDate || !Number.isFinite(parsedRate) || parsedRate < 0) return;

    const entry: LoanRateChange = {
      id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      effectiveDate: newEffDate,
      annualRate: Math.round(parsedRate * 10000) / 10000,
      ...(newRateNote.trim() ? { note: newRateNote.trim() } : {}),
    };
    const next = normalizeLoanRateChanges([...rateChanges, entry]);
    onUpdateRateChanges(loan.id, next);
    setAddingRate(false);
    setNewRateVal("");
    setNewRateNote("");
  };

  const handleRemoveRateChange = (id: string) => {
    const next = rateChanges.filter((rc) => rc.id !== id);
    onUpdateRateChanges(loan.id, next);
  };

  const principalPct =
    summary.totalRepayment > 0
      ? Math.round((loan.principal / summary.totalRepayment) * 100)
      : 100;

  const filteredSchedule =
    filter === "all"
      ? summary.schedule
      : filter === "paid"
        ? summary.billedEntries
        : summary.schedule.slice(summary.paidCount);

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] shadow-[var(--fl-shadow-float)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[var(--fl-border)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-500">
                <Landmark className="h-4 w-4" />
              </span>
              <h2 className="truncate text-base font-bold text-[var(--fl-text)]">
                {loan.name}
              </h2>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--fl-text-muted)]">
              <Badge variant={loan.isShared ? "success" : "muted"} className="text-[10px]">
                {loan.isShared ? (
                  <>
                    <Users className="h-3 w-3" />
                    {t.ledger.shared}
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" />
                    {t.ledger.private}
                  </>
                )}
              </Badge>
              <span className="font-semibold text-[var(--fl-text)]">
                {summary.currentAnnualRate}%
              </span>
              <span>·</span>
              <span>
                {loan.repaymentMethod === "equal_payment"
                  ? t.loan.equalPayment
                  : t.loan.equalPrincipal}
              </span>
              {summary.isInGracePeriod && (
                <Badge variant="muted" className="text-[10px]">
                  {t.loan.inGrace}
                </Badge>
              )}
              {summary.isPaidOff && (
                <Badge variant="success" className="text-[10px]">
                  {t.loan.paidOff}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(loan);
              }}
              aria-label={t.loan.editLoan}
              className="rounded-full p-1.5 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)] hover:text-[var(--fl-accent)]"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-full p-1.5 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Repayment Progress */}
          <div className="rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3.5">
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[11px] text-[var(--fl-text-muted)]">
                  {t.loan.remainingPrincipal}
                </p>
                <p className="mt-0.5 text-xl font-bold tracking-tight text-[var(--fl-text)]">
                  {formatMoney(summary.remainingPrincipal, loan.currency, locale)}
                </p>
              </div>
              <div className="text-right text-xs text-[var(--fl-text-muted)]">
                <p className="font-semibold text-[var(--fl-accent)]">
                  {summary.progressPct}% {locale === "zh-TW" ? "已還本金" : "repaid"}
                </p>
                <p className="text-[11px]">
                  {summary.paidCount} / {summary.totalPeriods}{" "}
                  {locale === "zh-TW" ? "期" : "mos"}
                </p>
              </div>
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--fl-accent)] transition-all"
                style={{ width: `${summary.progressPct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--fl-text-subtle)]">
              <span>
                {t.loan.principal}: {formatMoney(loan.principal, loan.currency, locale)}
              </span>
              <span>
                {t.loan.payoffDate}: {summary.payoffDate}
              </span>
            </div>
          </div>

          {/* Key Side-Info Grid */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {summary.nextPayment
                  ? locale === "zh-TW"
                    ? `下期應繳 (${summary.nextPayment.date})`
                    : `Next (${summary.nextPayment.date})`
                  : t.loan.monthlyPayment}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-accent)]">
                {formatMoney(
                  summary.nextPayment?.payment ?? summary.firstAmortPayment,
                  loan.currency,
                  locale
                )}
              </p>
              {summary.nextPayment && (
                <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                  {summary.nextPayment.isGrace
                    ? locale === "zh-TW"
                      ? "寬限期（僅繳利息）"
                      : "Grace (interest only)"
                    : locale === "zh-TW"
                      ? `本 ${formatMoney(summary.nextPayment.principal, loan.currency, locale)} + 息 ${formatMoney(summary.nextPayment.interest, loan.currency, locale)}`
                      : `P ${formatMoney(summary.nextPayment.principal, loan.currency, locale)} + I ${formatMoney(summary.nextPayment.interest, loan.currency, locale)}`}
                </p>
              )}
            </div>

            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {t.loan.totalInterest}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-warning)]">
                {formatMoney(summary.totalInterest, loan.currency, locale)}
              </p>
              <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                {locale === "zh-TW"
                  ? `佔本息總額 ${100 - principalPct}%`
                  : `${100 - principalPct}% of total`}
              </p>
            </div>

            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {t.loan.totalRepayment}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-text)]">
                {formatMoney(summary.totalRepayment, loan.currency, locale)}
              </p>
              {loan.handlingFee > 0 && (
                <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                  +{formatMoney(loan.handlingFee, loan.currency, locale)}{" "}
                  {locale === "zh-TW" ? "開辦費" : "fee"}
                </p>
              )}
            </div>

            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {locale === "zh-TW" ? "累計已繳" : "Paid So Far"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-text)]">
                {formatMoney(summary.paidTotal, loan.currency, locale)}
              </p>
              <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                {locale === "zh-TW"
                  ? `本 ${formatMoney(summary.paidPrincipal, loan.currency, locale)} · 息 ${formatMoney(summary.paidInterest, loan.currency, locale)}`
                  : `P ${formatMoney(summary.paidPrincipal, loan.currency, locale)} · I ${formatMoney(summary.paidInterest, loan.currency, locale)}`}
              </p>
            </div>
          </div>

          {loan.note && (
            <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-xs text-[var(--fl-text-muted)]">
              {loan.note}
            </p>
          )}

          {/* Interest Rate History & Dynamic Rate Change Form */}
          <div className="space-y-2 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fl-text)]">
                <TrendingUp className="h-3.5 w-3.5 text-[var(--fl-warning)]" />
                {t.loan.rateChangesTitle}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAddingRate((v) => !v);
                  if (!addingRate) {
                    setNewEffDate(getTodayLocalYmd());
                    setNewRateVal(String(summary.currentAnnualRate));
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
              <form
                onSubmit={handleAddRateChange}
                className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/30 bg-[var(--fl-surface)] p-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {t.loan.effectiveDate}
                    </span>
                    <input
                      type="date"
                      required
                      min={loan.startDate}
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
                      required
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
                    type="submit"
                    className="rounded bg-[var(--fl-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)]"
                  >
                    {t.loan.saveRateChange}
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
              <div className="flex items-center justify-between bg-[var(--fl-surface)] px-3 py-2 text-xs">
                <span className="text-[11px] text-[var(--fl-text-muted)]">
                  {loan.startDate} · {t.loan.initialRate}
                </span>
                <span className="font-semibold text-[var(--fl-text)]">{loan.annualRate}%</span>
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
          </div>

          {/* Amortization Schedule Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--fl-text)]">
                {t.loan.scheduleTitle} ({summary.totalPeriods})
              </h3>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "upcoming", zh: "待繳", en: "Upcoming" },
                    { id: "paid", zh: "已繳", en: "Paid" },
                    { id: "all", zh: "全部", en: "All" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition",
                      filter === tab.id
                        ? "bg-[var(--fl-accent)] text-[var(--fl-accent-fg)]"
                        : "bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)]"
                    )}
                  >
                    {locale === "zh-TW" ? tab.zh : tab.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
              <table className="w-full border-collapse text-right text-[11px]">
                <thead className="sticky top-0 bg-[var(--fl-surface-subtle)] text-[10px] text-[var(--fl-text-muted)]">
                  <tr>
                    <th className="px-2 py-2 text-left">{t.loan.colPeriod}</th>
                    <th className="px-2 py-2 text-left">{t.loan.colDate}</th>
                    <th className="px-2 py-2">{t.loan.colPrincipal}</th>
                    <th className="px-2 py-2">{t.loan.colInterest}</th>
                    <th className="px-2 py-2">{t.loan.colPayment}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fl-border)]/70 bg-[var(--fl-surface)]">
                  {filteredSchedule.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-3 py-5 text-center text-xs text-[var(--fl-text-subtle)]"
                      >
                        {locale === "zh-TW" ? "無符合條件的期數" : "No periods in this view"}
                      </td>
                    </tr>
                  ) : (
                    filteredSchedule.map((row) => {
                      const isNext = summary.nextPayment?.period === row.period;
                      return (
                        <tr
                          key={row.period}
                          className={cn(isNext ? "bg-[var(--fl-accent-soft)]/50 font-semibold" : "")}
                        >
                          <td className="px-2 py-1.5 text-left font-mono text-[10px]">
                            #{row.period}
                            {row.isGrace && (
                              <span className="ml-1 rounded bg-[var(--fl-warning-soft)] px-1 text-[9px] text-[var(--fl-warning)]">
                                {locale === "zh-TW" ? "寬" : "G"}
                              </span>
                            )}
                            {row.rateChanged && (
                              <span className="ml-1 rounded bg-[var(--fl-accent-soft)] px-1 text-[9px] font-semibold text-[var(--fl-accent)]">
                                {row.annualRate}%
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-left font-mono text-[10px] text-[var(--fl-text-muted)]">
                            {row.date}
                          </td>
                          <td className="px-2 py-1.5">
                            {formatMoney(row.principal, loan.currency, locale)}
                          </td>
                          <td className="px-2 py-1.5 text-[var(--fl-text-muted)]">
                            {formatMoney(row.interest, loan.currency, locale)}
                          </td>
                          <td className="px-2 py-1.5 font-semibold text-[var(--fl-text)]">
                            {formatMoney(row.payment, loan.currency, locale)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
