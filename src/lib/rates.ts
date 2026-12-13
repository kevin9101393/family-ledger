import type { CurrencyCode } from "@/lib/currency";

export const FALLBACK_RATES_TO_TWD: Record<string, number> = {
  TWD: 1,
  RMB: 4.5,
  CNY: 4.5,
  JPY: 0.215,
  USD: 32.5,
  EUR: 35.0,
  KRW: 0.023,
  GBP: 41.2,
};

interface CachedRates {
  base: string;
  ratesToBase: Record<string, number>;
  fetchedAt: number;
  source: "live" | "fallback";
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const cache = new Map<string, CachedRates>();

function normalizeIso(code: string): string {
  const upper = code.toUpperCase();
  return upper === "RMB" ? "CNY" : upper;
}

export async function getRatesToBase(
  baseCurrency: CurrencyCode = "TWD"
): Promise<CachedRates> {
  const baseKey = baseCurrency.toUpperCase();
  const existing = cache.get(baseKey);
  if (existing && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
    return existing;
  }

  const isoBase = normalizeIso(baseKey);
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${isoBase}`, {
      signal: AbortSignal.timeout(4500),
      next: { revalidate: 21600 },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = (await res.json()) as {
      result?: string;
      rates?: Record<string, number>;
    };
    if (json.result !== "success" || !json.rates) {
      throw new Error("Unexpected rate API response");
    }

    // open.er-api returns 1 BASE = X TARGET; we want 1 TARGET = Y BASE
    const targetList = ["TWD", "CNY", "JPY", "USD", "EUR", "KRW", "GBP"];
    const ratesToBase: Record<string, number> = { [baseKey]: 1 };

    for (const iso of targetList) {
      const perBase = json.rates[iso];
      if (typeof perBase === "number" && perBase > 0) {
        const rate = Math.round((1 / perBase) * 1_000_000) / 1_000_000;
        ratesToBase[iso] = rate;
        if (iso === "CNY") {
          ratesToBase["RMB"] = rate;
        }
      }
    }

    const entry: CachedRates = {
      base: baseKey,
      ratesToBase,
      fetchedAt: Date.now(),
      source: "live",
    };
    cache.set(baseKey, entry);
    return entry;
  } catch {
    // Compute fallback rates relative to baseCurrency
    const baseInTwd = FALLBACK_RATES_TO_TWD[baseKey] ?? 1;
    const ratesToBase: Record<string, number> = {};
    for (const [code, twdRate] of Object.entries(FALLBACK_RATES_TO_TWD)) {
      ratesToBase[code] = Math.round((twdRate / baseInTwd) * 1_000_000) / 1_000_000;
    }
    ratesToBase[baseKey] = 1;

    return {
      base: baseKey,
      ratesToBase,
      fetchedAt: Date.now(),
      source: "fallback",
    };
  }
}
