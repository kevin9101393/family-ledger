"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  ChevronRight,
  Clock,
  X,
  XCircle,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  formatReminderRuleLabel,
  getTodayLocalYmd,
  subtractDaysYmd,
  type TriggeredRenewalAlert,
  type UpcomingScheduledReminder,
} from "@/lib/recurring";
import { cn } from "@/lib/utils";
import type { Category, Expense } from "@/types/ledger";

export interface ActiveAlertItem {
  expense: Expense;
  category: Category;
  alert: TriggeredRenewalAlert;
  isUnread: boolean;
}

export interface UpcomingReminderItem {
  expense: Expense;
  category: Category;
  upcoming: UpcomingScheduledReminder;
}

interface NotificationCenterModalProps {
  open: boolean;
  onClose: () => void;
  activeAlerts: ActiveAlertItem[];
  upcomingReminders: UpcomingReminderItem[];
  baseCurrency: CurrencyCode;
  onKeepRenew: (expense: Expense, nextBillingDate: string) => Promise<void> | void;
  onCancelSubscription: (expense: Expense, nextBillingDate: string) => Promise<void> | void;
  onMarkRead: (readKey: string) => void;
  onMarkAllRead: () => void;
  onEditExpense: (expense: Expense) => void;
}

export function NotificationCenterModal({
  open,
  onClose,
  activeAlerts,
  upcomingReminders,
  baseCurrency,
  onKeepRenew,
  onCancelSubscription,
  onMarkRead,
  onMarkAllRead,
  onEditExpense,
}: NotificationCenterModalProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [pendingCancel, setPendingCancel] = useState<ActiveAlertItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busyId) {
        if (pendingCancel) {
          setPendingCancel(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busyId, pendingCancel, onClose]);

  if (!mounted || !open) return null;

  const unreadCount = activeAlerts.filter((a) => a.isUnread).length;
  const todayYmd = getTodayLocalYmd();
  const tomorrowYmd = subtractDaysYmd(todayYmd, -1);

  const formatCountdown = (daysUntil: number) => {
    if (locale === "zh-TW") {
      if (daysUntil === 0) return "今天扣款";
      if (daysUntil === 1) return "明天扣款";
      return `${daysUntil} 天後扣款`;
    }
    if (daysUntil === 0) return "Bills today";
    if (daysUntil === 1) return "Bills tomorrow";
    return `In ${daysUntil} days`;
  };

  const formatTriggerDateTime = (date: string, time: string) => {
    if (date === todayYmd) {
      return locale === "zh-TW" ? `今天 ${time}` : `Today ${time}`;
    }
    if (date === tomorrowYmd) {
      return locale === "zh-TW" ? `明天 ${time}` : `Tomorrow ${time}`;
    }
    return `${date} ${time}`;
  };

  return createPortal(
    <>
      <div
        onClick={() => !busyId && onClose()}
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label={t.notifications.title}
          className="flex max-h-[85dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] shadow-[var(--fl-shadow-float)] sm:rounded-[var(--fl-radius-lg)]"
        >
          {/* Sticky Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--fl-border)] px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]">
                <Bell className="h-4 w-4" />
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate text-base font-bold text-[var(--fl-text)]">
                  {t.notifications.title}
                </h2>
                {unreadCount > 0 && (
                  <span className="shrink-0 rounded-full bg-[var(--fl-danger)] px-2 py-0.5 text-[11px] font-bold text-white">
                    {unreadCount} {t.notifications.unread}
                  </span>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {unreadCount > 1 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--fl-surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-text-muted)] transition hover:bg-[var(--fl-border)]/50 hover:text-[var(--fl-text)] active:scale-95"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>{t.notifications.markAllRead}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--fl-text-muted)] transition hover:bg-[var(--fl-surface-subtle)] hover:text-[var(--fl-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
            {/* Section A: Active Alerts */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold tracking-wide text-[var(--fl-text-muted)] uppercase">
                  {t.notifications.activeAlerts}
                </h3>
                {activeAlerts.length > 0 && (
                  <span className="text-[11px] font-semibold text-[var(--fl-text-muted)]">
                    {activeAlerts.length}
                  </span>
                )}
              </div>

              {activeAlerts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-[var(--fl-radius-md)] border border-dashed border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/60 px-4 py-6 text-center">
                  <BellOff className="h-5 w-5 text-[var(--fl-text-muted)]" />
                  <p className="mt-2 text-xs text-[var(--fl-text-muted)]">
                    {t.notifications.emptyActive}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeAlerts.map((item) => {
                    const { expense, category, alert, isUnread } = item;
                    const isBusy = busyId === expense.id;
                    return (
                      <div
                        key={alert.readKey}
                        className={cn(
                          "rounded-[var(--fl-radius-md)] border p-3.5 transition",
                          isUnread
                            ? "border-[var(--fl-warning)]/45 bg-[var(--fl-warning-soft)] shadow-xs"
                            : "border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isUnread && (
                                <span
                                  aria-hidden="true"
                                  className="h-2 w-2 shrink-0 rounded-full bg-[var(--fl-danger)]"
                                />
                              )}
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 text-[11px] font-bold",
                                  isUnread
                                    ? "text-[var(--fl-warning)]"
                                    : "text-[var(--fl-text-muted)]"
                                )}
                              >
                                <BellRing className="h-3.5 w-3.5" />
                                <span>
                                  {t.expense.renewalBannerTitle} ·{" "}
                                  {formatCountdown(alert.daysUntil)}
                                </span>
                              </span>
                              {!isUnread && (
                                <span className="rounded-full bg-[var(--fl-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--fl-text-muted)]">
                                  {t.notifications.readBadge}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => onEditExpense(expense)}
                              className="mt-1.5 flex w-full items-baseline justify-between gap-2 text-left transition hover:opacity-80"
                            >
                              <p className="truncate text-sm font-bold text-[var(--fl-text)]">
                                {category.emoji} {expense.title}
                              </p>
                              <span className="shrink-0 text-sm font-bold text-[var(--fl-text)] tabular-nums">
                                {formatMoney(
                                  expense.amount,
                                  expense.currency || baseCurrency,
                                  locale
                                )}
                              </span>
                            </button>

                            <p className="mt-0.5 text-[11px] text-[var(--fl-text-muted)]">
                              {t.expense.recurringNextBill}: {alert.nextBillingDate} ·{" "}
                              {t.notifications.triggeredAt}{" "}
                              {formatTriggerDateTime(alert.triggerDate, alert.triggerTime)}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(expense.id);
                              try {
                                await onKeepRenew(expense, alert.nextBillingDate);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-[var(--fl-radius-sm)] bg-[var(--fl-success)] py-2 text-xs font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{t.expense.renewalKeepBtn}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingCancel(item)}
                            className="inline-flex items-center justify-center gap-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-danger)]/40 bg-[var(--fl-surface)] py-2 text-xs font-semibold text-[var(--fl-danger)] transition active:scale-[0.98] disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>{t.expense.renewalCancelBtn}</span>
                          </button>
                        </div>

                        {isUnread && (
                          <div className="mt-2 flex justify-end">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onMarkRead(alert.readKey)}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-[var(--fl-text-muted)] transition hover:bg-[var(--fl-surface)]/70 hover:text-[var(--fl-text)] disabled:opacity-50"
                            >
                              <CheckCheck className="h-3.5 w-3.5" />
                              <span>{t.notifications.markRead}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section B: Upcoming Scheduled Reminders */}
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold tracking-wide text-[var(--fl-text-muted)] uppercase">
                  {t.notifications.upcoming}
                </h3>
                {upcomingReminders.length > 0 && (
                  <span className="text-[11px] text-[var(--fl-text-muted)]">
                    {t.notifications.tapToEditHint}
                  </span>
                )}
              </div>

              {upcomingReminders.length === 0 ? (
                <p className="rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/40 px-3.5 py-3 text-center text-xs text-[var(--fl-text-muted)]">
                  {t.notifications.emptyUpcoming}
                </p>
              ) : (
                <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface)]">
                  {upcomingReminders.map((item) => {
                    const { expense, category, upcoming } = item;
                    return (
                      <button
                        key={`${expense.id}-${upcoming.dateTimeKey}`}
                        type="button"
                        onClick={() => onEditExpense(expense)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-[var(--fl-surface-subtle)] active:bg-[var(--fl-surface-subtle)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fl-surface-subtle)] text-base">
                            {category.emoji}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[var(--fl-text)]">
                              {expense.title}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[var(--fl-text-muted)]">
                              <span className="inline-flex items-center gap-0.5 font-medium text-[var(--fl-accent)]">
                                <Clock className="h-3 w-3" />
                                {formatTriggerDateTime(
                                  upcoming.triggerDate,
                                  upcoming.triggerTime
                                )}
                              </span>
                              <span>·</span>
                              <span>{formatReminderRuleLabel(upcoming.rule, locale)}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 text-right">
                          <div>
                            <p className="text-xs font-bold text-[var(--fl-text)] tabular-nums">
                              {formatMoney(
                                expense.amount,
                                expense.currency || baseCurrency,
                                locale
                              )}
                            </p>
                            <p className="text-[10px] text-[var(--fl-text-muted)]">
                              {upcoming.nextBillingDate}
                            </p>
                          </div>
                          <ChevronRight className="h-4 w-4 text-[var(--fl-text-muted)]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Cancel Subscription Confirmation Modal */}
      {pendingCancel &&
        createPortal(
          <div
            onClick={() => !busyId && setPendingCancel(null)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-5 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
              <h2 className="text-base font-bold text-[var(--fl-text)]">
                {t.expense.renewalCancelTitle}
              </h2>
              <div className="mt-2.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm">
                <p className="font-semibold text-[var(--fl-text)]">
                  {pendingCancel.category.emoji} {pendingCancel.expense.title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--fl-text-muted)]">
                  {formatMoney(
                    pendingCancel.expense.amount,
                    pendingCancel.expense.currency || baseCurrency,
                    locale
                  )}{" "}
                  · {t.expense.recurringNextBill}: {pendingCancel.alert.nextBillingDate}
                </p>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--fl-text-muted)]">
                {t.expense.renewalCancelDesc}
              </p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => setPendingCancel(null)}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={async () => {
                    const target = pendingCancel;
                    setBusyId(target.expense.id);
                    try {
                      await onCancelSubscription(
                        target.expense,
                        target.alert.nextBillingDate
                      );
                      setPendingCancel(null);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
                >
                  {busyId ? "..." : t.expense.renewalCancelConfirm}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>,
    document.body
  );
}
