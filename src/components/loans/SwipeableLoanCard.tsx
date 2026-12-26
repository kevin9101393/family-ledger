"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { GripVertical, Landmark, Lock, MessageCircle, Pencil, Trash2, Users } from "lucide-react";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { summarizeLoan } from "@/lib/loans";
import { AnimatedBar } from "@/components/ui/animated-bar";
import { Badge } from "@/components/ui/badge";
import type { Loan, Locale } from "@/types/ledger";
import { cn } from "@/lib/utils";

const SINGLE_ACTION_WIDTH = 80;
const DUAL_ACTION_WIDTH = 152;
const TRIPLE_ACTION_WIDTH = 216;

interface SwipeableLoanCardProps {
  loan: Loan;
  isOwner: boolean;
  baseCurrency: CurrencyCode;
  locale: Locale;
  sharedLabel: string;
  privateLabel: string;
  syncToggleLabel: string;
  deleteLabel: string;
  editLabel: string;
  commentLabel?: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onInspect: (loan: Loan) => void;
  onEdit: (loan: Loan) => void;
  onToggleSync: (loan: Loan) => void;
  onRequestDelete: (loan: Loan) => void;
  commentCount?: number;
  unreadCommentCount?: number;
  onOpenComments?: (loan: Loan) => void;
  canReorder?: boolean;
  isDragging?: boolean;
  isAnyDragging?: boolean;
  dragOffsetY?: number;
  onArmDrag?: (clientX: number, clientY: number) => void;
  onCancelArmDrag?: () => void;
  onCheckArmMove?: (clientX: number, clientY: number) => void;
  justDraggedUntilRef?: React.MutableRefObject<number>;
}

export function SwipeableLoanCard({
  loan,
  isOwner,
  baseCurrency,
  locale,
  sharedLabel,
  privateLabel,
  syncToggleLabel,
  deleteLabel,
  editLabel,
  commentLabel,
  isOpen,
  onOpenChange,
  onInspect,
  onEdit,
  onToggleSync,
  onRequestDelete,
  commentCount = 0,
  unreadCommentCount = 0,
  onOpenComments,
  canReorder = false,
  isDragging = false,
  isAnyDragging = false,
  dragOffsetY = 0,
  onArmDrag,
  onCancelArmDrag,
  onCheckArmMove,
  justDraggedUntilRef,
}: SwipeableLoanCardProps) {
  const actionCount = (onOpenComments ? 1 : 0) + 1 + (isOwner ? 1 : 0);
  const actionWidth =
    actionCount >= 3
      ? TRIPLE_ACTION_WIDTH
      : actionCount === 2
        ? DUAL_ACTION_WIDTH
        : SINGLE_ACTION_WIDTH;
  const openThreshold = actionCount >= 2 ? 44 : 36;
  const resolvedCommentLabel = commentLabel ?? (locale === "zh-TW" ? "留言" : "Comment");

  const [offsetX, setOffsetX] = useState(isOpen ? -actionWidth : 0);
  const [swiping, setSwiping] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const didSwipeRef = useRef(false);
  const pointerActiveRef = useRef(false);

  const summary = useMemo(
    () => summarizeLoan(loan, baseCurrency),
    [loan, baseCurrency]
  );

  useEffect(() => {
    if (!swiping) {
      setOffsetX(isOpen ? -actionWidth : 0);
    }
  }, [isOpen, swiping, actionWidth]);

  useEffect(() => {
    if (isDragging) {
      pointerActiveRef.current = false;
      lockRef.current = null;
      didSwipeRef.current = false;
      setSwiping(false);
      setOffsetX(0);
    }
  }, [isDragging]);

  const handleStart = (
    clientX: number,
    clientY: number,
    target: EventTarget | null
  ) => {
    if (isAnyDragging) return;
    const el = target instanceof HTMLElement ? target : null;
    const hitNoDragControl = Boolean(el?.closest("[data-no-drag='true']"));

    if (canReorder && !isOpen && !hitNoDragControl) {
      onArmDrag?.(clientX, clientY);
    }

    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -actionWidth : 0;
    lockRef.current = null;
    didSwipeRef.current = false;
    pointerActiveRef.current = true;
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (isDragging || isAnyDragging) return;
    onCheckArmMove?.(clientX, clientY);
    if (!pointerActiveRef.current) return;
    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;

    if (lockRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      onCancelArmDrag?.();
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      if (lockRef.current === "horizontal") {
        setSwiping(true);
        didSwipeRef.current = true;
      }
    }

    if (lockRef.current !== "horizontal") return;
    const raw = startOffsetRef.current + dx;
    setOffsetX(Math.min(0, Math.max(-actionWidth - 16, raw)));
  };

  const handleEnd = () => {
    onCancelArmDrag?.();
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;

    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -openThreshold;
      setSwiping(false);
      setOffsetX(shouldOpen ? -actionWidth : 0);
      onOpenChange(shouldOpen);
    }
    lockRef.current = null;
  };

  const handleCardClick = () => {
    if (justDraggedUntilRef && Date.now() < justDraggedUntilRef.current) {
      return;
    }
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    if (isOpen) {
      onOpenChange(false);
      return;
    }
    onInspect(loan);
  };

  const activePayment = summary.nextPayment?.payment ?? summary.firstAmortPayment;

  const showActions = !isDragging && (swiping || offsetX < -1);

  return (
    <div
      style={{
        transform: isDragging ? `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` : undefined,
        transition: isDragging
          ? "box-shadow 160ms ease"
          : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease",
        WebkitTouchCallout: "none",
      }}
      onContextMenu={(e) => {
        if (canReorder) e.preventDefault();
      }}
      className={cn(
        "relative overflow-hidden rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface)] shadow-[var(--fl-shadow-card)] select-none",
        isDragging &&
          "z-30 cursor-grabbing border-[var(--fl-accent)]/70 shadow-[0_16px_36px_rgba(0,0,0,0.32)] ring-2 ring-[var(--fl-accent)]/55"
      )}
    >
      {/* Revealed Sky Comment + Amber Edit + Red Delete Actions */}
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
              onOpenComments(loan);
            }}
            className="relative flex h-full flex-1 flex-col items-center justify-center gap-1 bg-sky-500 text-xs font-semibold text-white transition active:brightness-90"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{resolvedCommentLabel}</span>
            {unreadCommentCount > 0 && (
              <span className="absolute top-3 right-2.5 h-2 w-2 rounded-full bg-white ring-2 ring-sky-500" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onEdit(loan);
          }}
          className="flex h-full flex-1 flex-col items-center justify-center gap-1 bg-amber-500 text-xs font-semibold text-white transition active:brightness-90"
        >
          <Pencil className="h-4 w-4" />
          <span>{editLabel}</span>
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => {
              setOffsetX(0);
              onOpenChange(false);
              onRequestDelete(loan);
            }}
            className="flex h-full flex-1 flex-col items-center justify-center gap-1 bg-[var(--fl-danger)] text-xs font-semibold text-white transition active:brightness-90"
          >
            <Trash2 className="h-4 w-4" />
            <span>{deleteLabel}</span>
          </button>
        )}
      </div>

      {/* Foreground Sliding Card */}
      <div
        onTouchStart={(e) =>
          handleStart(e.touches[0].clientX, e.touches[0].clientY, e.target)
        }
        onTouchMove={(e) => handleMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handleEnd}
        onTouchCancel={handleEnd}
        onMouseDown={(e) => {
          if (e.button === 0) handleStart(e.clientX, e.clientY, e.target);
        }}
        onMouseMove={(e) => handleMove(e.clientX, e.clientY)}
        onMouseUp={handleEnd}
        onMouseLeave={() => {
          if (!isDragging) handleEnd();
        }}
        onClick={handleCardClick}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: swiping ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: isDragging ? "none" : "pan-y",
        }}
        className="relative z-10 cursor-pointer space-y-3 bg-[var(--fl-surface)] p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            {canReorder && (
              <GripVertical
                className={cn(
                  "-ml-1 h-4 w-4 shrink-0 transition-colors",
                  isDragging ? "text-[var(--fl-accent)]" : "text-[var(--fl-text-subtle)]/55"
                )}
              />
            )}
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
              <Landmark className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--fl-text)]">
                {loan.name}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--fl-text-muted)]">
                <span className={summary.currentAnnualRate !== loan.annualRate ? "font-semibold text-[var(--fl-warning)]" : ""}>
                  {summary.currentAnnualRate}%
                </span>
                <span>·</span>
                <span>
                  {loan.repaymentMethod === "equal_payment"
                    ? locale === "zh-TW"
                      ? "本息平均"
                      : "Equal Pmt"
                    : locale === "zh-TW"
                      ? "本金平均"
                      : "Equal Prin."}
                </span>
                {summary.isInGracePeriod && (
                  <>
                    <span>·</span>
                    <span className="font-semibold text-[var(--fl-warning)]">
                      {locale === "zh-TW" ? "寬限期" : "Grace"}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {onOpenComments && commentCount > 0 && (
              <button
                type="button"
                data-no-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenComments(loan);
                }}
                aria-label={resolvedCommentLabel}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition active:scale-95",
                  unreadCommentCount > 0
                    ? "border-[var(--fl-accent)]/40 bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                    : "border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)]"
                )}
              >
                <MessageCircle className="h-3 w-3" />
                <span className="tabular-nums">{commentCount}</span>
                {unreadCommentCount > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--fl-accent)]" />
                )}
              </button>
            )}
            <Badge variant={loan.isShared ? "success" : "muted"} className="text-[10px]">
              {loan.isShared ? (
                <>
                  <Users className="h-3 w-3" />
                  {sharedLabel}
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" />
                  {privateLabel}
                </>
              )}
            </Badge>
          </div>
        </div>

        {/* Progress Bar */}
        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--fl-text-muted)]">
              {locale === "zh-TW" ? "剩餘本金" : "Remaining"}{" "}
              <strong className="text-[var(--fl-text)]">
                {formatMoney(summary.remainingPrincipal, loan.currency, locale)}
              </strong>
            </span>
            <span className="font-semibold text-[var(--fl-accent)]">
              {summary.progressPct}% ({summary.paidCount}/{summary.totalPeriods})
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
            <AnimatedBar
              percent={summary.progressPct}
              delayMs={80}
              className="rounded-full bg-[var(--fl-accent)]"
            />
          </div>
        </div>

        {/* Compact 3-Column Side Info */}
        <div className="grid grid-cols-3 gap-2 border-t border-[var(--fl-border)] pt-2.5 text-[11px]">
          <div>
            <p className="text-[10px] text-[var(--fl-text-subtle)]">
              {locale === "zh-TW" ? "每月應繳" : "Monthly"}
            </p>
            <p className="font-semibold text-[var(--fl-text)]">
              {formatMoney(activePayment, loan.currency, locale)}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-[var(--fl-text-subtle)]">
              {locale === "zh-TW" ? "預估總利息" : "Total Int."}
            </p>
            <p className="font-semibold text-[var(--fl-warning)]">
              {formatMoney(summary.totalInterest, loan.currency, locale)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-[var(--fl-text-subtle)]">
              {locale === "zh-TW" ? "預計結清" : "Payoff"}
            </p>
            <p className="font-semibold text-[var(--fl-text)]">
              {summary.payoffDate.slice(0, 7)}
            </p>
          </div>
        </div>

        {/* Family Sync Toggle Row (Owner Only) */}
        {isOwner && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between border-t border-[var(--fl-border)] pt-2.5 text-xs"
          >
            <span className="text-[var(--fl-text-muted)]">{syncToggleLabel}</span>
            <button
              type="button"
              data-no-drag="true"
              role="switch"
              aria-checked={loan.isShared}
              onClick={() => onToggleSync(loan)}
              className={cn(
                "relative inline-flex h-5 w-9 items-center rounded-full transition-colors",
                loan.isShared ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                  loan.isShared ? "translate-x-4" : "translate-x-0.5"
                )}
              />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
