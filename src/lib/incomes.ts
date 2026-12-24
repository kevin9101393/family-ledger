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

export interface IncomeTypeCopy {
  titleLabel: string;
  titlePlaceholder: string;
  amountLabel: string;
  dateLabel: string;
  receivedByLabel: string;
  payerLabel: string;
  payerLabelShort: string;
  payerPlaceholder: string;
  depositAccountLabel: string;
  depositAccountLabelShort: string;
  depositAccountPlaceholder: string;
  recurringLabel: string;
  recurringDayLabel: string;
  templatesTitle: string;
  saveAsTemplateLabel: string;
  templateNamePlaceholder: string;
  saveButtonLabel: string;
}

const INCOME_TYPE_COPY_ZH: Record<IncomeType, IncomeTypeCopy> = {
  salary: {
    titleLabel: "薪資項目",
    titlePlaceholder: "例如：12月薪資",
    amountLabel: "本薪 / 名目金額",
    dateLabel: "發薪日期",
    receivedByLabel: "入帳成員",
    payerLabel: "公司 / 雇主（選填）",
    payerLabelShort: "公司 / 雇主",
    payerPlaceholder: "例如：公司名稱",
    depositAccountLabel: "薪轉帳戶（選填）",
    depositAccountLabelShort: "薪轉帳戶",
    depositAccountPlaceholder: "例如：中信薪轉、Richart",
    recurringLabel: "固定週期發薪",
    recurringDayLabel: "發薪日（1-31）",
    templatesTitle: "一鍵套用薪資範本",
    saveAsTemplateLabel: "存成薪資範本（下次一鍵套用）",
    templateNamePlaceholder: "範本名稱（例如：每月薪資）",
    saveButtonLabel: "儲存實領薪資",
  },
  bonus: {
    titleLabel: "獎金名稱",
    titlePlaceholder: "例如：年終獎金、績效獎金、三節獎金",
    amountLabel: "獎金金額",
    dateLabel: "發放日期",
    receivedByLabel: "入帳成員",
    payerLabel: "發放單位（選填）",
    payerLabelShort: "發放單位",
    payerPlaceholder: "例如：公司名稱",
    depositAccountLabel: "入帳帳戶（選填）",
    depositAccountLabelShort: "入帳帳戶",
    depositAccountPlaceholder: "例如：銀行帳戶、Richart",
    recurringLabel: "固定週期獎金",
    recurringDayLabel: "發放日（1-31）",
    templatesTitle: "一鍵套用獎金範本",
    saveAsTemplateLabel: "存成常用範本（下次一鍵套用）",
    templateNamePlaceholder: "範本名稱（例如：季度績效獎金）",
    saveButtonLabel: "儲存獎金",
  },
  investment: {
    titleLabel: "投資 / 收益名稱",
    titlePlaceholder: "例如：0050 配息、美股股息、定存利息",
    amountLabel: "收益金額",
    dateLabel: "入帳日期",
    receivedByLabel: "入帳成員",
    payerLabel: "券商 / 標的（選填）",
    payerLabelShort: "券商 / 標的",
    payerPlaceholder: "例如：元大證券、0050、富邦銀行",
    depositAccountLabel: "交割 / 入帳帳戶（選填）",
    depositAccountLabelShort: "入帳帳戶",
    depositAccountPlaceholder: "例如：證券交割戶、Richart",
    recurringLabel: "固定週期配息 / 收益",
    recurringDayLabel: "入帳日（1-31）",
    templatesTitle: "一鍵套用範本",
    saveAsTemplateLabel: "存成常用範本（下次一鍵套用）",
    templateNamePlaceholder: "範本名稱（例如：0050 配息）",
    saveButtonLabel: "儲存投資收益",
  },
  side: {
    titleLabel: "副業 / 接案項目",
    titlePlaceholder: "例如：設計接案、家教費、二手拍賣",
    amountLabel: "收入金額",
    dateLabel: "收款日期",
    receivedByLabel: "收款成員",
    payerLabel: "客戶 / 平台（選填）",
    payerLabelShort: "客戶 / 平台",
    payerPlaceholder: "例如：案主名稱、蝦皮、旋轉拍賣",
    depositAccountLabel: "收款方式 / 帳戶（選填）",
    depositAccountLabelShort: "收款方式",
    depositAccountPlaceholder: "例如：銀行帳戶、LINE Pay、現金",
    recurringLabel: "固定週期收入",
    recurringDayLabel: "收款日（1-31）",
    templatesTitle: "一鍵套用範本",
    saveAsTemplateLabel: "存成常用範本（下次一鍵套用）",
    templateNamePlaceholder: "範本名稱（例如：每月家教費）",
    saveButtonLabel: "儲存副業收入",
  },
  refund: {
    titleLabel: "退款 / 報帳項目",
    titlePlaceholder: "例如：網購退貨退款、差旅報帳、刷卡回饋",
    amountLabel: "退款金額",
    dateLabel: "退款日期",
    receivedByLabel: "退款成員",
    payerLabel: "商家 / 來源（選填）",
    payerLabelShort: "商家 / 來源",
    payerPlaceholder: "例如：PChome、大全聯、公司報帳",
    depositAccountLabel: "退款方式 / 帳戶（選填）",
    depositAccountLabelShort: "退款方式",
    depositAccountPlaceholder: "例如：原刷信用卡、銀行帳戶、現金",
    recurringLabel: "固定週期退款 / 回饋",
    recurringDayLabel: "入帳日（1-31）",
    templatesTitle: "一鍵套用範本",
    saveAsTemplateLabel: "存成常用範本（下次一鍵套用）",
    templateNamePlaceholder: "範本名稱（例如：每月交通補助）",
    saveButtonLabel: "儲存退款",
  },
  gift: {
    titleLabel: "禮金 / 紅包項目",
    titlePlaceholder: "例如：過年紅包、生日禮金、婚禮禮金",
    amountLabel: "禮金金額",
    dateLabel: "收受日期",
    receivedByLabel: "收受成員",
    payerLabel: "贈與人（選填）",
    payerLabelShort: "贈與人",
    payerPlaceholder: "例如：爸媽、長輩、朋友",
    depositAccountLabel: "收受方式 / 帳戶（選填）",
    depositAccountLabelShort: "收受方式",
    depositAccountPlaceholder: "例如：現金、銀行帳戶",
    recurringLabel: "固定週期禮金",
    recurringDayLabel: "日期（1-31）",
    templatesTitle: "一鍵套用範本",
    saveAsTemplateLabel: "存成常用範本（下次一鍵套用）",
    templateNamePlaceholder: "範本名稱（例如：過年紅包）",
    saveButtonLabel: "儲存禮金",
  },
  other: {
    titleLabel: "項目名稱",
    titlePlaceholder: "例如：發票中獎、政府補助、其他收入",
    amountLabel: "金額",
    dateLabel: "日期",
    receivedByLabel: "入帳成員",
    payerLabel: "來源（選填）",
    payerLabelShort: "來源",
    payerPlaceholder: "例如：財政部、政府機關、朋友",
    depositAccountLabel: "入帳帳戶 / 方式（選填）",
    depositAccountLabelShort: "入帳帳戶",
    depositAccountPlaceholder: "例如：銀行帳戶、現金",
    recurringLabel: "固定週期收入",
    recurringDayLabel: "入帳日（1-31）",
    templatesTitle: "一鍵套用範本",
    saveAsTemplateLabel: "存成常用範本（下次一鍵套用）",
    templateNamePlaceholder: "範本名稱",
    saveButtonLabel: "儲存收入",
  },
};

const INCOME_TYPE_COPY_EN: Record<IncomeType, IncomeTypeCopy> = {
  salary: {
    titleLabel: "Salary Title",
    titlePlaceholder: "e.g., December Salary",
    amountLabel: "Base Salary / Nominal",
    dateLabel: "Pay Date",
    receivedByLabel: "Received By",
    payerLabel: "Employer (Opt.)",
    payerLabelShort: "Employer",
    payerPlaceholder: "e.g., Company name",
    depositAccountLabel: "Payroll Account (Opt.)",
    depositAccountLabelShort: "Payroll Account",
    depositAccountPlaceholder: "e.g., Chase Checking, Payroll Bank",
    recurringLabel: "Recurring Salary",
    recurringDayLabel: "Payday (1-31)",
    templatesTitle: "1-Tap Salary Templates",
    saveAsTemplateLabel: "Save as reusable salary template",
    templateNamePlaceholder: "Template name (e.g., Monthly Salary)",
    saveButtonLabel: "Save Net Salary",
  },
  bonus: {
    titleLabel: "Bonus Title",
    titlePlaceholder: "e.g., Year-End Bonus, Performance Bonus",
    amountLabel: "Bonus Amount",
    dateLabel: "Payout Date",
    receivedByLabel: "Received By",
    payerLabel: "Employer / Payer (Opt.)",
    payerLabelShort: "Payer",
    payerPlaceholder: "e.g., Company name",
    depositAccountLabel: "Deposit Account (Opt.)",
    depositAccountLabelShort: "Account",
    depositAccountPlaceholder: "e.g., Checking / Savings",
    recurringLabel: "Recurring Bonus",
    recurringDayLabel: "Payout Day (1-31)",
    templatesTitle: "1-Tap Bonus Templates",
    saveAsTemplateLabel: "Save as reusable template",
    templateNamePlaceholder: "Template name (e.g., Quarterly Bonus)",
    saveButtonLabel: "Save Bonus",
  },
  investment: {
    titleLabel: "Investment / Dividend",
    titlePlaceholder: "e.g., ETF Dividend, Stock Gain, Interest",
    amountLabel: "Return Amount",
    dateLabel: "Date",
    receivedByLabel: "Received By",
    payerLabel: "Broker / Asset (Opt.)",
    payerLabelShort: "Broker / Asset",
    payerPlaceholder: "e.g., Vanguard, AAPL, Bank",
    depositAccountLabel: "Account (Opt.)",
    depositAccountLabelShort: "Account",
    depositAccountPlaceholder: "e.g., Brokerage / Bank Account",
    recurringLabel: "Recurring Payout",
    recurringDayLabel: "Payout Day (1-31)",
    templatesTitle: "1-Tap Templates",
    saveAsTemplateLabel: "Save as reusable template",
    templateNamePlaceholder: "Template name (e.g., ETF Dividend)",
    saveButtonLabel: "Save Investment Income",
  },
  side: {
    titleLabel: "Project / Gig Title",
    titlePlaceholder: "e.g., Freelance Design, Tutoring, Resale",
    amountLabel: "Amount",
    dateLabel: "Date",
    receivedByLabel: "Received By",
    payerLabel: "Client / Platform (Opt.)",
    payerLabelShort: "Client / Platform",
    payerPlaceholder: "e.g., Client name, Upwork, eBay",
    depositAccountLabel: "Receiving Account (Opt.)",
    depositAccountLabelShort: "Received In",
    depositAccountPlaceholder: "e.g., Bank, PayPal, Cash",
    recurringLabel: "Recurring Income",
    recurringDayLabel: "Day of Month (1-31)",
    templatesTitle: "1-Tap Templates",
    saveAsTemplateLabel: "Save as reusable template",
    templateNamePlaceholder: "Template name (e.g., Monthly Retainer)",
    saveButtonLabel: "Save Side Income",
  },
  refund: {
    titleLabel: "Refund / Reimbursement",
    titlePlaceholder: "e.g., Return Refund, Travel Reimbursement",
    amountLabel: "Refund Amount",
    dateLabel: "Refund Date",
    receivedByLabel: "Refunded To",
    payerLabel: "Merchant / Source (Opt.)",
    payerLabelShort: "Merchant / Source",
    payerPlaceholder: "e.g., Amazon, Costco, Employer",
    depositAccountLabel: "Refund Method (Opt.)",
    depositAccountLabelShort: "Refund Method",
    depositAccountPlaceholder: "e.g., Original Card, Bank, Cash",
    recurringLabel: "Recurring Refund",
    recurringDayLabel: "Day of Month (1-31)",
    templatesTitle: "1-Tap Templates",
    saveAsTemplateLabel: "Save as reusable template",
    templateNamePlaceholder: "Template name (e.g., Commute Reimbursement)",
    saveButtonLabel: "Save Refund",
  },
  gift: {
    titleLabel: "Gift Title",
    titlePlaceholder: "e.g., Lunar New Year Gift, Birthday Gift",
    amountLabel: "Gift Amount",
    dateLabel: "Date",
    receivedByLabel: "Received By",
    payerLabel: "From (Opt.)",
    payerLabelShort: "From",
    payerPlaceholder: "e.g., Parents, Family, Friend",
    depositAccountLabel: "Received In (Opt.)",
    depositAccountLabelShort: "Received In",
    depositAccountPlaceholder: "e.g., Cash, Bank Account",
    recurringLabel: "Recurring Gift",
    recurringDayLabel: "Day of Month (1-31)",
    templatesTitle: "1-Tap Templates",
    saveAsTemplateLabel: "Save as reusable template",
    templateNamePlaceholder: "Template name (e.g., Annual Gift)",
    saveButtonLabel: "Save Gift",
  },
  other: {
    titleLabel: "Title",
    titlePlaceholder: "e.g., Lottery, Subsidy, Other Income",
    amountLabel: "Amount",
    dateLabel: "Date",
    receivedByLabel: "Received By",
    payerLabel: "Source (Opt.)",
    payerLabelShort: "Source",
    payerPlaceholder: "e.g., Source or payer",
    depositAccountLabel: "Account (Opt.)",
    depositAccountLabelShort: "Account",
    depositAccountPlaceholder: "e.g., Bank, Cash",
    recurringLabel: "Recurring Income",
    recurringDayLabel: "Day of Month (1-31)",
    templatesTitle: "1-Tap Templates",
    saveAsTemplateLabel: "Save as reusable template",
    templateNamePlaceholder: "Template name",
    saveButtonLabel: "Save Income",
  },
};

export function getIncomeTypeCopy(type: IncomeType, locale: Locale): IncomeTypeCopy {
  const dict = locale === "zh-TW" ? INCOME_TYPE_COPY_ZH : INCOME_TYPE_COPY_EN;
  return dict[type] ?? dict.other;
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
];
