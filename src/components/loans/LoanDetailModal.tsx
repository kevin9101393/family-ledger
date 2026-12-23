"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Landmark, Lock, MessageCircle, Pencil, TrendingUp, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import { normalizeLoanRateChanges, summarizeLoan } from "@/lib/loans";
import {
  getBackdropMotionClass,
  getSheetMotionClass,
  useAnimatedPresence,
} from "@/lib/use-animated-presence";
import { Badge } from "@/components/ui/badge";
import { AnimatedBar } from "@/components/ui/animated-bar";
import type { Loan } from "@/types/ledger";
import { cn } from "@/lib/utils";

interface LoanDetailModalProps {
  loan: Loan | null;
  baseCurrency: CurrencyCode;
  onClose: () => void;
  onEdit: (loan: Loan) => void;
  commentCount?: number;
  unreadCommentCount?: number;
  onOpenComments?: (loan: Loan) => void;
}

export function LoanDetailModal({
  loan: loanProp,
  baseCurrency,
  onClose,
  onEdit,
  commentCount = 0,
  unreadCommentCount = 0,
  onOpenComments,
}: LoanDetailModalProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [filter, setFilter] = useState<"upcoming" | "paid" | "all">("upcoming");
  const [displayLoan, setDisplayLoan] = useState<Loan | null>(loanProp);
  const { rendered, visible } = useAnimatedPresence(Boolean(loanProp), 210);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (loanProp) setDisplayLoan(loanProp);
  }, [loanProp]);

  useEffect(() => {
    if (!loanProp) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [loanProp]);

  const loan = loanProp ?? displayLoan;

  const summary = useMemo(
    () => (loan ? summarizeLoan(loan, baseCurrency) : null),
    [loan, baseCurrency]
  );

  useEffect(() => {
    if (!summary) return;
    setFilter(summary.isPaidOff ? "paid" : "upcoming");
  }, [summary]);

  if (!rendered || !loan || !summary || !mounted) return null;

  const rateChanges = normalizeLoanRateChanges(loan.rateChanges);

  const principalPct =
    summary.totalRepayment > 0
      ? Math.round((loan.principal / summary.totalRepayment) * 100)
      : 100;

  const filteredSchedule =
    filter === "all"
      ? summary.schedule
      : filter === "paid"
        ? summary.billedEntries
        : summary.schedule.slice(summary.paidCount);

  return createPortal(
    <div
      onClick={onClose}
      className={cn(
        "fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:items-center",
        getBackdropMotionClass(visible)
      )}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "flex max-h-[90dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] shadow-[var(--fl-shadow-float)]",
          getSheetMotionClass(visible)
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[var(--fl-border)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-500">
                <Landmark className="h-4 w-4" />
              </span>
              <h2 className="truncate text-base font-bold text-[var(--fl-text)]">
                {loan.name}
              </h2>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--fl-text-muted)]">
              <Badge variant={loan.isShared ? "success" : "muted"} className="text-[10px]">
                {loan.isShared ? (
                  <>
                    <Users className="h-3 w-3" />
                    {t.ledger.shared}
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" />
                    {t.ledger.private}
                  </>
                )}
              </Badge>
              <span className="font-semibold text-[var(--fl-text)]">
                {summary.currentAnnualRate}%
              </span>
              <span>·</span>
              <span>
                {loan.repaymentMethod === "equal_payment"
                  ? t.loan.equalPayment
                  : t.loan.equalPrincipal}
              </span>
              {summary.isInGracePeriod && (
                <Badge variant="muted" className="text-[10px]">
                  {t.loan.inGrace}
                </Badge>
              )}
              {summary.isPaidOff && (
                <Badge variant="success" className="text-[10px]">
                  {t.loan.paidOff}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {onOpenComments && (
              <button
                type="button"
                onClick={() => onOpenComments(loan)}
                aria-label={t.comments.title}
                className={cn(
                  "relative inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-xs font-semibold transition-colors",
                  unreadCommentCount > 0
                    ? "bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                    : "text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)] hover:text-[var(--fl-accent)]"
                )}
              >
                <MessageCircle className="h-4 w-4" />
                {commentCount > 0 && <span className="tabular-nums">{commentCount}</span>}
                {unreadCommentCount > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--fl-accent)]" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(loan);
              }}
              aria-label={t.loan.editLoan}
              className="rounded-full p-1.5 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)] hover:text-[var(--fl-accent)]"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-full p-1.5 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Repayment Progress */}
          <div className="rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3.5">
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[11px] text-[var(--fl-text-muted)]">
                  {t.loan.remainingPrincipal}
                </p>
                <p className="mt-0.5 text-xl font-bold tracking-tight text-[var(--fl-text)]">
                  {formatMoney(summary.remainingPrincipal, loan.currency, locale)}
                </p>
              </div>
              <div className="text-right text-xs text-[var(--fl-text-muted)]">
                <p className="font-semibold text-[var(--fl-accent)]">
                  {summary.progressPct}% {locale === "zh-TW" ? "已還本金" : "repaid"}
                </p>
                <p className="text-[11px]">
                  {summary.paidCount} / {summary.totalPeriods}{" "}
                  {locale === "zh-TW" ? "期" : "mos"}
                </p>
              </div>
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
              <AnimatedBar
                key={loan.id}
                percent={summary.progressPct}
                delayMs={140}
                className="rounded-full bg-[var(--fl-accent)]"
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--fl-text-subtle)]">
              <span>
                {t.loan.principal}: {formatMoney(loan.principal, loan.currency, locale)}
              </span>
              <span>
                {t.loan.payoffDate}: {summary.payoffDate}
              </span>
            </div>
          </div>

          {/* Key Side-Info Grid */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {summary.nextPayment
                  ? locale === "zh-TW"
                    ? `下期應繳 (${summary.nextPayment.date})`
                    : `Next (${summary.nextPayment.date})`
                  : t.loan.monthlyPayment}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-accent)]">
                {formatMoney(
                  summary.nextPayment?.payment ?? summary.firstAmortPayment,
                  loan.currency,
                  locale
                )}
              </p>
              {summary.nextPayment && (
                <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                  {summary.nextPayment.isGrace
                    ? locale === "zh-TW"
                      ? "寬限期（僅繳利息）"
                      : "Grace (interest only)"
                    : locale === "zh-TW"
                      ? `本 ${formatMoney(summary.nextPayment.principal, loan.currency, locale)} + 息 ${formatMoney(summary.nextPayment.interest, loan.currency, locale)}`
                      : `P ${formatMoney(summary.nextPayment.principal, loan.currency, locale)} + I ${formatMoney(summary.nextPayment.interest, loan.currency, locale)}`}
                </p>
              )}
            </div>

            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {t.loan.totalInterest}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-warning)]">
                {formatMoney(summary.totalInterest, loan.currency, locale)}
              </p>
              <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                {locale === "zh-TW"
                  ? `佔本息總額 ${100 - principalPct}%`
                  : `${100 - principalPct}% of total`}
              </p>
            </div>

            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {t.loan.totalRepayment}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-text)]">
                {formatMoney(summary.totalRepayment, loan.currency, locale)}
              </p>
              {loan.handlingFee > 0 && (
                <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                  +{formatMoney(loan.handlingFee, loan.currency, locale)}{" "}
                  {locale === "zh-TW" ? "開辦費" : "fee"}
                </p>
              )}
            </div>

            <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <p className="text-[11px] text-[var(--fl-text-subtle)]">
                {locale === "zh-TW" ? "累計已繳" : "Paid So Far"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--fl-text)]">
                {formatMoney(summary.paidTotal, loan.currency, locale)}
              </p>
              <p className="mt-0.5 text-[10px] text-[var(--fl-text-muted)]">
                {locale === "zh-TW"
                  ? `本 ${formatMoney(summary.paidPrincipal, loan.currency, locale)} · 息 ${formatMoney(summary.paidInterest, loan.currency, locale)}`
                  : `P ${formatMoney(summary.paidPrincipal, loan.currency, locale)} · I ${formatMoney(summary.paidInterest, loan.currency, locale)}`}
              </p>
            </div>
          </div>

          {loan.note && (
            <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-xs text-[var(--fl-text-muted)]">
              {loan.note}
            </p>
          )}

          {/* Read-Only Rate History Summary (only shown when rate changes exist) */}
          {rateChanges.length > 0 && (
            <div className="space-y-1.5 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] p-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fl-text)]">
                <TrendingUp className="h-3.5 w-3.5 text-[var(--fl-warning)]" />
                {t.loan.rateChangesTitle}
              </span>
              <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
                <div className="flex items-center justify-between bg-[var(--fl-surface)] px-3 py-1.5 text-xs">
                  <span className="text-[11px] text-[var(--fl-text-muted)]">
                    {loan.startDate} · {t.loan.initialRate}
                  </span>
                  <span className="font-semibold text-[var(--fl-text)]">{loan.annualRate}%</span>
                </div>
                {rateChanges.map((rc) => (
                  <div
                    key={rc.id}
                    className="flex items-center justify-between gap-2 bg-[var(--fl-surface)] px-3 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-[var(--fl-text-muted)]">
                        {rc.effectiveDate}
                      </span>
                      {rc.note && (
                        <span className="ml-2 truncate text-[11px] text-[var(--fl-text-subtle)]">
                          · {rc.note}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 font-bold text-[var(--fl-warning)]">
                      {rc.annualRate}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Amortization Schedule Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--fl-text)]">
                {t.loan.scheduleTitle} ({summary.totalPeriods})
              </h3>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "upcoming", zh: "待繳", en: "Upcoming" },
                    { id: "paid", zh: "已繳", en: "Paid" },
                    { id: "all", zh: "全部", en: "All" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition",
                      filter === tab.id
                        ? "bg-[var(--fl-accent)] text-[var(--fl-accent-fg)]"
                        : "bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)]"
                    )}
                  >
                    {locale === "zh-TW" ? tab.zh : tab.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-64 overflow-auto rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)]">
              <table className="w-full border-collapse text-right text-[11px]">
                <thead className="sticky top-0 z-10 bg-[var(--fl-surface-subtle)] text-[10px] text-[var(--fl-text-muted)]">
                  <tr>
                    <th className="whitespace-nowrap px-2 py-2 text-left">{t.loan.colPeriod}</th>
                    <th className="whitespace-nowrap px-2 py-2 text-left">{t.loan.colDate}</th>
                    <th className="whitespace-nowrap px-2 py-2">{t.loan.colRate}</th>
                    <th className="whitespace-nowrap px-2 py-2">{t.loan.colPrincipal}</th>
                    <th className="whitespace-nowrap px-2 py-2">{t.loan.colInterest}</th>
                    <th className="whitespace-nowrap px-2 py-2">{t.loan.colPayment}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fl-border)]/70 bg-[var(--fl-surface)]">
                  {filteredSchedule.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-3 py-5 text-center text-xs text-[var(--fl-text-subtle)]"
                      >
                        {locale === "zh-TW" ? "無符合條件的期數" : "No periods in this view"}
                      </td>
                    </tr>
                  ) : (
                    filteredSchedule.map((row) => {
                      const isNext = summary.nextPayment?.period === row.period;
                      return (
                        <tr
                          key={row.period}
                          className={cn(isNext ? "bg-[var(--fl-accent-soft)]/50 font-semibold" : "")}
                        >
                          <td className="whitespace-nowrap px-2 py-1.5 text-left font-mono text-[10px]">
                            #{row.period}
                            {row.isGrace && (
                              <span className="ml-1 rounded bg-[var(--fl-warning-soft)] px-1 text-[9px] text-[var(--fl-warning)]">
                                {locale === "zh-TW" ? "寬" : "G"}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-left font-mono text-[10px] text-[var(--fl-text-muted)]">
                            {row.date}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[10px]">
                            {row.rateChanged ? (
                              <span className="rounded bg-[var(--fl-warning-soft)] px-1 py-0.5 font-semibold text-[var(--fl-warning)]">
                                {row.annualRate}%
                              </span>
                            ) : (
                              <span className="text-[var(--fl-text-muted)]">
                                {row.annualRate}%
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5">
                            {formatMoney(row.principal, loan.currency, locale)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5 text-[var(--fl-text-muted)]">
                            {formatMoney(row.interest, loan.currency, locale)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-[var(--fl-text)]">
                            {formatMoney(row.payment, loan.currency, locale)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
