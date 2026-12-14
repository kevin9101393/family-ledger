import type { CurrencyCode } from "@/lib/currency";

export type Locale = "zh-TW" | "en";
export type LedgerType = "daily" | "travel";

export interface MemberProfile {
  id: string;
  displayName: string;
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
}

export interface Category {
  id: string;
  slug?: string;
  nameZh: string;
  nameEn: string;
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
  note: string;
  paidBy: string; // Display name for UI
  paidById?: string; // User UUID in Supabase mode
  paymentMethod?: string;
  source: "manual" | "ai";
}

export interface ProposedExpense {
  ledgerId: string;
  categoryId: string;
  amount: number;
  currency: CurrencyCode;
  exchangeRate: number;
  note: string;
  expenseDate: string;
  paidBy: string;
  paidById?: string;
}
