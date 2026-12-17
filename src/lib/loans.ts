import { convertToBase, type CurrencyCode } from "@/lib/currency";
import { clampBillingDate, getCurrencyDecimals, parseYmd } from "@/lib/installments";
import { getTodayLocalYmd } from "@/lib/recurring";
import type { Loan, LoanRateChange, LoanRepaymentMethod } from "@/types/ledger";

export interface LoanCalcInput {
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
  handlingFee?: number;
}

export interface LoanScheduleEntry {
  period: number; // 1..termMonths
  totalPeriods: number;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  isGrace: boolean;
  annualRate: number;
  rateChanged: boolean;
  principal: number;
  interest: number;
  payment: number;
  remainingBalance: number;
  basePrincipal: number;
  baseInterest: number;
  basePayment: number;
  baseRemainingBalance: number;
}

export interface LoanSummary {
  schedule: LoanScheduleEntry[];
  graceMonths: number;
  totalPeriods: number;
  currentAnnualRate: number;
  totalInterest: number;
  totalRepayment: number; // principal + totalInterest
  totalCostWithFee: number; // principal + totalInterest + handlingFee
  baseTotalInterest: number;
  baseTotalRepayment: number;
  graceMonthlyPayment: number | null;
  firstAmortPayment: number;
  lastAmortPayment: number;
  billedEntries: LoanScheduleEntry[];
  paidCount: number;
  remainingCount: number;
  paidPrincipal: number;
  paidInterest: number;
  paidTotal: number;
  basePaidTotal: number;
  remainingPrincipal: number;
  progressPct: number; // 0..100 based on principal repaid
  nextPayment: LoanScheduleEntry | null;
  payoffDate: string;
  isInGracePeriod: boolean;
  isPaidOff: boolean;
}

function roundToDecimals(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function normalizeLoanRateChanges(raw: unknown): LoanRateChange[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: LoanRateChange[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawDate =
      typeof obj.effectiveDate === "string"
        ? obj.effectiveDate.trim()
        : typeof obj.effective_date === "string"
          ? obj.effective_date.trim()
          : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) continue;
    const rate = Number(obj.annualRate ?? obj.annual_rate);
    if (!Number.isFinite(rate) || rate < 0) continue;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim()
        : `rc-${rawDate}-${i}`;
    const note = typeof obj.note === "string" ? obj.note.trim() : "";
    cleaned.push({
      id,
      effectiveDate: rawDate,
      annualRate: Math.round(rate * 10000) / 10000,
      ...(note ? { note } : {}),
    });
  }
  return cleaned.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
}

export function getEffectiveAnnualRate(
  initialAnnualRate: number,
  rateChanges: LoanRateChange[] | undefined,
  dateYmd: string
): number {
  let active = Math.max(0, Number(initialAnnualRate) || 0);
  if (!rateChanges || rateChanges.length === 0) return active;
  for (const rc of rateChanges) {
    if (rc.effectiveDate <= dateYmd) {
      active = rc.annualRate;
    } else {
      break;
    }
  }
  return active;
}

function getFirstLoanBillingAnchor(
  startDate: string,
  billingDay: number
): { year: number; month: number } {
  const parsed = parseYmd(startDate);
  const candidate = clampBillingDate(parsed.year, parsed.month, billingDay);
  if (candidate < startDate) {
    const nextTotalMonths = parsed.year * 12 + (parsed.month - 1) + 1;
    return {
      year: Math.floor(nextTotalMonths / 12),
      month: (nextTotalMonths % 12) + 1,
    };
  }
  return { year: parsed.year, month: parsed.month };
}

export function generateLoanSchedule(
  input: LoanCalcInput,
  baseCurrency: CurrencyCode = "TWD"
): LoanScheduleEntry[] {
  const P = Math.max(0, Number(input.principal) || 0);
  const totalPeriods = Math.min(600, Math.max(1, Math.round(Number(input.termMonths) || 1)));
  if (P <= 0) return [];

  const graceMonths = Math.min(
    Math.max(0, Math.round(Number(input.graceMonths) || 0)),
    Math.max(0, totalPeriods - 1)
  );
  const amortPeriods = Math.max(1, totalPeriods - graceMonths);
  const initialAnnualRate = Math.max(0, Number(input.annualRate) || 0);
  const sortedChanges = normalizeLoanRateChanges(input.rateChanges);
  const origDecimals = getCurrencyDecimals(input.currency);
  const baseDecimals = getCurrencyDecimals(baseCurrency);
  const fxRate = Number(input.exchangeRate) > 0 ? Number(input.exchangeRate) : 1;

  const anchor = getFirstLoanBillingAnchor(input.startDate, input.billingDay || 1);
  const equalPrincipal = P / amortPeriods;

  let balance = P;
  let prevPeriodAnnualRate: number | null = null;
  let prevAmortAnnualRate: number | null = null;
  let currentAnnuityPmt = 0;
  const entries: LoanScheduleEntry[] = [];

  for (let i = 0; i < totalPeriods; i++) {
    const period = i + 1;
    const isGrace = period <= graceMonths;
    const totalMonths = anchor.year * 12 + (anchor.month - 1) + i;
    const y = Math.floor(totalMonths / 12);
    const m = (totalMonths % 12) + 1;
    const date = clampBillingDate(y, m, input.billingDay || 1);

    const activeAnnualRate = getEffectiveAnnualRate(
      initialAnnualRate,
      sortedChanges,
      date
    );
    const rateChanged =
      prevPeriodAnnualRate !== null && activeAnnualRate !== prevPeriodAnnualRate;
    prevPeriodAnnualRate = activeAnnualRate;

    const monthlyRate = activeAnnualRate / 100 / 12;
    const interest = roundToDecimals(balance * monthlyRate, origDecimals);
    let principal = 0;

    if (!isGrace) {
      if (input.repaymentMethod === "equal_payment") {
        // Re-amortize remaining balance over remaining periods on first amortization month
        // OR whenever the interest rate changes (standard Taiwan bank formula)
        if (prevAmortAnnualRate === null || activeAnnualRate !== prevAmortAnnualRate) {
          const remainingPeriods = totalPeriods - period + 1;
          currentAnnuityPmt =
            monthlyRate === 0
              ? balance / remainingPeriods
              : (balance * monthlyRate * Math.pow(1 + monthlyRate, remainingPeriods)) /
                (Math.pow(1 + monthlyRate, remainingPeriods) - 1);
          prevAmortAnnualRate = activeAnnualRate;
        }

        if (period === totalPeriods) {
          principal = roundToDecimals(balance, origDecimals);
        } else {
          const target = roundToDecimals(currentAnnuityPmt, origDecimals);
          principal = roundToDecimals(
            Math.min(balance, Math.max(0, target - interest)),
            origDecimals
          );
        }
      } else {
        if (period === totalPeriods) {
          principal = roundToDecimals(balance, origDecimals);
        } else {
          principal = roundToDecimals(
            Math.min(balance, roundToDecimals(equalPrincipal, origDecimals)),
            origDecimals
          );
        }
      }
    }

    const payment = roundToDecimals(principal + interest, origDecimals);
    balance = roundToDecimals(Math.max(0, balance - principal), origDecimals);

    const basePrincipal = roundToDecimals(convertToBase(principal, fxRate), baseDecimals);
    const baseInterest = roundToDecimals(convertToBase(interest, fxRate), baseDecimals);
    const basePayment = roundToDecimals(basePrincipal + baseInterest, baseDecimals);
    const baseRemainingBalance = roundToDecimals(convertToBase(balance, fxRate), baseDecimals);

    entries.push({
      period,
      totalPeriods,
      date,
      monthKey: date.slice(0, 7),
      isGrace,
      annualRate: activeAnnualRate,
      rateChanged,
      principal,
      interest,
      payment,
      remainingBalance: balance,
      basePrincipal,
      baseInterest,
      basePayment,
      baseRemainingBalance,
    });
  }

  return entries;
}

export function summarizeLoan(
  input: LoanCalcInput,
  baseCurrency: CurrencyCode = "TWD",
  todayYmd: string = getTodayLocalYmd()
): LoanSummary {
  const schedule = generateLoanSchedule(input, baseCurrency);
  const origDecimals = getCurrencyDecimals(input.currency);
  const baseDecimals = getCurrencyDecimals(baseCurrency);
  const fee = Math.max(0, Number(input.handlingFee) || 0);
  const P = Math.max(0, Number(input.principal) || 0);
  const graceMonths = Math.min(
    Math.max(0, Math.round(Number(input.graceMonths) || 0)),
    Math.max(0, schedule.length - 1)
  );
  const sortedChanges = normalizeLoanRateChanges(input.rateChanges);
  const currentAnnualRate = getEffectiveAnnualRate(
    input.annualRate,
    sortedChanges,
    todayYmd
  );

  const totalInterest = roundToDecimals(
    schedule.reduce((s, e) => s + e.interest, 0),
    origDecimals
  );
  const baseTotalInterest = roundToDecimals(
    schedule.reduce((s, e) => s + e.baseInterest, 0),
    baseDecimals
  );
  const totalRepayment = roundToDecimals(P + totalInterest, origDecimals);
  const baseTotalRepayment = roundToDecimals(
    schedule.reduce((s, e) => s + e.basePayment, 0),
    baseDecimals
  );
  const totalCostWithFee = roundToDecimals(totalRepayment + fee, origDecimals);

  const graceMonthlyPayment = graceMonths > 0 ? (schedule[0]?.payment ?? null) : null;
  const firstAmortPayment = schedule[graceMonths]?.payment ?? schedule[0]?.payment ?? 0;
  const lastAmortPayment = schedule[schedule.length - 1]?.payment ?? 0;

  const billedEntries = schedule.filter((e) => e.date <= todayYmd);
  const paidCount = billedEntries.length;
  const remainingCount = Math.max(0, schedule.length - paidCount);

  const paidPrincipal = roundToDecimals(
    billedEntries.reduce((s, e) => s + e.principal, 0),
    origDecimals
  );
  const paidInterest = roundToDecimals(
    billedEntries.reduce((s, e) => s + e.interest, 0),
    origDecimals
  );
  const paidTotal = roundToDecimals(
    billedEntries.reduce((s, e) => s + e.payment, 0),
    origDecimals
  );
  const basePaidTotal = roundToDecimals(
    billedEntries.reduce((s, e) => s + e.basePayment, 0),
    baseDecimals
  );

  const remainingPrincipal =
    billedEntries.length > 0
      ? billedEntries[billedEntries.length - 1].remainingBalance
      : P;
  const progressPct =
    P > 0 ? Math.min(100, Math.max(0, Math.round((paidPrincipal / P) * 100))) : 0;

  const nextPayment = schedule.find((e) => e.date > todayYmd) ?? null;
  const payoffDate = schedule[schedule.length - 1]?.date ?? input.startDate;
  const isPaidOff = schedule.length > 0 && paidCount >= schedule.length;
  const isInGracePeriod =
    !isPaidOff &&
    graceMonths > 0 &&
    (nextPayment ? nextPayment.isGrace : paidCount < graceMonths);

  return {
    schedule,
    graceMonths,
    totalPeriods: schedule.length,
    currentAnnualRate,
    totalInterest,
    totalRepayment,
    totalCostWithFee,
    baseTotalInterest,
    baseTotalRepayment,
    graceMonthlyPayment,
    firstAmortPayment,
    lastAmortPayment,
    billedEntries,
    paidCount,
    remainingCount,
    paidPrincipal,
    paidInterest,
    paidTotal,
    basePaidTotal,
    remainingPrincipal,
    progressPct,
    nextPayment,
    payoffDate,
    isInGracePeriod,
    isPaidOff,
  };
}

export function getLoanPaymentForMonth(
  loan: Loan,
  monthKey: string,
  baseCurrency: CurrencyCode = "TWD"
): LoanScheduleEntry | null {
  const schedule = generateLoanSchedule(loan, baseCurrency);
  return schedule.find((e) => e.monthKey === monthKey) ?? null;
}

export function compareLoanMethods(
  input: LoanCalcInput,
  baseCurrency: CurrencyCode = "TWD"
): { equalPaymentInterest: number; equalPrincipalInterest: number; savings: number } {
  const ep = summarizeLoan({ ...input, repaymentMethod: "equal_payment" }, baseCurrency);
  const pr = summarizeLoan({ ...input, repaymentMethod: "equal_principal" }, baseCurrency);
  return {
    equalPaymentInterest: ep.totalInterest,
    equalPrincipalInterest: pr.totalInterest,
    savings: Math.max(0, Math.round((ep.totalInterest - pr.totalInterest) * 100) / 100),
  };
}
