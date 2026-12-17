"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Plus, Tag, Trash2, Users } from "lucide-react";
import { useI18n } from "@/i18n/context";
import type { Category, Locale } from "@/types/ledger";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const ACTION_WIDTH = 144;
const OPEN_THRESHOLD = 42;

function SwipeableCategoryRow({
  category,
  locale,
  editLabel,
  deleteLabel,
  isOpen,
  onOpenChange,
  onEdit,
  onRequestDelete,
}: {
  category: Category;
  locale: Locale;
  editLabel: string;
  deleteLabel: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (cat: Category) => void;
  onRequestDelete: (cat: Category) => void;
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
      if (lockRef.current === "horizontal") {
        setDragging(true);
      }
    }

    if (lockRef.current !== "horizontal") return;
    const raw = startOffsetRef.current + dx;
    setOffsetX(Math.min(0, Math.max(-ACTION_WIDTH - 14, raw)));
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
  const label = locale === "zh-TW" ? category.nameZh : category.nameEn;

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
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onEdit(category);
          }}
          className="flex h-full flex-1 items-center justify-center gap-1 bg-amber-500 text-xs font-semibold text-white transition active:brightness-90"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>{editLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onRequestDelete(category);
          }}
          className="flex h-full flex-1 items-center justify-center gap-1 bg-[var(--fl-danger)] text-xs font-semibold text-white transition active:brightness-90"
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
        className="relative z-10 flex items-center justify-between gap-2 bg-[var(--fl-bg)] px-3 py-2.5 text-sm"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm"
            style={{ backgroundColor: `${category.color}22` }}
          >
            {category.emoji}
          </span>
          <span className="truncate font-medium">{label}</span>
        </div>
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: category.color }}
        />
      </div>
    </div>
  );
}

interface CategoriesPanelProps {
  categories: Category[];
  hasFamily: boolean;
  onAdd: () => void;
  onEdit: (category: Category) => void;
  onDelete: (categoryId: string) => Promise<void> | void;
}

export function CategoriesPanel({
  categories,
  hasFamily,
  onAdd,
  onEdit,
  onDelete,
}: CategoriesPanelProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const customCategories = categories.filter((c) => c.isSystem === false);
  const builtInCategories = categories.filter((c) => c.isSystem !== false);

  return (
    <>
      <CollapsibleCard
        icon={<Tag className="h-4 w-4 text-[var(--fl-accent)]" />}
        title={t.settings.categories}
        summary={
          <Badge variant="muted">
            {customCategories.length > 0
              ? `${categories.length} (${customCategories.length} ${t.settings.customCategoriesCount})`
              : categories.length}
          </Badge>
        }
      >
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            {hasFamily ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--fl-success)]">
                <Users className="h-3.5 w-3.5" />
                {t.settings.categoryFamilySynced}
              </span>
            ) : (
              <span className="text-[11px] text-[var(--fl-text-subtle)]">
                {builtInCategories.length} {t.settings.categoryBuiltIn}
              </span>
            )}
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] bg-[var(--fl-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--fl-accent-fg)] shadow-xs transition active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.settings.addCategory}
            </button>
          </div>

          {customCategories.length === 0 ? (
            <p className="rounded-[var(--fl-radius-sm)] border border-dashed border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-4 text-center text-xs text-[var(--fl-text-subtle)]">
              {t.settings.categoryEmpty}
            </p>
          ) : (
            <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)]">
              {customCategories.map((cat) => (
                <SwipeableCategoryRow
                  key={cat.id}
                  category={cat}
                  locale={locale}
                  editLabel={t.loan.editRateBtn}
                  deleteLabel={t.expense.delete}
                  isOpen={openSwipeId === cat.id}
                  onOpenChange={(open) =>
                    setOpenSwipeId(
                      open ? cat.id : openSwipeId === cat.id ? null : openSwipeId
                    )
                  }
                  onEdit={onEdit}
                  onRequestDelete={(item) => setPendingDelete(item)}
                />
              ))}
            </div>
          )}

          {/* Compact Read-Only Built-In Overview */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--fl-text-subtle)]">
              {t.settings.categoryBuiltIn} ({builtInCategories.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {builtInCategories.map((cat) => (
                <span
                  key={cat.id}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-0.5 text-[11px] text-[var(--fl-text-muted)]"
                >
                  <span>{cat.emoji}</span>
                  <span>{locale === "zh-TW" ? cat.nameZh : cat.nameEn}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </CollapsibleCard>

      {mounted &&
        pendingDelete &&
        createPortal(
          <div
            onClick={() => !deleting && setPendingDelete(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
              <h2 className="text-base font-bold text-[var(--fl-text)]">
                {t.settings.categoryDeleteConfirmTitle}
              </h2>
              <div className="mt-2.5 flex items-center gap-2.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm font-medium text-[var(--fl-text)]">
                <span>{pendingDelete.emoji}</span>
                <span>
                  {locale === "zh-TW" ? pendingDelete.nameZh : pendingDelete.nameEn}
                </span>
              </div>
              <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
                {t.settings.categoryDeleteConfirmDesc}
              </p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setPendingDelete(null)}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={async () => {
                    setDeleting(true);
                    try {
                      await onDelete(pendingDelete.id);
                      setPendingDelete(null);
                    } finally {
                      setDeleting(false);
                    }
                  }}
                  className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
                >
                  {deleting ? "..." : t.expense.deleteConfirmAction}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
