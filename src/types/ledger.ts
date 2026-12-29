import type { CurrencyCode } from "@/lib/currency";

export type Locale = "zh-TW" | "en";
export type LedgerType = "daily" | "travel";
export type PaymentMethodType = "credit_card" | "ewallet" | "bank" | "other";
export type InstallmentFrequency = "monthly" | "yearly";
export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";
export type IncomeRecurringFrequency = "monthly" | "yearly";
export type LoanRepaymentMethod = "equal_payment" | "equal_principal";

export interface InstallmentPlan {
  count: number; // >= 2
  frequency: InstallmentFrequency;
  billingDay: number; // 1..31
  billingMonth?: number; // 1..12 (used when frequency === "yearly")
  startOffset?: number; // 0 = purchase month/year (default), 1 = next month/year
}

export interface RecurringReminderRule {
  id: string;
  daysBefore: number; // 0..90 (0 = on billing day)
  time: string; // "HH:MM" 24-hour format (Asia/Taipei), e.g. "09:00", "21:30"
}

export interface RecurringPlan {
  frequency: RecurringFrequency;
  interval?: number; // >= 1, default 1 (e.g., 3 + "monthly" = every 3 months)
  billingDay: number; // 1..31 (used for monthly/yearly)
  billingMonth?: number; // 1..12 (used when frequency === "yearly")
  endDate?: string | null; // optional YYYY-MM-DD (inclusive stop date)
  reminders?: RecurringReminderRule[]; // multiple scheduled reminders with exact HH:MM
  notifiedReminderKeys?: string[]; // "<nextBillingDate>@<ruleId>" already pushed
  reminderDaysBefore?: number | null; // legacy single reminder field (auto-migrated)
  dismissedForDate?: string | null; // YYYY-MM-DD of upcoming billing date already acknowledged/renewed
  lastNotifiedForDate?: string | null; // legacy single-reminder dedup field
}

export interface PaymentMethodItem {
  id: string;
  name: string;
  type: PaymentMethodType;
  paymentDueDay?: number | null; // 1..31 monthly credit card payment due day
  reminders?: RecurringReminderRule[]; // multiple scheduled reminders with exact HH:MM
  dismissedForDate?: string | null; // YYYY-MM-DD due date marked as paid
  notifiedReminderKeys?: string[]; // "<nextDueDate>@<ruleId>" already pushed
}

export interface MemberProfile {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  role?: "owner" | "member";
}

export interface FamilyInfo {
  id: string;
  name: string;
  inviteCode: string;
  members: MemberProfile[];
}

export interface Ledger {
  id: string;
  ownerId?: string;
  familyId?: string | null;
  nameZh: string;
  nameEn: string;
  type: LedgerType;
  icon: string;
  isShared: boolean;
  baseCurrency: CurrencyCode;
  defaultEntryCurrency: CurrencyCode;
  accentColor: string;
  startDate?: string | null;
  endDate?: string | null;
  dateRange?: string;
  deletedAt?: string | null;
}

export interface Category {
  id: string;
  slug?: string;
  nameZh: string;
  nameEn: string;
  emoji: string;
  color: string;
  isSystem?: boolean;
  ownerId?: string;
  familyId?: string | null;
}

export interface CategoryFormInput {
  name: string;
  emoji: string;
  color: string;
}

export interface Expense {
  id: string;
  ledgerId: string;
  categoryId: string;
  amount: number;
  currency: CurrencyCode;
  exchangeRate: number;
  baseAmount: number;
  expenseDate: string; // YYYY-MM-DD
  title: string; // What was bought (花費內容)
  note: string; // Optional extra note (備註)
  location: string; // Where it happened (地點)
  paymentMethod: string; // "cash" or custom card/method name
  paidBy: string; // Display name for UI
  paidById?: string; // User UUID in Supabase mode
  source: "manual" | "ai";
  installment?: InstallmentPlan | null;
  recurring?: RecurringPlan | null;
  deletedAt?: string | null;
}

export interface ProposedExpense {
  ledgerId: string;
  categoryId: string;
  amount: number;
  currency: CurrencyCode;
  exchangeRate: number;
  title: string;
  note: string;
  location: string;
  paymentMethod: string;
  expenseDate: string;
  paidBy: string;
  paidById?: string;
  installment?: InstallmentPlan | null;
  recurring?: RecurringPlan | null;
  deletedAt?: string | null;
}

export interface LoanRateChange {
  id: string;
  effectiveDate: string; // YYYY-MM-DD (applied to billing dates >= effectiveDate)
  annualRate: number; // e.g. 2.435 for 2.435%
  note?: string;
}

export interface Loan {
  id: string;
  ownerId?: string;
  familyId?: string | null;
  isShared: boolean;
  ledgerId?: string | null;
  categoryId: string;
  name: string;
  principal: number;
  currency: CurrencyCode;
  exchangeRate: number;
  annualRate: number; // initial rate e.g. 2.185 for 2.185%
  rateChanges?: LoanRateChange[];
  termMonths: number;
  graceMonths: number;
  repaymentMethod: LoanRepaymentMethod;
  startDate: string; // YYYY-MM-DD
  billingDay: number; // 1..31
  handlingFee: number;
  paymentMethod: string;
  paidBy: string;
  paidById?: string;
  note: string;
  deletedAt?: string | null;
}

export interface LoanFormInput {
  isShared: boolean;
  categoryId: string;
  name: string;
  principal: number;
  currency: CurrencyCode;
  exchangeRate: number;
  annualRate: number;
  rateChanges?: LoanRateChange[];
  termMonths: number;
  graceMonths: number;
  repaymentMethod: LoanRepaymentMethod;
  startDate: string;
  billingDay: number;
  handlingFee: number;
  paymentMethod: string;
  paidBy: string;
  paidById?: string;
  note: string;
  deletedAt?: string | null;
}

export type IncomeType =
  | "salary"
  | "bonus"
  | "investment"
  | "side"
  | "refund"
  | "gift"
  | "other";

export interface IncomeLineItem {
  id: string;
  label: string;
  amount: number;
}

export interface IncomeRecurringPlan {
  frequency: IncomeRecurringFrequency;
  billingDay: number; // 1..31
  billingMonth?: number; // 1..12 (for yearly)
  endDate?: string | null; // optional YYYY-MM-DD inclusive
}

export interface Income {
  id: string;
  ledgerId: string;
  ownerId?: string;
  familyId?: string | null;
  isShared: boolean;
  incomeType: IncomeType;
  title: string;
  payer: string; // employer / source (e.g. Tech Corp)
  depositAccount: string; // bank / account (e.g. Richart)
  receivedBy: string; // display name
  receivedById?: string; // user UUID
  incomeDate: string; // YYYY-MM-DD
  currency: CurrencyCode;
  exchangeRate: number;
  baseAmountRaw: number; // nominal base in entry currency
  earnings: IncomeLineItem[];
  deductions: IncomeLineItem[];
  grossAmount: number; // baseAmountRaw + sum(earnings) in entry currency
  netAmount: number; // grossAmount - sum(deductions) in entry currency
  baseNetAmount: number; // netAmount converted to base currency (TWD)
  recurring?: IncomeRecurringPlan | null;
  note: string;
  source: "manual" | "ai";
  deletedAt?: string | null;
}

export interface IncomeFormInput {
  ledgerId: string;
  isShared?: boolean;
  incomeType: IncomeType;
  title: string;
  payer: string;
  depositAccount: string;
  receivedBy: string;
  receivedById?: string;
  incomeDate: string;
  currency: CurrencyCode;
  exchangeRate: number;
  baseAmountRaw: number;
  earnings: IncomeLineItem[];
  deductions: IncomeLineItem[];
  recurring?: IncomeRecurringPlan | null;
  note: string;
}

export interface IncomeTemplate {
  id: string;
  ledgerId?: string | null;
  ownerId?: string;
  name: string;
  incomeType: IncomeType;
  title: string;
  payer: string;
  depositAccount: string;
  currency: CurrencyCode;
  baseAmountRaw: number;
  earnings: IncomeLineItem[];
  deductions: IncomeLineItem[];
  isShared?: boolean;
}

export interface IncomeTemplateInput {
  ledgerId?: string | null;
  name: string;
  incomeType: IncomeType;
  title: string;
  payer: string;
  depositAccount: string;
  currency: CurrencyCode;
  baseAmountRaw: number;
  earnings: IncomeLineItem[];
  deductions: IncomeLineItem[];
  isShared?: boolean;
}

export interface ProposedIncome extends IncomeFormInput {
  source?: "manual" | "ai";
}

export type CommentTargetType = "expense" | "income" | "loan" | "ledger";
export type CommentReactionEmoji = string;

export interface ItemComment {
  id: string;
  targetType: CommentTargetType;
  targetId: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  body: string;
  /** Map of emoji -> array of user IDs who reacted */
  reactions: Record<string, string[]>;
  editedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}
