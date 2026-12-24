"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, MessageCircle, Pencil, Repeat, Trash2 } from "lucide-react";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  computeIncomeTotals,
  formatIncomeRecurringLabel,
  getIncomeTypeCopy,
  getIncomeTypeMeta,
  type IncomeOccurrence,
  type IncomeRecurringSummary,
} from "@/lib/incomes";
import { UserAvatar } from "@/components/ui/user-avatar";
import { cn } from "@/lib/utils";
import type { Income, Ledger, Locale } from "@/types/ledger";

const DUAL_ACTION_WIDTH = 152;
const TRIPLE_ACTION_WIDTH = 216;
const OPEN_THRESHOLD = 44;

interface SwipeableIncomeRowProps {
  income: Income;
  occurrence?: IncomeOccurrence;
  recurringSummary?: IncomeRecurringSummary;
  sourceLedger?: Ledger;
  recipientAvatarUrl?: string | null;
  baseCurrency: CurrencyCode;
  locale: Locale;
  editLabel: string;
  deleteLabel: string;
  commentLabel?: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (income: Income) => void;
  onRequestDelete: (income: Income) => void;
  commentCount?: number;
  unreadCommentCount?: number;
  onOpenComments?: (income: Income) => void;
}

export function SwipeableIncomeRow({
  income,
  occurrence,
  recurringSummary,
  sourceLedger,
  recipientAvatarUrl,
  baseCurrency,
  locale,
  editLabel,
  deleteLabel,
  commentLabel,
  isOpen,
  onOpenChange,
  onEdit,
  onRequestDelete,
  commentCount = 0,
  unreadCommentCount = 0,
  onOpenComments,
}: SwipeableIncomeRowProps) {
  const actionWidth = onOpenComments ? TRIPLE_ACTION_WIDTH : DUAL_ACTION_WIDTH;
  const resolvedCommentLabel = commentLabel ?? (locale === "zh-TW" ? "留言" : "Comment");
  const [offsetX, setOffsetX] = useState(isOpen ? -actionWidth : 0);
  const [dragging, setDragging] = useState(false);
  const [expanded, setExpanded] = useState(false);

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

  const meta = getIncomeTypeMeta(income.incomeType);
  const typeCopy = getIncomeTypeCopy(income.incomeType, locale);
  const hasPayslipBreakdown =
    income.incomeType === "salary" ||
    income.earnings.length > 0 ||
    income.deductions.length > 0;
  const totals = computeIncomeTotals(
    income.baseAmountRaw,
    income.earnings,
    income.deductions,
    income.exchangeRate
  );
  const displayNet = recurringSummary
    ? recurringSummary.totalNetAmount
    : (occurrence?.netAmount ?? totals.netAmount);
  const displayBaseNet = recurringSummary
    ? recurringSummary.totalBaseNetAmount
    : (occurrence?.baseNetAmount ?? totals.baseNetAmount);

  const hasBreakdown =
    income.earnings.length > 0 ||
    income.deductions.length > 0 ||
    Boolean(income.payer) ||
    Boolean(income.depositAccount) ||
    Boolean(income.note) ||
    Boolean(income.recurring);

  const showActions = dragging || offsetX < -1;

  return (
    <div className="relative overflow-hidden select-none">
      {/* Revealed Left-Swipe Actions: Comment (sky) + Edit (amber) + Delete (red) */}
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
              onOpenComments(income);
            }}
            className="relative flex h-full flex-1 flex-col items-center justify-center gap-0.5 bg-sky-500 text-xs font-semibold text-white active:brightness-90"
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
            onEdit(income);
          }}
          className="flex h-full flex-1 flex-col items-center justify-center gap-0.5 bg-amber-500 text-xs font-semibold text-white active:brightness-90"
        >
          <Pencil className="h-4 w-4" />
          <span>{editLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onRequestDelete(income);
          }}
          className="flex h-full flex-1 flex-col items-center justify-center gap-0.5 bg-[var(--fl-danger)] text-xs font-semibold text-white active:brightness-90"
        >
          <Trash2 className="h-4 w-4" />
          <span>{deleteLabel}</span>
        </button>
      </div>

      {/* Main Foreground Row */}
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
          if (didSwipeRef.current) return;
          if (isOpen) {
            onOpenChange(false);
            return;
          }
          if (hasBreakdown) {
            setExpanded((v) => !v);
          } else {
            onEdit(income);
          }
        }}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
        className="relative z-10 cursor-pointer bg-[var(--fl-surface)] px-3.5 py-3 active:bg-[var(--fl-surface-subtle)]/70"
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-lg"
              style={{ backgroundColor: `${meta.color}20` }}
            >
              {meta.emoji}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-semibold text-[var(--fl-text)]">
                  {income.title}
                </p>
                {income.recurring && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--fl-success-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--fl-success)]">
                    <Repeat className="h-2.5 w-2.5" />
                    {recurringSummary
                      ? `×${recurringSummary.billedCount}`
                      : income.recurring.frequency === "yearly"
                        ? locale === "zh-TW"
                          ? "年領"
                          : "Yr"
                        : locale === "zh-TW"
                          ? "月領"
                          : "Mo"}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--fl-text-muted)]">
                {sourceLedger && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fl-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-text)]">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: sourceLedger.accentColor }}
                    />
                    {locale === "zh-TW" ? sourceLedger.nameZh : sourceLedger.nameEn}
                  </span>
                )}
                <span className="rounded-full bg-[var(--fl-success-soft)] px-1.5 py-0.25 text-[10px] font-semibold text-[var(--fl-success)]">
                  {locale === "zh-TW" ? meta.labelZh : meta.labelEn}
                </span>
                <span className="inline-flex items-center gap-1">
                  <UserAvatar
                    name={income.receivedBy}
                    avatarUrl={recipientAvatarUrl}
                    size="xs"
                  />
                  <span>{income.receivedBy}</span>
                </span>
                {income.depositAccount && (
                  <span className="truncate">· {income.depositAccount}</span>
                )}
                {onOpenComments && commentCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenComments(income);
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
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-sm font-bold text-[var(--fl-success)] tabular-nums">
              +{formatMoney(displayNet, income.currency, locale)}
            </p>
            <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[var(--fl-text-muted)] tabular-nums">
              {income.currency !== baseCurrency ? (
                <span>≈ +{formatMoney(displayBaseNet, baseCurrency, locale)}</span>
              ) : totals.deductionsTotal > 0 || totals.earningsTotal > 0 ? (
                <span>
                  {locale === "zh-TW" ? "應發" : "Gross"}{" "}
                  {formatMoney(totals.grossAmount, income.currency, locale)}
                </span>
              ) : income.incomeType === "salary" ? (
                <span>{locale === "zh-TW" ? "實領" : "Net"}</span>
              ) : null}
              {hasBreakdown &&
                (expanded ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                ))}
            </div>
          </div>
        </div>

        {/* Expandable Details / Itemized Payslip Drawer */}
        {expanded && hasBreakdown && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fl-pop-card mt-2.5 space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3 text-xs"
          >
            {hasPayslipBreakdown && (
              <>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold tracking-wide text-[var(--fl-text-subtle)] uppercase">
                    {locale === "zh-TW" ? "本薪與加項 (+)" : "Base & Earnings (+)"}
                  </p>
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="text-[var(--fl-text-muted)]">
                      {locale === "zh-TW" ? "名目 / 本薪" : "Base / Nominal"}
                    </span>
                    <span className="font-semibold text-[var(--fl-text)]">
                      {formatMoney(totals.baseAmountRaw, income.currency, locale)}
                    </span>
                  </div>
                  {income.earnings.map((row) => (
                    <div key={row.id} className="flex items-center justify-between tabular-nums">
                      <span className="text-[var(--fl-text-muted)]">+ {row.label}</span>
                      <span className="font-semibold text-[var(--fl-success)]">
                        +{formatMoney(row.amount, income.currency, locale)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-dashed border-[var(--fl-border)] pt-1 font-semibold tabular-nums">
                    <span>{locale === "zh-TW" ? "應發總額" : "Gross Pay"}</span>
                    <span>{formatMoney(totals.grossAmount, income.currency, locale)}</span>
                  </div>
                </div>

                {income.deductions.length > 0 && (
                  <div className="space-y-1 pt-0.5">
                    <p className="text-[10px] font-bold tracking-wide text-[var(--fl-text-subtle)] uppercase">
                      {locale === "zh-TW" ? "扣項 (-)" : "Deductions (-)"}
                    </p>
                    {income.deductions.map((row) => (
                      <div key={row.id} className="flex items-center justify-between tabular-nums">
                        <span className="text-[var(--fl-text-muted)]">- {row.label}</span>
                        <span className="font-semibold text-[var(--fl-danger)]">
                          -{formatMoney(row.amount, income.currency, locale)}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between border-t border-dashed border-[var(--fl-border)] pt-1 font-semibold tabular-nums">
                      <span>{locale === "zh-TW" ? "扣項合計" : "Total Deductions"}</span>
                      <span className="text-[var(--fl-danger)]">
                        -{formatMoney(totals.deductionsTotal, income.currency, locale)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-[var(--fl-border)] pt-1.5 text-xs font-bold tabular-nums">
                  <span className="text-[var(--fl-success)]">
                    {locale === "zh-TW" ? "實領淨額" : "Net Pay (Take-Home)"}
                  </span>
                  <span className="text-[var(--fl-success)]">
                    +{formatMoney(totals.netAmount, income.currency, locale)}
                  </span>
                </div>
              </>
            )}

            {(income.payer || income.depositAccount || income.recurring || income.note) && (
              <div
                className={cn(
                  "space-y-0.5 text-[11px] text-[var(--fl-text-muted)]",
                  hasPayslipBreakdown && "border-t border-[var(--fl-border)] pt-1.5"
                )}
              >
                {income.payer && (
                  <p>
                    {typeCopy.payerLabelShort}
                    {locale === "zh-TW" ? "：" : ": "}
                    <span className="text-[var(--fl-text)]">{income.payer}</span>
                  </p>
                )}
                {income.depositAccount && (
                  <p>
                    {typeCopy.depositAccountLabelShort}
                    {locale === "zh-TW" ? "：" : ": "}
                    <span className="text-[var(--fl-text)]">{income.depositAccount}</span>
                  </p>
                )}
                {income.recurring && (
                  <p>{formatIncomeRecurringLabel(income.recurring, locale)}</p>
                )}
                {income.note && <p>{income.note}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
