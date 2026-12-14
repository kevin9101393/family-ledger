import type { Locale, PaymentMethodItem, PaymentMethodType } from "@/types/ledger";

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
