"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Palette } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { LEDGER_ICONS } from "@/lib/ledger-icons";
import {
  getBackdropMotionClass,
  getSheetMotionClass,
  useAnimatedPresence,
} from "@/lib/use-animated-presence";
import type { Ledger } from "@/types/ledger";
import type { CurrencyCode } from "@/lib/currency";
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];
const ACCENT_COLORS = [
  "#2563eb",
  "#0f766e",
  "#6366f1",
  "#ea580c",
  "#db2777",
  "#059669",
  "#d97706",
  "#475569",
];

export interface LedgerFormValues {
  name: string;
  icon: string;
  isShared: boolean;
  defaultEntryCurrency: CurrencyCode;
  accentColor: string;
  startDate?: string;
  endDate?: string;
}

interface NewLedgerModalProps {
  open: boolean;
  hasFamily: boolean;
  editingLedger?: Ledger | null;
  onClose: () => void;
  onSubmit: (values: LedgerFormValues, editingId?: string) => Promise<void> | void;
}

export function NewLedgerModal({
  open,
  hasFamily,
  editingLedger,
  onClose,
  onSubmit,
}: NewLedgerModalProps) {
  const { locale, t } = useI18n();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("book");
  const [currency, setCurrency] = useState<CurrencyCode>("TWD");
  const [isShared, setIsShared] = useState<boolean>(hasFamily);
  const [accentColor, setAccentColor] = useState("#2563eb");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingLedger) {
      setName(locale === "zh-TW" ? editingLedger.nameZh : editingLedger.nameEn);
      setIcon(editingLedger.icon || "book");
      setCurrency(editingLedger.defaultEntryCurrency || "TWD");
      setIsShared(editingLedger.isShared);
      setAccentColor(editingLedger.accentColor || "#2563eb");
      setStartDate(editingLedger.startDate || "");
      setEndDate(editingLedger.endDate || "");
    } else {
      setName("");
      setIcon("book");
      setCurrency("TWD");
      setIsShared(hasFamily);
      setAccentColor("#2563eb");
      setStartDate("");
      setEndDate("");
    }
  }, [open, editingLedger, hasFamily, locale]);

  const [mounted, setMounted] = useState(false);
  const { rendered, visible } = useAnimatedPresence(open, 210);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!rendered || !mounted) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit(
        {
          name: name.trim(),
          icon,
          isShared: hasFamily && isShared,
          defaultEntryCurrency: currency,
          accentColor,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        },
        editingLedger?.id
      );
      onClose();
    } finally {
      setSubmitting(false);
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
          "max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]",
          getSheetMotionClass(visible)
        )}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">
            {editingLedger ? t.ledger.editLedger : t.ledger.newLedger}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Ledger Name */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.ledger.nameLabel}
            </span>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.ledger.namePlaceholder}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          {/* Icon Picker */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.ledger.iconLabel}
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {LEDGER_ICONS.map(({ id, labelZh, labelEn, Icon }) => {
                const selected = icon === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setIcon(id)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-[var(--fl-radius-sm)] border py-2 text-[11px] font-medium transition",
                      selected
                        ? "border-transparent text-white shadow-sm"
                        : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                    )}
                    style={selected ? { backgroundColor: accentColor } : undefined}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="truncate px-1">
                      {locale === "zh-TW" ? labelZh : labelEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color Preset Swatches + Full Custom Color Palette */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {locale === "zh-TW" ? "帳本顏色" : "Color"}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-[var(--fl-text-muted)]">
                <span
                  className="inline-block h-3 w-3 rounded-full border border-black/10"
                  style={{ backgroundColor: accentColor }}
                />
                {accentColor}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccentColor(c)}
                  className={cn(
                    "h-7 w-7 rounded-full transition",
                    accentColor.toLowerCase() === c.toLowerCase()
                      ? "ring-2 ring-[var(--fl-text)] ring-offset-2 ring-offset-[var(--fl-surface)]"
                      : "hover:scale-105"
                  )}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}

              {/* Custom Full-Spectrum Color Picker */}
              <label
                title={locale === "zh-TW" ? "自訂任意顏色" : "Pick any color"}
                className={cn(
                  "relative flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--fl-border)] px-2.5 text-xs font-medium transition hover:border-[var(--fl-accent)]",
                  !ACCENT_COLORS.some((c) => c.toLowerCase() === accentColor.toLowerCase())
                    ? "ring-2 ring-[var(--fl-text)] ring-offset-2 ring-offset-[var(--fl-surface)]"
                    : ""
                )}
                style={{
                  background:
                    "conic-gradient(from 90deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)",
                }}
              >
                <span className="flex items-center gap-1 rounded-full bg-[var(--fl-surface)]/90 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--fl-text)]">
                  <Palette className="h-3 w-3" />
                  {locale === "zh-TW" ? "調色盤" : "Palette"}
                </span>
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  aria-label={locale === "zh-TW" ? "自訂任意顏色" : "Pick any color"}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>

          {/* Default Entry Currency */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.ledger.currencyLabel}
            </span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {/* Optional Date Range */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.ledger.dateRangeOptional}
            </span>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--fl-text-subtle)]">
                  {t.ledger.startDate}
                </span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--fl-text-subtle)]">
                  {t.ledger.endDate}
                </span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
                />
              </label>
            </div>
          </div>

          {/* Per-ledger Family Sync Switch */}
          <div className="flex items-center justify-between rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5">
            <div>
              <p className="text-sm font-medium">{t.ledger.syncToggle}</p>
              {!hasFamily && (
                <p className="text-[11px] text-[var(--fl-text-muted)]">
                  {t.ledger.needFamilyFirst}
                </p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              disabled={!hasFamily}
              aria-checked={hasFamily && isShared}
              onClick={() => setIsShared((v) => !v)}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40",
                hasFamily && isShared ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform",
                  hasFamily && isShared ? "translate-x-5" : "translate-x-0.5"
                )}
              />
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-[0.99] disabled:opacity-50"
          >
            {submitting
              ? "..."
              : editingLedger
                ? t.ledger.saveChanges
                : t.ledger.create}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
