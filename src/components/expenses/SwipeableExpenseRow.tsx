"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Landmark, MapPin, MessageCircle, Pencil, Repeat, Trash2 } from "lucide-react";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  formatInstallmentPillLabel,
  generateInstallmentSchedule,
  type InstallmentEntry,
} from "@/lib/installments";
import {
  formatRecurringPillLabel,
  formatRecurringRule,
  getRecurringSummaryToDate,
  type RecurringOccurrence,
  type RecurringSummary,
} from "@/lib/recurring";
import type { LoanScheduleEntry, LoanSummary } from "@/lib/loans";
import {
  formatPaymentMethodLabel,
  getPaymentMethodEmoji,
} from "@/lib/payment-methods";
import { UserAvatar } from "@/components/ui/user-avatar";
import { cn } from "@/lib/utils";
import type {
  Category,
  Expense,
  Ledger,
  Locale,
  PaymentMethodItem,
} from "@/types/ledger";

const DUAL_ACTION_WIDTH = 152;
const TRIPLE_ACTION_WIDTH = 216;
const OPEN_THRESHOLD = 44;

interface SwipeableExpenseRowProps {
  item: Expense;
  /** Present when filtered to a specific month and rendering one scheduled installment slice */
  installmentOccurrence?: InstallmentEntry;
  /** Present when filtered to a specific month and rendering one recurring charge */
  recurringOccurrence?: RecurringOccurrence;
  /** Present in All Time view for recurring expenses (billed-up-to-today summary) */
  recurringSummary?: RecurringSummary;
  /** Present when rendering a loan payment in a specific month */
  loanOccurrence?: LoanScheduleEntry;
  /** Present when rendering a loan in All Time view */
  loanSummary?: LoanSummary;
  category: Category;
  sourceLedger?: Ledger;
  payerAvatarUrl?: string | null;
  paymentMethods: PaymentMethodItem[];
  baseCurrency: CurrencyCode;
  locale: Locale;
  editLabel: string;
  deleteLabel: string;
  commentLabel?: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onInspect?: (item: Expense) => void;
  onEdit: (item: Expense) => void;
  onRequestDelete: (item: Expense) => void;
  commentCount?: number;
  unreadCommentCount?: number;
  onOpenComments?: (item: Expense) => void;
}

export function SwipeableExpenseRow({
  item,
  installmentOccurrence,
  recurringOccurrence,
  recurringSummary: recurringSummaryProp,
  loanOccurrence,
  loanSummary,
  category,
  sourceLedger,
  payerAvatarUrl,
  paymentMethods,
  baseCurrency,
  locale,
  editLabel,
  deleteLabel,
  commentLabel,
  isOpen,
  onOpenChange,
  onInspect,
  onEdit,
  onRequestDelete,
  commentCount = 0,
  unreadCommentCount = 0,
  onOpenComments,
}: SwipeableExpenseRowProps) {
  const actionWidth = onOpenComments ? TRIPLE_ACTION_WIDTH : DUAL_ACTION_WIDTH;
  const resolvedCommentLabel = commentLabel ?? (locale === "zh-TW" ? "留言" : "Comment");
  const [offsetX, setOffsetX] = useState(isOpen ? -actionWidth : 0);
  const [dragging, setDragging] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const schedule = useMemo(
    () => (item.installment ? generateInstallmentSchedule(item, baseCurrency) : []),
    [item, baseCurrency]
  );

  const recurringSummary = useMemo(
    () =>
      recurringSummaryProp ??
      (item.recurring ? getRecurringSummaryToDate(item) : null),
    [recurringSummaryProp, item]
  );

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const didSwipeRef = useRef(false);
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
    didSwipeRef.current = false;
    pointerActiveRef.current = true;
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!pointerActiveRef.current) return;
    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;

    if (lockRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      if (lockRef.current === "horizontal") {
        setDragging(true);
        didSwipeRef.current = true;
      }
    }

    if (lockRef.current !== "horizontal") return;

    const raw = startOffsetRef.current + dx;
    const clamped = Math.min(0, Math.max(-actionWidth - 16, raw));
    setOffsetX(clamped);
  };

  const handleEnd = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;

    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -OPEN_THRESHOLD;
      setDragging(false);
      setOffsetX(shouldOpen ? -actionWidth : 0);
      onOpenChange(shouldOpen);
    }
    lockRef.current = null;
  };

  const handleRowClick = () => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    if (isOpen) {
      onOpenChange(false);
      return;
    }
    if (onInspect) {
      onInspect(item);
    } else {
      onEdit(item);
    }
  };

  const paymentEmoji = getPaymentMethodEmoji(item.paymentMethod, paymentMethods);
  const paymentLabel = formatPaymentMethodLabel(item.paymentMethod, locale);

  const displayBaseAmount = loanOccurrence
    ? loanOccurrence.basePayment
    : loanSummary
      ? loanSummary.basePaidTotal
      : installmentOccurrence
        ? installmentOccurrence.baseAmount
        : recurringOccurrence
          ? recurringOccurrence.baseAmount
          : item.recurring && recurringSummary
            ? recurringSummary.totalBaseAmount
            : item.baseAmount;

  const displayOrigAmount = loanOccurrence
    ? loanOccurrence.payment
    : loanSummary
      ? loanSummary.paidTotal
      : installmentOccurrence
        ? installmentOccurrence.amount
        : recurringOccurrence
          ? recurringOccurrence.amount
          : item.recurring && recurringSummary
            ? recurringSummary.totalAmount
            : item.amount;

  const loanPillText = loanOccurrence
    ? loanOccurrence.isGrace
      ? locale === "zh-TW"
        ? `寬限期 ${loanOccurrence.period}/${loanOccurrence.totalPeriods} · 僅繳利息`
        : `Grace ${loanOccurrence.period}/${loanOccurrence.totalPeriods} · Interest only`
      : locale === "zh-TW"
        ? `貸款 ${loanOccurrence.period}/${loanOccurrence.totalPeriods} · 本 ${formatMoney(loanOccurrence.principal, item.currency, locale)} + 息 ${formatMoney(loanOccurrence.interest, item.currency, locale)}`
        : `Loan ${loanOccurrence.period}/${loanOccurrence.totalPeriods} · P ${formatMoney(loanOccurrence.principal, item.currency, locale)} + I ${formatMoney(loanOccurrence.interest, item.currency, locale)}`
    : loanSummary
      ? locale === "zh-TW"
        ? `貸款已繳 ${loanSummary.paidCount}/${loanSummary.totalPeriods} 期 · 剩餘本金 ${formatMoney(loanSummary.remainingPrincipal, item.currency, locale)}`
        : `Loan ${loanSummary.paidCount}/${loanSummary.totalPeriods} paid · Rem. ${formatMoney(loanSummary.remainingPrincipal, item.currency, locale)}`
      : null;

  const perPeriodBase =
    schedule.length > 0 ? schedule[schedule.length - 1].baseAmount : item.baseAmount;

  const installmentPillText =
    item.installment && schedule.length > 0
      ? installmentOccurrence
        ? locale === "zh-TW"
          ? `分期第 ${installmentOccurrence.index}/${installmentOccurrence.totalCount} 期 · 查看全部`
          : `Installment ${installmentOccurrence.index}/${installmentOccurrence.totalCount} · All`
        : formatInstallmentPillLabel(
            item.installment,
            formatMoney(perPeriodBase, baseCurrency, locale),
            locale
          )
      : null;

  const recurringPillText =
    item.recurring && !item.installment && recurringSummary
      ? recurringOccurrence
        ? locale === "zh-TW"
          ? `定期 · ${formatRecurringRule(item.recurring, locale)} · 查看紀錄`
          : `Recurring · ${formatRecurringRule(item.recurring, locale)}`
        : formatRecurringPillLabel(
            item.recurring,
            formatMoney(item.baseAmount, baseCurrency, locale),
            recurringSummary.billed.length,
            recurringSummary.isEnded,
            locale
          )
      : null;

  const showActions = dragging || offsetX < -1;

  return (
    <div className="relative overflow-hidden select-none">
      {/* Revealed Amber Edit + Red Delete Actions Behind the Row */}
      <div
        aria-hidden={!showActions}
        className={cn(
          "absolute inset-y-0 right-0 flex items-stretch transition-opacity duration-150",
          showActions ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        style={{ width: actionWidth }}
      >
        {onOpenComments && (
          <button
            type="button"
            onClick={() => {
              setOffsetX(0);
              onOpenChange(false);
              onOpenComments(item);
            }}
            className="relative flex h-full flex-1 flex-col items-center justify-center gap-1 bg-sky-500 text-xs font-semibold text-white transition active:brightness-90"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{resolvedCommentLabel}</span>
            {unreadCommentCount > 0 && (
              <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-white ring-2 ring-sky-500" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onEdit(item);
          }}
          className="flex h-full flex-1 flex-col items-center justify-center gap-1 bg-amber-500 text-xs font-semibold text-white transition active:brightness-90"
        >
          <Pencil className="h-4 w-4" />
          <span>{editLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onRequestDelete(item);
          }}
          className="flex h-full flex-1 flex-col items-center justify-center gap-1 bg-[var(--fl-danger)] text-xs font-semibold text-white transition active:brightness-90"
        >
          <Trash2 className="h-4 w-4" />
          <span>{deleteLabel}</span>
        </button>
      </div>

      {/* Foreground Sliding Row + Collapsible Installment Drawer */}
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
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
        className="relative z-10 bg-[var(--fl-surface)]"
      >
        <div
          onClick={handleRowClick}
          className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 hover:bg-[var(--fl-surface-subtle)]/40"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg"
              style={{ backgroundColor: `${category.color}18` }}
            >
              {category.emoji}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-medium text-[var(--fl-text)]">
                  {item.title}
                </p>
                {installmentOccurrence && (
                  <span className="shrink-0 rounded-full bg-[var(--fl-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--fl-accent)]">
                    {installmentOccurrence.index}/{installmentOccurrence.totalCount}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--fl-text-muted)]">
                {sourceLedger && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fl-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-text)]">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: sourceLedger.accentColor }}
                    />
                    {locale === "zh-TW" ? sourceLedger.nameZh : sourceLedger.nameEn}
                  </span>
                )}
                <span>{locale === "zh-TW" ? category.nameZh : category.nameEn}</span>
                <span>·</span>
                <span>
                  {paymentEmoji} {paymentLabel}
                </span>
                {item.location && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5">
                      <MapPin className="h-3 w-3 shrink-0" />
                      {item.location}
                    </span>
                  </>
                )}
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <UserAvatar name={item.paidBy} avatarUrl={payerAvatarUrl} size="xs" />
                  <span>{item.paidBy}</span>
                </span>
                {onOpenComments && commentCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenComments(item);
                    }}
                    aria-label={resolvedCommentLabel}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition active:scale-95",
                      unreadCommentCount > 0
                        ? "bg-[var(--fl-accent-soft)] text-[var(--fl-accent)] ring-1 ring-[var(--fl-accent)]/35"
                        : "bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)] hover:text-[var(--fl-text)]"
                    )}
                  >
                    <MessageCircle className="h-3 w-3" />
                    <span className="tabular-nums">{commentCount}</span>
                    {unreadCommentCount > 0 && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--fl-accent)]" />
                    )}
                  </button>
                )}
              </div>
              {item.note && (
                <p className="mt-0.5 truncate text-[11px] text-[var(--fl-text-subtle)]">
                  {item.note}
                </p>
              )}
              {installmentPillText && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((prev) => !prev);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[var(--fl-accent)]/30 bg-[var(--fl-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--fl-accent)] transition active:scale-95"
                >
                  <span>{installmentPillText}</span>
                  {expanded ? (
                    <ChevronUp className="h-3 w-3 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3 w-3 shrink-0" />
                  )}
                </button>
              )}
              {recurringPillText && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((prev) => !prev);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[var(--fl-success)]/30 bg-[var(--fl-success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--fl-success)] transition active:scale-95"
                >
                  <Repeat className="h-3 w-3 shrink-0" />
                  <span>{recurringPillText}</span>
                  {expanded ? (
                    <ChevronUp className="h-3 w-3 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3 w-3 shrink-0" />
                  )}
                </button>
              )}
              {loanPillText && (
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-500">
                  <Landmark className="h-3 w-3 shrink-0" />
                  <span>{loanPillText}</span>
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold">
              {displayBaseAmount > 0
                ? `-${formatMoney(displayBaseAmount, baseCurrency, locale)}`
                : formatMoney(0, baseCurrency, locale)}
            </p>
            {item.currency !== baseCurrency && displayOrigAmount > 0 && (
              <p className="text-[11px] text-[var(--fl-text-muted)]">
                {formatMoney(displayOrigAmount, item.currency, locale)}
              </p>
            )}
            {loanSummary && !loanOccurrence && (
              <p className="text-[10px] text-[var(--fl-text-subtle)]">
                {loanSummary.isPaidOff
                  ? locale === "zh-TW"
                    ? "已結清"
                    : "Paid Off"
                  : loanSummary.paidCount === 0
                    ? locale === "zh-TW"
                      ? "尚未扣款"
                      : "Upcoming"
                    : locale === "zh-TW"
                      ? "累計已繳"
                      : "Paid so far"}
              </p>
            )}
            {loanOccurrence && (
              <p className="text-[10px] text-[var(--fl-text-subtle)]">
                {locale === "zh-TW" ? "餘額" : "Bal."}{" "}
                {formatMoney(loanOccurrence.remainingBalance, item.currency, locale)}
              </p>
            )}
            {item.installment && !installmentOccurrence && (
              <p className="text-[10px] text-[var(--fl-text-subtle)]">
                {locale === "zh-TW" ? "總金額" : "Total"}
              </p>
            )}
            {installmentOccurrence && (
              <p className="text-[10px] text-[var(--fl-text-subtle)]">
                {locale === "zh-TW" ? "總額" : "Tot."}{" "}
                {formatMoney(item.baseAmount, baseCurrency, locale)}
              </p>
            )}
            {item.recurring && !item.installment && !recurringOccurrence && recurringSummary && (
              <p className="text-[10px] text-[var(--fl-text-subtle)]">
                {recurringSummary.isEnded
                  ? locale === "zh-TW"
                    ? "已停止"
                    : "Ended"
                  : recurringSummary.billed.length === 0
                    ? locale === "zh-TW"
                      ? "尚未扣款"
                      : "Upcoming"
                    : locale === "zh-TW"
                      ? "累計至今"
                      : "Billed so far"}
              </p>
            )}
            {recurringOccurrence && item.recurring && (
              <p className="text-[10px] text-[var(--fl-text-subtle)]">
                {item.recurring.frequency === "yearly"
                  ? locale === "zh-TW"
                    ? "每年定期"
                    : "Yearly"
                  : locale === "zh-TW"
                    ? "每月定期"
                    : "Monthly"}
              </p>
            )}
          </div>
        </div>

        {/* Inline Expanded Installment Schedule */}
        {expanded && schedule.length > 0 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="border-t border-dashed border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/55 px-4 py-2"
          >
            <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--fl-text-subtle)]">
              <span>
                {locale === "zh-TW"
                  ? `購買日：${item.expenseDate}`
                  : `Purchased: ${item.expenseDate}`}
              </span>
              <span>
                {locale === "zh-TW" ? "總金額" : "Total"}{" "}
                {formatMoney(item.baseAmount, baseCurrency, locale)}
              </span>
            </div>
            <div className="divide-y divide-[var(--fl-border)]/60">
              {schedule.map((entry) => {
                const isCurrentOccurrence =
                  installmentOccurrence?.index === entry.index;
                return (
                  <div
                    key={entry.index}
                    className={cn(
                      "flex items-center justify-between py-1.5 text-xs",
                      isCurrentOccurrence
                        ? "font-semibold text-[var(--fl-accent)]"
                        : "text-[var(--fl-text-muted)]"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[10px]",
                          isCurrentOccurrence
                            ? "border-[var(--fl-accent)]/40 bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                            : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-subtle)]"
                        )}
                      >
                        {entry.index} / {entry.totalCount}
                      </span>
                      <span>{entry.date}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-semibold text-[var(--fl-text)]">
                        -{formatMoney(entry.baseAmount, baseCurrency, locale)}
                      </span>
                      {item.currency !== baseCurrency && (
                        <span className="ml-1.5 text-[10px] text-[var(--fl-text-subtle)]">
                          ({formatMoney(entry.amount, item.currency, locale)})
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Inline Expanded Recurring Billing History & Next Upcoming */}
        {expanded && item.recurring && !item.installment && recurringSummary && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="border-t border-dashed border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/55 px-4 py-2"
          >
            <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--fl-text-subtle)]">
              <span>
                {locale === "zh-TW"
                  ? `開始日：${item.expenseDate}${
                      item.recurring.endDate ? ` · 結束：${item.recurring.endDate}` : " · 無期限"
                    }`
                  : `Start: ${item.expenseDate}${
                      item.recurring.endDate ? ` · End: ${item.recurring.endDate}` : " · Ongoing"
                    }`}
              </span>
              <span>
                {formatMoney(item.baseAmount, baseCurrency, locale)}/
                {item.recurring.frequency === "yearly"
                  ? locale === "zh-TW"
                    ? "年"
                    : "yr"
                  : locale === "zh-TW"
                    ? "月"
                    : "mo"}
              </span>
            </div>
            <div className="max-h-56 divide-y divide-[var(--fl-border)]/60 overflow-y-auto">
              {recurringSummary.billed.map((entry) => {
                const isCurrentOccurrence =
                  recurringOccurrence?.date === entry.date;
                return (
                  <div
                    key={entry.date}
                    className={cn(
                      "flex items-center justify-between py-1.5 text-xs",
                      isCurrentOccurrence
                        ? "font-semibold text-[var(--fl-success)]"
                        : "text-[var(--fl-text-muted)]"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[10px]",
                          isCurrentOccurrence
                            ? "border-[var(--fl-success)]/40 bg-[var(--fl-success-soft)] text-[var(--fl-success)]"
                            : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-subtle)]"
                        )}
                      >
                        #{entry.index}
                      </span>
                      <span>{entry.date}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-semibold text-[var(--fl-text)]">
                        -{formatMoney(entry.baseAmount, baseCurrency, locale)}
                      </span>
                      {item.currency !== baseCurrency && (
                        <span className="ml-1.5 text-[10px] text-[var(--fl-text-subtle)]">
                          ({formatMoney(entry.amount, item.currency, locale)})
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {recurringOccurrence &&
                !recurringSummary.billed.some((b) => b.date === recurringOccurrence.date) && (
                  <div className="flex items-center justify-between py-1.5 text-xs font-semibold text-[var(--fl-success)]">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-[var(--fl-success)]/40 bg-[var(--fl-success-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--fl-success)]">
                        #{recurringOccurrence.index}
                      </span>
                      <span>{recurringOccurrence.date}</span>
                    </div>
                    <span className="font-semibold text-[var(--fl-text)]">
                      -{formatMoney(recurringOccurrence.baseAmount, baseCurrency, locale)}
                    </span>
                  </div>
                )}

              {recurringSummary.nextUpcoming &&
                recurringSummary.nextUpcoming.date !== recurringOccurrence?.date && (
                  <div className="flex items-center justify-between py-1.5 text-xs text-[var(--fl-text-subtle)]">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-[var(--fl-success)]/35 bg-[var(--fl-success-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--fl-success)]">
                        {locale === "zh-TW" ? "下期預告" : "Next"}
                      </span>
                      <span>{recurringSummary.nextUpcoming.date}</span>
                    </div>
                    <span>
                      -{formatMoney(recurringSummary.nextUpcoming.baseAmount, baseCurrency, locale)}
                    </span>
                  </div>
                )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
