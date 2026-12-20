export type CurrencyCode = "TWD" | "RMB" | "JPY" | "USD" | "EUR" | "KRW" | "GBP" | string;

const ZERO_DECIMAL_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

export function formatMoney(
  amount: number,
  currency: CurrencyCode = "TWD",
  locale: "zh-TW" | "en" = "zh-TW"
): string {
  const upper = currency.toUpperCase();
  const intlLocale = locale === "zh-TW" ? "zh-TW" : "en-US";

  if (upper === "RMB") {
    const absAmount = Math.abs(amount);
    const formatted = new Intl.NumberFormat(intlLocale, {
      minimumFractionDigits: Number.isInteger(absAmount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(absAmount);
    return amount < 0 ? `-RMB ${formatted}` : `RMB ${formatted}`;
  }

  const digits = ZERO_DECIMAL_CURRENCIES.has(upper) ? 0 : 2;
  try {
    return new Intl.NumberFormat(intlLocale, {
      style: "currency",
      currency: upper,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${upper} ${amount.toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  }
}

export function convertToBase(amount: number, exchangeRate: number): number {
  return Math.round(amount * exchangeRate * 100) / 100;
}
