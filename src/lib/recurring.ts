import { clampBillingDate, parseYmd } from "@/lib/installments";
import type { Locale, RecurringFrequency, RecurringPlan } from "@/types/ledger";

export interface RecurringOccurrence {
  index: number; // 1-based occurrence count since start date
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  amount: number; // per-period amount in original currency
  baseAmount: number; // per-period baseAmount in ledger base currency
}

export interface RecurringSummary {
  billed: RecurringOccurrence[];
  nextUpcoming: RecurringOccurrence | null;
  totalAmount: number;
  totalBaseAmount: number;
  isEnded: boolean;
}

export function getTodayLocalYmd(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

export function normalizeRecurringPlan(
  raw: unknown,
  fallbackDate?: string
): RecurringPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const rawFreq =
    typeof obj.frequency === "string" ? obj.frequency.trim().toLowerCase() : "";
  if (rawFreq !== "monthly" && rawFreq !== "yearly") return null;
  const frequency: RecurringFrequency = rawFreq;

  const parsedFallback = parseYmd(fallbackDate || getTodayLocalYmd());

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

  const rawEnd = obj.endDate ?? obj.end_date;
  const endDate =
    typeof rawEnd === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawEnd.trim())
      ? rawEnd.trim()
      : null;

  const rawRem = Number(obj.reminderDaysBefore ?? obj.reminder_days_before);
  const reminderDaysBefore =
    Number.isFinite(rawRem) && rawRem > 0
      ? Math.min(90, Math.round(rawRem))
      : null;

  const rawDismissed = obj.dismissedForDate ?? obj.dismissed_for_date;
  const dismissedForDate =
    typeof rawDismissed === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDismissed.trim())
      ? rawDismissed.trim()
      : null;

  const rawNotified = obj.lastNotifiedForDate ?? obj.last_notified_for_date;
  const lastNotifiedForDate =
    typeof rawNotified === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawNotified.trim())
      ? rawNotified.trim()
      : null;

  return {
    frequency,
    billingDay,
    ...(frequency === "yearly" ? { billingMonth } : {}),
    endDate,
    ...(reminderDaysBefore ? { reminderDaysBefore } : {}),
    ...(dismissedForDate ? { dismissedForDate } : {}),
    ...(lastNotifiedForDate ? { lastNotifiedForDate } : {}),
  };
}

function getFirstBillingAnchor(
  startDate: string,
  plan: RecurringPlan
): { year: number; month: number } {
  const parsed = parseYmd(startDate);
  if (plan.frequency === "yearly") {
    const targetMonth = plan.billingMonth ?? parsed.month;
    const candidate = clampBillingDate(parsed.year, targetMonth, plan.billingDay);
    if (candidate < startDate) {
      return { year: parsed.year + 1, month: targetMonth };
    }
    return { year: parsed.year, month: targetMonth };
  }

  const candidate = clampBillingDate(parsed.year, parsed.month, plan.billingDay);
  if (candidate < startDate) {
    const nextTotalMonths = parsed.year * 12 + (parsed.month - 1) + 1;
    return {
      year: Math.floor(nextTotalMonths / 12),
      month: (nextTotalMonths % 12) + 1,
    };
  }
  return { year: parsed.year, month: parsed.month };
}

function getNthBillingDate(
  anchor: { year: number; month: number },
  plan: RecurringPlan,
  zeroBasedOffset: number
): string {
  if (plan.frequency === "yearly") {
    return clampBillingDate(anchor.year + zeroBasedOffset, anchor.month, plan.billingDay);
  }
  const totalMonths = anchor.year * 12 + (anchor.month - 1) + zeroBasedOffset;
  const y = Math.floor(totalMonths / 12);
  const m = (totalMonths % 12) + 1;
  return clampBillingDate(y, m, plan.billingDay);
}

export function generateRecurringOccurrences(
  expense: {
    amount: number;
    baseAmount: number;
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  options: { fromDate?: string; toDate: string }
): RecurringOccurrence[] {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan) return [];

  const effectiveEnd =
    plan.endDate && plan.endDate < options.toDate ? plan.endDate : options.toDate;
  if (expense.expenseDate > effectiveEnd) return [];

  const anchor = getFirstBillingAnchor(expense.expenseDate, plan);
  const maxSteps = plan.frequency === "yearly" ? 100 : 600;
  const results: RecurringOccurrence[] = [];

  for (let i = 0; i < maxSteps; i++) {
    const date = getNthBillingDate(anchor, plan, i);
    if (date > effectiveEnd) break;
    if (!options.fromDate || date >= options.fromDate) {
      results.push({
        index: i + 1,
        date,
        monthKey: date.slice(0, 7),
        amount: expense.amount,
        baseAmount: expense.baseAmount,
      });
    }
  }

  return results;
}

export function getRecurringOccurrenceForMonth(
  expense: {
    amount: number;
    baseAmount: number;
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  monthKey: string
): RecurringOccurrence | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const monthStart = `${match[1]}-${match[2]}-01`;
  const monthEnd = clampBillingDate(y, m, 31);

  const list = generateRecurringOccurrences(expense, {
    fromDate: monthStart,
    toDate: monthEnd,
  });
  return list[0] ?? null;
}

export function getRecurringSummaryToDate(
  expense: {
    amount: number;
    baseAmount: number;
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  todayYmd: string = getTodayLocalYmd()
): RecurringSummary {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan) {
    return {
      billed: [],
      nextUpcoming: null,
      totalAmount: 0,
      totalBaseAmount: 0,
      isEnded: false,
    };
  }

  const billed = generateRecurringOccurrences(expense, { toDate: todayYmd });
  const isEnded = Boolean(plan.endDate && plan.endDate < todayYmd);

  // Compute the very next billing date strictly after todayYmd (unless stopped by endDate)
  let nextUpcoming: RecurringOccurrence | null = null;
  const anchor = getFirstBillingAnchor(expense.expenseDate, plan);
  const nextIdx = billed.length;
  const nextDate = getNthBillingDate(anchor, plan, nextIdx);
  if (nextDate > todayYmd && (!plan.endDate || nextDate <= plan.endDate)) {
    nextUpcoming = {
      index: nextIdx + 1,
      date: nextDate,
      monthKey: nextDate.slice(0, 7),
      amount: expense.amount,
      baseAmount: expense.baseAmount,
    };
  }

  const totalAmount =
    Math.round(billed.reduce((acc, item) => acc + item.amount, 0) * 100) / 100;
  const totalBaseAmount =
    Math.round(billed.reduce((acc, item) => acc + item.baseAmount, 0) * 100) / 100;

  return {
    billed,
    nextUpcoming,
    totalAmount,
    totalBaseAmount,
    isEnded,
  };
}

export function formatRecurringRule(plan: RecurringPlan, locale: Locale): string {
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

export function formatRecurringPillLabel(
  plan: RecurringPlan,
  perPeriodFormatted: string,
  billedCount: number,
  isEnded: boolean,
  locale: Locale
): string {
  const rule = formatRecurringRule(plan, locale);
  const unitZh = plan.frequency === "yearly" ? "年" : "月";
  const unitEn = plan.frequency === "yearly" ? "yr" : "mo";

  if (locale === "zh-TW") {
    if (isEnded) {
      return `${rule} · ${perPeriodFormatted}/${unitZh}（已停止，共 ${billedCount} 期）`;
    }
    return billedCount > 0
      ? `${rule} · ${perPeriodFormatted}/${unitZh}（已扣 ${billedCount} 期）`
      : `${rule} · ${perPeriodFormatted}/${unitZh}（尚未扣款）`;
  }

  if (isEnded) {
    return `${rule} · ${perPeriodFormatted}/${unitEn} (Ended, ${billedCount}×)`;
  }
  return billedCount > 0
    ? `${rule} · ${perPeriodFormatted}/${unitEn} (${billedCount} billed)`
    : `${rule} · ${perPeriodFormatted}/${unitEn} (Upcoming)`;
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}

export function subtractOneDayYmd(ymd: string): string {
  const p = parseYmd(ymd);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day - 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

export function getNextBillingDateFromToday(
  expense: {
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  todayYmd: string = getTodayLocalYmd()
): string | null {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan) return null;
  if (plan.endDate && plan.endDate < todayYmd) return null;

  const anchor = getFirstBillingAnchor(expense.expenseDate, plan);
  const maxSteps = plan.frequency === "yearly" ? 100 : 600;
  for (let i = 0; i < maxSteps; i++) {
    const date = getNthBillingDate(anchor, plan, i);
    if (plan.endDate && date > plan.endDate) return null;
    if (date >= todayYmd) return date;
  }
  return null;
}

export interface DueRenewalReminder {
  nextBillingDate: string;
  daysUntil: number;
  reminderDaysBefore: number;
}

export function getDueRenewalReminder(
  expense: {
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  todayYmd: string = getTodayLocalYmd()
): DueRenewalReminder | null {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan || !plan.reminderDaysBefore || plan.reminderDaysBefore <= 0) return null;

  const nextBillingDate = getNextBillingDateFromToday(
    { expenseDate: expense.expenseDate, recurring: plan },
    todayYmd
  );
  if (!nextBillingDate) return null;
  if (plan.dismissedForDate === nextBillingDate) return null;

  const daysUntil = diffDaysYmd(todayYmd, nextBillingDate);
  if (daysUntil < 0 || daysUntil > plan.reminderDaysBefore) return null;

  return {
    nextBillingDate,
    daysUntil,
    reminderDaysBefore: plan.reminderDaysBefore,
  };
}
