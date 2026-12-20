"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, Calendar, CreditCard, Pencil, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/context";
import {
  getNextCardDueDate,
  PAYMENT_METHOD_TYPES,
} from "@/lib/payment-methods";
import {
  getReminderTriggerDateTime,
  normalizeRecurringReminders,
  normalizeReminderTime,
} from "@/lib/recurring";
import type {
  Locale,
  PaymentMethodItem,
  PaymentMethodType,
  RecurringReminderRule,
} from "@/types/ledger";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const ACTION_WIDTH = 144;
const OPEN_THRESHOLD = 42;
const REMINDER_ACTION_WIDTH = 128;

export interface PaymentMethodFormInput {
  name: string;
  type: PaymentMethodType;
  paymentDueDay?: number | null;
  reminders?: RecurringReminderRule[];
}

interface SwipeableCardReminderRowProps {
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
}

function SwipeableCardReminderRow({
  label,
  nextFireText,
  isEditing,
  editLabel,
  deleteLabel,
  isOpen,
  onOpenChange,
  onEdit,
  onRemove,
}: SwipeableCardReminderRowProps) {
  const [offsetX, setOffsetX] = useState(isOpen ? -REMINDER_ACTION_WIDTH : 0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!dragging) {
      setOffsetX(isOpen ? -REMINDER_ACTION_WIDTH : 0);
    }
  }, [isOpen, dragging]);

  const handleStart = (clientX: number, clientY: number) => {
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -REMINDER_ACTION_WIDTH : 0;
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
    setOffsetX(Math.min(0, Math.max(-REMINDER_ACTION_WIDTH - 12, raw)));
  };

  const handleEnd = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;

    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -OPEN_THRESHOLD;
      setDragging(false);
      setOffsetX(shouldOpen ? -REMINDER_ACTION_WIDTH : 0);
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
        style={{ width: REMINDER_ACTION_WIDTH }}
      >
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onEdit();
          }}
          className="flex h-full flex-1 items-center justify-center gap-1 bg-amber-500 text-[11px] font-semibold text-white transition active:brightness-90"
        >
          <Pencil className="h-3 w-3" />
          <span>{editLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onOpenChange(false);
            onRemove();
          }}
          className="flex h-full flex-1 items-center justify-center gap-1 bg-[var(--fl-danger)] text-[11px] font-semibold text-white transition active:brightness-90"
        >
          <Trash2 className="h-3 w-3" />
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
          "relative z-10 flex items-center justify-between gap-2 bg-[var(--fl-surface)] px-2.5 py-2",
          isEditing && "shadow-[inset_3px_0_0_0_var(--fl-accent)]"
        )}
      >
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[var(--fl-text)]">{label}</p>
          {nextFireText && (
            <p className="font-mono text-[10px] text-[var(--fl-text-subtle)]">
              {nextFireText}
            </p>
          )}
        </div>
        <Bell className="h-3.5 w-3.5 shrink-0 text-[var(--fl-warning)]" />
      </div>
    </div>
  );
}

interface CardBillingEditorProps {
  dueDay: number | null;
  reminders: RecurringReminderRule[];
  onDueDayChange: (next: number | null) => void;
  onRemindersChange: (next: RecurringReminderRule[]) => void;
}

function CardBillingEditor({
  dueDay,
  reminders,
  onDueDayChange,
  onRemindersChange,
}: CardBillingEditorProps) {
  const { locale, t } = useI18n();
  const [editingTarget, setEditingTarget] = useState<"new" | string | null>(null);
  const [draftDays, setDraftDays] = useState("3");
  const [draftTime, setDraftTime] = useState("09:00");
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);

  const nextDueDate = dueDay ? getNextCardDueDate(dueDay) : null;

  const formatCardRuleLabel = (rule: RecurringReminderRule) => {
    if (locale === "zh-TW") {
      return rule.daysBefore === 0
        ? `繳費當天 ${rule.time}`
        : `繳費前 ${rule.daysBefore} 天 ${rule.time}`;
    }
    return rule.daysBefore === 0
      ? `On due day · ${rule.time}`
      : `${rule.daysBefore}d before · ${rule.time}`;
  };

  return (
    <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)]/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--fl-text)]">
          <Calendar className="h-3.5 w-3.5 text-[var(--fl-accent)]" />
          <span>{t.settings.cardDueDayLabel}</span>
        </label>
        <select
          value={dueDay ?? ""}
          onChange={(e) => {
            const raw = e.target.value;
            if (!raw) {
              onDueDayChange(null);
              onRemindersChange([]);
              setEditingTarget(null);
              return;
            }
            const parsed = Math.min(31, Math.max(1, Number(raw)));
            onDueDayChange(parsed);
            if (reminders.length === 0) {
              onRemindersChange([
                {
                  id: `rem-${Date.now()}-default`,
                  daysBefore: 3,
                  time: "09:00",
                },
              ]);
            }
          }}
          className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
        >
          <option value="">{t.settings.cardDueDayNone}</option>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
            <option key={day} value={day}>
              {locale === "zh-TW" ? `每月 ${day} 號` : `Day ${day}`}
            </option>
          ))}
        </select>
      </div>

      {dueDay !== null && (
        <div className="space-y-2 border-t border-[var(--fl-border)]/70 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fl-text)]">
                <Bell className="h-3 w-3 text-[var(--fl-warning)]" />
                {t.settings.cardReminderLabel}
                {reminders.length > 0 && (
                  <span className="rounded-full bg-[var(--fl-warning-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fl-warning)]">
                    {reminders.length}
                  </span>
                )}
              </span>
              {nextDueDate && (
                <p className="text-[10px] text-[var(--fl-text-subtle)]">
                  {t.settings.cardNextDueLabel}: {nextDueDate}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                if (editingTarget === "new") {
                  setEditingTarget(null);
                  return;
                }
                setDraftDays(reminders.length === 0 ? "3" : "1");
                setDraftTime("09:00");
                setEditingTarget("new");
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)] bg-[var(--fl-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)] shadow-xs transition active:scale-95"
            >
              <Plus className="h-3 w-3" />
              {t.expense.recurringReminderAdd}
            </button>
          </div>

          {reminders.length > 0 && (
            <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
              {reminders.map((rule) => {
                const trig = nextDueDate
                  ? getReminderTriggerDateTime(nextDueDate, rule)
                  : null;
                return (
                  <SwipeableCardReminderRow
                    key={rule.id}
                    rule={rule}
                    label={formatCardRuleLabel(rule)}
                    nextFireText={trig ? `${trig.date} ${trig.time}` : null}
                    isEditing={editingTarget === rule.id}
                    editLabel={t.loan.editRateBtn}
                    deleteLabel={t.expense.delete}
                    isOpen={openSwipeId === rule.id}
                    onOpenChange={(open) =>
                      setOpenSwipeId(
                        open ? rule.id : openSwipeId === rule.id ? null : openSwipeId
                      )
                    }
                    onEdit={() => {
                      setDraftDays(String(rule.daysBefore));
                      setDraftTime(rule.time);
                      setEditingTarget(rule.id);
                    }}
                    onRemove={() => {
                      onRemindersChange(reminders.filter((r) => r.id !== rule.id));
                      if (editingTarget === rule.id) {
                        setEditingTarget(null);
                      }
                    }}
                  />
                );
              })}
            </div>
          )}

          {editingTarget !== null ? (
            <div className="space-y-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/35 bg-[var(--fl-surface)] p-2.5">
              <p className="text-[11px] font-semibold text-[var(--fl-accent)]">
                {editingTarget === "new"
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
                    max="30"
                    value={draftDays}
                    onChange={(e) => setDraftDays(e.target.value)}
                    className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-medium text-[var(--fl-text-muted)]">
                    {t.expense.recurringReminderTime}
                  </span>
                  <input
                    type="time"
                    value={draftTime}
                    onChange={(e) => setDraftTime(e.target.value)}
                    className="w-full rounded border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-1.5 text-xs font-semibold outline-none focus:border-[var(--fl-accent)]"
                  />
                </label>
              </div>
              {nextDueDate && (
                <p className="font-mono text-[10px] text-[var(--fl-warning)]">
                  {(() => {
                    const d = Math.min(30, Math.max(0, parseInt(draftDays, 10) || 0));
                    const tm = normalizeReminderTime(draftTime);
                    const trig = getReminderTriggerDateTime(nextDueDate, {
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
                  onClick={() => setEditingTarget(null)}
                  className="rounded border border-[var(--fl-border)] px-3 py-1 text-[11px] font-medium text-[var(--fl-text-muted)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const parsedDays = parseInt(draftDays, 10);
                    if (!Number.isFinite(parsedDays) || parsedDays < 0) return;
                    const cleanDays = Math.min(30, Math.max(0, parsedDays));
                    const cleanTime = normalizeReminderTime(draftTime);
                    if (editingTarget === "new") {
                      const nextRule: RecurringReminderRule = {
                        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        daysBefore: cleanDays,
                        time: cleanTime,
                      };
                      onRemindersChange(normalizeRecurringReminders([...reminders, nextRule]));
                    } else {
                      onRemindersChange(
                        normalizeRecurringReminders(
                          reminders.map((r) =>
                            r.id === editingTarget
                              ? { ...r, daysBefore: cleanDays, time: cleanTime }
                              : r
                          )
                        )
                      );
                    }
                    setEditingTarget(null);
                  }}
                  className="rounded bg-[var(--fl-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--fl-accent-fg)]"
                >
                  {t.expense.recurringReminderSave}
                </button>
              </div>
            </div>
          ) : reminders.length === 0 ? (
            <p className="text-[10px] text-[var(--fl-text-subtle)]">
              {t.expense.recurringReminderEmpty}
            </p>
          ) : (
            <p className="text-[10px] text-[var(--fl-text-subtle)]">
              {t.expense.recurringReminderSwipeHint}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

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
  const reminderCount = method.reminders?.length ?? 0;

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
          <div className="min-w-0">
            <p className="truncate font-medium">{method.name}</p>
            {method.type === "credit_card" && method.paymentDueDay && (
              <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--fl-text-muted)]">
                <span>
                  {locale === "zh-TW"
                    ? `每月 ${method.paymentDueDay} 號繳費`
                    : `Due day ${method.paymentDueDay}`}
                </span>
                {reminderCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--fl-warning-soft)] px-1.5 py-0.25 font-semibold text-[var(--fl-warning)]">
                    <Bell className="h-2.5 w-2.5" />
                    {reminderCount}
                  </span>
                )}
              </p>
            )}
          </div>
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
  onAdd: (input: PaymentMethodFormInput) => void;
  onUpdate: (id: string, input: PaymentMethodFormInput) => void;
  onRemove: (id: string) => void;
}

export function PaymentMethodsPanel({
  methods,
  onAdd,
  onUpdate,
  onRemove,
}: PaymentMethodsPanelProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);

  const [name, setName] = useState("");
  const [type, setType] = useState<PaymentMethodType>("credit_card");
  const [dueDay, setDueDay] = useState<number | null>(null);
  const [reminders, setReminders] = useState<RecurringReminderRule[]>([]);

  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<PaymentMethodType>("credit_card");
  const [editDueDay, setEditDueDay] = useState<number | null>(null);
  const [editReminders, setEditReminders] = useState<RecurringReminderRule[]>([]);
  const [pendingDelete, setPendingDelete] = useState<PaymentMethodItem | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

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
    onAdd({
      name: trimmed,
      type,
      paymentDueDay: type === "credit_card" ? dueDay : null,
      reminders: type === "credit_card" && dueDay ? reminders : [],
    });
    setName("");
    setDueDay(null);
    setReminders([]);
  };

  const handleStartEdit = (method: PaymentMethodItem) => {
    setEditingId(method.id);
    setEditName(method.name);
    setEditType(method.type);
    setEditDueDay(method.type === "credit_card" ? (method.paymentDueDay ?? null) : null);
    setEditReminders(
      method.type === "credit_card" ? (method.reminders ?? []) : []
    );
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
    onUpdate(editingId, {
      name: trimmed,
      type: editType,
      paymentDueDay: editType === "credit_card" ? editDueDay : null,
      reminders: editType === "credit_card" && editDueDay ? editReminders : [],
    });
    setEditingId(null);
    setEditName("");
    setEditDueDay(null);
    setEditReminders([]);
  };

  return (
    <>
      <CollapsibleCard
        icon={<CreditCard className="h-4 w-4 text-[var(--fl-accent)]" />}
        title={t.settings.paymentMethods}
        summary={<Badge variant="muted">{methods.length + 1}</Badge>}
      >
        <div className="space-y-3.5">
          {/* Existing methods list */}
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
              <div key={m.id}>
                <SwipeablePaymentRow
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

                {/* Inline Edit Drawer directly underneath the selected payment method */}
                {editingId === m.id && (
                  <div className="space-y-2.5 border-t border-[var(--fl-accent)]/25 bg-[var(--fl-surface)] p-3 shadow-[inset_3px_0_0_0_var(--fl-accent)]">
                    <p className="text-[11px] font-semibold text-[var(--fl-accent)]">
                      {locale === "zh-TW" ? "編輯付款方式" : "Edit Payment Method"}
                    </p>
                    <div className="flex gap-2">
                      <select
                        value={editType}
                        onChange={(e) => {
                          const nextType = e.target.value as PaymentMethodType;
                          setEditType(nextType);
                          if (nextType !== "credit_card") {
                            setEditDueDay(null);
                            setEditReminders([]);
                          }
                        }}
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

                    {editType === "credit_card" && (
                      <CardBillingEditor
                        dueDay={editDueDay}
                        reminders={editReminders}
                        onDueDayChange={setEditDueDay}
                        onRemindersChange={setEditReminders}
                      />
                    )}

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
              </div>
            ))}
          </div>

          {/* Add new payment method / credit card */}
          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="flex gap-2">
              <select
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value as PaymentMethodType;
                  setType(nextType);
                  if (nextType !== "credit_card") {
                    setDueDay(null);
                    setReminders([]);
                  }
                }}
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

            {type === "credit_card" && (
              <CardBillingEditor
                dueDay={dueDay}
                reminders={reminders}
                onDueDayChange={setDueDay}
                onRemindersChange={setReminders}
              />
            )}
          </form>
        </div>
      </CollapsibleCard>

      {/* Delete Payment Method Confirmation Modal */}
      {mounted &&
        pendingDelete &&
        createPortal(
          <div
            onClick={() => setPendingDelete(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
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
          </div>,
          document.body
        )}
    </>
  );
}
