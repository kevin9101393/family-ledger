import type { CurrencyCode } from "@/lib/currency";
import type { InstallmentFrequency, InstallmentPlan, Locale } from "@/types/ledger";

const ZERO_DECIMAL_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

export interface InstallmentEntry {
  index: number; // 1-based (1..count)
  totalCount: number;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  amount: number; // in original expense currency
  baseAmount: number; // in ledger base currency
}

export function getCurrencyDecimals(currency: CurrencyCode): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

export function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (match) {
    return {
      year: Number(match[1]),
      month: Math.min(12, Math.max(1, Number(match[2]))),
      day: Math.min(31, Math.max(1, Number(match[3]))),
    };
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

export function daysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function clampBillingDate(year: number, month1Based: number, billingDay: number): string {
  const maxDay = daysInMonth(year, month1Based);
  const clampedDay = Math.min(maxDay, Math.max(1, Math.round(billingDay)));
  return `${String(year).padStart(4, "0")}-${String(month1Based).padStart(2, "0")}-${String(
    clampedDay
  ).padStart(2, "0")}`;
}

export function normalizeInstallmentPlan(
  raw: unknown,
  fallbackDate?: string
): InstallmentPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const rawCount = Number(obj.count);
  if (!Number.isFinite(rawCount) || rawCount < 2) return null;
  const count = Math.min(120, Math.max(2, Math.round(rawCount)));

  const rawFreq = typeof obj.frequency === "string" ? obj.frequency.toLowerCase() : "monthly";
  const frequency: InstallmentFrequency = rawFreq === "yearly" ? "yearly" : "monthly";

  const parsedFallback = parseYmd(fallbackDate || new Date().toISOString().slice(0, 10));

  const rawDay = Number(obj.billingDay ?? obj.billing_day);
  const billingDay =
    Number.isFinite(rawDay) && rawDay >= 1
      ? Math.min(31, Math.max(1, Math.round(rawDay)))
      : parsedFallback.day;

  const rawMonth = Number(obj.billingMonth ?? obj.billing_month);
  const billingMonth =
    frequency === "yearly"
      ? Number.isFinite(rawMonth) && rawMonth >= 1 && rawMonth <= 12
        ? Math.round(rawMonth)
        : parsedFallback.month
      : undefined;

  const rawOffset = Number(obj.startOffset ?? obj.start_offset);
  const startOffset = rawOffset === 1 ? 1 : 0;

  return {
    count,
    frequency,
    billingDay,
    ...(frequency === "yearly" ? { billingMonth } : {}),
    startOffset,
  };
}

export function splitInstallmentAmounts(
  total: number,
  count: number,
  decimals: number
): number[] {
  const safeCount = Math.max(1, Math.round(count));
  if (safeCount === 1) return [total];

  const factor = Math.pow(10, decimals);
  const totalMinor = Math.round(total * factor);
  const baseMinor = Math.floor(totalMinor / safeCount);
  const remainderMinor = totalMinor - baseMinor * safeCount;

  const result: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    const minor = i === 0 ? baseMinor + remainderMinor : baseMinor;
    result.push(minor / factor);
  }
  return result;
}

export function generateInstallmentSchedule(
  expense: {
    amount: number;
    baseAmount: number;
    currency: CurrencyCode;
    expenseDate: string;
    installment?: InstallmentPlan | null;
  },
  baseCurrency: CurrencyCode = "TWD"
): InstallmentEntry[] {
  const plan = normalizeInstallmentPlan(expense.installment, expense.expenseDate);
  if (!plan) return [];

  const { year, month } = parseYmd(expense.expenseDate);
  const offset = plan.startOffset === 1 ? 1 : 0;

  const origSplits = splitInstallmentAmounts(
    expense.amount,
    plan.count,
    getCurrencyDecimals(expense.currency)
  );
  const baseSplits = splitInstallmentAmounts(
    expense.baseAmount,
    plan.count,
    getCurrencyDecimals(baseCurrency)
  );

  const entries: InstallmentEntry[] = [];
  for (let i = 0; i < plan.count; i++) {
    let y = year;
    let m = month;

    if (plan.frequency === "yearly") {
      y = year + offset + i;
      m = plan.billingMonth ?? month;
    } else {
      const totalMonths = year * 12 + (month - 1) + offset + i;
      y = Math.floor(totalMonths / 12);
      m = (totalMonths % 12) + 1;
    }

    const date = clampBillingDate(y, m, plan.billingDay);
    entries.push({
      index: i + 1,
      totalCount: plan.count,
      date,
      monthKey: date.slice(0, 7),
      amount: origSplits[i] ?? 0,
      baseAmount: baseSplits[i] ?? 0,
    });
  }

  return entries;
}

export function formatInstallmentRule(plan: InstallmentPlan, locale: Locale): string {
  if (plan.frequency === "yearly") {
    const m = plan.billingMonth ?? 1;
    return locale === "zh-TW"
      ? `每年 ${m}/${plan.billingDay}`
      : `Yearly ${m}/${plan.billingDay}`;
  }
  return locale === "zh-TW"
    ? `每月 ${plan.billingDay} 號`
    : `Monthly day ${plan.billingDay}`;
}

export function formatInstallmentPillLabel(
  plan: InstallmentPlan,
  perPeriodFormatted: string,
  locale: Locale
): string {
  const rule = formatInstallmentRule(plan, locale);
  if (locale === "zh-TW") {
    return `分期 ${plan.count} 期 · ${rule} (${perPeriodFormatted}/期)`;
  }
  const unit = plan.frequency === "yearly" ? "yr" : "mo";
  return `${plan.count}× · ${rule} (${perPeriodFormatted}/${unit})`;
}
