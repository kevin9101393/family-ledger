"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Landmark, RotateCcw, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { LedgerIcon } from "@/lib/ledger-icons";
import { TRASH_RETENTION_DAYS } from "@/lib/supabase/repository";
import type { Category, Expense, Ledger, Loan } from "@/types/ledger";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const ACTION_WIDTH = 86;
const OPEN_THRESHOLD = 38;

type UnifiedTrashItem =
  | {
      kind: "expense";
      id: string;
      deletedAt: string;
      title: string;
      subtitle: string;
      emoji: string;
      color: string;
      expense: Expense;
    }
  | {
      kind: "ledger";
      id: string;
      deletedAt: string;
      title: string;
      subtitle: string;
      icon: string;
      color: string;
      ledger: Ledger;
    }
  | {
      kind: "loan";
      id: string;
      deletedAt: string;
      title: string;
      subtitle: string;
      loan: Loan;
    };

function daysLeftForTrash(deletedAt: string): number {
  const ts = Date.parse(deletedAt);
  if (!Number.isFinite(ts)) return TRASH_RETENTION_DAYS;
  const elapsedDays = Math.floor((Date.now() - ts) / 86_400_000);
  return Math.max(0, TRASH_RETENTION_DAYS - elapsedDays);
}

function SwipeableTrashRow({
  item,
  typeLabel,
  daysLeftLabel,
  restoreLabel,
  deleteLabel,
  busy,
  isOpen,
  onOpenChange,
  onRestore,
  onDeleteForever,
}: {
  item: UnifiedTrashItem;
  typeLabel: string;
  daysLeftLabel: string;
  restoreLabel: string;
  deleteLabel: string;
  busy: boolean;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRestore: () => void;
  onDeleteForever: () => void;
}) {
  const [offsetX, setOffsetX] = useState(isOpen ? -ACTION_WIDTH : 0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!dragging) {
      setOffsetX(isOpen ? -ACTION_WIDTH : 0);
    }
  }, [isOpen, dragging]);

  const handleStart = (clientX: number, clientY: number) => {
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -ACTION_WIDTH : 0;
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
    setOffsetX(Math.min(0, Math.max(-ACTION_WIDTH - 14, startOffsetRef.current + dx)));
  };

  const handleEnd = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -OPEN_THRESHOLD;
      setDragging(false);
      setOffsetX(shouldOpen ? -ACTION_WIDTH : 0);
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
        style={{ width: ACTION_WIDTH }}
      >
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onDeleteForever();
          }}
          className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-[var(--fl-danger)] text-[11px] font-semibold text-white active:brightness-90 disabled:opacity-50"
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
          transition: dragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
        className="relative z-10 flex items-center justify-between gap-2 bg-[var(--fl-bg)] px-3 py-2.5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {item.kind === "expense" && (
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm"
              style={{ backgroundColor: `${item.color}22` }}
            >
              {item.emoji}
            </span>
          )}
          {item.kind === "ledger" && (
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: item.color }}
            >
              <LedgerIcon name={item.icon} className="h-4 w-4" />
            </span>
          )}
          {item.kind === "loan" && (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
              <Landmark className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[var(--fl-text)]">
              {item.title}
            </p>
            <p className="truncate text-[10px] text-[var(--fl-text-muted)]">
              {typeLabel} · {item.subtitle} · {daysLeftLabel}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onRestore();
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)]/40 bg-[var(--fl-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-accent)] transition active:scale-95 disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" />
          <span>{restoreLabel}</span>
        </button>
      </div>
    </div>
  );
}

interface TrashPanelProps {
  trashedExpenses: Expense[];
  trashedLedgers: Ledger[];
  trashedLoans: Loan[];
  categories: Category[];
  baseCurrency: CurrencyCode;
  onRestoreExpense: (expense: Expense) => Promise<void> | void;
  onRestoreLedger: (ledger: Ledger) => Promise<void> | void;
  onRestoreLoan: (loan: Loan) => Promise<void> | void;
  onPermanentDeleteExpense: (expenseId: string) => Promise<void> | void;
  onPermanentDeleteLedger: (ledgerId: string) => Promise<void> | void;
  onPermanentDeleteLoan: (loanId: string) => Promise<void> | void;
  onEmptyTrash: () => Promise<void> | void;
}

export function TrashPanel({
  trashedExpenses,
  trashedLedgers,
  trashedLoans,
  categories,
  baseCurrency,
  onRestoreExpense,
  onRestoreLedger,
  onRestoreLoan,
  onPermanentDeleteExpense,
  onPermanentDeleteLedger,
  onPermanentDeleteLoan,
  onEmptyTrash,
}: TrashPanelProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [openSwipeKey, setOpenSwipeKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);
  const [emptying, setEmptying] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const items: UnifiedTrashItem[] = useMemo(() => {
    const list: UnifiedTrashItem[] = [];
    for (const e of trashedExpenses) {
      const cat =
        categories.find((c) => c.id === e.categoryId) ??
        categories.find((c) => c.slug === "other");
      list.push({
        kind: "expense",
        id: e.id,
        deletedAt: e.deletedAt || new Date().toISOString(),
        title: e.title || (locale === "zh-TW" ? "消費" : "Expense"),
        subtitle: `${formatMoney(e.amount, e.currency || baseCurrency, locale)} (${e.expenseDate})`,
        emoji: cat?.emoji || "✨",
        color: cat?.color || "#64748b",
        expense: e,
      });
    }
    for (const l of trashedLedgers) {
      list.push({
        kind: "ledger",
        id: l.id,
        deletedAt: l.deletedAt || new Date().toISOString(),
        title: locale === "zh-TW" ? l.nameZh : l.nameEn,
        subtitle: l.defaultEntryCurrency,
        icon: l.icon,
        color: l.accentColor,
        ledger: l,
      });
    }
    for (const loan of trashedLoans) {
      list.push({
        kind: "loan",
        id: loan.id,
        deletedAt: loan.deletedAt || new Date().toISOString(),
        title: loan.name,
        subtitle: formatMoney(loan.principal, loan.currency, locale),
        loan,
      });
    }
    return list.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }, [trashedExpenses, trashedLedgers, trashedLoans, categories, baseCurrency, locale]);

  return (
    <>
      <CollapsibleCard
        icon={<Trash2 className="h-4 w-4 text-[var(--fl-danger)]" />}
        title={t.settings.trashTitle}
        summary={
          <Badge variant={items.length > 0 ? "accent" : "muted"}>
            {items.length}
          </Badge>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] leading-relaxed text-[var(--fl-text-muted)]">
              {t.settings.trashHint}
            </p>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmEmptyOpen(true)}
                className="shrink-0 rounded-[var(--fl-radius-sm)] border border-[var(--fl-danger)]/40 bg-[var(--fl-danger-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-danger)] active:scale-95"
              >
                {t.settings.trashEmptyBtn}
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="rounded-[var(--fl-radius-sm)] border border-dashed border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-4 text-center text-xs text-[var(--fl-text-subtle)]">
              {t.settings.trashEmpty}
            </p>
          ) : (
            <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)]">
              {items.map((item) => {
                const key = `${item.kind}-${item.id}`;
                const days = daysLeftForTrash(item.deletedAt);
                const daysText =
                  locale === "zh-TW"
                    ? `剩 ${days} ${t.settings.trashDaysLeft}`
                    : `${days}${t.settings.trashDaysLeft}`;
                const typeLabel =
                  item.kind === "expense"
                    ? t.settings.trashTypeExpense
                    : item.kind === "ledger"
                      ? t.settings.trashTypeLedger
                      : t.settings.trashTypeLoan;

                return (
                  <SwipeableTrashRow
                    key={key}
                    item={item}
                    typeLabel={typeLabel}
                    daysLeftLabel={daysText}
                    restoreLabel={t.settings.trashRestore}
                    deleteLabel={t.settings.trashDeleteForever}
                    busy={busyKey === key}
                    isOpen={openSwipeKey === key}
                    onOpenChange={(open) =>
                      setOpenSwipeKey(
                        open ? key : openSwipeKey === key ? null : openSwipeKey
                      )
                    }
                    onRestore={async () => {
                      setBusyKey(key);
                      try {
                        if (item.kind === "expense") await onRestoreExpense(item.expense);
                        else if (item.kind === "ledger") await onRestoreLedger(item.ledger);
                        else await onRestoreLoan(item.loan);
                      } finally {
                        setBusyKey(null);
                      }
                    }}
                    onDeleteForever={async () => {
                      setBusyKey(key);
                      try {
                        if (item.kind === "expense")
                          await onPermanentDeleteExpense(item.id);
                        else if (item.kind === "ledger")
                          await onPermanentDeleteLedger(item.id);
                        else await onPermanentDeleteLoan(item.id);
                      } finally {
                        setBusyKey(null);
                      }
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>
      </CollapsibleCard>

      {mounted &&
        confirmEmptyOpen &&
        createPortal(
          <div
            onClick={() => !emptying && setConfirmEmptyOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
              <h2 className="text-base font-bold text-[var(--fl-text)]">
                {t.settings.trashEmptyConfirmTitle}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--fl-text-muted)]">
                {t.settings.trashEmptyConfirmDesc}
              </p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={emptying}
                  onClick={() => setConfirmEmptyOpen(false)}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  disabled={emptying}
                  onClick={async () => {
                    setEmptying(true);
                    try {
                      await onEmptyTrash();
                      setConfirmEmptyOpen(false);
                    } finally {
                      setEmptying(false);
                    }
                  }}
                  className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
                >
                  {emptying ? "..." : t.settings.trashEmptyBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
