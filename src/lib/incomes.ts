import { convertToBase, type CurrencyCode } from "@/lib/currency";
import { parseYmd } from "@/lib/installments";
import { getTodayLocalYmd } from "@/lib/recurring";

function buildClampedYmd(year: number, month: number, day: number): string {
  const lastDay = new Date(year, month, 0).getDate();
  const clamped = Math.min(Math.max(1, day), lastDay);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}
import type {
  Income,
  IncomeLineItem,
  IncomeRecurringPlan,
  IncomeType,
  Locale,
} from "@/types/ledger";

export interface IncomeTypeMeta {
  id: IncomeType;
  emoji: string;
  color: string;
  labelZh: string;
  labelEn: string;
}

export const INCOME_TYPES: IncomeTypeMeta[] = [
  { id: "salary", emoji: "💼", color: "#10b981", labelZh: "月薪", labelEn: "Salary" },
  { id: "bonus", emoji: "🎁", color: "#f59e0b", labelZh: "獎金", labelEn: "Bonus" },
  { id: "investment", emoji: "📈", color: "#3b82f6", labelZh: "投資 / 股息", labelEn: "Investment" },
  { id: "side", emoji: "🛠️", color: "#8b5cf6", labelZh: "副業 / 接案", labelEn: "Side Hustle" },
  { id: "refund", emoji: "🧾", color: "#06b6d4", labelZh: "報帳 / 退款", labelEn: "Refund" },
  { id: "gift", emoji: "🧧", color: "#ec4899", labelZh: "紅包 / 禮金", labelEn: "Gift" },
  { id: "other", emoji: "✨", color: "#64748b", labelZh: "其他收入", labelEn: "Other" },
];

export const INCOME_TYPE_MAP: Record<IncomeType, IncomeTypeMeta> = Object.fromEntries(
  INCOME_TYPES.map((t) => [t.id, t])
) as Record<IncomeType, IncomeTypeMeta>;

export function normalizeIncomeType(raw: unknown): IncomeType {
  if (typeof raw === "string" && raw in INCOME_TYPE_MAP) {
    return raw as IncomeType;
  }
  return "other";
}

export function getIncomeTypeMeta(type: IncomeType): IncomeTypeMeta {
  return INCOME_TYPE_MAP[type] ?? INCOME_TYPE_MAP.other;
}

export interface PayslipPresetChip {
  labelZh: string;
  labelEn: string;
  shortZh: string;
  shortEn: string;
}

export const EARNING_PRESET_CHIPS: PayslipPresetChip[] = [
  { labelZh: "伙食津貼", labelEn: "Meal Allowance", shortZh: "伙食津貼", shortEn: "Meal" },
  { labelZh: "加班費", labelEn: "Overtime", shortZh: "加班費", shortEn: "Overtime" },
  { labelZh: "交通津貼", labelEn: "Transport Allowance", shortZh: "交通津貼", shortEn: "Transport" },
  { labelZh: "全勤獎金", labelEn: "Full Attendance", shortZh: "全勤", shortEn: "Attendance" },
  { labelZh: "租屋 / 房屋補助", labelEn: "Housing Allowance", shortZh: "房屋補助", shortEn: "Housing" },
  { labelZh: "績效加給", labelEn: "Performance Bonus", shortZh: "績效加給", shortEn: "Performance" },
];

export const DEDUCTION_PRESET_CHIPS: PayslipPresetChip[] = [
  { labelZh: "勞保費", labelEn: "Labor Insurance", shortZh: "勞保", shortEn: "Labor Ins" },
  { labelZh: "健保費", labelEn: "Health Insurance", shortZh: "健保", shortEn: "Health Ins" },
  { labelZh: "所得稅預扣", labelEn: "Income Tax", shortZh: "所得稅", shortEn: "Tax" },
  { labelZh: "勞退自提 (6%)", labelEn: "Voluntary Pension (6%)", shortZh: "勞退自提", shortEn: "Pension 6%" },
  { labelZh: "二代健保補充保費", labelEn: "2nd-Gen NHI", shortZh: "二代健保", shortEn: "2nd-Gen NHI" },
  { labelZh: "職工福利金", labelEn: "Welfare Fee", shortZh: "福利金", shortEn: "Welfare" },
  { labelZh: "請假扣款", labelEn: "Leave Deduction", shortZh: "請假扣款", shortEn: "Leave" },
];

export function makeLineItemId(): string {
  return `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeIncomeLineItems(raw: unknown): IncomeLineItem[] {
  if (!Array.isArray(raw)) return [];
  const list: IncomeLineItem[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    const amount = Number(obj.amount);
    if (!label && (!Number.isFinite(amount) || amount <= 0)) continue;
    list.push({
      id: typeof obj.id === "string" && obj.id ? obj.id : `li-${i}-${label.slice(0, 8)}`,
      label: label || "Item",
      amount: Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : 0,
    });
  }
  return list;
}

export function normalizeIncomeRecurring(
  raw: unknown,
  fallbackDate: string
): IncomeRecurringPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const frequency = obj.frequency === "yearly" ? "yearly" : obj.frequency === "monthly" ? "monthly" : null;
  if (!frequency) return null;
  const parsed = parseYmd(fallbackDate);
  const rawDay = Number(obj.billingDay);
  const billingDay = Number.isFinite(rawDay)
    ? Math.min(31, Math.max(1, Math.round(rawDay)))
    : parsed.day;
  const rawMonth = Number(obj.billingMonth);
  const billingMonth =
    frequency === "yearly"
      ? Number.isFinite(rawMonth)
        ? Math.min(12, Math.max(1, Math.round(rawMonth)))
        : parsed.month
      : undefined;
  const endDate =
    typeof obj.endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.endDate)
      ? obj.endDate
      : null;
  return {
    frequency,
    billingDay,
    ...(billingMonth ? { billingMonth } : {}),
    endDate,
  };
}

export interface ComputedIncomeTotals {
  baseAmountRaw: number;
  earningsTotal: number;
  deductionsTotal: number;
  grossAmount: number;
  netAmount: number;
  baseGrossAmount: number;
  baseDeductionsTotal: number;
  baseNetAmount: number;
}

export function computeIncomeTotals(
  baseAmountRaw: number,
  earnings: IncomeLineItem[],
  deductions: IncomeLineItem[],
  exchangeRate: number
): ComputedIncomeTotals {
  const safeBase = Number.isFinite(baseAmountRaw) && baseAmountRaw >= 0 ? baseAmountRaw : 0;
  const safeRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 1;
  const earningsTotal = earnings.reduce(
    (s, r) => s + (Number.isFinite(r.amount) && r.amount > 0 ? r.amount : 0),
    0
  );
  const deductionsTotal = deductions.reduce(
    (s, r) => s + (Number.isFinite(r.amount) && r.amount > 0 ? r.amount : 0),
    0
  );
  const grossAmount = Math.round((safeBase + earningsTotal) * 100) / 100;
  const netAmount = Math.round((grossAmount - deductionsTotal) * 100) / 100;
  const baseGrossAmount = convertToBase(grossAmount, safeRate);
  const baseDeductionsTotal = convertToBase(deductionsTotal, safeRate);
  const baseNetAmount = convertToBase(netAmount, safeRate);

  return {
    baseAmountRaw: Math.round(safeBase * 100) / 100,
    earningsTotal: Math.round(earningsTotal * 100) / 100,
    deductionsTotal: Math.round(deductionsTotal * 100) / 100,
    grossAmount,
    netAmount,
    baseGrossAmount,
    baseDeductionsTotal,
    baseNetAmount,
  };
}

export interface IncomeOccurrence {
  date: string;
  monthKey: string;
  grossAmount: number;
  deductionsTotal: number;
  netAmount: number;
  baseGrossAmount: number;
  baseDeductionsTotal: number;
  baseNetAmount: number;
}

export interface IncomeRecurringSummary {
  billedCount: number;
  totalNetAmount: number;
  totalBaseNetAmount: number;
  totalBaseGrossAmount: number;
  totalBaseDeductions: number;
  latestDate: string;
}

export function getIncomeOccurrenceForMonth(
  income: Income,
  monthKey: string
): IncomeOccurrence | null {
  const totals = computeIncomeTotals(
    income.baseAmountRaw,
    income.earnings,
    income.deductions,
    income.exchangeRate
  );

  if (!income.recurring) {
    if (!income.incomeDate.startsWith(monthKey)) return null;
    return {
      date: income.incomeDate,
      monthKey,
      grossAmount: totals.grossAmount,
      deductionsTotal: totals.deductionsTotal,
      netAmount: totals.netAmount,
      baseGrossAmount: totals.baseGrossAmount,
      baseDeductionsTotal: totals.baseDeductionsTotal,
      baseNetAmount: totals.baseNetAmount,
    };
  }

  const [yStr, mStr] = monthKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;

  const plan = income.recurring;
  const startMonthKey = income.incomeDate.slice(0, 7);
  if (monthKey < startMonthKey) return null;

  if (plan.frequency === "yearly") {
    const targetMonth = plan.billingMonth ?? parseYmd(income.incomeDate).month;
    if (month !== targetMonth) return null;
  }

  const occDate = buildClampedYmd(year, month, plan.billingDay);
  if (occDate < income.incomeDate) return null;
  if (plan.endDate && occDate > plan.endDate) return null;

  return {
    date: occDate,
    monthKey,
    grossAmount: totals.grossAmount,
    deductionsTotal: totals.deductionsTotal,
    netAmount: totals.netAmount,
    baseGrossAmount: totals.baseGrossAmount,
    baseDeductionsTotal: totals.baseDeductionsTotal,
    baseNetAmount: totals.baseNetAmount,
  };
}

export function getIncomeSummaryToDate(
  income: Income,
  todayYmd = getTodayLocalYmd()
): IncomeRecurringSummary {
  const totals = computeIncomeTotals(
    income.baseAmountRaw,
    income.earnings,
    income.deductions,
    income.exchangeRate
  );

  if (!income.recurring) {
    return {
      billedCount: 1,
      totalNetAmount: totals.netAmount,
      totalBaseNetAmount: totals.baseNetAmount,
      totalBaseGrossAmount: totals.baseGrossAmount,
      totalBaseDeductions: totals.baseDeductionsTotal,
      latestDate: income.incomeDate,
    };
  }

  const plan = income.recurring;
  const effectiveEnd =
    plan.endDate && plan.endDate < todayYmd ? plan.endDate : todayYmd;

  if (income.incomeDate > effectiveEnd) {
    return {
      billedCount: 0,
      totalNetAmount: 0,
      totalBaseNetAmount: 0,
      totalBaseGrossAmount: 0,
      totalBaseDeductions: 0,
      latestDate: income.incomeDate,
    };
  }

  const start = parseYmd(income.incomeDate);
  const end = parseYmd(effectiveEnd);
  let count = 0;
  let latestDate = income.incomeDate;

  if (plan.frequency === "monthly") {
    let y = start.year;
    let m = start.month;
    while (y < end.year || (y === end.year && m <= end.month)) {
      const d = buildClampedYmd(y, m, plan.billingDay);
      if (d >= income.incomeDate && d <= effectiveEnd) {
        count += 1;
        latestDate = d;
      }
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      if (count > 600) break;
    }
  } else {
    const targetMonth = plan.billingMonth ?? start.month;
    for (let y = start.year; y <= end.year; y += 1) {
      const d = buildClampedYmd(y, targetMonth, plan.billingDay);
      if (d >= income.incomeDate && d <= effectiveEnd) {
        count += 1;
        latestDate = d;
      }
    }
  }

  return {
    billedCount: count,
    totalNetAmount: Math.round(totals.netAmount * count * 100) / 100,
    totalBaseNetAmount: Math.round(totals.baseNetAmount * count * 100) / 100,
    totalBaseGrossAmount: Math.round(totals.baseGrossAmount * count * 100) / 100,
    totalBaseDeductions: Math.round(totals.baseDeductionsTotal * count * 100) / 100,
    latestDate,
  };
}

export function formatIncomeRecurringLabel(
  plan: IncomeRecurringPlan,
  locale: Locale
): string {
  if (plan.frequency === "yearly") {
    const m = plan.billingMonth ?? 1;
    return locale === "zh-TW"
      ? `每年 ${m}/${plan.billingDay} 固定入帳`
      : `Yearly on ${m}/${plan.billingDay}`;
  }
  return locale === "zh-TW"
    ? `每月 ${plan.billingDay} 號固定入帳`
    : `Monthly on day ${plan.billingDay}`;
}

export const STARTER_INCOME_TEMPLATES: {
  key: string;
  nameZh: string;
  nameEn: string;
  incomeType: IncomeType;
  titleZh: string;
  titleEn: string;
  currency: CurrencyCode;
  baseAmountRaw: number;
  earnings: { labelZh: string; labelEn: string; amount: number }[];
  deductions: { labelZh: string; labelEn: string; amount: number }[];
}[] = [
  {
    key: "starter-salary",
    nameZh: "月薪範本",
    nameEn: "Monthly Salary",
    incomeType: "salary",
    titleZh: "月薪",
    titleEn: "Monthly Salary",
    currency: "TWD",
    baseAmountRaw: 60000,
    earnings: [{ labelZh: "伙食津貼", labelEn: "Meal Allowance", amount: 2400 }],
    deductions: [
      { labelZh: "勞保費", labelEn: "Labor Insurance", amount: 1100 },
      { labelZh: "健保費", labelEn: "Health Insurance", amount: 1050 },
    ],
  },
  {
    key: "starter-bonus",
    nameZh: "獎金範本",
    nameEn: "Bonus",
    incomeType: "bonus",
    titleZh: "績效 / 年終獎金",
    titleEn: "Performance Bonus",
    currency: "TWD",
    baseAmountRaw: 40000,
    earnings: [],
    deductions: [
      { labelZh: "所得稅預扣", labelEn: "Income Tax", amount: 1400 },
      { labelZh: "二代健保補充保費", labelEn: "2nd-Gen NHI", amount: 800 },
    ],
  },
];
