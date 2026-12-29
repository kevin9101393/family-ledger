import { clampBillingDate, parseYmd } from "@/lib/installments";
import type {
  Locale,
  RecurringFrequency,
  RecurringPlan,
  RecurringReminderRule,
} from "@/types/ledger";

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

export function getNowLocalHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function normalizeReminderTime(raw: unknown): string {
  if (typeof raw !== "string") return "09:00";
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return "09:00";
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function normalizeRecurringReminders(
  raw: unknown,
  legacyDaysBefore?: number | null
): RecurringReminderRule[] {
  const list: RecurringReminderRule[] = [];
  if (Array.isArray(raw)) {
    const seenIds = new Set<string>();
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const rawDays = Number(o.daysBefore ?? o.days_before);
      if (!Number.isFinite(rawDays) || rawDays < 0) continue;
      const daysBefore = Math.min(90, Math.max(0, Math.round(rawDays)));
      const time = normalizeReminderTime(o.time);
      let id = typeof o.id === "string" && o.id.trim() ? o.id.trim() : `rem-${i}-${daysBefore}`;
      while (seenIds.has(id)) id = `${id}-${i}`;
      seenIds.add(id);
      list.push({ id, daysBefore, time });
    }
  } else if (
    typeof legacyDaysBefore === "number" &&
    Number.isFinite(legacyDaysBefore) &&
    legacyDaysBefore > 0
  ) {
    list.push({
      id: "legacy-rem",
      daysBefore: Math.min(90, Math.round(legacyDaysBefore)),
      time: "09:00",
    });
  }

  // Sort earliest-firing first: larger daysBefore first, then earlier time
  return list.sort((a, b) => {
    if (b.daysBefore !== a.daysBefore) return b.daysBefore - a.daysBefore;
    return a.time.localeCompare(b.time);
  });
}

export function normalizeRecurringPlan(
  raw: unknown,
  fallbackDate?: string
): RecurringPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const rawFreq =
    typeof obj.frequency === "string" ? obj.frequency.trim().toLowerCase() : "";
  if (
    rawFreq !== "daily" &&
    rawFreq !== "weekly" &&
    rawFreq !== "monthly" &&
    rawFreq !== "yearly"
  ) {
    return null;
  }
  const frequency: RecurringFrequency = rawFreq;

  const rawInterval = Number(obj.interval);
  const maxInterval =
    frequency === "daily" ? 365 : frequency === "weekly" ? 52 : frequency === "monthly" ? 60 : 20;
  const interval =
    Number.isFinite(rawInterval) && rawInterval >= 1
      ? Math.min(maxInterval, Math.max(1, Math.round(rawInterval)))
      : 1;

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

  const hasExplicitReminders = Array.isArray(obj.reminders);
  const reminders = normalizeRecurringReminders(
    hasExplicitReminders ? obj.reminders : undefined,
    hasExplicitReminders ? null : reminderDaysBefore
  );

  const rawNotifiedKeys = obj.notifiedReminderKeys ?? obj.notified_reminder_keys;
  const notifiedReminderKeys = Array.isArray(rawNotifiedKeys)
    ? rawNotifiedKeys.filter((v): v is string => typeof v === "string" && v.includes("@")).slice(-40)
    : [];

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
    ...(interval > 1 ? { interval } : {}),
    billingDay,
    ...(frequency === "yearly" ? { billingMonth } : {}),
    endDate,
    ...(reminders.length > 0 ? { reminders } : {}),
    ...(notifiedReminderKeys.length > 0 ? { notifiedReminderKeys } : {}),
    ...(dismissedForDate ? { dismissedForDate } : {}),
    ...(lastNotifiedForDate ? { lastNotifiedForDate } : {}),
  };
}

function getEffectiveInterval(plan: RecurringPlan): number {
  const raw = Number(plan.interval);
  return Number.isFinite(raw) && raw >= 1 ? Math.round(raw) : 1;
}

export function addDaysYmd(ymd: string, days: number): string {
  const p = parseYmd(ymd);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

interface BillingAnchor {
  startDate: string;
  year: number;
  month: number;
}

function getFirstBillingAnchor(
  startDate: string,
  plan: RecurringPlan
): BillingAnchor {
  const parsed = parseYmd(startDate);
  if (plan.frequency === "daily" || plan.frequency === "weekly") {
    return { startDate, year: parsed.year, month: parsed.month };
  }
  if (plan.frequency === "yearly") {
    const targetMonth = plan.billingMonth ?? parsed.month;
    const candidate = clampBillingDate(parsed.year, targetMonth, plan.billingDay);
    if (candidate < startDate) {
      return { startDate, year: parsed.year + 1, month: targetMonth };
    }
    return { startDate, year: parsed.year, month: targetMonth };
  }

  const candidate = clampBillingDate(parsed.year, parsed.month, plan.billingDay);
  if (candidate < startDate) {
    const nextTotalMonths = parsed.year * 12 + (parsed.month - 1) + 1;
    return {
      startDate,
      year: Math.floor(nextTotalMonths / 12),
      month: (nextTotalMonths % 12) + 1,
    };
  }
  return { startDate, year: parsed.year, month: parsed.month };
}

function getNthBillingDate(
  anchor: BillingAnchor,
  plan: RecurringPlan,
  zeroBasedOffset: number
): string {
  const step = getEffectiveInterval(plan);
  if (plan.frequency === "daily") {
    return addDaysYmd(anchor.startDate, zeroBasedOffset * step);
  }
  if (plan.frequency === "weekly") {
    return addDaysYmd(anchor.startDate, zeroBasedOffset * step * 7);
  }
  if (plan.frequency === "yearly") {
    return clampBillingDate(anchor.year + zeroBasedOffset * step, anchor.month, plan.billingDay);
  }
  const totalMonths = anchor.year * 12 + (anchor.month - 1) + zeroBasedOffset * step;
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
  const step = getEffectiveInterval(plan);
  const maxSteps =
    plan.frequency === "daily"
      ? 4000
      : plan.frequency === "weekly"
        ? 1000
        : plan.frequency === "yearly"
          ? 100
          : 600;

  let startIdx = 0;
  if (
    options.fromDate &&
    options.fromDate > expense.expenseDate &&
    (plan.frequency === "daily" || plan.frequency === "weekly")
  ) {
    const stepDays = plan.frequency === "weekly" ? step * 7 : step;
    const diff = diffDaysYmd(expense.expenseDate, options.fromDate);
    if (diff > 0) {
      startIdx = Math.max(0, Math.floor(diff / stepDays));
    }
  }

  const results: RecurringOccurrence[] = [];

  for (let count = 0; count < maxSteps; count++) {
    const i = startIdx + count;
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

export function getRecurringOccurrencesForMonth(
  expense: {
    amount: number;
    baseAmount: number;
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  monthKey: string
): RecurringOccurrence[] {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return [];
  const y = Number(match[1]);
  const m = Number(match[2]);
  const monthStart = `${match[1]}-${match[2]}-01`;
  const monthEnd = clampBillingDate(y, m, 31);

  return generateRecurringOccurrences(expense, {
    fromDate: monthStart,
    toDate: monthEnd,
  });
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
  const list = getRecurringOccurrencesForMonth(expense, monthKey);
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
  const step = getEffectiveInterval(plan);
  if (plan.frequency === "daily") {
    if (step === 1) return locale === "zh-TW" ? "每天" : "Daily";
    return locale === "zh-TW" ? `每 ${step} 天` : `Every ${step} days`;
  }
  if (plan.frequency === "weekly") {
    if (step === 1) return locale === "zh-TW" ? "每週" : "Weekly";
    return locale === "zh-TW" ? `每 ${step} 週` : `Every ${step} wks`;
  }
  if (plan.frequency === "yearly") {
    const m = plan.billingMonth ?? 1;
    if (step === 1) {
      return locale === "zh-TW" ? `每年 ${m}/${plan.billingDay}` : `Yearly ${m}/${plan.billingDay}`;
    }
    return locale === "zh-TW"
      ? `每 ${step} 年（${m}/${plan.billingDay}）`
      : `Every ${step} yrs (${m}/${plan.billingDay})`;
  }
  if (step === 1) {
    return locale === "zh-TW"
      ? `每月 ${plan.billingDay} 號`
      : `Monthly day ${plan.billingDay}`;
  }
  return locale === "zh-TW"
    ? `每 ${step} 個月（${plan.billingDay} 號）`
    : `Every ${step} mos (day ${plan.billingDay})`;
}

export function formatRecurringUnit(plan: RecurringPlan, locale: Locale): string {
  const step = getEffectiveInterval(plan);
  if (step > 1) {
    return locale === "zh-TW" ? "期" : "cycle";
  }
  if (plan.frequency === "daily") return locale === "zh-TW" ? "天" : "day";
  if (plan.frequency === "weekly") return locale === "zh-TW" ? "週" : "wk";
  if (plan.frequency === "yearly") return locale === "zh-TW" ? "年" : "yr";
  return locale === "zh-TW" ? "月" : "mo";
}

export function formatRecurringPillLabel(
  plan: RecurringPlan,
  perPeriodFormatted: string,
  billedCount: number,
  isEnded: boolean,
  locale: Locale
): string {
  const rule = formatRecurringRule(plan, locale);
  const unit = formatRecurringUnit(plan, locale);

  if (locale === "zh-TW") {
    if (isEnded) {
      return `${rule} · ${perPeriodFormatted}/${unit}（已停止，共 ${billedCount} 期）`;
    }
    return billedCount > 0
      ? `${rule} · ${perPeriodFormatted}/${unit}（已扣 ${billedCount} 期）`
      : `${rule} · ${perPeriodFormatted}/${unit}（尚未扣款）`;
  }

  if (isEnded) {
    return `${rule} · ${perPeriodFormatted}/${unit} (Ended, ${billedCount}×)`;
  }
  return billedCount > 0
    ? `${rule} · ${perPeriodFormatted}/${unit} (${billedCount} billed)`
    : `${rule} · ${perPeriodFormatted}/${unit} (Upcoming)`;
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}

export function subtractDaysYmd(ymd: string, days: number): string {
  const p = parseYmd(ymd);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day - days));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

export function subtractOneDayYmd(ymd: string): string {
  return subtractDaysYmd(ymd, 1);
}

export function getReminderTriggerDateTime(
  nextBillingDate: string,
  rule: RecurringReminderRule
): { date: string; time: string; dateTimeKey: string } {
  const date = subtractDaysYmd(nextBillingDate, rule.daysBefore);
  const time = normalizeReminderTime(rule.time);
  return { date, time, dateTimeKey: `${date} ${time}` };
}

export function formatReminderRuleLabel(
  rule: RecurringReminderRule,
  locale: Locale
): string {
  if (locale === "zh-TW") {
    return rule.daysBefore === 0
      ? `扣款當天 ${rule.time}`
      : `扣款前 ${rule.daysBefore} 天 ${rule.time}`;
  }
  return rule.daysBefore === 0
    ? `On billing day · ${rule.time}`
    : `${rule.daysBefore}d before · ${rule.time}`;
}

export interface DueReminderRuleMatch {
  rule: RecurringReminderRule;
  nextBillingDate: string;
  daysUntil: number;
  triggerDate: string;
  triggerTime: string;
  notifiedKey: string;
}

export function getDueReminderRules(
  expense: {
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  nowDateYmd: string = getTodayLocalYmd(),
  nowTimeHm: string = getNowLocalHm()
): DueReminderRuleMatch[] {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan || !plan.reminders || plan.reminders.length === 0) return [];

  const nextBillingDate = getNextBillingDateFromToday(
    { expenseDate: expense.expenseDate, recurring: plan },
    nowDateYmd
  );
  if (!nextBillingDate) return [];
  if (plan.dismissedForDate === nextBillingDate) return [];

  const nowKey = `${nowDateYmd} ${normalizeReminderTime(nowTimeHm)}`;
  const daysUntil = diffDaysYmd(nowDateYmd, nextBillingDate);
  if (daysUntil < 0) return [];

  const notifiedSet = new Set(plan.notifiedReminderKeys ?? []);
  const matches: DueReminderRuleMatch[] = [];

  for (const rule of plan.reminders) {
    const trigger = getReminderTriggerDateTime(nextBillingDate, rule);
    if (nowKey < trigger.dateTimeKey) continue;
    const notifiedKey = `${nextBillingDate}@${rule.id}`;
    if (notifiedSet.has(notifiedKey)) continue;
    if (rule.id === "legacy-rem" && plan.lastNotifiedForDate === nextBillingDate) continue;

    matches.push({
      rule,
      nextBillingDate,
      daysUntil,
      triggerDate: trigger.date,
      triggerTime: trigger.time,
      notifiedKey,
    });
  }

  return matches;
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

  const step = getEffectiveInterval(plan);
  if (plan.frequency === "daily" || plan.frequency === "weekly") {
    const stepDays = plan.frequency === "weekly" ? step * 7 : step;
    const diff = diffDaysYmd(expense.expenseDate, todayYmd);
    const k = diff <= 0 ? 0 : Math.ceil(diff / stepDays);
    const nextDate = addDaysYmd(expense.expenseDate, k * stepDays);
    if (plan.endDate && nextDate > plan.endDate) return null;
    return nextDate;
  }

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
  todayYmd: string = getTodayLocalYmd(),
  nowTimeHm: string = getNowLocalHm()
): DueRenewalReminder | null {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan || !plan.reminders || plan.reminders.length === 0) return null;

  const nextBillingDate = getNextBillingDateFromToday(
    { expenseDate: expense.expenseDate, recurring: plan },
    todayYmd
  );
  if (!nextBillingDate) return null;
  if (plan.dismissedForDate === nextBillingDate) return null;

  const nowKey = `${todayYmd} ${normalizeReminderTime(nowTimeHm)}`;
  const daysUntil = diffDaysYmd(todayYmd, nextBillingDate);
  if (daysUntil < 0) return null;

  let triggeredMaxDays: number | null = null;
  for (const rule of plan.reminders) {
    const trigger = getReminderTriggerDateTime(nextBillingDate, rule);
    if (nowKey >= trigger.dateTimeKey) {
      if (triggeredMaxDays === null || rule.daysBefore > triggeredMaxDays) {
        triggeredMaxDays = rule.daysBefore;
      }
    }
  }

  if (triggeredMaxDays === null) return null;

  return {
    nextBillingDate,
    daysUntil,
    reminderDaysBefore: triggeredMaxDays,
  };
}

export interface TriggeredRenewalAlert {
  nextBillingDate: string;
  daysUntil: number;
  latestRule: RecurringReminderRule;
  triggerDate: string;
  triggerTime: string;
  triggeredCount: number;
  readKey: string;
}

export function getTriggeredRenewalAlert(
  expense: {
    id: string;
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  todayYmd: string = getTodayLocalYmd(),
  nowTimeHm: string = getNowLocalHm()
): TriggeredRenewalAlert | null {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan || !plan.reminders || plan.reminders.length === 0) return null;

  const nextBillingDate = getNextBillingDateFromToday(
    { expenseDate: expense.expenseDate, recurring: plan },
    todayYmd
  );
  if (!nextBillingDate) return null;
  if (plan.dismissedForDate === nextBillingDate) return null;

  const nowKey = `${todayYmd} ${normalizeReminderTime(nowTimeHm)}`;
  const daysUntil = diffDaysYmd(todayYmd, nextBillingDate);
  if (daysUntil < 0) return null;

  // plan.reminders is sorted earliest-firing first (larger daysBefore first, earlier time first)
  let latestMatch: {
    rule: RecurringReminderRule;
    triggerDate: string;
    triggerTime: string;
  } | null = null;
  let triggeredCount = 0;

  for (const rule of plan.reminders) {
    const trigger = getReminderTriggerDateTime(nextBillingDate, rule);
    if (nowKey >= trigger.dateTimeKey) {
      triggeredCount += 1;
      latestMatch = {
        rule,
        triggerDate: trigger.date,
        triggerTime: trigger.time,
      };
    }
  }

  if (!latestMatch) return null;

  return {
    nextBillingDate,
    daysUntil,
    latestRule: latestMatch.rule,
    triggerDate: latestMatch.triggerDate,
    triggerTime: latestMatch.triggerTime,
    triggeredCount,
    readKey: `${expense.id}:${nextBillingDate}@${latestMatch.rule.id}`,
  };
}

export interface UpcomingScheduledReminder {
  nextBillingDate: string;
  daysUntilBilling: number;
  rule: RecurringReminderRule;
  triggerDate: string;
  triggerTime: string;
  dateTimeKey: string;
}

export function getNextScheduledReminder(
  expense: {
    expenseDate: string;
    recurring?: RecurringPlan | null;
  },
  todayYmd: string = getTodayLocalYmd(),
  nowTimeHm: string = getNowLocalHm()
): UpcomingScheduledReminder | null {
  const plan = normalizeRecurringPlan(expense.recurring, expense.expenseDate);
  if (!plan || !plan.reminders || plan.reminders.length === 0) return null;

  let targetBillingDate = getNextBillingDateFromToday(
    { expenseDate: expense.expenseDate, recurring: plan },
    todayYmd
  );
  if (!targetBillingDate) return null;

  // If the current billing cycle was already acknowledged ("Keep / Renew"),
  // look ahead to the next billing cycle's earliest reminder.
  if (plan.dismissedForDate === targetBillingDate) {
    const dayAfter = subtractDaysYmd(targetBillingDate, -1);
    targetBillingDate = getNextBillingDateFromToday(
      { expenseDate: expense.expenseDate, recurring: plan },
      dayAfter
    );
    if (!targetBillingDate) return null;
  }

  const nowKey = `${todayYmd} ${normalizeReminderTime(nowTimeHm)}`;

  for (const rule of plan.reminders) {
    const trigger = getReminderTriggerDateTime(targetBillingDate, rule);
    if (trigger.dateTimeKey > nowKey) {
      return {
        nextBillingDate: targetBillingDate,
        daysUntilBilling: diffDaysYmd(todayYmd, targetBillingDate),
        rule,
        triggerDate: trigger.date,
        triggerTime: trigger.time,
        dateTimeKey: trigger.dateTimeKey,
      };
    }
  }

  return null;
}
