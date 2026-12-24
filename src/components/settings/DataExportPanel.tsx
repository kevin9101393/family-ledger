"use client";

import React from "react";
import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import { useI18n } from "@/i18n/context";
import type { Category, Expense, Income, Ledger, Loan } from "@/types/ledger";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";

interface DataExportPanelProps {
  ledgers: Ledger[];
  categories: Category[];
  expenses: Expense[];
  loans: Loan[];
  incomes?: Income[];
}

function csvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataExportPanel({
  ledgers,
  categories,
  expenses,
  loans,
  incomes = [],
}: DataExportPanelProps) {
  const { locale, t } = useI18n();

  const handleExportCsv = () => {
    const ledgerMap = new Map(
      ledgers.map((l) => [l.id, locale === "zh-TW" ? l.nameZh : l.nameEn])
    );
    const catMap = new Map(
      categories.map((c) => [
        c.id,
        `${c.emoji} ${locale === "zh-TW" ? c.nameZh : c.nameEn}`,
      ])
    );

    const headers = [
      "date",
      "ledger",
      "category",
      "title",
      "amount",
      "currency",
      "exchange_rate",
      "base_amount",
      "payment_method",
      "location",
      "paid_by",
      "note",
      "installment",
      "recurring",
    ];

    const lines = [headers.join(",")];
    for (const e of expenses) {
      const row = [
        e.expenseDate,
        ledgerMap.get(e.ledgerId) ?? e.ledgerId,
        catMap.get(e.categoryId) ?? "",
        e.title,
        e.amount,
        e.currency,
        e.exchangeRate,
        e.baseAmount,
        e.paymentMethod,
        e.location,
        e.paidBy,
        e.note,
        e.installment ? JSON.stringify(e.installment) : "",
        e.recurring ? JSON.stringify(e.recurring) : "",
      ];
      lines.push(row.map(csvCell).join(","));
    }

    const csvText = "\uFEFF" + lines.join("\r\n") + "\r\n";
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      new Blob([csvText], { type: "text/csv;charset=utf-8;" }),
      `family-ledger-expenses-${dateStamp}.csv`
    );
  };

  const handleExportIncomesCsv = () => {
    const ledgerMap = new Map(
      ledgers.map((l) => [l.id, locale === "zh-TW" ? l.nameZh : l.nameEn])
    );
    const headers = [
      "date",
      "ledger",
      "type",
      "title",
      "payer",
      "deposit_account",
      "received_by",
      "currency",
      "exchange_rate",
      "base_nominal",
      "gross_amount",
      "net_amount",
      "base_net_amount",
      "earnings",
      "deductions",
      "recurring",
      "is_shared",
      "note",
    ];
    const lines = [headers.join(",")];
    for (const inc of incomes) {
      const row = [
        inc.incomeDate,
        ledgerMap.get(inc.ledgerId) ?? inc.ledgerId,
        inc.incomeType,
        inc.title,
        inc.payer,
        inc.depositAccount,
        inc.receivedBy,
        inc.currency,
        inc.exchangeRate,
        inc.baseAmountRaw,
        inc.grossAmount,
        inc.netAmount,
        inc.baseNetAmount,
        inc.earnings.length > 0 ? JSON.stringify(inc.earnings) : "",
        inc.deductions.length > 0 ? JSON.stringify(inc.deductions) : "",
        inc.recurring ? JSON.stringify(inc.recurring) : "",
        inc.isShared,
        inc.note,
      ];
      lines.push(row.map(csvCell).join(","));
    }
    const csvText = "\uFEFF" + lines.join("\r\n") + "\r\n";
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      new Blob([csvText], { type: "text/csv;charset=utf-8;" }),
      `family-ledger-incomes-${dateStamp}.csv`
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      ledgers,
      categories,
      expenses,
      loans,
      incomes,
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8;",
      }),
      `family-ledger-backup-${dateStamp}.json`
    );
  };

  return (
    <CollapsibleCard
      icon={<Download className="h-4 w-4 text-[var(--fl-accent)]" />}
      title={t.settings.dataExportTitle}
      summary={<Badge variant="muted">{expenses.length + incomes.length}</Badge>}
    >
      <div className="space-y-3">
        <p className="text-[11px] leading-relaxed text-[var(--fl-text-muted)]">
          {t.settings.dataExportDesc}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5 text-xs font-semibold text-[var(--fl-text)] transition hover:border-[var(--fl-accent)] active:scale-[0.98]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[var(--fl-success)]" />
            <span>{t.settings.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center justify-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5 text-xs font-semibold text-[var(--fl-text)] transition hover:border-[var(--fl-accent)] active:scale-[0.98]"
          >
            <FileJson className="h-4 w-4 text-[var(--fl-accent)]" />
            <span>{t.settings.exportJson}</span>
          </button>
          {incomes.length > 0 && (
            <button
              type="button"
              onClick={handleExportIncomesCsv}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-success)]/35 bg-[var(--fl-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--fl-success)] transition active:scale-[0.98]"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>{t.settings.exportIncomesCsv}</span>
            </button>
          )}
        </div>
      </div>
    </CollapsibleCard>
  );
}
