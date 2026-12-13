"use client";

import React, { useState } from "react";
import { X, BookOpen, Plane } from "lucide-react";
import { useI18n } from "@/i18n/context";
import type { LedgerType } from "@/types/ledger";
import type { CurrencyCode } from "@/lib/currency";
import { cn } from "@/lib/utils";

const CURRENCIES: CurrencyCode[] = ["TWD", "RMB", "JPY", "USD", "EUR", "KRW", "GBP"];
const ACCENT_COLORS = ["#2563eb", "#0f766e", "#6366f1", "#ea580c", "#db2777", "#059669"];

interface NewLedgerModalProps {
  open: boolean;
  hasFamily: boolean;
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    type: LedgerType;
    isShared: boolean;
    defaultEntryCurrency: CurrencyCode;
    accentColor: string;
    startDate?: string;
    endDate?: string;
  }) => Promise<void> | void;
}

export function NewLedgerModal({
  open,
  hasFamily,
  onClose,
  onSubmit,
}: NewLedgerModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [type, setType] = useState<LedgerType>("travel");
  const [currency, setCurrency] = useState<CurrencyCode>("JPY");
  const [isShared, setIsShared] = useState<boolean>(hasFamily);
  const [accentColor, setAccentColor] = useState("#0f766e");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        type,
        isShared: hasFamily && isShared,
        defaultEntryCurrency: currency,
        accentColor,
        startDate: type === "travel" ? startDate || undefined : undefined,
        endDate: type === "travel" ? endDate || undefined : undefined,
      });
      setName("");
      setStartDate("");
      setEndDate("");
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:items-center">
      <div className="w-full max-w-[440px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">{t.ledger.newLedger}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Type Switch */}
          <div className="grid grid-cols-2 gap-2">
            {(["travel", "daily"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setType(item);
                  setCurrency(item === "travel" ? "JPY" : "TWD");
                }}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-[var(--fl-radius-sm)] border py-2.5 text-sm font-medium transition",
                  type === item
                    ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                    : "border-[var(--fl-border)] text-[var(--fl-text-muted)]"
                )}
              >
                {item === "travel" ? (
                  <Plane className="h-4 w-4" />
                ) : (
                  <BookOpen className="h-4 w-4" />
                )}
                {item === "travel" ? t.ledger.travel : t.ledger.daily}
              </button>
            ))}
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.ledger.newLedger}
            </span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.ledger.namePlaceholder}
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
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

            <div className="space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">Color</span>
              <div className="flex items-center gap-2 pt-2">
                {ACCENT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAccentColor(c)}
                    className={cn(
                      "h-6 w-6 rounded-full transition",
                      accentColor === c ? "ring-2 ring-[var(--fl-text)] ring-offset-2" : ""
                    )}
                    style={{ backgroundColor: c }}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>
          </div>

          {type === "travel" && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--fl-text-muted)]">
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
                <span className="text-xs font-medium text-[var(--fl-text-muted)]">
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
          )}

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
            {submitting ? "..." : t.ledger.create}
          </button>
        </form>
      </div>
    </div>
  );
}
