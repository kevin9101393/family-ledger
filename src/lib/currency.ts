export type CurrencyCode = "TWD" | "JPY" | "USD" | "EUR" | "KRW" | "GBP" | string;

const ZERO_DECIMAL_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

export function formatMoney(
  amount: number,
  currency: CurrencyCode = "TWD",
  locale: "zh-TW" | "en" = "zh-TW"
): string {
  const digits = ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale === "zh-TW" ? "zh-TW" : "en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${currency.toUpperCase()} ${amount.toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  }
}

export function convertToBase(amount: number, exchangeRate: number): number {
  return Math.round(amount * exchangeRate * 100) / 100;
}
