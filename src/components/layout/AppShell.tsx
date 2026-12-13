"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  BookOpen,
  Plane,
  ReceiptText,
  PieChart,
  Settings,
  Users,
  Lock,
  Sparkles,
  Globe,
  Smartphone,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import {
  DEFAULT_CATEGORIES,
  INITIAL_EXPENSES,
  INITIAL_LEDGERS,
} from "@/lib/mock-data";
import { convertToBase, formatMoney } from "@/lib/currency";
import type { Expense, Ledger, ProposedExpense } from "@/types/ledger";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AiQuickBar } from "@/components/ai/AiQuickBar";
import { cn } from "@/lib/utils";

type TabId = "expenses" | "ledgers" | "stats" | "settings";

export function AppShell() {
  const { locale, setLocale, t } = useI18n();
  const [activeTab, setActiveTab] = useState<TabId>("expenses");
  const [ledgers, setLedgers] = useState<Ledger[]>(INITIAL_LEDGERS);
  const [activeLedgerId, setActiveLedgerId] = useState<string>(INITIAL_LEDGERS[0].id);
  const [expenses, setExpenses] = useState<Expense[]>(INITIAL_EXPENSES);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const activeLedger = useMemo(
    () => ledgers.find((l) => l.id === activeLedgerId) ?? ledgers[0],
    [ledgers, activeLedgerId]
  );

  const activeExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.ledgerId === activeLedger.id)
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
    [expenses, activeLedger.id]
  );

  const totalBaseAmount = useMemo(
    () => activeExpenses.reduce((sum, item) => sum + item.baseAmount, 0),
    [activeExpenses]
  );

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const item of activeExpenses) {
      const list = map.get(item.expenseDate) ?? [];
      list.push(item);
      map.set(item.expenseDate, list);
    }
    return Array.from(map.entries());
  }, [activeExpenses]);

  const statsByCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of activeExpenses) {
      totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.baseAmount);
    }
    return Array.from(totals.entries())
      .map(([categoryId, amount]) => ({
        category: DEFAULT_CATEGORIES.find((c) => c.id === categoryId) ?? DEFAULT_CATEGORIES[6],
        amount,
        pct: totalBaseAmount > 0 ? Math.round((amount / totalBaseAmount) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [activeExpenses, totalBaseAmount]);

  const statsByPayer = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of activeExpenses) {
      totals.set(item.paidBy, (totals.get(item.paidBy) ?? 0) + item.baseAmount);
    }
    return Array.from(totals.entries()).map(([payer, amount]) => ({
      payer,
      amount,
      pct: totalBaseAmount > 0 ? Math.round((amount / totalBaseAmount) * 100) : 0,
    }));
  }, [activeExpenses, totalBaseAmount]);

  const toggleLedgerSync = (id: string) => {
    setLedgers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, isShared: !l.isShared } : l))
    );
  };

  const handleConfirmExpense = (proposal: ProposedExpense) => {
    const newExpense: Expense = {
      id: `exp-${Date.now()}`,
      ledgerId: proposal.ledgerId,
      categoryId: proposal.categoryId,
      amount: proposal.amount,
      currency: proposal.currency,
      exchangeRate: proposal.exchangeRate,
      baseAmount: convertToBase(proposal.amount, proposal.exchangeRate),
      expenseDate: proposal.expenseDate,
      note: proposal.note,
      paidBy: proposal.paidBy,
      source: "ai",
    };
    setExpenses((prev) => [newExpense, ...prev]);
  };

  const ledgerName = (l: Ledger) => (locale === "zh-TW" ? l.nameZh : l.nameEn);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[460px] flex-col bg-[var(--fl-bg)] sm:border-x sm:border-[var(--fl-border)]">
      {/* Top Bar with 1-Tap Ledger Switcher */}
      <header className="sticky top-0 z-30 border-b border-[var(--fl-border)] bg-[var(--fl-surface)]/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSwitcherOpen((o) => !o)}
            className="flex items-center gap-2 rounded-[var(--fl-radius-full)] bg-[var(--fl-surface-subtle)] py-1.5 pr-3 pl-2.5 text-left transition active:scale-[0.98]"
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-full text-white"
              style={{ backgroundColor: activeLedger.accentColor }}
            >
              {activeLedger.type === "travel" ? (
                <Plane className="h-3.5 w-3.5" />
              ) : (
                <BookOpen className="h-3.5 w-3.5" />
              )}
            </span>
            <span className="max-w-[170px] truncate text-sm font-semibold">
              {ledgerName(activeLedger)}
            </span>
            <ChevronDown className="h-4 w-4 text-[var(--fl-text-muted)]" />
          </button>

          <Badge variant={activeLedger.isShared ? "success" : "muted"}>
            {activeLedger.isShared ? (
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
        </div>

        {/* Ledger Switcher Dropdown */}
        {switcherOpen && (
          <div className="mt-3 space-y-1.5 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-2 shadow-[var(--fl-shadow-float)]">
            <p className="px-2 py-1 text-xs font-medium text-[var(--fl-text-muted)]">
              {t.ledger.switchTitle}
            </p>
            {ledgers.map((l) => {
              const selected = l.id === activeLedger.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setActiveLedgerId(l.id);
                    setSwitcherOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-[var(--fl-radius-sm)] px-2.5 py-2 text-left text-sm transition",
                    selected
                      ? "bg-[var(--fl-accent-soft)] font-semibold text-[var(--fl-accent)]"
                      : "hover:bg-[var(--fl-surface-subtle)]"
                  )}
                >
                  <span className="flex items-center gap-2">
                    {l.type === "travel" ? (
                      <Plane className="h-4 w-4" />
                    ) : (
                      <BookOpen className="h-4 w-4" />
                    )}
                    <span>{ledgerName(l)}</span>
                  </span>
                  <span className="text-xs text-[var(--fl-text-muted)]">
                    {l.defaultEntryCurrency} · {l.isShared ? "👥" : "🔒"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 space-y-4 px-4 pt-4 pb-44">
        {activeTab === "expenses" && (
          <>
            {/* Summary Card */}
            <Card className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                    {activeLedger.type === "travel" ? t.ledger.totalTrip : t.ledger.totalMonth}
                  </p>
                  <p className="mt-1 text-3xl font-bold tracking-tight">
                    {formatMoney(totalBaseAmount, activeLedger.baseCurrency, locale)}
                  </p>
                </div>
                {activeLedger.dateRange && (
                  <Badge variant="accent">{activeLedger.dateRange}</Badge>
                )}
              </div>
              <p className="mt-3 text-xs text-[var(--fl-text-subtle)]">{t.ai.demoHint}</p>
            </Card>

            {/* Expense Feed Grouped by Date */}
            {groupedByDate.length === 0 ? (
              <Card className="p-8 text-center text-sm text-[var(--fl-text-muted)]">
                {t.expense.empty}
              </Card>
            ) : (
              groupedByDate.map(([date, items]) => {
                const dayTotal = items.reduce((sum, i) => sum + i.baseAmount, 0);
                return (
                  <section key={date} className="space-y-2">
                    <div className="flex items-center justify-between px-1 text-xs font-medium text-[var(--fl-text-muted)]">
                      <span>{date}</span>
                      <span>{formatMoney(dayTotal, activeLedger.baseCurrency, locale)}</span>
                    </div>
                    <Card className="divide-y divide-[var(--fl-border)] overflow-hidden">
                      {items.map((item) => {
                        const cat =
                          DEFAULT_CATEGORIES.find((c) => c.id === item.categoryId) ??
                          DEFAULT_CATEGORIES[6];
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 px-4 py-3.5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg"
                                style={{ backgroundColor: `${cat.color}18` }}
                              >
                                {cat.emoji}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-[var(--fl-text)]">
                                  {item.note}
                                </p>
                                <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--fl-text-muted)]">
                                  <span>{locale === "zh-TW" ? cat.nameZh : cat.nameEn}</span>
                                  <span>·</span>
                                  <span>{item.paidBy}</span>
                                  {item.source === "ai" && (
                                    <span className="inline-flex items-center gap-0.5 text-[var(--fl-accent)]">
                                      <Sparkles className="h-3 w-3" /> AI
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="text-sm font-semibold">
                                -{formatMoney(item.baseAmount, activeLedger.baseCurrency, locale)}
                              </p>
                              {item.currency !== activeLedger.baseCurrency && (
                                <p className="text-[11px] text-[var(--fl-text-muted)]">
                                  {formatMoney(item.amount, item.currency, locale)}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </Card>
                  </section>
                );
              })
            )}
          </>
        )}

        {activeTab === "ledgers" && (
          <section className="space-y-3">
            <h1 className="px-1 text-lg font-bold">{t.nav.ledgers}</h1>
            {ledgers.map((l) => (
              <Card key={l.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLedgerId(l.id);
                      setActiveTab("expenses");
                    }}
                    className="flex items-center gap-3 text-left"
                  >
                    <span
                      className="flex h-11 w-11 items-center justify-center rounded-2xl text-white"
                      style={{ backgroundColor: l.accentColor }}
                    >
                      {l.type === "travel" ? (
                        <Plane className="h-5 w-5" />
                      ) : (
                        <BookOpen className="h-5 w-5" />
                      )}
                    </span>
                    <div>
                      <p className="text-sm font-semibold">{ledgerName(l)}</p>
                      <p className="text-xs text-[var(--fl-text-muted)]">
                        {l.type === "travel" ? t.ledger.travel : t.ledger.daily} ·{" "}
                        {l.defaultEntryCurrency}
                        {l.dateRange ? ` · ${l.dateRange}` : ""}
                      </p>
                    </div>
                  </button>
                  <Badge variant={l.isShared ? "success" : "muted"}>
                    {l.isShared ? t.ledger.shared : t.ledger.private}
                  </Badge>
                </div>

                <div className="mt-3.5 flex items-center justify-between border-t border-[var(--fl-border)] pt-3">
                  <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                    {t.ledger.syncToggle}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={l.isShared}
                    onClick={() => toggleLedgerSync(l.id)}
                    className={cn(
                      "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                      l.isShared ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform",
                        l.isShared ? "translate-x-5" : "translate-x-0.5"
                      )}
                    />
                  </button>
                </div>
              </Card>
            ))}
          </section>
        )}

        {activeTab === "stats" && (
          <section className="space-y-4">
            <h1 className="px-1 text-lg font-bold">{t.stats.title}</h1>
            <Card className="space-y-3.5 p-4">
              <h2 className="text-sm font-semibold">{t.stats.byCategory}</h2>
              {statsByCategory.map(({ category, amount, pct }) => (
                <div key={category.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      {category.emoji} {locale === "zh-TW" ? category.nameZh : category.nameEn}
                    </span>
                    <span className="text-[var(--fl-text-muted)]">
                      {formatMoney(amount, activeLedger.baseCurrency, locale)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: category.color }}
                    />
                  </div>
                </div>
              ))}
            </Card>

            <Card className="space-y-3 p-4">
              <h2 className="text-sm font-semibold">{t.stats.byPayer}</h2>
              {statsByPayer.map(({ payer, amount, pct }) => (
                <div key={payer} className="flex items-center justify-between text-sm">
                  <span className="font-medium">{payer}</span>
                  <span className="text-[var(--fl-text-muted)]">
                    {formatMoney(amount, activeLedger.baseCurrency, locale)} ({pct}%)
                  </span>
                </div>
              ))}
            </Card>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="space-y-4">
            <h1 className="px-1 text-lg font-bold">{t.settings.title}</h1>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Globe className="h-4 w-4 text-[var(--fl-accent)]" />
                  <span className="text-sm font-medium">{t.settings.language}</span>
                </div>
                <div className="inline-flex rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] p-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setLocale("zh-TW")}
                    className={cn(
                      "rounded-md px-3 py-1 transition",
                      locale === "zh-TW"
                        ? "bg-[var(--fl-surface)] text-[var(--fl-text)] shadow-sm"
                        : "text-[var(--fl-text-muted)]"
                    )}
                  >
                    繁體中文
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocale("en")}
                    className={cn(
                      "rounded-md px-3 py-1 transition",
                      locale === "en"
                        ? "bg-[var(--fl-surface)] text-[var(--fl-text)] shadow-sm"
                        : "text-[var(--fl-text-muted)]"
                    )}
                  >
                    English
                  </button>
                </div>
              </div>
            </Card>

            <Card className="space-y-1.5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Users className="h-4 w-4 text-[var(--fl-success)]" />
                <span>{t.settings.familySync}</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--fl-text-muted)]">
                {t.settings.familyDesc}
              </p>
            </Card>

            <Card className="space-y-1.5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Smartphone className="h-4 w-4 text-[var(--fl-accent)]" />
                <span>{t.settings.pwaTipTitle}</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--fl-text-muted)]">
                {t.settings.pwaTipDesc}
              </p>
            </Card>
          </section>
        )}
      </main>

      {/* Floating AI Bar (visible on Feed tab) */}
      {activeTab === "expenses" && (
        <div className="pointer-events-none fixed right-0 bottom-[72px] left-0 z-30 mx-auto max-w-[460px] px-4">
          <div className="pointer-events-auto">
            <AiQuickBar
              activeLedger={activeLedger}
              expenses={expenses}
              onConfirmExpense={handleConfirmExpense}
            />
          </div>
        </div>
      )}

      {/* Bottom Tab Navigation */}
      <nav className="pb-safe fixed right-0 bottom-0 left-0 z-40 mx-auto max-w-[460px] border-t border-[var(--fl-border)] bg-[var(--fl-surface)]/95 px-2 pt-2 backdrop-blur-md">
        <div className="grid grid-cols-4">
          {[
            { id: "expenses" as const, label: t.nav.expenses, icon: ReceiptText },
            { id: "ledgers" as const, label: t.nav.ledgers, icon: BookOpen },
            { id: "stats" as const, label: t.nav.stats, icon: PieChart },
            { id: "settings" as const, label: t.nav.settings, icon: Settings },
          ].map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex flex-col items-center gap-1 py-1 text-[11px] font-medium transition",
                  active ? "text-[var(--fl-accent)]" : "text-[var(--fl-text-muted)]"
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
