import type { CurrencyCode } from "@/lib/currency";

export type Locale = "zh-TW" | "en";
export type LedgerType = "daily" | "travel";

export interface Ledger {
  id: string;
  nameZh: string;
  nameEn: string;
  type: LedgerType;
  isShared: boolean;
  baseCurrency: CurrencyCode;
  defaultEntryCurrency: CurrencyCode;
  accentColor: string;
  dateRange?: string;
}

export interface Category {
  id: string;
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
  paidBy: string;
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
}
