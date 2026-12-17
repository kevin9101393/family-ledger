"use client";

import React, { useEffect, useRef, useState } from "react";
import { CreditCard, Pencil, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { PAYMENT_METHOD_TYPES } from "@/lib/payment-methods";
import type { Locale, PaymentMethodItem, PaymentMethodType } from "@/types/ledger";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const ACTION_WIDTH = 144;
const OPEN_THRESHOLD = 42;

interface SwipeablePaymentRowProps {
  method: PaymentMethodItem;
  locale: Locale;
  isEditing: boolean;
  editLabel: string;
  deleteLabel: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (method: PaymentMethodItem) => void;
  onRequestDelete: (method: PaymentMethodItem) => void;
}

function SwipeablePaymentRow({
  method,
  locale,
  isEditing,
  editLabel,
  deleteLabel,
  isOpen,
  onOpenChange,
  onEdit,
  onRequestDelete,
}: SwipeablePaymentRowProps) {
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

  const typeMeta = PAYMENT_METHOD_TYPES.find((x) => x.id === method.type);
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
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onEdit(method);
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
            onRequestDelete(method);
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
        className={cn(
          "relative z-10 flex items-center justify-between gap-2 bg-[var(--fl-bg)] px-3 py-2.5 text-sm",
          isEditing && "shadow-[inset_3px_0_0_0_var(--fl-accent)]"
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span>{typeMeta?.emoji ?? "💳"}</span>
          <span className="truncate font-medium">{method.name}</span>
        </div>
        <span className="shrink-0 text-[11px] text-[var(--fl-text-subtle)]">
          {locale === "zh-TW" ? typeMeta?.labelZh : typeMeta?.labelEn}
        </span>
      </div>
    </div>
  );
}

interface PaymentMethodsPanelProps {
  methods: PaymentMethodItem[];
  onAdd: (name: string, type: PaymentMethodType) => void;
  onUpdate: (id: string, name: string, type: PaymentMethodType) => void;
  onRemove: (id: string) => void;
}

export function PaymentMethodsPanel({
  methods,
  onAdd,
  onUpdate,
  onRemove,
}: PaymentMethodsPanelProps) {
  const { locale, t } = useI18n();
  const [name, setName] = useState("");
  const [type, setType] = useState<PaymentMethodType>("credit_card");
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<PaymentMethodType>("credit_card");
  const [pendingDelete, setPendingDelete] = useState<PaymentMethodItem | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (
      trimmed.toLowerCase() === "cash" ||
      trimmed === "現金" ||
      methods.some((m) => m.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      setName("");
      return;
    }
    onAdd(trimmed, type);
    setName("");
  };

  const handleStartEdit = (method: PaymentMethodItem) => {
    setEditingId(method.id);
    setEditName(method.name);
    setEditType(method.type);
  };

  const handleSaveEdit = () => {
    if (!editingId) return;
    const trimmed = editName.trim();
    if (!trimmed) return;
    if (
      trimmed.toLowerCase() === "cash" ||
      trimmed === "現金" ||
      methods.some(
        (m) => m.id !== editingId && m.name.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      return;
    }
    onUpdate(editingId, trimmed, editType);
    setEditingId(null);
    setEditName("");
  };

  return (
    <>
      <CollapsibleCard
        icon={<CreditCard className="h-4 w-4 text-[var(--fl-accent)]" />}
        title={t.settings.paymentMethods}
        summary={<Badge variant="muted">{methods.length + 1}</Badge>}
      >
        <div className="space-y-3.5">
          {/* Existing methods list (Cash always first & default; custom methods swipe left to delete) */}
          <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)]">
            <div className="flex items-center justify-between px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <span>💵</span>
                <span>{t.expense.cash}</span>
              </span>
              <span className="text-[11px] font-medium text-[var(--fl-text-subtle)]">
                {t.settings.defaultLabel}
              </span>
            </div>

            {methods.map((m) => (
              <SwipeablePaymentRow
                key={m.id}
                method={m}
                locale={locale}
                isEditing={editingId === m.id}
                editLabel={t.loan.editRateBtn}
                deleteLabel={t.expense.delete}
                isOpen={openSwipeId === m.id}
                onOpenChange={(open) =>
                  setOpenSwipeId(open ? m.id : openSwipeId === m.id ? null : openSwipeId)
                }
                onEdit={handleStartEdit}
                onRequestDelete={(item) => {
                  if (editingId === item.id) setEditingId(null);
                  setPendingDelete(item);
                }}
              />
            ))}
          </div>

          {/* Inline Edit Box */}
          {editingId && (
            <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/35 bg-[var(--fl-surface)] p-2.5">
              <p className="text-[11px] font-semibold text-[var(--fl-accent)]">
                {locale === "zh-TW" ? "編輯付款方式" : "Edit Payment Method"}
              </p>
              <div className="flex gap-2">
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as PaymentMethodType)}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[var(--fl-accent)]"
                >
                  {PAYMENT_METHOD_TYPES.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.emoji} {locale === "zh-TW" ? opt.labelZh : opt.labelEn}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveEdit();
                    }
                  }}
                  placeholder={t.settings.paymentMethodPlaceholder}
                  className="min-w-0 flex-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="rounded border border-[var(--fl-border)] px-3 py-1 text-[11px] font-medium text-[var(--fl-text-muted)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  disabled={!editName.trim()}
                  onClick={handleSaveEdit}
                  className="rounded bg-[var(--fl-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)] disabled:opacity-40"
                >
                  {t.loan.saveRateEdit}
                </button>
              </div>
            </div>
          )}

          {/* Add new payment method / credit card */}
          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="flex gap-2">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PaymentMethodType)}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2.5 py-2 text-xs font-medium outline-none focus:border-[var(--fl-accent)]"
              >
                {PAYMENT_METHOD_TYPES.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.emoji} {locale === "zh-TW" ? opt.labelZh : opt.labelEn}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.settings.paymentMethodPlaceholder}
                className="min-w-0 flex-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              />

              <button
                type="submit"
                disabled={!name.trim()}
                className="inline-flex shrink-0 items-center gap-1 rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] px-3 py-2 text-xs font-semibold text-[var(--fl-accent-fg)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.settings.addPaymentMethod}
              </button>
            </div>
          </form>
        </div>
      </CollapsibleCard>

      {/* Delete Payment Method Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]">
          <div className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]">
            <h2 className="text-base font-bold text-[var(--fl-text)]">
              {locale === "zh-TW" ? "確認移除付款方式？" : "Remove payment method?"}
            </h2>
            <p className="mt-2.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm font-medium text-[var(--fl-text)]">
              {pendingDelete.name}
            </p>
            <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
              {locale === "zh-TW"
                ? "既有的消費紀錄仍會保留此付款方式名稱。"
                : "Existing expenses using this method will keep their saved label."}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              >
                {t.ai.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemove(pendingDelete.id);
                  setPendingDelete(null);
                }}
                className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98]"
              >
                {t.expense.deleteConfirmAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
