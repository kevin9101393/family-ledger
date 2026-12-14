"use client";

import React, { useState } from "react";
import { CreditCard, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { PAYMENT_METHOD_TYPES } from "@/lib/payment-methods";
import type { PaymentMethodItem, PaymentMethodType } from "@/types/ledger";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PaymentMethodsPanelProps {
  methods: PaymentMethodItem[];
  onAdd: (name: string, type: PaymentMethodType) => void;
  onRemove: (id: string) => void;
}

export function PaymentMethodsPanel({
  methods,
  onAdd,
  onRemove,
}: PaymentMethodsPanelProps) {
  const { locale, t } = useI18n();
  const [name, setName] = useState("");
  const [type, setType] = useState<PaymentMethodType>("credit_card");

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

  return (
    <Card className="space-y-3.5 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <CreditCard className="h-4 w-4 text-[var(--fl-accent)]" />
          <span>{t.settings.paymentMethods}</span>
        </div>
        <Badge variant="muted">{methods.length + 1}</Badge>
      </div>

      {/* Existing methods list (Cash always first & default) */}
      <div className="divide-y divide-[var(--fl-border)] rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)]">
        <div className="flex items-center justify-between px-3 py-2.5 text-sm">
          <span className="flex items-center gap-2 font-medium">
            <span>💵</span>
            <span>{t.expense.cash}</span>
          </span>
          <span className="text-[11px] font-medium text-[var(--fl-text-subtle)]">
            {t.settings.defaultLabel}
          </span>
        </div>

        {methods.map((m) => {
          const typeMeta = PAYMENT_METHOD_TYPES.find((x) => x.id === m.type);
          return (
            <div
              key={m.id}
              className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span>{typeMeta?.emoji ?? "💳"}</span>
                <span className="truncate font-medium">{m.name}</span>
                <span className="shrink-0 text-[11px] text-[var(--fl-text-subtle)]">
                  {locale === "zh-TW" ? typeMeta?.labelZh : typeMeta?.labelEn}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onRemove(m.id)}
                aria-label={t.expense.delete}
                className="rounded-full p-1 text-[var(--fl-text-subtle)] hover:bg-[var(--fl-danger-soft)] hover:text-[var(--fl-danger)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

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
    </Card>
  );
}
