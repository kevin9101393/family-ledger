import {
  clampBillingDate,
  generateInstallmentSchedule,
  parseYmd,
} from "@/lib/installments";
import {
  diffDaysYmd,
  getNowLocalHm,
  getRecurringOccurrencesForMonth,
  getReminderTriggerDateTime,
  getTodayLocalYmd,
  normalizeRecurringReminders,
  normalizeReminderTime,
  subtractDaysYmd,
} from "@/lib/recurring";
import type {
  Expense,
  Locale,
  PaymentMethodItem,
  PaymentMethodType,
  RecurringReminderRule,
} from "@/types/ledger";

export const DEFAULT_PAYMENT_METHOD = "cash";

export const PAYMENT_METHOD_TYPES: {
  id: PaymentMethodType;
  emoji: string;
  labelZh: string;
  labelEn: string;
}[] = [
  { id: "credit_card", emoji: "💳", labelZh: "信用卡", labelEn: "Credit Card" },
  { id: "ewallet", emoji: "📱", labelZh: "行動支付", labelEn: "E-Wallet" },
  { id: "bank", emoji: "🏦", labelZh: "銀行轉帳", labelEn: "Bank Transfer" },
  { id: "other", emoji: "✨", labelZh: "其他", labelEn: "Other" },
];

export function formatPaymentMethodLabel(
  value: string | undefined,
  locale: Locale
): string {
  const v = (value || DEFAULT_PAYMENT_METHOD).trim();
  if (!v || v.toLowerCase() === "cash" || v === "現金") {
    return locale === "zh-TW" ? "現金" : "Cash";
  }
  return v;
}

export function getPaymentMethodEmoji(
  value: string | undefined,
  customMethods: PaymentMethodItem[]
): string {
  const v = (value || DEFAULT_PAYMENT_METHOD).trim();
  if (!v || v.toLowerCase() === "cash" || v === "現金") {
    return "💵";
  }
  const found = customMethods.find((m) => m.name === v);
  if (found) {
    return PAYMENT_METHOD_TYPES.find((t) => t.id === found.type)?.emoji ?? "💳";
  }
  return "💳";
}

export function normalizePaymentMethodItem(raw: unknown): PaymentMethodItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const name = typeof o.name === "string" ? o.name.trim() : "";
  if (!id || !name) return null;

  const rawType = typeof o.type === "string" ? o.type : "credit_card";
  const type: PaymentMethodType =
    rawType === "credit_card" ||
    rawType === "ewallet" ||
    rawType === "bank" ||
    rawType === "other"
      ? rawType
      : "credit_card";

  const rawDue = Number(o.paymentDueDay ?? o.payment_due_day);
  const paymentDueDay =
    type === "credit_card" && Number.isFinite(rawDue) && rawDue >= 1 && rawDue <= 31
      ? Math.round(rawDue)
      : null;

  const reminders =
    type === "credit_card" && paymentDueDay
      ? normalizeRecurringReminders(o.reminders)
      : [];

  const rawDismissed = o.dismissedForDate ?? o.dismissed_for_date;
  const dismissedForDate =
    typeof rawDismissed === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDismissed.trim())
      ? rawDismissed.trim()
      : null;

  const rawNotified = o.notifiedReminderKeys ?? o.notified_reminder_keys;
  const notifiedReminderKeys = Array.isArray(rawNotified)
    ? rawNotified.filter((k): k is string => typeof k === "string" && k.length > 0)
    : [];

  return {
    id,
    name,
    type,
    ...(paymentDueDay ? { paymentDueDay } : {}),
    ...(reminders.length > 0 ? { reminders } : {}),
    ...(dismissedForDate ? { dismissedForDate } : {}),
    ...(notifiedReminderKeys.length > 0 ? { notifiedReminderKeys } : {}),
  };
}

/** Returns the earliest monthly due date (YYYY-MM-DD) >= fromYmd for the given day of month (1..31). */
export function getNextCardDueDate(
  dueDay: number,
  fromYmd: string = getTodayLocalYmd()
): string {
  const clampedDay = Math.min(31, Math.max(1, Math.round(dueDay)));
  const p = parseYmd(fromYmd);
  const thisMonthDate = clampBillingDate(p.year, p.month, clampedDay);
  if (thisMonthDate >= fromYmd) {
    return thisMonthDate;
  }
  const nextMonth = p.month === 12 ? 1 : p.month + 1;
  const nextYear = p.month === 12 ? p.year + 1 : p.year;
  return clampBillingDate(nextYear, nextMonth, clampedDay);
}

export interface DueCardReminderRuleMatch {
  rule: RecurringReminderRule;
  nextDueDate: string;
  daysUntil: number;
  triggerDate: string;
  triggerTime: string;
  notifiedKey: string;
}

export function getDueCardReminderRules(
  method: PaymentMethodItem,
  nowDateYmd: string = getTodayLocalYmd(),
  nowTimeHm: string = getNowLocalHm()
): DueCardReminderRuleMatch[] {
  const normalized = normalizePaymentMethodItem(method);
  if (
    !normalized ||
    normalized.type !== "credit_card" ||
    !normalized.paymentDueDay ||
    !normalized.reminders ||
    normalized.reminders.length === 0
  ) {
    return [];
  }

  const nextDueDate = getNextCardDueDate(normalized.paymentDueDay, nowDateYmd);
  if (normalized.dismissedForDate === nextDueDate) return [];

  const nowKey = `${nowDateYmd} ${normalizeReminderTime(nowTimeHm)}`;
  const daysUntil = diffDaysYmd(nowDateYmd, nextDueDate);
  if (daysUntil < 0) return [];

  const notifiedSet = new Set(normalized.notifiedReminderKeys ?? []);
  const matches: DueCardReminderRuleMatch[] = [];

  for (const rule of normalized.reminders) {
    const trigger = getReminderTriggerDateTime(nextDueDate, rule);
    if (nowKey < trigger.dateTimeKey) continue;
    const notifiedKey = `${nextDueDate}@${rule.id}`;
    if (notifiedSet.has(notifiedKey)) continue;

    matches.push({
      rule,
      nextDueDate,
      daysUntil,
      triggerDate: trigger.date,
      triggerTime: trigger.time,
      notifiedKey,
    });
  }

  return matches;
}

export interface TriggeredCardAlert {
  nextDueDate: string;
  daysUntil: number;
  latestRule: RecurringReminderRule;
  triggerDate: string;
  triggerTime: string;
  readKey: string;
}

export function getTriggeredCardAlert(
  method: PaymentMethodItem,
  todayYmd: string = getTodayLocalYmd(),
  nowTimeHm: string = getNowLocalHm()
): TriggeredCardAlert | null {
  const normalized = normalizePaymentMethodItem(method);
  if (
    !normalized ||
    normalized.type !== "credit_card" ||
    !normalized.paymentDueDay ||
    !normalized.reminders ||
    normalized.reminders.length === 0
  ) {
    return null;
  }

  const nextDueDate = getNextCardDueDate(normalized.paymentDueDay, todayYmd);
  if (normalized.dismissedForDate === nextDueDate) return null;

  const nowKey = `${todayYmd} ${normalizeReminderTime(nowTimeHm)}`;
  const daysUntil = diffDaysYmd(todayYmd, nextDueDate);
  if (daysUntil < 0) return null;

  let latestMatch: {
    rule: RecurringReminderRule;
    triggerDate: string;
    triggerTime: string;
  } | null = null;

  for (const rule of normalized.reminders) {
    const trigger = getReminderTriggerDateTime(nextDueDate, rule);
    if (nowKey >= trigger.dateTimeKey) {
      latestMatch = {
        rule,
        triggerDate: trigger.date,
        triggerTime: trigger.time,
      };
    }
  }

  if (!latestMatch) return null;

  return {
    nextDueDate,
    daysUntil,
    latestRule: latestMatch.rule,
    triggerDate: latestMatch.triggerDate,
    triggerTime: latestMatch.triggerTime,
    readKey: `card:${normalized.id}:${nextDueDate}@${latestMatch.rule.id}`,
  };
}

export interface UpcomingCardReminder {
  nextDueDate: string;
  daysUntilDue: number;
  rule: RecurringReminderRule;
  triggerDate: string;
  triggerTime: string;
  dateTimeKey: string;
}

export function getNextScheduledCardReminder(
  method: PaymentMethodItem,
  todayYmd: string = getTodayLocalYmd(),
  nowTimeHm: string = getNowLocalHm()
): UpcomingCardReminder | null {
  const normalized = normalizePaymentMethodItem(method);
  if (
    !normalized ||
    normalized.type !== "credit_card" ||
    !normalized.paymentDueDay ||
    !normalized.reminders ||
    normalized.reminders.length === 0
  ) {
    return null;
  }

  let targetDueDate = getNextCardDueDate(normalized.paymentDueDay, todayYmd);
  if (normalized.dismissedForDate === targetDueDate) {
    const dayAfter = subtractDaysYmd(targetDueDate, -1);
    targetDueDate = getNextCardDueDate(normalized.paymentDueDay, dayAfter);
  }

  const nowKey = `${todayYmd} ${normalizeReminderTime(nowTimeHm)}`;

  for (const rule of normalized.reminders) {
    const trigger = getReminderTriggerDateTime(targetDueDate, rule);
    if (trigger.dateTimeKey > nowKey) {
      return {
        nextDueDate: targetDueDate,
        daysUntilDue: diffDaysYmd(todayYmd, targetDueDate),
        rule,
        triggerDate: trigger.date,
        triggerTime: trigger.time,
        dateTimeKey: trigger.dateTimeKey,
      };
    }
  }

  return null;
}

/** Sums recorded spending on a given credit card for a specific YYYY-MM month (base currency). */
export function computeCardMonthlySpend(
  cardName: string,
  expenses: Expense[],
  baseCurrency: string,
  monthKey: string = getTodayLocalYmd().slice(0, 7)
): { totalBaseAmount: number; count: number } {
  const targetLower = cardName.trim().toLowerCase();
  if (!targetLower) return { totalBaseAmount: 0, count: 0 };

  let totalBaseAmount = 0;
  let count = 0;

  for (const exp of expenses) {
    if ((exp.paymentMethod || "").trim().toLowerCase() !== targetLower) continue;

    if (exp.installment) {
      const schedule = generateInstallmentSchedule(exp, baseCurrency);
      for (const entry of schedule) {
        if (entry.monthKey === monthKey) {
          totalBaseAmount += entry.baseAmount;
          count += 1;
        }
      }
    } else if (exp.recurring) {
      const occList = getRecurringOccurrencesForMonth(exp, monthKey);
      for (const occ of occList) {
        totalBaseAmount += occ.baseAmount;
        count += 1;
      }
    } else if (exp.expenseDate.startsWith(monthKey)) {
      totalBaseAmount += exp.baseAmount;
      count += 1;
    }
  }

  return {
    totalBaseAmount: Math.round(totalBaseAmount * 100) / 100,
    count,
  };
}
