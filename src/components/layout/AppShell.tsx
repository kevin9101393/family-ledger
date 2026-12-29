"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Globe,
  Plus,
  LogOut,
  Cloud,
  Layers,
  Check,
  Camera,
  Image as ImageIcon,
  Trash2,
  Landmark,
  Monitor,
  Sun,
  Moon,
  Bell,
  WifiOff,
  RefreshCw,
  MessageCircle,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import { useTheme, type ThemePreference } from "@/components/theme/ThemeProvider";
import { StartupSplash } from "@/components/ui/StartupSplash";
import {
  DEFAULT_CATEGORIES,
  INITIAL_EXPENSES,
  INITIAL_LEDGERS,
} from "@/lib/mock-data";
import { convertToBase, formatMoney } from "@/lib/currency";
import {
  generateInstallmentSchedule,
  type InstallmentEntry,
} from "@/lib/installments";
import {
  computeCardMonthlySpend,
  getNextScheduledCardReminder,
  getTriggeredCardAlert,
} from "@/lib/payment-methods";
import {
  getNextScheduledReminder,
  getNowLocalHm,
  getRecurringOccurrencesForMonth,
  getRecurringSummaryToDate,
  getTodayLocalYmd,
  getTriggeredRenewalAlert,
  subtractOneDayYmd,
  type RecurringOccurrence,
  type RecurringSummary,
} from "@/lib/recurring";
import {
  getLoanPaymentForMonth,
  summarizeLoan,
  type LoanScheduleEntry,
  type LoanSummary,
} from "@/lib/loans";
import {
  computeIncomeTotals,
  getIncomeOccurrenceForMonth,
  getIncomeSummaryToDate,
  getIncomeTypeMeta,
  type IncomeOccurrence,
  type IncomeRecurringSummary,
} from "@/lib/incomes";
import { compressAvatarFile } from "@/lib/avatar";
import {
  AUTO_LOCK_CHANGED_EVENT,
  AUTO_LOCK_STORAGE_KEY,
  clearDeviceSessionId,
  clearLastActivity,
  generateDeviceSessionId,
  getAutoLockEnabled,
  getDeviceSessionId,
  getLastActivity,
  INACTIVITY_TIMEOUT_MS,
  setDeviceSessionId,
  touchLastActivity,
} from "@/lib/biometrics-client";
import { LedgerIcon } from "@/lib/ledger-icons";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  createCategoryRecord,
  createCommentRecord,
  createExpenseRecord,
  createFamilyGroup,
  createIncomeRecord,
  createIncomeTemplateRecord,
  createLedgerRecord,
  createLoanRecord,
  deleteCategoryRecord,
  deleteCommentRecord,
  deleteExpenseRecord,
  deleteFamilyGroup,
  deleteIncomeRecord,
  deleteIncomeTemplateRecord,
  deleteLedgerRecord,
  deleteLoanRecord,
  fetchProfileActiveSession,
  fetchWorkspaceData,
  joinFamilyByCode,
  leaveFamilyGroup,
  regenerateFamilyInviteCode,
  removeFamilyMember,
  renameFamilyGroup,
  restoreExpenseRecord,
  restoreIncomeRecord,
  restoreLedgerRecord,
  restoreLoanRecord,
  softDeleteExpenseRecord,
  softDeleteIncomeRecord,
  softDeleteLedgerRecord,
  softDeleteLoanRecord,
  toggleCommentReactionRecord,
  updateCategoryRecord,
  updateCommentRecord,
  updateExpenseRecord,
  updateExpenseRecurring,
  updateIncomeRecord,
  updateLedgerRecord,
  updateLedgerSharing,
  updateLoanRecord,
  updateLoanSharing,
  updateProfileActiveSession,
  updateProfileAvatar,
  updateProfileDisplayName,
  updateProfileExcludedLedgers,
  updateProfileLedgerOrder,
  updateProfileLoanOrder,
  updateProfileLocale,
  updateProfilePaymentMethods,
  type WorkspaceSnapshot,
} from "@/lib/supabase/repository";
import {
  clearOfflineStorage,
  enqueueOfflineMutation,
  flushOfflineQueue,
  getOfflineQueue,
  isLikelyNetworkError,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  type NewOfflineMutation,
} from "@/lib/offline-store";
import type {
  Category,
  CategoryFormInput,
  CommentReactionEmoji,
  CommentTargetType,
  Expense,
  FamilyInfo,
  Income,
  IncomeFormInput,
  IncomeTemplate,
  IncomeTemplateInput,
  IncomeType,
  ItemComment,
  Ledger,
  Loan,
  LoanFormInput,
  Locale,
  MemberProfile,
  PaymentMethodItem,
  ProposedExpense,
  ProposedIncome,
} from "@/types/ledger";
import { Card } from "@/components/ui/card";
import { AnimatedBar } from "@/components/ui/animated-bar";
import { AnimatedDialog } from "@/components/ui/animated-dialog";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { useLastNonNull } from "@/lib/use-animated-presence";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/ui/user-avatar";
import { RubberBandScroll } from "@/components/ui/rubber-band-scroll";
import { MonthWheelPicker } from "@/components/ui/month-wheel-picker";
import { AiQuickBar } from "@/components/ai/AiQuickBar";
import { NewLedgerModal, type LedgerFormValues } from "@/components/ledgers/NewLedgerModal";
import { ReorderableLedgerList } from "@/components/ledgers/ReorderableLedgerList";
import { AddExpenseModal } from "@/components/expenses/AddExpenseModal";
import { SwipeableExpenseRow } from "@/components/expenses/SwipeableExpenseRow";
import { SwipeableIncomeRow } from "@/components/incomes/SwipeableIncomeRow";
import {
  NotificationCenterModal,
  type ActiveAlertItem,
  type ActiveCardAlertItem,
  type CommentNotificationItem,
  type UpcomingCardReminderItem,
  type UpcomingReminderItem,
} from "@/components/expenses/NotificationCenterModal";
import {
  CommentsModal,
  type CommentSheetTarget,
} from "@/components/comments/CommentsModal";
import {
  applyLocalReactionToggle,
  getCommentTargetKey,
  isCommentUnread,
  loadCommentReadMap,
  saveCommentReadMap,
} from "@/lib/comments";
import { LoanModal } from "@/components/loans/LoanModal";
import { LoanDetailModal } from "@/components/loans/LoanDetailModal";
import { ReorderableLoanList } from "@/components/loans/ReorderableLoanList";
import { FamilyPanel } from "@/components/settings/FamilyPanel";
import {
  PaymentMethodsPanel,
  type PaymentMethodFormInput,
} from "@/components/settings/PaymentMethodsPanel";
import { CategoriesPanel } from "@/components/settings/CategoriesPanel";
import { CategoryModal } from "@/components/categories/CategoryModal";
import { BiometricsPanel } from "@/components/settings/BiometricsPanel";
import { NotificationsPanel } from "@/components/settings/NotificationsPanel";
import { TrashPanel } from "@/components/settings/TrashPanel";
import { DataExportPanel } from "@/components/settings/DataExportPanel";
import { FeedbackPanel } from "@/components/settings/FeedbackPanel";
import { DonutChart } from "@/components/stats/DonutChart";
import { BottomNav } from "@/components/layout/BottomNav";
import { cn } from "@/lib/utils";

type TabId = "expenses" | "ledgers" | "loans" | "stats" | "settings";

interface DisplayExpenseRow {
  key: string;
  expense: Expense;
  displayDate: string;
  effectiveAmount: number;
  effectiveBaseAmount: number;
  installmentOccurrence?: InstallmentEntry;
  recurringOccurrence?: RecurringOccurrence;
  recurringSummary?: RecurringSummary;
  loan?: Loan;
  loanOccurrence?: LoanScheduleEntry;
  loanSummary?: LoanSummary;
}

interface DisplayIncomeRow {
  key: string;
  income: Income;
  displayDate: string;
  occurrence?: IncomeOccurrence;
  recurringSummary?: IncomeRecurringSummary;
  effectiveBaseNet: number;
  effectiveBaseGross: number;
  effectiveBaseDeductions: number;
}

type UnifiedFeedEntry =
  | { kind: "expense"; key: string; displayDate: string; row: DisplayExpenseRow }
  | { kind: "income"; key: string; displayDate: string; row: DisplayIncomeRow };

const CENTRAL_LEDGER_ID = "__all__";
const EXCLUDED_STORAGE_KEY = "fl-excluded-ledgers";
const LEDGER_ORDER_STORAGE_KEY = "fl-ledger-order-v1";
const LOAN_ORDER_STORAGE_KEY = "fl-loan-order-v1";
const INCLUDE_LOANS_STORAGE_KEY = "fl-include-loans-central";

function sortByOrder<T extends { id: string }>(list: T[], order: string[]): T[] {
  if (order.length === 0) return list;
  const pos = new Map(order.map((id, i) => [id, i]));
  return [...list].sort((a, b) => {
    const ia = pos.get(a.id);
    const ib = pos.get(b.id);
    if (ia === undefined && ib === undefined) return 0;
    if (ia === undefined) return 1;
    if (ib === undefined) return -1;
    return ia - ib;
  });
}
const PAYMENT_METHODS_STORAGE_KEY = "fl-payment-methods";
const CUSTOM_CATEGORIES_STORAGE_KEY = "fl-custom-categories";
const STATS_EXCLUDED_LEDGERS_STORAGE_KEY = "fl-stats-excluded-ledgers";
const STATS_EXCLUDED_LOANS_STORAGE_KEY = "fl-stats-excluded-loans";
const READ_REMINDERS_STORAGE_KEY = "fl-read-reminder-keys";

function buildDisplayRows(
  targetExpenses: Expense[],
  targetLoans: Loan[],
  baseCur: string,
  selectedMonth: string
): DisplayExpenseRow[] {
  const todayYmd = getTodayLocalYmd();

  const loanToPseudoExpense = (
    loan: Loan,
    date: string,
    amt: number,
    baseAmt: number
  ): Expense => ({
    id: `loan-${loan.id}`,
    ledgerId: loan.ledgerId ?? "__loans__",
    categoryId: loan.categoryId,
    amount: amt,
    currency: loan.currency,
    exchangeRate: loan.exchangeRate,
    baseAmount: baseAmt,
    expenseDate: date,
    title: loan.name,
    note: loan.note,
    location: "",
    paymentMethod: loan.paymentMethod,
    paidBy: loan.paidBy,
    paidById: loan.paidById,
    source: "manual",
  });

  if (selectedMonth === "all") {
    const expRows = targetExpenses.map((e): DisplayExpenseRow => {
      if (e.recurring && !e.installment) {
        const summary = getRecurringSummaryToDate(e, todayYmd);
        const latestDate =
          summary.billed.length > 0
            ? summary.billed[summary.billed.length - 1].date
            : e.expenseDate;
        return {
          key: e.id,
          expense: e,
          displayDate: latestDate,
          effectiveAmount: summary.totalAmount,
          effectiveBaseAmount: summary.totalBaseAmount,
          recurringSummary: summary,
        };
      }
      return {
        key: e.id,
        expense: e,
        displayDate: e.expenseDate,
        effectiveAmount: e.amount,
        effectiveBaseAmount: e.baseAmount,
      };
    });

    const loanRows = targetLoans.map((loan): DisplayExpenseRow => {
      const summary = summarizeLoan(loan, baseCur, todayYmd);
      const latestDate =
        summary.billedEntries.length > 0
          ? summary.billedEntries[summary.billedEntries.length - 1].date
          : loan.startDate;
      return {
        key: `loan-all-${loan.id}`,
        expense: loanToPseudoExpense(loan, latestDate, summary.paidTotal, summary.basePaidTotal),
        displayDate: latestDate,
        effectiveAmount: summary.paidTotal,
        effectiveBaseAmount: summary.basePaidTotal,
        loan,
        loanSummary: summary,
      };
    });

    return [...expRows, ...loanRows].sort((a, b) =>
      b.displayDate.localeCompare(a.displayDate)
    );
  }

  const rows: DisplayExpenseRow[] = [];
  for (const e of targetExpenses) {
    if (e.installment) {
      const schedule = generateInstallmentSchedule(e, baseCur);
      for (const entry of schedule) {
        if (entry.monthKey === selectedMonth) {
          rows.push({
            key: `${e.id}#inst-${entry.index}`,
            expense: e,
            displayDate: entry.date,
            effectiveAmount: entry.amount,
            effectiveBaseAmount: entry.baseAmount,
            installmentOccurrence: entry,
          });
        }
      }
    } else if (e.recurring) {
      const occList = getRecurringOccurrencesForMonth(e, selectedMonth);
      for (const occ of occList) {
        rows.push({
          key: `${e.id}#rec-${occ.date}`,
          expense: e,
          displayDate: occ.date,
          effectiveAmount: occ.amount,
          effectiveBaseAmount: occ.baseAmount,
          recurringOccurrence: occ,
        });
      }
    } else if (e.expenseDate.startsWith(selectedMonth)) {
      rows.push({
        key: e.id,
        expense: e,
        displayDate: e.expenseDate,
        effectiveAmount: e.amount,
        effectiveBaseAmount: e.baseAmount,
      });
    }
  }

  for (const loan of targetLoans) {
    const occ = getLoanPaymentForMonth(loan, selectedMonth, baseCur);
    if (occ) {
      rows.push({
        key: `loan-${loan.id}#p-${occ.period}`,
        expense: loanToPseudoExpense(loan, occ.date, occ.payment, occ.basePayment),
        displayDate: occ.date,
        effectiveAmount: occ.payment,
        effectiveBaseAmount: occ.basePayment,
        loan,
        loanOccurrence: occ,
      });
    }
  }

  return rows.sort((a, b) => b.displayDate.localeCompare(a.displayDate));
}

const PREVIEW_FAMILY: FamilyInfo = {
  id: "preview-family",
  name: "Our Home",
  inviteCode: "DEMO42",
  members: [
    { id: "kevin", displayName: "Kevin", role: "owner" },
    { id: "wife", displayName: "Wife", role: "member" },
  ],
};

export function AppShell() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const liveMode = isSupabaseConfigured();

  const [activeTab, setActiveTab] = useState<TabId>("expenses");
  const [loading, setLoading] = useState(liveMode);
  const [userId, setUserId] = useState<string | undefined>(liveMode ? undefined : "kevin");
  const [userEmail, setUserEmail] = useState<string>(liveMode ? "" : "preview@local");
  const [displayName, setDisplayName] = useState<string>(liveMode ? "" : "Member");
  const [displayNameDraft, setDisplayNameDraft] = useState<string>(liveMode ? "" : "Member");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarSavedToast, setAvatarSavedToast] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [nameSavedToast, setNameSavedToast] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [family, setFamily] = useState<FamilyInfo | null>(liveMode ? null : PREVIEW_FAMILY);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [ledgers, setLedgers] = useState<Ledger[]>(liveMode ? [] : INITIAL_LEDGERS);
  const [activeLedgerId, setActiveLedgerId] = useState<string>(CENTRAL_LEDGER_ID);
  const [excludedLedgerIds, setExcludedLedgerIds] = useState<string[]>([]);
  const [includeLoansInCentral, setIncludeLoansInCentral] = useState<boolean>(true);
  const [feedFilter, setFeedFilter] = useState<"all" | "expense" | "income">("all");
  const [statsViewMode, setStatsViewMode] = useState<"spending" | "income" | "cashflow">("spending");
  const [statsExcludedLedgerIds, setStatsExcludedLedgerIds] = useState<string[]>([]);
  const [statsExcludedLoanIds, setStatsExcludedLoanIds] = useState<string[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>(liveMode ? [] : INITIAL_EXPENSES);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [incomeTemplates, setIncomeTemplates] = useState<IncomeTemplate[]>([]);
  const [comments, setComments] = useState<ItemComment[]>([]);
  const [commentReadMap, setCommentReadMap] = useState<Record<string, string>>({});
  const [activeCommentTarget, setActiveCommentTarget] = useState<CommentSheetTarget | null>(null);
  const [trashedLedgers, setTrashedLedgers] = useState<Ledger[]>([]);
  const [trashedExpenses, setTrashedExpenses] = useState<Expense[]>([]);
  const [trashedLoans, setTrashedLoans] = useState<Loan[]>([]);
  const [trashedIncomes, setTrashedIncomes] = useState<Income[]>([]);

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [statsSwitcherOpen, setStatsSwitcherOpen] = useState(false);
  const [newLedgerOpen, setNewLedgerOpen] = useState(false);
  const [editingLedger, setEditingLedger] = useState<Ledger | null>(null);
  const [openLedgerSwipeId, setOpenLedgerSwipeId] = useState<string | null>(null);
  const [pendingDeleteLedger, setPendingDeleteLedger] = useState<Ledger | null>(null);
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [inspectingLoan, setInspectingLoan] = useState<Loan | null>(null);
  const [openLoanSwipeId, setOpenLoanSwipeId] = useState<string | null>(null);
  const [pendingDeleteLoan, setPendingDeleteLoan] = useState<Loan | null>(null);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [addModalInitialMode, setAddModalInitialMode] = useState<"expense" | "income">("expense");
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);
  const [pendingDeleteIncome, setPendingDeleteIncome] = useState<Income | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [bellAnimKey, setBellAnimKey] = useState(0);
  const [readReminderKeys, setReadReminderKeys] = useState<string[]>([]);
  const [reminderClockTick, setReminderClockTick] = useState(0);
  const [autoLockEnabled, setAutoLockEnabledState] = useState<boolean>(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [quickCreatedCategoryId, setQuickCreatedCategoryId] = useState<string | null>(null);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [pendingDeleteExpense, setPendingDeleteExpense] = useState<Expense | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(0);
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getTodayLocalYmd().slice(0, 7)
  );

  const inFlightWritesRef = useRef(0);
  const suppressRealtimeUntilRef = useRef(0);
  const realtimeTimerRef = useRef<number | null>(null);
  const signingOutForIdleRef = useRef(false);
  const syncingOfflineRef = useRef(false);
  const isBrowserOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

  const showSyncError = useCallback(
    (fallbackZh: string, fallbackEn: string) => {
      setSyncError(locale === "zh-TW" ? fallbackZh : fallbackEn);
      window.setTimeout(() => setSyncError(null), 4000);
    },
    [locale]
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(EXCLUDED_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setExcludedLedgerIds(parsed.filter((v): v is string => typeof v === "string"));
        }
      }
      const savedOrder = window.localStorage.getItem(LEDGER_ORDER_STORAGE_KEY);
      if (savedOrder) {
        const parsed = JSON.parse(savedOrder);
        if (Array.isArray(parsed)) {
          const cleanOrder = parsed.filter((v): v is string => typeof v === "string");
          if (cleanOrder.length > 0) {
            setLedgers((prev) => sortByOrder(prev, cleanOrder));
          }
        }
      }
      const savedLoanOrder = window.localStorage.getItem(LOAN_ORDER_STORAGE_KEY);
      if (savedLoanOrder) {
        const parsed = JSON.parse(savedLoanOrder);
        if (Array.isArray(parsed)) {
          const cleanOrder = parsed.filter((v): v is string => typeof v === "string");
          if (cleanOrder.length > 0) {
            setLoans((prev) => sortByOrder(prev, cleanOrder));
          }
        }
      }
      const savedMethods = window.localStorage.getItem(PAYMENT_METHODS_STORAGE_KEY);
      if (savedMethods) {
        const parsed = JSON.parse(savedMethods);
        if (Array.isArray(parsed)) {
          setPaymentMethods(parsed);
        }
      }
      const savedIncLoans = window.localStorage.getItem(INCLUDE_LOANS_STORAGE_KEY);
      if (savedIncLoans === "false") {
        setIncludeLoansInCentral(false);
      }
      const savedStatsExLedgers = window.localStorage.getItem(
        STATS_EXCLUDED_LEDGERS_STORAGE_KEY
      );
      if (savedStatsExLedgers) {
        const parsed = JSON.parse(savedStatsExLedgers);
        if (Array.isArray(parsed)) {
          setStatsExcludedLedgerIds(
            parsed.filter((v): v is string => typeof v === "string")
          );
        }
      }
      const savedStatsExLoans = window.localStorage.getItem(
        STATS_EXCLUDED_LOANS_STORAGE_KEY
      );
      if (savedStatsExLoans) {
        const parsed = JSON.parse(savedStatsExLoans);
        if (Array.isArray(parsed)) {
          setStatsExcludedLoanIds(
            parsed.filter((v): v is string => typeof v === "string")
          );
        }
      }
      if (!liveMode) {
        const savedCustomCats = window.localStorage.getItem(CUSTOM_CATEGORIES_STORAGE_KEY);
        if (savedCustomCats) {
          const parsed = JSON.parse(savedCustomCats);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setCategories([...DEFAULT_CATEGORIES, ...parsed]);
          }
        }
      }
    } catch {
      // ignore localStorage read errors
    }
  }, [liveMode]);

  const triggerReplacedSessionSignOut = useCallback(async () => {
    if (signingOutForIdleRef.current) return;
    signingOutForIdleRef.current = true;
    clearLastActivity();
    clearDeviceSessionId();
    clearOfflineStorage();
    const supabase = createClient();
    if (supabase) {
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // proceed to login redirect even if offline
      }
    }
    router.replace("/login?reason=other_device");
    router.refresh();
  }, [router]);

  const queueOfflineChange = useCallback(
    (mutation: NewOfflineMutation, showToast = true) => {
      const nextQueue = enqueueOfflineMutation(mutation);
      setPendingOfflineCount(nextQueue.length);
      if (showToast) {
        setSaveToast(t.offline.savedOfflineToast);
        window.setTimeout(() => setSaveToast(null), 2600);
      }
    },
    [t.offline.savedOfflineToast]
  );

  const applyWorkspaceSnapshot = useCallback((snapshot: WorkspaceSnapshot) => {
    setUserId(snapshot.userId);
    setUserEmail(snapshot.userEmail);
    setDisplayName(snapshot.profile.displayName);
    setDisplayNameDraft(snapshot.profile.displayName);
    setAvatarUrl(snapshot.profile.avatarUrl ?? null);
    setFamily(snapshot.family);
    if (snapshot.categories.length > 0) setCategories(snapshot.categories);
    let resolvedLedgerOrder = snapshot.profile.ledgerOrder ?? [];
    if (resolvedLedgerOrder.length === 0) {
      try {
        const savedOrder = window.localStorage.getItem(LEDGER_ORDER_STORAGE_KEY);
        if (savedOrder) {
          const parsed = JSON.parse(savedOrder);
          if (Array.isArray(parsed)) {
            resolvedLedgerOrder = parsed.filter((v): v is string => typeof v === "string");
          }
        }
      } catch {
        // ignore
      }
    }
    let resolvedLoanOrder = snapshot.profile.loanOrder ?? [];
    if (resolvedLoanOrder.length === 0) {
      try {
        const savedLoanOrder = window.localStorage.getItem(LOAN_ORDER_STORAGE_KEY);
        if (savedLoanOrder) {
          const parsed = JSON.parse(savedLoanOrder);
          if (Array.isArray(parsed)) {
            resolvedLoanOrder = parsed.filter((v): v is string => typeof v === "string");
          }
        }
      } catch {
        // ignore
      }
    }
    const orderedSnapshotLedgers = sortByOrder(snapshot.ledgers, resolvedLedgerOrder);
    const orderedSnapshotLoans = sortByOrder(snapshot.loans, resolvedLoanOrder);
    setLedgers(orderedSnapshotLedgers);
    setExpenses(snapshot.expenses);
    setLoans(orderedSnapshotLoans);
    setIncomes(snapshot.incomes ?? []);
    setIncomeTemplates(snapshot.incomeTemplates ?? []);
    setComments(snapshot.comments ?? []);
    setTrashedLedgers(snapshot.trashedLedgers);
    setTrashedExpenses(snapshot.trashedExpenses);
    setTrashedLoans(snapshot.trashedLoans);
    setTrashedIncomes(snapshot.trashedIncomes ?? []);
    setExcludedLedgerIds(snapshot.profile.excludedLedgerIds);
    setPaymentMethods(snapshot.profile.paymentMethods);
    try {
      window.localStorage.setItem(
        EXCLUDED_STORAGE_KEY,
        JSON.stringify(snapshot.profile.excludedLedgerIds)
      );
      if (resolvedLedgerOrder.length > 0) {
        window.localStorage.setItem(
          LEDGER_ORDER_STORAGE_KEY,
          JSON.stringify(resolvedLedgerOrder)
        );
      }
      if (resolvedLoanOrder.length > 0) {
        window.localStorage.setItem(
          LOAN_ORDER_STORAGE_KEY,
          JSON.stringify(resolvedLoanOrder)
        );
      }
      window.localStorage.setItem(
        PAYMENT_METHODS_STORAGE_KEY,
        JSON.stringify(snapshot.profile.paymentMethods)
      );
    } catch {
      // ignore
    }
    setActiveLedgerId((prev) =>
      prev === CENTRAL_LEDGER_ID ||
      snapshot.ledgers.some((l) => l.id === prev)
        ? prev
        : CENTRAL_LEDGER_ID
    );
    setLoading(false);
  }, []);

  const flushPendingOfflineChanges = useCallback(
    async (opts?: { silent?: boolean }): Promise<boolean> => {
      if (!liveMode || syncingOfflineRef.current) return false;
      if (isBrowserOffline()) return false;
      const queue = getOfflineQueue();
      if (queue.length === 0) {
        setPendingOfflineCount(0);
        return false;
      }
      const supabase = createClient();
      if (!supabase) return false;

      syncingOfflineRef.current = true;
      setSyncingOffline(true);
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 3000;
      try {
        let effectiveUserId = userId;
        if (!effectiveUserId) {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          effectiveUserId = user?.id;
        }
        if (!effectiveUserId) return false;

        const cached = loadOfflineSnapshot();
        const effectiveFamilyId = family?.id ?? cached?.family?.id ?? null;

        const result = await flushOfflineQueue(supabase, {
          userId: effectiveUserId,
          familyId: effectiveFamilyId,
        });
        setPendingOfflineCount(result.remaining);
        if (result.synced > 0 && !opts?.silent) {
          setSaveToast(
            locale === "zh-TW"
              ? `已自動同步 ${result.synced} 筆離線變更`
              : `Synced ${result.synced} offline ${result.synced === 1 ? "change" : "changes"}`
          );
          window.setTimeout(() => setSaveToast(null), 2800);
        }
        return result.synced > 0;
      } catch {
        return false;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        syncingOfflineRef.current = false;
        setSyncingOffline(false);
      }
    },
    [liveMode, userId, family?.id, locale]
  );

  const loadLiveWorkspace = useCallback(async () => {
    const supabase = createClient();
    if (!supabase) return;

    if (isBrowserOffline()) {
      const cached = loadOfflineSnapshot();
      if (cached) {
        applyWorkspaceSnapshot(cached);
      } else {
        setLoading(false);
      }
      return;
    }

    // Flush any queued offline mutations before pulling remote state so edits are never clobbered
    if (getOfflineQueue().length > 0) {
      await flushPendingOfflineChanges();
    }

    let snapshot: WorkspaceSnapshot | null = null;
    try {
      snapshot = await fetchWorkspaceData(supabase);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        setIsOnline(false);
        const cached = loadOfflineSnapshot();
        if (cached) {
          applyWorkspaceSnapshot(cached);
          return;
        }
        setLoading(false);
        return;
      }
      throw err;
    }

    if (!snapshot) {
      // Double-check we are genuinely online before redirecting to /login
      if (isBrowserOffline()) {
        setIsOnline(false);
        const cached = loadOfflineSnapshot();
        if (cached) {
          applyWorkspaceSnapshot(cached);
        } else {
          setLoading(false);
        }
        return;
      }
      router.replace("/login");
      return;
    }

    setIsOnline(true);

    // Enforce single active device per account when migration 0016 is active
    const remoteSessionId = snapshot.profile.activeSessionId;
    if (remoteSessionId === null) {
      // First device after migration claims ownership without disrupting the current session
      const claimedId = getDeviceSessionId() ?? generateDeviceSessionId();
      setDeviceSessionId(claimedId);
      void updateProfileActiveSession(supabase, snapshot.userId, claimedId).catch(() => {});
    } else if (typeof remoteSessionId === "string" && remoteSessionId.length > 0) {
      const localSessionId = getDeviceSessionId();
      if (localSessionId !== remoteSessionId) {
        await triggerReplacedSessionSignOut();
        return;
      }
    }

    saveOfflineSnapshot(snapshot);
    applyWorkspaceSnapshot(snapshot);
  }, [router, triggerReplacedSessionSignOut, applyWorkspaceSnapshot, flushPendingOfflineChanges]);

  // Instant Stale-While-Revalidate Hydration: render cached local snapshot immediately on cold start
  // so offline launches (or slow mobile networks) never hang on the Loading screen.
  useEffect(() => {
    if (!liveMode) return;
    const cached = loadOfflineSnapshot();
    if (cached) {
      applyWorkspaceSnapshot(cached);
    }
  }, [liveMode, applyWorkspaceSnapshot]);

  // Register Service Worker unconditionally on mount and warm offline cache on install & update
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    let cancelled = false;

    const collectLoadedStaticAssets = (): string[] => {
      const assets: string[] = [];
      document
        .querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
          'script[src*="/_next/static/"], link[href*="/_next/static/"]'
        )
        .forEach((el) => {
          try {
            const rawUrl =
              "src" in el && el.src ? el.src : "href" in el && el.href ? el.href : "";
            if (!rawUrl) return;
            const parsedUrl = new URL(rawUrl, window.location.origin);
            const assetPath = `${parsedUrl.pathname}${parsedUrl.search}`;
            if (parsedUrl.pathname.startsWith("/_next/static/") && !assets.includes(assetPath)) {
              assets.push(assetPath);
            }
          } catch {
            // ignore invalid URL
          }
        });
      return assets;
    };

    const sendWarmCache = (worker?: ServiceWorker | null) => {
      if (cancelled || !navigator.onLine) return;
      const target = worker ?? navigator.serviceWorker.controller;
      if (!target) return;
      target.postMessage({
        type: "WARM_OFFLINE_CACHE",
        assets: collectLoadedStaticAssets(),
      });
    };

    const onControllerChange = () => {
      sendWarmCache(navigator.serviceWorker.controller);
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(async (reg) => {
        if (cancelled) return;
        // Proactively check for SW updates (e.g. upgrading from push-only SW to offline-capable SW)
        void reg.update().catch(() => {});
        const handleUpdateFound = () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "activated") {
              sendWarmCache(installing);
            }
          });
        };
        reg.addEventListener("updatefound", handleUpdateFound);
        await navigator.serviceWorker.ready;
        if (!cancelled) {
          sendWarmCache(navigator.serviceWorker.controller ?? reg.active);
        }
      })
      .catch(() => {
        // Service worker registration optional on unsupported browsers
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  // Track online/offline state and auto-sync pending offline mutations when reconnecting
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    setPendingOfflineCount(getOfflineQueue().length);

    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
      if (liveMode) {
        void (async () => {
          const synced = await flushPendingOfflineChanges();
          if (synced || getOfflineQueue().length === 0) {
            void loadLiveWorkspace().catch(() => {});
          }
        })();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine && liveMode) {
        setIsOnline(true);
        if (getOfflineQueue().length > 0) {
          void (async () => {
            const synced = await flushPendingOfflineChanges();
            if (synced) {
              void loadLiveWorkspace().catch(() => {});
            }
          })();
        }
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [liveMode, flushPendingOfflineChanges, loadLiveWorkspace]);

  // Keep local offline workspace snapshot synced with local edits so reopening offline preserves all changes
  useEffect(() => {
    if (!liveMode || loading || !userId || signingOutForIdleRef.current) return;
    const timer = window.setTimeout(() => {
      if (signingOutForIdleRef.current) return;
      saveOfflineSnapshot({
        userId,
        userEmail,
        profile: {
          id: userId,
          displayName,
          avatarUrl,
          preferredLocale: locale,
          defaultCurrency: "TWD",
          excludedLedgerIds,
          ledgerOrder: ledgers.map((l) => l.id),
          loanOrder: loans.map((l) => l.id),
          paymentMethods,
        },
        family,
        ledgers,
        categories,
        expenses,
        loans,
        incomes,
        incomeTemplates,
        comments,
        trashedLedgers,
        trashedExpenses,
        trashedLoans,
        trashedIncomes,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [
    liveMode,
    loading,
    userId,
    userEmail,
    displayName,
    avatarUrl,
    locale,
    excludedLedgerIds,
    paymentMethods,
    family,
    ledgers,
    categories,
    expenses,
    loans,
    incomes,
    incomeTemplates,
    comments,
    trashedLedgers,
    trashedExpenses,
    trashedLoans,
    trashedIncomes,
  ]);

  useEffect(() => {
    if (!liveMode) return;
    loadLiveWorkspace().catch(() => {
      // Ignore unhandled network rejection on initial boot; offline fallback already applied
    });

    const supabase = createClient();
    if (!supabase) return;

    const scheduleRealtimeRefresh = () => {
      if (inFlightWritesRef.current > 0 || Date.now() < suppressRealtimeUntilRef.current) {
        return;
      }
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = window.setTimeout(() => {
        realtimeTimerRef.current = null;
        if (inFlightWritesRef.current === 0) {
          void loadLiveWorkspace();
        }
      }, 600);
    };

    const channel = supabase
      .channel("family-ledger-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "expenses" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ledgers" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loans" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "categories" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "incomes" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "income_templates" },
        scheduleRealtimeRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "item_comments" },
        scheduleRealtimeRefresh
      )
      .subscribe();

    return () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      supabase.removeChannel(channel);
    };
  }, [liveMode, loadLiveWorkspace]);

  // Single-device enforcement: instant Realtime kick-out + focus/visibility session check
  useEffect(() => {
    if (!liveMode || !userId) return;
    const supabase = createClient();
    if (!supabase) return;

    const verifyActiveDevice = async () => {
      if (signingOutForIdleRef.current || isBrowserOffline()) return;
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError && isLikelyNetworkError(authError)) {
          return;
        }
        if (!user) {
          await triggerReplacedSessionSignOut();
          return;
        }
        const remoteSessionId = await fetchProfileActiveSession(supabase, userId);
        if (typeof remoteSessionId === "string" && remoteSessionId.length > 0) {
          const localSessionId = getDeviceSessionId();
          if (localSessionId !== remoteSessionId) {
            await triggerReplacedSessionSignOut();
          }
        }
      } catch {
        // ignore transient network errors while offline
      }
    };

    const profileChannel = supabase
      .channel(`profile-session-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${userId}`,
        },
        (payload) => {
          const nextId = (payload.new as { active_session_id?: string | null } | null)
            ?.active_session_id;
          const localId = getDeviceSessionId();
          if (typeof nextId === "string" && nextId.length > 0 && localId !== nextId) {
            void triggerReplacedSessionSignOut();
          }
        }
      )
      .subscribe();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void verifyActiveDevice();
      }
    };
    const onFocus = () => {
      void verifyActiveDevice();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    const intervalId = window.setInterval(() => {
      void verifyActiveDevice();
    }, 30_000);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.clearInterval(intervalId);
      supabase.removeChannel(profileChannel);
    };
  }, [liveMode, userId, triggerReplacedSessionSignOut]);

  const isCentral = activeLedgerId === CENTRAL_LEDGER_ID;

  const centralLedger: Ledger = useMemo(
    () => ({
      id: CENTRAL_LEDGER_ID,
      nameZh: t.ledger.centralName,
      nameEn: t.ledger.centralName,
      type: "daily",
      icon: "layers",
      isShared: false,
      baseCurrency: "TWD",
      defaultEntryCurrency: "TWD",
      accentColor: "#0f172a",
    }),
    [t.ledger.centralName]
  );

  const ledgerById = useMemo(
    () => new Map(ledgers.map((l) => [l.id, l])),
    [ledgers]
  );

  const includedLedgerIds = useMemo(
    () => ledgers.filter((l) => !excludedLedgerIds.includes(l.id)).map((l) => l.id),
    [ledgers, excludedLedgerIds]
  );

  const activeLedger = useMemo(() => {
    if (isCentral) return centralLedger;
    return ledgers.find((l) => l.id === activeLedgerId) ?? ledgers[0] ?? centralLedger;
  }, [isCentral, centralLedger, ledgers, activeLedgerId]);

  const payers: MemberProfile[] = useMemo(() => {
    if (family && family.members.length > 0) return family.members;
    return [
      {
        id: userId ?? "me",
        displayName: displayName || userEmail.split("@")[0] || "Me",
        avatarUrl,
      },
    ];
  }, [family, userId, displayName, userEmail, avatarUrl]);

  const getAvatarForPayer = useCallback(
    (paidById?: string, paidByName?: string): string | null => {
      if (paidById && paidById === userId) return avatarUrl;
      const byId = paidById ? payers.find((p) => p.id === paidById) : undefined;
      if (byId?.avatarUrl) return byId.avatarUrl;
      const byName = paidByName
        ? payers.find((p) => p.displayName === paidByName)
        : undefined;
      return byName?.avatarUrl ?? null;
    },
    [payers, userId, avatarUrl]
  );

  const ledgerExpensesAll = useMemo(() => {
    if (isCentral) {
      const includedSet = new Set(includedLedgerIds);
      return expenses
        .filter((e) => includedSet.has(e.ledgerId))
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
    }
    if (!activeLedger) return [];
    return expenses
      .filter((e) => e.ledgerId === activeLedger.id)
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [expenses, activeLedger, isCentral, includedLedgerIds]);

  const handleToggleLedgerInCentral = async (ledgerId: string) => {
    const nextExcluded = excludedLedgerIds.includes(ledgerId)
      ? excludedLedgerIds.filter((id) => id !== ledgerId)
      : [...excludedLedgerIds, ledgerId];

    setExcludedLedgerIds(nextExcluded);
    try {
      window.localStorage.setItem(EXCLUDED_STORAGE_KEY, JSON.stringify(nextExcluded));
    } catch {
      // ignore
    }

    if (liveMode && userId) {
      const supabase = createClient();
      if (supabase) {
        try {
          await updateProfileExcludedLedgers(supabase, userId, nextExcluded);
        } catch {
          // Graceful fallback to localStorage if SQL migration 0003 hasn't been run yet
        }
      }
    }
  };

  const ledgerLoansAll = useMemo(() => {
    if (!isCentral) return [];
    return includeLoansInCentral ? loans : [];
  }, [loans, isCentral, includeLoansInCentral]);

  const loansOverviewTotals = useMemo(() => {
    const todayYmd = getTodayLocalYmd();
    let totalRemaining = 0;
    let totalMonthly = 0;
    let totalInterest = 0;
    for (const loan of loans) {
      const s = summarizeLoan(loan, "TWD", todayYmd);
      totalRemaining += convertToBase(s.remainingPrincipal, loan.exchangeRate);
      if (!s.isPaidOff) {
        totalMonthly += convertToBase(
          s.nextPayment?.payment ?? s.firstAmortPayment,
          loan.exchangeRate
        );
      }
      totalInterest += s.baseTotalInterest;
    }
    return {
      totalRemaining: Math.round(totalRemaining),
      totalMonthly: Math.round(totalMonthly),
      totalInterest: Math.round(totalInterest),
    };
  }, [loans]);

  const handleToggleLoansInCentral = () => {
    const next = !includeLoansInCentral;
    setIncludeLoansInCentral(next);
    try {
      window.localStorage.setItem(INCLUDE_LOANS_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  };

  const earliestExpenseYear = useMemo(() => {
    let minY = new Date().getFullYear() - 5;
    for (const e of expenses) {
      const y = Number(e.expenseDate.slice(0, 4));
      if (Number.isFinite(y) && y > 1990 && y < minY) {
        minY = y;
      }
    }
    for (const loan of loans) {
      const y = Number(loan.startDate.slice(0, 4));
      if (Number.isFinite(y) && y > 1990 && y < minY) {
        minY = y;
      }
    }
    for (const inc of incomes) {
      const y = Number(inc.incomeDate.slice(0, 4));
      if (Number.isFinite(y) && y > 1990 && y < minY) {
        minY = y;
      }
    }
    return minY;
  }, [expenses, loans, incomes]);

  const activeDisplayRows: DisplayExpenseRow[] = useMemo(() => {
    if (!activeLedger) return [];
    return buildDisplayRows(
      ledgerExpensesAll,
      ledgerLoansAll,
      activeLedger.baseCurrency,
      selectedMonth
    );
  }, [ledgerExpensesAll, ledgerLoansAll, activeLedger, selectedMonth]);

  const totalBaseAmount = useMemo(
    () => activeDisplayRows.reduce((sum, row) => sum + row.effectiveBaseAmount, 0),
    [activeDisplayRows]
  );

  const buildIncomeDisplayRows = useCallback(
    (sourceIncomes: Income[], month: string): DisplayIncomeRow[] => {
      const todayYmd = getTodayLocalYmd();
      const rows: DisplayIncomeRow[] = [];
      for (const inc of sourceIncomes) {
        if (month === "all") {
          const sum = getIncomeSummaryToDate(inc, todayYmd);
          if (inc.recurring && sum.billedCount === 0) continue;
          rows.push({
            key: `inc-all-${inc.id}`,
            income: inc,
            displayDate: sum.latestDate,
            recurringSummary: inc.recurring ? sum : undefined,
            effectiveBaseNet: sum.totalBaseNetAmount,
            effectiveBaseGross: sum.totalBaseGrossAmount,
            effectiveBaseDeductions: sum.totalBaseDeductions,
          });
        } else {
          const occ = getIncomeOccurrenceForMonth(inc, month);
          if (occ) {
            rows.push({
              key: `inc-${inc.id}#${occ.date}`,
              income: inc,
              displayDate: occ.date,
              occurrence: occ,
              effectiveBaseNet: occ.baseNetAmount,
              effectiveBaseGross: occ.baseGrossAmount,
              effectiveBaseDeductions: occ.baseDeductionsTotal,
            });
          }
        }
      }
      return rows.sort((a, b) => b.displayDate.localeCompare(a.displayDate));
    },
    []
  );

  const ledgerIncomesAll = useMemo(() => {
    if (isCentral) {
      const includedSet = new Set(includedLedgerIds);
      return incomes
        .filter((inc) => includedSet.has(inc.ledgerId))
        .sort((a, b) => b.incomeDate.localeCompare(a.incomeDate));
    }
    if (!activeLedger) return [];
    return incomes
      .filter((inc) => inc.ledgerId === activeLedger.id)
      .sort((a, b) => b.incomeDate.localeCompare(a.incomeDate));
  }, [incomes, activeLedger, isCentral, includedLedgerIds]);

  const activeIncomeRows: DisplayIncomeRow[] = useMemo(
    () => buildIncomeDisplayRows(ledgerIncomesAll, selectedMonth),
    [ledgerIncomesAll, selectedMonth, buildIncomeDisplayRows]
  );

  const totalIncomeBaseNet = useMemo(
    () => activeIncomeRows.reduce((sum, r) => sum + r.effectiveBaseNet, 0),
    [activeIncomeRows]
  );

  const totalIncomeBaseGross = useMemo(
    () => activeIncomeRows.reduce((sum, r) => sum + r.effectiveBaseGross, 0),
    [activeIncomeRows]
  );

  const totalIncomeBaseDeductions = useMemo(
    () => activeIncomeRows.reduce((sum, r) => sum + r.effectiveBaseDeductions, 0),
    [activeIncomeRows]
  );

  const hasIncomeInScope = ledgerIncomesAll.length > 0;
  const isIncomeOnlyLedger =
    !isCentral && ledgerExpensesAll.length === 0 && ledgerIncomesAll.length > 0;

  useEffect(() => {
    if (!hasIncomeInScope && feedFilter !== "all") {
      setFeedFilter("all");
    }
  }, [hasIncomeInScope, feedFilter]);

  const netCashflowBase = totalIncomeBaseNet - totalBaseAmount;

  const groupedFeedByDate = useMemo(() => {
    const entries: UnifiedFeedEntry[] = [];
    if (!isIncomeOnlyLedger && (!hasIncomeInScope || feedFilter !== "income")) {
      for (const row of activeDisplayRows) {
        entries.push({ kind: "expense", key: row.key, displayDate: row.displayDate, row });
      }
    }
    if (isIncomeOnlyLedger || (hasIncomeInScope && feedFilter !== "expense")) {
      for (const row of activeIncomeRows) {
        entries.push({ kind: "income", key: row.key, displayDate: row.displayDate, row });
      }
    }
    entries.sort((a, b) => b.displayDate.localeCompare(a.displayDate));

    const map = new Map<string, UnifiedFeedEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.displayDate) ?? [];
      list.push(entry);
      map.set(entry.displayDate, list);
    }
    return Array.from(map.entries());
  }, [activeDisplayRows, activeIncomeRows, isIncomeOnlyLedger, hasIncomeInScope, feedFilter]);

  // Stats Income & Cashflow metrics (filtered by the same Multi-Source Stats ledger selection)
  const statsIncomeRows: DisplayIncomeRow[] = useMemo(() => {
    const includedSet = new Set(
      ledgers.filter((l) => !statsExcludedLedgerIds.includes(l.id)).map((l) => l.id)
    );
    if (includedSet.size === 0) return [];
    const filteredIncomes = incomes.filter((inc) => includedSet.has(inc.ledgerId));
    return buildIncomeDisplayRows(filteredIncomes, selectedMonth);
  }, [ledgers, statsExcludedLedgerIds, incomes, selectedMonth, buildIncomeDisplayRows]);

  const statsIncomeTotals = useMemo(() => {
    let gross = 0;
    let deductions = 0;
    let net = 0;
    const byTypeMap = new Map<IncomeType, number>();
    const dedMap = new Map<string, number>();
    const recipientMap = new Map<string, { amount: number; receivedById?: string }>();

    for (const r of statsIncomeRows) {
      gross += r.effectiveBaseGross;
      deductions += r.effectiveBaseDeductions;
      net += r.effectiveBaseNet;
      byTypeMap.set(
        r.income.incomeType,
        (byTypeMap.get(r.income.incomeType) ?? 0) + r.effectiveBaseNet
      );
      const countMult = r.recurringSummary ? r.recurringSummary.billedCount : 1;
      for (const d of r.income.deductions) {
        const baseAmt = convertToBase(d.amount, r.income.exchangeRate) * countMult;
        if (baseAmt > 0) {
          dedMap.set(d.label, (dedMap.get(d.label) ?? 0) + baseAmt);
        }
      }
      const existingRec = recipientMap.get(r.income.receivedBy);
      recipientMap.set(r.income.receivedBy, {
        amount: (existingRec?.amount ?? 0) + r.effectiveBaseNet,
        receivedById: existingRec?.receivedById ?? r.income.receivedById,
      });
    }

    const byType = Array.from(byTypeMap.entries())
      .map(([type, amount]) => ({
        meta: getIncomeTypeMeta(type),
        amount,
        pct: net > 0 ? Math.round((amount / net) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const deductionsBreakdown = Array.from(dedMap.entries())
      .map(([label, amount]) => ({
        label,
        amount,
        pct: deductions > 0 ? Math.round((amount / deductions) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const byRecipient = Array.from(recipientMap.entries())
      .map(([recipient, info]) => ({
        recipient,
        receivedById: info.receivedById,
        amount: info.amount,
        pct: net > 0 ? Math.round((info.amount / net) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const takeHomePct = gross > 0 ? Math.round((net / gross) * 100) : 100;
    return {
      gross,
      deductions,
      net,
      takeHomePct: Math.min(100, Math.max(0, takeHomePct)),
      byType,
      deductionsBreakdown,
      byRecipient,
    };
  }, [statsIncomeRows]);

  // Independent multi-select filter state & computed stats for the Stats tab
  const persistStatsFilters = useCallback(
    (nextExLedgers: string[], nextExLoans: string[]) => {
      setStatsExcludedLedgerIds(nextExLedgers);
      setStatsExcludedLoanIds(nextExLoans);
      try {
        window.localStorage.setItem(
          STATS_EXCLUDED_LEDGERS_STORAGE_KEY,
          JSON.stringify(nextExLedgers)
        );
        window.localStorage.setItem(
          STATS_EXCLUDED_LOANS_STORAGE_KEY,
          JSON.stringify(nextExLoans)
        );
      } catch {
        // ignore storage errors
      }
    },
    []
  );

  const statsIncludedLedgers = useMemo(
    () => ledgers.filter((l) => !statsExcludedLedgerIds.includes(l.id)),
    [ledgers, statsExcludedLedgerIds]
  );

  const statsIncludedLoans = useMemo(
    () => loans.filter((loan) => !statsExcludedLoanIds.includes(loan.id)),
    [loans, statsExcludedLoanIds]
  );

  const statsTotalSourceCount = ledgers.length + loans.length;
  const statsSelectedSourceCount =
    statsIncludedLedgers.length + statsIncludedLoans.length;

  const statsBaseCurrency = useMemo(() => {
    if (statsIncludedLedgers.length === 1 && statsIncludedLoans.length === 0) {
      return statsIncludedLedgers[0].baseCurrency;
    }
    return "TWD";
  }, [statsIncludedLedgers, statsIncludedLoans]);

  const statsExpensesAll = useMemo(() => {
    const idSet = new Set(statsIncludedLedgers.map((l) => l.id));
    if (idSet.size === 0) return [];
    return expenses.filter((e) => idSet.has(e.ledgerId));
  }, [expenses, statsIncludedLedgers]);

  const statsDisplayRows: DisplayExpenseRow[] = useMemo(
    () =>
      buildDisplayRows(
        statsExpensesAll,
        statsIncludedLoans,
        statsBaseCurrency,
        selectedMonth
      ),
    [statsExpensesAll, statsIncludedLoans, statsBaseCurrency, selectedMonth]
  );

  const statsTotalBaseAmount = useMemo(
    () => statsDisplayRows.reduce((sum, row) => sum + row.effectiveBaseAmount, 0),
    [statsDisplayRows]
  );

  const handleToggleStatsLedger = (ledgerId: string) => {
    const nextExLedgers = statsExcludedLedgerIds.includes(ledgerId)
      ? statsExcludedLedgerIds.filter((id) => id !== ledgerId)
      : [...statsExcludedLedgerIds, ledgerId];
    persistStatsFilters(nextExLedgers, statsExcludedLoanIds);
  };

  const handleToggleStatsLoan = (loanId: string) => {
    const nextExLoans = statsExcludedLoanIds.includes(loanId)
      ? statsExcludedLoanIds.filter((id) => id !== loanId)
      : [...statsExcludedLoanIds, loanId];
    persistStatsFilters(statsExcludedLedgerIds, nextExLoans);
  };

  const handleSelectAllStats = () => {
    persistStatsFilters([], []);
  };

  const handleClearAllStats = () => {
    persistStatsFilters(
      ledgers.map((l) => l.id),
      loans.map((loan) => loan.id)
    );
  };

  const handleSelectOnlyStatsLedger = (ledgerId: string) => {
    persistStatsFilters(
      ledgers.filter((l) => l.id !== ledgerId).map((l) => l.id),
      loans.map((loan) => loan.id)
    );
    setStatsSwitcherOpen(false);
  };

  const handleSelectOnlyStatsLoan = (loanId: string) => {
    persistStatsFilters(
      ledgers.map((l) => l.id),
      loans.filter((loan) => loan.id !== loanId).map((loan) => loan.id)
    );
    setStatsSwitcherOpen(false);
  };

  const statsByCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of statsDisplayRows) {
      totals.set(
        row.expense.categoryId,
        (totals.get(row.expense.categoryId) ?? 0) + row.effectiveBaseAmount
      );
    }
    return Array.from(totals.entries())
      .map(([categoryId, amount]) => ({
        category:
          categories.find((c) => c.id === categoryId) ??
          categories.find((c) => c.slug === "other") ??
          categories[categories.length - 1] ??
          DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1],
        amount,
        pct:
          statsTotalBaseAmount > 0
            ? Math.round((amount / statsTotalBaseAmount) * 100)
            : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [statsDisplayRows, categories, statsTotalBaseAmount]);

  const statsByPayer = useMemo(() => {
    const totals = new Map<string, { amount: number; paidById?: string }>();
    for (const row of statsDisplayRows) {
      const existing = totals.get(row.expense.paidBy);
      totals.set(row.expense.paidBy, {
        amount: (existing?.amount ?? 0) + row.effectiveBaseAmount,
        paidById: existing?.paidById ?? row.expense.paidById,
      });
    }
    return Array.from(totals.entries()).map(([payer, info]) => ({
      payer,
      paidById: info.paidById,
      amount: info.amount,
      pct:
        statsTotalBaseAmount > 0
          ? Math.round((info.amount / statsTotalBaseAmount) * 100)
          : 0,
    }));
  }, [statsDisplayRows, statsTotalBaseAmount]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(READ_REMINDERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setReadReminderKeys(parsed.filter((k): k is string => typeof k === "string").slice(-80));
        }
      }
    } catch {
      // Ignore storage errors
    }

    const tick = () => setReminderClockTick((n) => n + 1);
    const intervalId = window.setInterval(tick, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const persistReadReminderKeys = useCallback((nextKeys: string[]) => {
    const trimmed = nextKeys.slice(-80);
    setReadReminderKeys(trimmed);
    try {
      window.localStorage.setItem(READ_REMINDERS_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const activeRenewalAlerts: ActiveAlertItem[] = useMemo(() => {
    // Depend on reminderClockTick so alerts fire automatically at exact HH:MM
    void reminderClockTick;
    const todayYmd = getTodayLocalYmd();
    const nowHm = getNowLocalHm();
    const readSet = new Set(readReminderKeys);
    const list: ActiveAlertItem[] = [];
    for (const exp of expenses) {
      if (!exp.recurring || exp.installment) continue;
      const alert = getTriggeredRenewalAlert(exp, todayYmd, nowHm);
      if (!alert) continue;
      const cat =
        categories.find((c) => c.id === exp.categoryId) ??
        categories.find((c) => c.slug === "other") ??
        DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];
      list.push({
        expense: exp,
        category: cat,
        alert,
        isUnread: !readSet.has(alert.readKey),
      });
    }
    return list.sort((a, b) => {
      if (a.isUnread !== b.isUnread) return a.isUnread ? -1 : 1;
      if (a.alert.daysUntil !== b.alert.daysUntil) {
        return a.alert.daysUntil - b.alert.daysUntil;
      }
      return `${b.alert.triggerDate} ${b.alert.triggerTime}`.localeCompare(
        `${a.alert.triggerDate} ${a.alert.triggerTime}`
      );
    });
  }, [expenses, categories, readReminderKeys, reminderClockTick]);

  const upcomingScheduledReminders: UpcomingReminderItem[] = useMemo(() => {
    void reminderClockTick;
    const todayYmd = getTodayLocalYmd();
    const nowHm = getNowLocalHm();
    const list: UpcomingReminderItem[] = [];
    for (const exp of expenses) {
      if (!exp.recurring || exp.installment) continue;
      const upcoming = getNextScheduledReminder(exp, todayYmd, nowHm);
      if (!upcoming) continue;
      const cat =
        categories.find((c) => c.id === exp.categoryId) ??
        categories.find((c) => c.slug === "other") ??
        DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];
      list.push({ expense: exp, category: cat, upcoming });
    }
    return list.sort((a, b) =>
      a.upcoming.dateTimeKey.localeCompare(b.upcoming.dateTimeKey)
    );
  }, [expenses, categories, reminderClockTick]);

  const activeCardAlerts: ActiveCardAlertItem[] = useMemo(() => {
    void reminderClockTick;
    const todayYmd = getTodayLocalYmd();
    const nowHm = getNowLocalHm();
    const monthKey = todayYmd.slice(0, 7);
    const readSet = new Set(readReminderKeys);
    const list: ActiveCardAlertItem[] = [];
    for (const pm of paymentMethods) {
      if (pm.type !== "credit_card" || !pm.paymentDueDay) continue;
      const alert = getTriggeredCardAlert(pm, todayYmd, nowHm);
      if (!alert) continue;
      const spend = computeCardMonthlySpend(
        pm.name,
        expenses,
        activeLedger.baseCurrency,
        monthKey
      );
      list.push({
        method: pm,
        alert,
        isUnread: !readSet.has(alert.readKey),
        monthKey,
        recordedSpendBase: spend.totalBaseAmount,
        recordedSpendCount: spend.count,
      });
    }
    return list.sort((a, b) => {
      if (a.isUnread !== b.isUnread) return a.isUnread ? -1 : 1;
      return a.alert.daysUntil - b.alert.daysUntil;
    });
  }, [paymentMethods, expenses, activeLedger.baseCurrency, readReminderKeys, reminderClockTick]);

  const upcomingCardReminders: UpcomingCardReminderItem[] = useMemo(() => {
    void reminderClockTick;
    const todayYmd = getTodayLocalYmd();
    const nowHm = getNowLocalHm();
    const monthKey = todayYmd.slice(0, 7);
    const list: UpcomingCardReminderItem[] = [];
    for (const pm of paymentMethods) {
      if (pm.type !== "credit_card" || !pm.paymentDueDay) continue;
      const upcoming = getNextScheduledCardReminder(pm, todayYmd, nowHm);
      if (!upcoming) continue;
      const spend = computeCardMonthlySpend(
        pm.name,
        expenses,
        activeLedger.baseCurrency,
        monthKey
      );
      list.push({
        method: pm,
        upcoming,
        monthKey,
        recordedSpendBase: spend.totalBaseAmount,
      });
    }
    return list.sort((a, b) =>
      a.upcoming.dateTimeKey.localeCompare(b.upcoming.dateTimeKey)
    );
  }, [paymentMethods, expenses, activeLedger.baseCurrency, reminderClockTick]);

  // Hydrate per-item comment read timestamps from localStorage
  useEffect(() => {
    setCommentReadMap(loadCommentReadMap());
  }, []);

  const commentsByTarget = useMemo(() => {
    const map = new Map<string, ItemComment[]>();
    for (const c of comments) {
      const key = getCommentTargetKey(c.targetType, c.targetId);
      const list = map.get(key);
      if (list) {
        list.push(c);
      } else {
        map.set(key, [c]);
      }
    }
    return map;
  }, [comments]);

  const effectiveCommentUserId = userId ?? "local-user";

  const getCommentStats = useCallback(
    (targetType: CommentTargetType, targetId: string) => {
      const list = commentsByTarget.get(getCommentTargetKey(targetType, targetId)) ?? [];
      let unread = 0;
      for (const c of list) {
        if (isCommentUnread(c, effectiveCommentUserId, commentReadMap)) {
          unread += 1;
        }
      }
      return { count: list.length, unread };
    },
    [commentsByTarget, effectiveCommentUserId, commentReadMap]
  );

  const markCommentTargetRead = useCallback(
    (targetType: CommentTargetType, targetId: string) => {
      const key = getCommentTargetKey(targetType, targetId);
      const nowIso = new Date().toISOString();
      setCommentReadMap((prev) => {
        const next = { ...prev, [key]: nowIso };
        saveCommentReadMap(next);
        return next;
      });
    },
    []
  );

  const buildCommentTarget = useCallback(
    (targetType: CommentTargetType, targetId: string): CommentSheetTarget | null => {
      if (targetType === "expense") {
        const exp = expenses.find((e) => e.id === targetId);
        if (!exp) return null;
        const cat = categories.find((c) => c.id === exp.categoryId);
        const led = ledgers.find((l) => l.id === exp.ledgerId);
        return {
          targetType: "expense",
          targetId: exp.id,
          title: exp.title || (locale === "zh-TW" ? cat?.nameZh : cat?.nameEn) || "Expense",
          subtitle: `${formatMoney(exp.amount, exp.currency, locale)} · ${exp.expenseDate}`,
          emoji: cat?.emoji ?? "💸",
          isShared: led?.isShared,
        };
      }
      if (targetType === "income") {
        const inc = incomes.find((i) => i.id === targetId);
        if (!inc) return null;
        const meta = getIncomeTypeMeta(inc.incomeType);
        return {
          targetType: "income",
          targetId: inc.id,
          title: inc.title,
          subtitle: `+${formatMoney(inc.netAmount, inc.currency, locale)} · ${inc.incomeDate}`,
          emoji: meta.emoji,
          isShared: inc.isShared,
        };
      }
      if (targetType === "loan") {
        const loan = loans.find((l) => l.id === targetId);
        if (!loan) return null;
        return {
          targetType: "loan",
          targetId: loan.id,
          title: loan.name,
          subtitle: `${formatMoney(loan.principal, loan.currency, locale)} · ${loan.annualRate}%`,
          emoji: "🏦",
          isShared: loan.isShared,
        };
      }
      if (targetType === "ledger") {
        const led = ledgers.find((l) => l.id === targetId);
        if (!led) return null;
        return {
          targetType: "ledger",
          targetId: led.id,
          title: locale === "zh-TW" ? led.nameZh : led.nameEn,
          subtitle: led.dateRange || led.defaultEntryCurrency,
          emoji: "📒",
          isShared: led.isShared,
        };
      }
      return null;
    },
    [expenses, categories, ledgers, incomes, loans, locale]
  );

  const openCommentsFor = useCallback(
    (target: CommentSheetTarget) => {
      setActiveCommentTarget(target);
      markCommentTargetRead(target.targetType, target.targetId);
    },
    [markCommentTargetRead]
  );

  // Keep open comment target marked read when new realtime comments arrive while viewing
  useEffect(() => {
    if (!activeCommentTarget) return;
    const list =
      commentsByTarget.get(
        getCommentTargetKey(activeCommentTarget.targetType, activeCommentTarget.targetId)
      ) ?? [];
    if (list.some((c) => isCommentUnread(c, effectiveCommentUserId, commentReadMap))) {
      markCommentTargetRead(activeCommentTarget.targetType, activeCommentTarget.targetId);
    }
  }, [activeCommentTarget, commentsByTarget, effectiveCommentUserId, commentReadMap, markCommentTargetRead]);

  const commentAlerts: CommentNotificationItem[] = useMemo(() => {
    const recentOthers = comments
      .filter((c) => c.authorId !== effectiveCommentUserId)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const items: CommentNotificationItem[] = [];
    for (const c of recentOthers) {
      const targetInfo = buildCommentTarget(c.targetType, c.targetId);
      if (!targetInfo) continue;
      items.push({
        comment: c,
        targetTitle: targetInfo.title,
        targetEmoji: targetInfo.emoji,
        isUnread: isCommentUnread(c, effectiveCommentUserId, commentReadMap),
      });
      if (items.length >= 25) break;
    }
    return items;
  }, [comments, effectiveCommentUserId, commentReadMap, buildCommentTarget]);

  const handleAddComment = useCallback(
    async (targetType: CommentTargetType, targetId: string, body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      const nowIso = new Date().toISOString();
      const tempId = `temp-comment-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const optimistic: ItemComment = {
        id: tempId,
        targetType,
        targetId,
        authorId: effectiveCommentUserId,
        authorName: displayName || (locale === "zh-TW" ? "我" : "Me"),
        authorAvatarUrl: avatarUrl,
        body: trimmed,
        reactions: {},
        editedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setComments((prev) => [...prev, optimistic]);
      markCommentTargetRead(targetType, targetId);

      if (!liveMode || !userId) return;

      if (isBrowserOffline() || targetId.startsWith("temp-")) {
        queueOfflineChange({
          type: "comment:create",
          tempId,
          payload: { targetType, targetId, body: trimmed },
        });
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      inFlightWritesRef.current += 1;
      try {
        const created = await createCommentRecord(supabase, {
          targetType,
          targetId,
          authorId: userId,
          body: trimmed,
        });
        suppressRealtimeUntilRef.current = Date.now() + 1200;
        if (created?.id) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === tempId
                ? {
                    ...c,
                    id: String(created.id),
                    createdAt: String(created.created_at ?? nowIso),
                    updatedAt: String(created.updated_at ?? nowIso),
                  }
                : c
            )
          );
          // Fire-and-forget lock-screen Web Push to other shared family members
          void fetch("/api/comments/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targetType, targetId, body: trimmed }),
          }).catch(() => {});
        }
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          queueOfflineChange({
            type: "comment:create",
            tempId,
            payload: { targetType, targetId, body: trimmed },
          });
          return;
        }
        setComments((prev) => prev.filter((c) => c.id !== tempId));
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    },
    [effectiveCommentUserId, userId, displayName, avatarUrl, locale, liveMode, markCommentTargetRead, queueOfflineChange]
  );

  const handleEditComment = useCallback(
    async (commentId: string, body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      const prevComment = comments.find((c) => c.id === commentId);
      const nowIso = new Date().toISOString();
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, body: trimmed, editedAt: nowIso, updatedAt: nowIso }
            : c
        )
      );

      if (!liveMode) return;

      if (isBrowserOffline() || commentId.startsWith("temp-")) {
        queueOfflineChange({ type: "comment:update", commentId, body: trimmed });
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      inFlightWritesRef.current += 1;
      try {
        await updateCommentRecord(supabase, commentId, trimmed);
        suppressRealtimeUntilRef.current = Date.now() + 1200;
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          queueOfflineChange({ type: "comment:update", commentId, body: trimmed });
          return;
        }
        if (prevComment) {
          setComments((prev) => prev.map((c) => (c.id === commentId ? prevComment : c)));
        }
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    },
    [comments, liveMode, queueOfflineChange]
  );

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      const prevComment = comments.find((c) => c.id === commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));

      if (!liveMode) return;

      if (isBrowserOffline() || commentId.startsWith("temp-")) {
        queueOfflineChange({ type: "comment:delete", commentId });
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      inFlightWritesRef.current += 1;
      try {
        await deleteCommentRecord(supabase, commentId);
        suppressRealtimeUntilRef.current = Date.now() + 1200;
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          queueOfflineChange({ type: "comment:delete", commentId });
          return;
        }
        if (prevComment) {
          setComments((prev) => [...prev, prevComment]);
        }
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    },
    [comments, liveMode, queueOfflineChange]
  );

  const handleToggleCommentReaction = useCallback(
    async (commentId: string, emoji: CommentReactionEmoji) => {
      const prevComment = comments.find((c) => c.id === commentId);
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, reactions: applyLocalReactionToggle(c.reactions, emoji, effectiveCommentUserId) }
            : c
        )
      );

      if (!liveMode || !userId) return;

      if (isBrowserOffline() || commentId.startsWith("temp-")) {
        queueOfflineChange({ type: "comment:react", commentId, emoji }, false);
        return;
      }

      const supabase = createClient();
      if (!supabase) return;

      inFlightWritesRef.current += 1;
      try {
        const updatedReactions = await toggleCommentReactionRecord(supabase, commentId, emoji);
        suppressRealtimeUntilRef.current = Date.now() + 1200;
        setComments((prev) =>
          prev.map((c) => (c.id === commentId ? { ...c, reactions: updatedReactions } : c))
        );
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          queueOfflineChange({ type: "comment:react", commentId, emoji }, false);
          return;
        }
        if (prevComment) {
          setComments((prev) => prev.map((c) => (c.id === commentId ? prevComment : c)));
        }
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    },
    [comments, effectiveCommentUserId, userId, liveMode, queueOfflineChange]
  );

  const unreadNotificationCount = useMemo(
    () =>
      activeRenewalAlerts.filter((item) => item.isUnread).length +
      activeCardAlerts.filter((item) => item.isUnread).length +
      commentAlerts.filter((item) => item.isUnread).length,
    [activeRenewalAlerts, activeCardAlerts, commentAlerts]
  );

  const handleMarkReminderRead = useCallback(
    (readKey: string) => {
      if (readReminderKeys.includes(readKey)) return;
      persistReadReminderKeys([...readReminderKeys, readKey]);
    },
    [readReminderKeys, persistReadReminderKeys]
  );

  const handleMarkAllRemindersRead = useCallback(() => {
    const merged = new Set(readReminderKeys);
    for (const item of activeRenewalAlerts) {
      merged.add(item.alert.readKey);
    }
    for (const item of activeCardAlerts) {
      merged.add(item.alert.readKey);
    }
    persistReadReminderKeys(Array.from(merged));
    if (commentAlerts.some((c) => c.isUnread)) {
      const nowIso = new Date().toISOString();
      setCommentReadMap((prev) => {
        const next = { ...prev };
        for (const item of commentAlerts) {
          next[getCommentTargetKey(item.comment.targetType, item.comment.targetId)] = nowIso;
        }
        saveCommentReadMap(next);
        return next;
      });
    }
  }, [readReminderKeys, activeRenewalAlerts, activeCardAlerts, commentAlerts, persistReadReminderKeys]);

  const handleKeepRenewSubscription = async (
    expense: Expense,
    nextBillingDate: string
  ) => {
    if (!expense.recurring) return;
    const nextRecurring = {
      ...expense.recurring,
      dismissedForDate: nextBillingDate,
    };
    setExpenses((prev) =>
      prev.map((e) =>
        e.id === expense.id ? { ...e, recurring: nextRecurring } : e
      )
    );
    setSaveToast(
      locale === "zh-TW" ? "已保留續訂，下期扣款前將再次提醒" : "Renewed — we'll remind you next cycle"
    );
    window.setTimeout(() => setSaveToast(null), 2600);

    if (liveMode) {
      if (isBrowserOffline() || expense.id.startsWith("temp-")) {
        queueOfflineChange(
          { type: "expense:recurring", expenseId: expense.id, recurring: nextRecurring },
          false
        );
        return;
      }
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await updateExpenseRecurring(supabase, expense.id, nextRecurring);
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          setIsOnline(false);
          queueOfflineChange({
            type: "expense:recurring",
            expenseId: expense.id,
            recurring: nextRecurring,
          });
        } else {
          await loadLiveWorkspace();
          showSyncError("更新提醒狀態失敗，請重試。", "Failed to update reminder. Please retry.");
        }
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handleCancelSubscription = async (
    expense: Expense,
    nextBillingDate: string
  ) => {
    if (!expense.recurring) return;
    const stopDate = subtractOneDayYmd(nextBillingDate);
    const nextRecurring = {
      ...expense.recurring,
      endDate: stopDate,
      dismissedForDate: nextBillingDate,
    };
    setExpenses((prev) =>
      prev.map((e) =>
        e.id === expense.id ? { ...e, recurring: nextRecurring } : e
      )
    );
    setSaveToast(
      locale === "zh-TW" ? `已停止訂閱（結束日 ${stopDate}）` : `Subscription stopped (ends ${stopDate})`
    );
    window.setTimeout(() => setSaveToast(null), 2600);

    if (liveMode) {
      if (isBrowserOffline() || expense.id.startsWith("temp-")) {
        queueOfflineChange(
          { type: "expense:recurring", expenseId: expense.id, recurring: nextRecurring },
          false
        );
        return;
      }
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await updateExpenseRecurring(supabase, expense.id, nextRecurring);
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          setIsOnline(false);
          queueOfflineChange({
            type: "expense:recurring",
            expenseId: expense.id,
            recurring: nextRecurring,
          });
        } else {
          await loadLiveWorkspace();
          showSyncError("停止訂閱失敗，請重試。", "Failed to stop subscription. Please retry.");
        }
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handleToggleLedgerSync = (ledger: Ledger) => {
    if (!family) {
      setActiveTab("settings");
      return;
    }
    const prevShared = ledger.isShared;
    const nextShared = !prevShared;
    setLedgers((prev) =>
      prev.map((l) => (l.id === ledger.id ? { ...l, isShared: nextShared } : l))
    );
    setIncomes((prev) =>
      prev.map((inc) =>
        inc.ledgerId === ledger.id ? { ...inc, isShared: nextShared } : inc
      )
    );

    if (liveMode) {
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2000;
        updateLedgerSharing(supabase, ledger.id, nextShared, family.id)
          .catch(() => {
            setLedgers((prev) =>
              prev.map((l) => (l.id === ledger.id ? { ...l, isShared: prevShared } : l))
            );
            setIncomes((prev) =>
              prev.map((inc) =>
                inc.ledgerId === ledger.id ? { ...inc, isShared: prevShared } : inc
              )
            );
            showSyncError("同步狀態更新失敗，已還原。", "Failed to update sync setting.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleSaveLedger = (input: LedgerFormValues, editingId?: string) => {
    const formattedRange =
      input.startDate && input.endDate
        ? `${input.startDate.replaceAll("-", "/")} – ${input.endDate.slice(5).replaceAll("-", "/")}`
        : input.startDate
          ? input.startDate.replaceAll("-", "/")
          : undefined;

    if (editingId) {
      const previous = ledgers.find((l) => l.id === editingId);
      setLedgers((prev) =>
        prev.map((l) =>
          l.id === editingId
            ? {
                ...l,
                nameZh: input.name,
                nameEn: input.name,
                icon: input.icon,
                isShared: input.isShared,
                defaultEntryCurrency: input.defaultEntryCurrency,
                accentColor: input.accentColor,
                startDate: input.startDate ?? null,
                endDate: input.endDate ?? null,
                dateRange: formattedRange,
              }
            : l
        )
      );

      if (liveMode) {
        const updatePayload = {
          name: input.name,
          icon: input.icon,
          isShared: input.isShared,
          defaultEntryCurrency: input.defaultEntryCurrency,
          color: input.accentColor,
          startDate: input.startDate,
          endDate: input.endDate,
        };
        if (isBrowserOffline() || editingId.startsWith("temp-")) {
          queueOfflineChange({
            type: "ledger:update",
            ledgerId: editingId,
            payload: updatePayload,
          });
          return;
        }
        const supabase = createClient();
        if (supabase) {
          inFlightWritesRef.current += 1;
          suppressRealtimeUntilRef.current = Date.now() + 2000;
          updateLedgerRecord(supabase, editingId, {
            familyId: family?.id ?? null,
            ...updatePayload,
          })
            .catch((err) => {
              if (isLikelyNetworkError(err)) {
                setIsOnline(false);
                queueOfflineChange({
                  type: "ledger:update",
                  ledgerId: editingId,
                  payload: updatePayload,
                });
                return;
              }
              if (previous) {
                setLedgers((prev) => prev.map((l) => (l.id === editingId ? previous : l)));
              }
              showSyncError("更新帳本失敗，已還原。", "Failed to update ledger.");
            })
            .finally(() => {
              inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
            });
        }
      }
      return;
    }

    const tempId = `temp-ledger-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticLedger: Ledger = {
      id: tempId,
      ownerId: userId,
      familyId: input.isShared ? (family?.id ?? null) : null,
      nameZh: input.name,
      nameEn: input.name,
      type: input.startDate || input.endDate ? "travel" : "daily",
      icon: input.icon,
      isShared: input.isShared,
      baseCurrency: "TWD",
      defaultEntryCurrency: input.defaultEntryCurrency,
      accentColor: input.accentColor,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      dateRange: formattedRange,
    };

    setLedgers((prev) => [...prev, optimisticLedger]);
    setActiveLedgerId(tempId);
    setSelectedMonth(getTodayLocalYmd().slice(0, 7));
    setActiveTab("expenses");

    if (liveMode && userId) {
      const createPayload = {
        name: input.name,
        icon: input.icon,
        isShared: input.isShared,
        baseCurrency: "TWD" as const,
        defaultEntryCurrency: input.defaultEntryCurrency,
        color: input.accentColor,
        startDate: input.startDate,
        endDate: input.endDate,
      };
      if (isBrowserOffline()) {
        queueOfflineChange({
          type: "ledger:create",
          tempId,
          payload: createPayload,
        });
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2500;
        createLedgerRecord(supabase, {
          ownerId: userId,
          familyId: family?.id ?? null,
          ...createPayload,
        })
          .then((created) => {
            setLedgers((prev) =>
              prev.map((l) => (l.id === tempId ? { ...l, id: created.id } : l))
            );
            setActiveLedgerId((prev) => (prev === tempId ? created.id : prev));
          })
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({
                type: "ledger:create",
                tempId,
                payload: createPayload,
              });
              return;
            }
            setLedgers((prev) => prev.filter((l) => l.id !== tempId));
            setActiveLedgerId((prev) => (prev === tempId ? CENTRAL_LEDGER_ID : prev));
            showSyncError("建立帳本失敗，請重試。", "Failed to create ledger.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleConfirmDeleteLedger = () => {
    if (!pendingDeleteLedger) return;
    const removedLedger = pendingDeleteLedger;
    const removedExpenses = expenses.filter((e) => e.ledgerId === removedLedger.id);
    const removedIncomes = incomes.filter((inc) => inc.ledgerId === removedLedger.id);
    const prevActiveId = activeLedgerId;
    const deletedAt = new Date().toISOString();
    const trashedLedger: Ledger = { ...removedLedger, deletedAt };

    setPendingDeleteLedger(null);
    setLedgers((prev) => prev.filter((l) => l.id !== removedLedger.id));
    setExpenses((prev) => prev.filter((e) => e.ledgerId !== removedLedger.id));
    setIncomes((prev) => prev.filter((inc) => inc.ledgerId !== removedLedger.id));
    setTrashedLedgers((prev) => [trashedLedger, ...prev.filter((l) => l.id !== removedLedger.id)]);
    setExcludedLedgerIds((prev) => prev.filter((id) => id !== removedLedger.id));
    if (activeLedgerId === removedLedger.id) {
      setActiveLedgerId(CENTRAL_LEDGER_ID);
    }
    setSaveToast(
      locale === "zh-TW" ? "已移至垃圾桶（保留 30 天）" : "Moved to Trash (kept for 30 days)"
    );
    window.setTimeout(() => setSaveToast(null), 2400);

    if (liveMode) {
      if (isBrowserOffline() || removedLedger.id.startsWith("temp-")) {
        queueOfflineChange(
          { type: "ledger:delete", ledgerId: removedLedger.id },
          !removedLedger.id.startsWith("temp-")
        );
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2500;
        softDeleteLedgerRecord(supabase, removedLedger.id)
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({ type: "ledger:delete", ledgerId: removedLedger.id });
              return;
            }
            setLedgers((prev) => [...prev, removedLedger]);
            setExpenses((prev) => [...removedExpenses, ...prev]);
            setIncomes((prev) => [...removedIncomes, ...prev]);
            setTrashedLedgers((prev) => prev.filter((l) => l.id !== removedLedger.id));
            setActiveLedgerId(prevActiveId);
            showSyncError("刪除帳本失敗，已還原。", "Failed to delete ledger. Restored.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleSaveExpense = (
    proposal: ProposedExpense,
    source: "manual" | "ai",
    editingId?: string
  ) => {
    const computedBase = convertToBase(proposal.amount, proposal.exchangeRate);

    if (editingId) {
      const previous = expenses.find((item) => item.id === editingId);
      setExpenses((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                ledgerId: proposal.ledgerId,
                categoryId: proposal.categoryId,
                amount: proposal.amount,
                currency: proposal.currency,
                exchangeRate: proposal.exchangeRate,
                baseAmount: computedBase,
                expenseDate: proposal.expenseDate,
                title: proposal.title,
                note: proposal.note,
                location: proposal.location,
                paymentMethod: proposal.paymentMethod || "cash",
                paidBy: proposal.paidBy,
                paidById: proposal.paidById,
                installment: proposal.installment ?? null,
                recurring: proposal.installment ? null : (proposal.recurring ?? null),
              }
            : item
        )
      );

      if (liveMode && userId) {
        const updatePayload = {
          ledgerId: proposal.ledgerId,
          categoryId: proposal.categoryId,
          paidBy: proposal.paidById ?? userId,
          amount: proposal.amount,
          currency: proposal.currency,
          exchangeRate: proposal.exchangeRate,
          expenseDate: proposal.expenseDate,
          title: proposal.title,
          note: proposal.note,
          location: proposal.location,
          paymentMethod: proposal.paymentMethod || "cash",
          installment: proposal.installment ?? null,
          hadInstallment: Boolean(previous?.installment),
          recurring: proposal.installment ? null : (proposal.recurring ?? null),
          hadRecurring: Boolean(previous?.recurring),
        };
        if (
          isBrowserOffline() ||
          editingId.startsWith("temp-") ||
          proposal.ledgerId.startsWith("temp-")
        ) {
          queueOfflineChange({
            type: "expense:update",
            expenseId: editingId,
            payload: updatePayload,
          });
          return;
        }
        const supabase = createClient();
        if (supabase) {
          inFlightWritesRef.current += 1;
          suppressRealtimeUntilRef.current = Date.now() + 2000;
          updateExpenseRecord(supabase, editingId, updatePayload)
            .catch((err) => {
              if (isLikelyNetworkError(err)) {
                setIsOnline(false);
                queueOfflineChange({
                  type: "expense:update",
                  expenseId: editingId,
                  payload: updatePayload,
                });
                return;
              }
              if (previous) {
                setExpenses((prev) =>
                  prev.map((item) => (item.id === editingId ? previous : item))
                );
              }
              showSyncError("更新消費失敗，已還原。", "Failed to update expense.");
            })
            .finally(() => {
              inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
            });
        }
      }
      return;
    }

    const tempId = `temp-exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticExpense: Expense = {
      id: tempId,
      ledgerId: proposal.ledgerId,
      categoryId: proposal.categoryId,
      amount: proposal.amount,
      currency: proposal.currency,
      exchangeRate: proposal.exchangeRate,
      baseAmount: computedBase,
      expenseDate: proposal.expenseDate,
      title: proposal.title,
      note: proposal.note,
      location: proposal.location,
      paymentMethod: proposal.paymentMethod || "cash",
      paidBy: proposal.paidBy,
      paidById: proposal.paidById,
      source,
      installment: proposal.installment ?? null,
      recurring: proposal.installment ? null : (proposal.recurring ?? null),
    };

    // Optimistic UI: appear immediately with 0ms wait
    setExpenses((prev) => [optimisticExpense, ...prev]);

    const offlineNow = isBrowserOffline() || proposal.ledgerId.startsWith("temp-");

    if (source === "manual") {
      if (liveMode && offlineNow) {
        setSaveToast(t.offline.savedOfflineToast);
      } else {
        const targetLedger = ledgerById.get(proposal.ledgerId);
        const targetName = targetLedger
          ? locale === "zh-TW"
            ? targetLedger.nameZh
            : targetLedger.nameEn
          : "";
        setSaveToast(
          targetName
            ? locale === "zh-TW"
              ? `已儲存到「${targetName}」`
              : `Saved to ${targetName}`
            : t.ai.saved
        );
      }
      window.setTimeout(() => setSaveToast(null), 2400);
    }

    if (liveMode && userId) {
      const createPayload = {
        ledgerId: proposal.ledgerId,
        categoryId: proposal.categoryId,
        paidBy: proposal.paidById ?? userId,
        amount: proposal.amount,
        currency: proposal.currency,
        exchangeRate: proposal.exchangeRate,
        expenseDate: proposal.expenseDate,
        title: proposal.title,
        note: proposal.note,
        location: proposal.location,
        paymentMethod: proposal.paymentMethod || "cash",
        source,
        installment: proposal.installment ?? null,
        recurring: proposal.installment ? null : (proposal.recurring ?? null),
      };
      if (offlineNow) {
        queueOfflineChange(
          { type: "expense:create", tempId, payload: createPayload },
          source !== "manual"
        );
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2500;
        createExpenseRecord(supabase, {
          createdBy: userId,
          ...createPayload,
        })
          .then((created) => {
            setExpenses((prev) =>
              prev.map((item) =>
                item.id === tempId ? { ...item, id: created.id } : item
              )
            );
          })
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({
                type: "expense:create",
                tempId,
                payload: createPayload,
              });
              return;
            }
            setExpenses((prev) => prev.filter((item) => item.id !== tempId));
            showSyncError("儲存消費失敗，請確認網路後重試。", "Failed to save expense. Rolled back.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleConfirmDeleteExpense = () => {
    if (!pendingDeleteExpense) return;
    const removed = pendingDeleteExpense;
    const deletedAt = new Date().toISOString();
    const trashedItem: Expense = { ...removed, deletedAt };

    setPendingDeleteExpense(null);
    setExpenses((prev) => prev.filter((e) => e.id !== removed.id));
    setTrashedExpenses((prev) => [trashedItem, ...prev.filter((e) => e.id !== removed.id)]);
    setSaveToast(
      locale === "zh-TW" ? "已移至垃圾桶（保留 30 天）" : "Moved to Trash (kept for 30 days)"
    );
    window.setTimeout(() => setSaveToast(null), 2400);

    if (liveMode) {
      if (isBrowserOffline() || removed.id.startsWith("temp-")) {
        queueOfflineChange(
          { type: "expense:delete", expenseId: removed.id },
          !removed.id.startsWith("temp-")
        );
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2000;
        softDeleteExpenseRecord(supabase, removed.id)
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({ type: "expense:delete", expenseId: removed.id });
              return;
            }
            setExpenses((prev) => [removed, ...prev]);
            setTrashedExpenses((prev) => prev.filter((e) => e.id !== removed.id));
            showSyncError("刪除消費失敗，已還原。", "Failed to delete expense. Restored.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleSaveLoan = (input: LoanFormInput, editingId?: string) => {
    if (editingId) {
      const previous = loans.find((item) => item.id === editingId);
      setLoans((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                ...input,
                familyId: input.isShared ? (family?.id ?? null) : null,
              }
            : item
        )
      );

      if (liveMode && userId) {
        const updatePayload = {
          ...input,
          hadRateChanges: Boolean(previous?.rateChanges && previous.rateChanges.length > 0),
        };
        if (isBrowserOffline() || editingId.startsWith("temp-")) {
          queueOfflineChange({
            type: "loan:update",
            loanId: editingId,
            payload: updatePayload,
          });
          return;
        }
        const supabase = createClient();
        if (supabase) {
          inFlightWritesRef.current += 1;
          suppressRealtimeUntilRef.current = Date.now() + 2000;
          updateLoanRecord(supabase, editingId, {
            ...updatePayload,
            familyId: family?.id ?? null,
            fallbackPaidBy: userId,
          })
            .catch((err) => {
              if (isLikelyNetworkError(err)) {
                setIsOnline(false);
                queueOfflineChange({
                  type: "loan:update",
                  loanId: editingId,
                  payload: updatePayload,
                });
                return;
              }
              if (previous) {
                setLoans((prev) =>
                  prev.map((item) => (item.id === editingId ? previous : item))
                );
              }
              showSyncError("更新貸款失敗，已還原。", "Failed to update loan.");
            })
            .finally(() => {
              inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
            });
        }
      }
      return;
    }

    const tempId = `temp-loan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticLoan: Loan = {
      id: tempId,
      ownerId: userId,
      familyId: input.isShared ? (family?.id ?? null) : null,
      ledgerId: null,
      ...input,
    };
    setLoans((prev) => [optimisticLoan, ...prev]);

    const offlineNow = isBrowserOffline();
    setSaveToast(
      liveMode && offlineNow
        ? t.offline.savedOfflineToast
        : locale === "zh-TW"
          ? `已新增貸款「${input.name}」`
          : `Added loan "${input.name}"`
    );
    window.setTimeout(() => setSaveToast(null), 2400);

    if (liveMode && userId) {
      if (offlineNow) {
        queueOfflineChange({ type: "loan:create", tempId, payload: input }, false);
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2500;
        createLoanRecord(supabase, {
          ...input,
          ownerId: userId,
          familyId: family?.id ?? null,
        })
          .then((created) => {
            setLoans((prev) =>
              prev.map((item) => (item.id === tempId ? { ...item, id: created.id } : item))
            );
          })
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({ type: "loan:create", tempId, payload: input });
              return;
            }
            setLoans((prev) => prev.filter((item) => item.id !== tempId));
            showSyncError(
              "儲存貸款失敗，請確認已執行 0011_standalone_loans.sql 並重試。",
              "Failed to save loan. Make sure 0011_standalone_loans.sql has been run."
            );
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleToggleLoanSync = (loan: Loan) => {
    if (!family) {
      setActiveTab("settings");
      return;
    }
    const prevShared = loan.isShared;
    const nextShared = !prevShared;
    setLoans((prev) =>
      prev.map((l) =>
        l.id === loan.id
          ? { ...l, isShared: nextShared, familyId: nextShared ? family.id : null }
          : l
      )
    );

    if (liveMode && !loan.id.startsWith("temp-")) {
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2000;
        updateLoanSharing(supabase, loan.id, nextShared, family.id)
          .catch(() => {
            setLoans((prev) =>
              prev.map((l) => (l.id === loan.id ? { ...l, isShared: prevShared } : l))
            );
            showSyncError("同步狀態更新失敗，已還原。", "Failed to update loan sync setting.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleConfirmDeleteLoan = () => {
    if (!pendingDeleteLoan) return;
    const removed = pendingDeleteLoan;
    const deletedAt = new Date().toISOString();
    const trashedItem: Loan = { ...removed, deletedAt };

    setPendingDeleteLoan(null);
    if (inspectingLoan?.id === removed.id) setInspectingLoan(null);
    setLoans((prev) => prev.filter((l) => l.id !== removed.id));
    setTrashedLoans((prev) => [trashedItem, ...prev.filter((l) => l.id !== removed.id)]);
    setSaveToast(
      locale === "zh-TW" ? "已移至垃圾桶（保留 30 天）" : "Moved to Trash (kept for 30 days)"
    );
    window.setTimeout(() => setSaveToast(null), 2400);

    if (liveMode) {
      if (isBrowserOffline() || removed.id.startsWith("temp-")) {
        queueOfflineChange(
          { type: "loan:delete", loanId: removed.id },
          !removed.id.startsWith("temp-")
        );
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2000;
        softDeleteLoanRecord(supabase, removed.id)
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({ type: "loan:delete", loanId: removed.id });
              return;
            }
            setLoans((prev) => [removed, ...prev]);
            setTrashedLoans((prev) => prev.filter((l) => l.id !== removed.id));
            showSyncError("刪除貸款失敗，已還原。", "Failed to delete loan. Restored.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleSaveIncome = (
    input: IncomeFormInput | ProposedIncome,
    source: "manual" | "ai",
    editingId?: string
  ) => {
    const targetLedgerId = input.ledgerId || (isCentral ? ledgers[0]?.id : activeLedger.id) || "";
    const targetLedger = ledgerById.get(targetLedgerId);
    const effectiveShared = targetLedger?.isShared ?? Boolean(input.isShared);
    const resolvedInput: IncomeFormInput = {
      ...input,
      ledgerId: targetLedgerId,
      isShared: effectiveShared,
    };

    const totals = computeIncomeTotals(
      resolvedInput.baseAmountRaw,
      resolvedInput.earnings,
      resolvedInput.deductions,
      resolvedInput.exchangeRate
    );

    if (editingId) {
      const previous = incomes.find((item) => item.id === editingId);
      setIncomes((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                ...resolvedInput,
                isShared: effectiveShared,
                familyId: effectiveShared ? (family?.id ?? null) : null,
                baseAmountRaw: totals.baseAmountRaw,
                grossAmount: totals.grossAmount,
                netAmount: totals.netAmount,
                baseNetAmount: totals.baseNetAmount,
              }
            : item
        )
      );

      if (liveMode && userId) {
        if (isBrowserOffline() || editingId.startsWith("temp-")) {
          queueOfflineChange({
            type: "income:update",
            incomeId: editingId,
            payload: resolvedInput,
          });
          return;
        }
        const supabase = createClient();
        if (supabase) {
          inFlightWritesRef.current += 1;
          suppressRealtimeUntilRef.current = Date.now() + 2000;
          updateIncomeRecord(supabase, editingId, {
            ...resolvedInput,
            familyId: family?.id ?? null,
            fallbackReceivedBy: userId,
          })
            .catch((err) => {
              if (isLikelyNetworkError(err)) {
                setIsOnline(false);
                queueOfflineChange({
                  type: "income:update",
                  incomeId: editingId,
                  payload: resolvedInput,
                });
                return;
              }
              if (previous) {
                setIncomes((prev) =>
                  prev.map((item) => (item.id === editingId ? previous : item))
                );
              }
              showSyncError("更新收入失敗，已還原。", "Failed to update income.");
            })
            .finally(() => {
              inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
            });
        }
      }
      return;
    }

    const tempId = `temp-inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticIncome: Income = {
      id: tempId,
      ledgerId: targetLedgerId,
      ownerId: userId,
      familyId: effectiveShared ? (family?.id ?? null) : null,
      isShared: effectiveShared,
      incomeType: resolvedInput.incomeType,
      title: resolvedInput.title,
      payer: resolvedInput.payer,
      depositAccount: resolvedInput.depositAccount,
      receivedBy: resolvedInput.receivedBy,
      receivedById: resolvedInput.receivedById,
      incomeDate: resolvedInput.incomeDate,
      currency: resolvedInput.currency,
      exchangeRate: resolvedInput.exchangeRate,
      baseAmountRaw: totals.baseAmountRaw,
      earnings: resolvedInput.earnings,
      deductions: resolvedInput.deductions,
      grossAmount: totals.grossAmount,
      netAmount: totals.netAmount,
      baseNetAmount: totals.baseNetAmount,
      recurring: resolvedInput.recurring ?? null,
      note: resolvedInput.note,
      source,
    };

    setIncomes((prev) => [optimisticIncome, ...prev]);

    const offlineNow = isBrowserOffline();
    if (source === "manual") {
      setSaveToast(
        liveMode && offlineNow
          ? t.offline.savedOfflineToast
          : locale === "zh-TW"
            ? `已儲存收入「${resolvedInput.title}」`
            : `Saved income "${resolvedInput.title}"`
      );
      window.setTimeout(() => setSaveToast(null), 2400);
    }

    if (liveMode && userId) {
      if (offlineNow) {
        queueOfflineChange(
          { type: "income:create", tempId, payload: { ...resolvedInput, source } },
          source !== "manual"
        );
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2500;
        createIncomeRecord(supabase, {
          ...resolvedInput,
          ownerId: userId,
          familyId: family?.id ?? null,
          source,
        })
          .then((created) => {
            setIncomes((prev) =>
              prev.map((item) => (item.id === tempId ? { ...item, id: String(created.id) } : item))
            );
          })
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({
                type: "income:create",
                tempId,
                payload: { ...resolvedInput, source },
              });
              return;
            }
            setIncomes((prev) => prev.filter((item) => item.id !== tempId));
            showSyncError(
              "儲存收入失敗，請確認已執行 0020_ledger_scoped_incomes.sql 並重試。",
              "Failed to save income. Make sure 0020_ledger_scoped_incomes.sql has been run."
            );
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleConfirmDeleteIncome = () => {
    if (!pendingDeleteIncome) return;
    const removed = pendingDeleteIncome;
    const deletedAt = new Date().toISOString();
    const trashedItem: Income = { ...removed, deletedAt };

    setPendingDeleteIncome(null);
    setIncomes((prev) => prev.filter((inc) => inc.id !== removed.id));
    setTrashedIncomes((prev) => [trashedItem, ...prev.filter((inc) => inc.id !== removed.id)]);
    setSaveToast(
      locale === "zh-TW" ? "已移至垃圾桶（保留 30 天）" : "Moved to Trash (kept for 30 days)"
    );
    window.setTimeout(() => setSaveToast(null), 2400);

    if (liveMode) {
      if (isBrowserOffline() || removed.id.startsWith("temp-")) {
        queueOfflineChange(
          { type: "income:delete", incomeId: removed.id },
          !removed.id.startsWith("temp-")
        );
        return;
      }
      const supabase = createClient();
      if (supabase) {
        inFlightWritesRef.current += 1;
        suppressRealtimeUntilRef.current = Date.now() + 2000;
        softDeleteIncomeRecord(supabase, removed.id)
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({ type: "income:delete", incomeId: removed.id });
              return;
            }
            setIncomes((prev) => [removed, ...prev]);
            setTrashedIncomes((prev) => prev.filter((inc) => inc.id !== removed.id));
            showSyncError("刪除收入失敗，已還原。", "Failed to delete income. Restored.");
          })
          .finally(() => {
            inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
          });
      }
    }
  };

  const handleSaveIncomeTemplate = (input: IncomeTemplateInput) => {
    const tempId = `temp-inctpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimistic: IncomeTemplate = {
      id: tempId,
      ownerId: userId,
      ...input,
    };
    setIncomeTemplates((prev) => [...prev, optimistic]);

    if (liveMode && userId) {
      if (isBrowserOffline()) {
        queueOfflineChange({ type: "income_template:create", tempId, payload: input }, false);
        return;
      }
      const supabase = createClient();
      if (supabase) {
        createIncomeTemplateRecord(supabase, userId, input)
          .then((created) => {
            setIncomeTemplates((prev) =>
              prev.map((tpl) => (tpl.id === tempId ? created : tpl))
            );
          })
          .catch((err) => {
            if (isLikelyNetworkError(err)) {
              setIsOnline(false);
              queueOfflineChange({ type: "income_template:create", tempId, payload: input }, false);
            }
          });
      }
    }
  };

  const handleDeleteIncomeTemplate = (templateId: string) => {
    setIncomeTemplates((prev) => prev.filter((tpl) => tpl.id !== templateId));
    if (liveMode) {
      if (isBrowserOffline() || templateId.startsWith("temp-")) {
        queueOfflineChange({ type: "income_template:delete", templateId }, false);
        return;
      }
      const supabase = createClient();
      if (supabase) {
        deleteIncomeTemplateRecord(supabase, templateId).catch((err) => {
          if (isLikelyNetworkError(err)) {
            setIsOnline(false);
            queueOfflineChange({ type: "income_template:delete", templateId }, false);
          }
        });
      }
    }
  };

  const handleRestoreIncome = async (income: Income) => {
    const restored: Income = { ...income, deletedAt: null };
    setTrashedIncomes((prev) => prev.filter((inc) => inc.id !== income.id));
    setIncomes((prev) => [restored, ...prev.filter((inc) => inc.id !== income.id)]);
    setSaveToast(locale === "zh-TW" ? "已還原收入紀錄" : "Income restored");
    window.setTimeout(() => setSaveToast(null), 2200);

    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await restoreIncomeRecord(supabase, income.id);
      } catch {
        await loadLiveWorkspace();
        showSyncError("還原失敗，請重試。", "Failed to restore income.");
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handlePermanentDeleteIncome = async (incomeId: string) => {
    setTrashedIncomes((prev) => prev.filter((inc) => inc.id !== incomeId));
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await deleteIncomeRecord(supabase, incomeId);
      } catch {
        await loadLiveWorkspace();
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handleRestoreExpense = async (expense: Expense) => {
    const restored: Expense = { ...expense, deletedAt: null };
    setTrashedExpenses((prev) => prev.filter((e) => e.id !== expense.id));
    setExpenses((prev) => [restored, ...prev.filter((e) => e.id !== expense.id)]);
    setSaveToast(locale === "zh-TW" ? "已還原消費紀錄" : "Expense restored");
    window.setTimeout(() => setSaveToast(null), 2200);

    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await restoreExpenseRecord(supabase, expense.id);
      } catch {
        await loadLiveWorkspace();
        showSyncError("還原失敗，請重試。", "Failed to restore item.");
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handleRestoreLedger = async (ledger: Ledger) => {
    const restored: Ledger = { ...ledger, deletedAt: null };
    setTrashedLedgers((prev) => prev.filter((l) => l.id !== ledger.id));
    setLedgers((prev) => [...prev.filter((l) => l.id !== ledger.id), restored]);
    setSaveToast(locale === "zh-TW" ? "已還原帳本" : "Ledger restored");
    window.setTimeout(() => setSaveToast(null), 2200);

    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await restoreLedgerRecord(supabase, ledger.id);
        await loadLiveWorkspace();
      } catch {
        await loadLiveWorkspace();
        showSyncError("還原失敗，請重試。", "Failed to restore ledger.");
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handleRestoreLoan = async (loan: Loan) => {
    const restored: Loan = { ...loan, deletedAt: null };
    setTrashedLoans((prev) => prev.filter((l) => l.id !== loan.id));
    setLoans((prev) => [restored, ...prev.filter((l) => l.id !== loan.id)]);
    setSaveToast(locale === "zh-TW" ? "已還原貸款" : "Loan restored");
    window.setTimeout(() => setSaveToast(null), 2200);

    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await restoreLoanRecord(supabase, loan.id);
      } catch {
        await loadLiveWorkspace();
        showSyncError("還原失敗，請重試。", "Failed to restore loan.");
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handlePermanentDeleteExpense = async (expenseId: string) => {
    setTrashedExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await deleteExpenseRecord(supabase, expenseId);
      } catch {
        await loadLiveWorkspace();
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handlePermanentDeleteLedger = async (ledgerId: string) => {
    setTrashedLedgers((prev) => prev.filter((l) => l.id !== ledgerId));
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await deleteLedgerRecord(supabase, ledgerId);
      } catch {
        await loadLiveWorkspace();
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handlePermanentDeleteLoan = async (loanId: string) => {
    setTrashedLoans((prev) => prev.filter((l) => l.id !== loanId));
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await deleteLoanRecord(supabase, loanId);
      } catch {
        await loadLiveWorkspace();
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handleEmptyTrash = async () => {
    const expIds = trashedExpenses.map((e) => e.id);
    const ledgerIds = trashedLedgers.map((l) => l.id);
    const loanIds = trashedLoans.map((l) => l.id);
    const incIds = trashedIncomes.map((inc) => inc.id);
    setTrashedExpenses([]);
    setTrashedLedgers([]);
    setTrashedLoans([]);
    setTrashedIncomes([]);

    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await Promise.all([
          ...expIds.map((id) => deleteExpenseRecord(supabase, id)),
          ...loanIds.map((id) => deleteLoanRecord(supabase, id)),
          ...ledgerIds.map((id) => deleteLedgerRecord(supabase, id)),
          ...incIds.map((id) => deleteIncomeRecord(supabase, id)),
        ]);
      } catch {
        await loadLiveWorkspace();
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    }
  };

  const handleCreateFamily = async (name: string) => {
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      await createFamilyGroup(supabase, name);
      await loadLiveWorkspace();
      return;
    }
    setFamily({
      id: `fam-${Date.now()}`,
      name,
      inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
      members: [{ id: "kevin", displayName: "Kevin", role: "owner" }],
    });
  };

  const handleJoinFamily = async (code: string) => {
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      await joinFamilyByCode(supabase, code);
      await loadLiveWorkspace();
      return;
    }
    setFamily({
      id: `fam-${code}`,
      name: "Joined Family",
      inviteCode: code.toUpperCase(),
      members: [
        { id: "kevin", displayName: "Kevin", role: "owner" },
        { id: "wife", displayName: "Wife", role: "member" },
      ],
    });
  };

  const handleRenameFamily = async (name: string) => {
    if (!family) return;
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      await renameFamilyGroup(supabase, family.id, name);
      await loadLiveWorkspace();
      return;
    }
    setFamily((prev) => (prev ? { ...prev, name } : prev));
  };

  const handleRegenerateInviteCode = async () => {
    if (!family) return;
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      const nextCode = await regenerateFamilyInviteCode(supabase, family.id);
      setFamily((prev) => (prev ? { ...prev, inviteCode: nextCode } : prev));
      return;
    }
    const nextCode = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "X");
    setFamily((prev) => (prev ? { ...prev, inviteCode: nextCode } : prev));
  };

  const handleRemoveFamilyMember = async (member: MemberProfile) => {
    if (!family) return;
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      await removeFamilyMember(supabase, family.id, member.id);
      await loadLiveWorkspace();
      return;
    }
    setFamily((prev) =>
      prev ? { ...prev, members: prev.members.filter((m) => m.id !== member.id) } : prev
    );
  };

  const handleLeaveFamily = async () => {
    if (!family || !userId) return;
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      await leaveFamilyGroup(supabase, family.id, userId);
      await loadLiveWorkspace();
      return;
    }
    setFamily(null);
  };

  const handleDeleteFamily = async () => {
    if (!family) return;
    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      await deleteFamilyGroup(supabase, family.id);
      await loadLiveWorkspace();
      return;
    }
    setFamily(null);
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setAvatarError(null);
    setUploadingAvatar(true);
    const prevAvatar = avatarUrl;
    try {
      const dataUrl = await compressAvatarFile(file, 256);
      setAvatarUrl(dataUrl);
      setFamily((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.map((m) =>
                m.id === userId ? { ...m, avatarUrl: dataUrl } : m
              ),
            }
          : prev
      );

      if (liveMode && userId) {
        const supabase = createClient();
        if (supabase) {
          await updateProfileAvatar(supabase, userId, dataUrl);
        }
      }
      setAvatarSavedToast(true);
      window.setTimeout(() => setAvatarSavedToast(false), 2000);
    } catch (err) {
      setAvatarUrl(prevAvatar);
      setAvatarError(
        err instanceof Error
          ? err.message
          : locale === "zh-TW"
            ? "頭像上傳失敗，請重試。"
            : "Failed to upload photo."
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    const prevAvatar = avatarUrl;
    setAvatarError(null);
    setAvatarUrl(null);
    setFamily((prev) =>
      prev
        ? {
            ...prev,
            members: prev.members.map((m) =>
              m.id === userId ? { ...m, avatarUrl: null } : m
            ),
          }
        : prev
    );

    if (liveMode && userId) {
      const supabase = createClient();
      if (supabase) {
        try {
          await updateProfileAvatar(supabase, userId, null);
        } catch {
          setAvatarUrl(prevAvatar);
          setAvatarError(locale === "zh-TW" ? "移除頭像失敗。" : "Failed to remove photo.");
        }
      }
    }
  };

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayNameDraft.trim();
    if (!trimmed || trimmed === displayName) return;
    setNameError(null);
    setSavingName(true);
    try {
      if (liveMode && userId) {
        const supabase = createClient();
        if (supabase) {
          await updateProfileDisplayName(supabase, userId, trimmed);
          await loadLiveWorkspace();
        }
      } else {
        setDisplayName(trimmed);
        setFamily((prev) =>
          prev
            ? {
                ...prev,
                members: prev.members.map((m) =>
                  m.id === userId ? { ...m, displayName: trimmed } : m
                ),
              }
            : prev
        );
      }
      setNameSavedToast(true);
      window.setTimeout(() => setNameSavedToast(false), 2000);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Failed to update display name");
    } finally {
      setSavingName(false);
    }
  };

  const handleReorderLedgers = (nextLedgers: Ledger[]) => {
    setLedgers(nextLedgers);
    const nextOrder = nextLedgers.map((l) => l.id);
    try {
      window.localStorage.setItem(LEDGER_ORDER_STORAGE_KEY, JSON.stringify(nextOrder));
    } catch {
      // ignore
    }
    if (liveMode && userId) {
      const supabase = createClient();
      const persistedIds = nextOrder.filter((id) => !id.startsWith("temp-"));
      if (supabase && persistedIds.length > 0) {
        updateProfileLedgerOrder(supabase, userId, persistedIds).catch(() => {
          // Graceful localStorage fallback if SQL migration 0022 hasn't been run yet
        });
      }
    }
  };

  const handleReorderLoans = (nextLoans: Loan[]) => {
    setLoans(nextLoans);
    const nextOrder = nextLoans.map((l) => l.id);
    try {
      window.localStorage.setItem(LOAN_ORDER_STORAGE_KEY, JSON.stringify(nextOrder));
    } catch {
      // ignore
    }
    if (liveMode && userId) {
      const supabase = createClient();
      const persistedIds = nextOrder.filter((id) => !id.startsWith("temp-"));
      if (supabase && persistedIds.length > 0) {
        updateProfileLoanOrder(supabase, userId, persistedIds).catch(() => {
          // Graceful localStorage fallback if SQL migration 0023 hasn't been run yet
        });
      }
    }
  };

  const persistPaymentMethods = (next: PaymentMethodItem[]) => {
    setPaymentMethods(next);
    try {
      window.localStorage.setItem(PAYMENT_METHODS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (liveMode && userId) {
      const supabase = createClient();
      if (supabase) {
        updateProfilePaymentMethods(supabase, userId, next).catch(() => {
          // Graceful localStorage fallback if SQL migration 0004 hasn't been run yet
        });
      }
    }
  };

  const handleAddPaymentMethod = (input: PaymentMethodFormInput) => {
    const item: PaymentMethodItem = {
      id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name,
      type: input.type,
      ...(input.type === "credit_card" && input.paymentDueDay
        ? {
            paymentDueDay: input.paymentDueDay,
            reminders: input.reminders ?? [],
          }
        : {}),
    };
    persistPaymentMethods([...paymentMethods, item]);
  };

  const handleUpdatePaymentMethod = (
    id: string,
    input: PaymentMethodFormInput
  ) => {
    persistPaymentMethods(
      paymentMethods.map((m) => {
        if (m.id !== id) return m;
        const dueDayChanged =
          (m.paymentDueDay ?? null) !== (input.paymentDueDay ?? null);
        if (input.type !== "credit_card" || !input.paymentDueDay) {
          return { id: m.id, name: input.name, type: input.type };
        }
        return {
          ...m,
          name: input.name,
          type: input.type,
          paymentDueDay: input.paymentDueDay,
          reminders: input.reminders ?? [],
          ...(dueDayChanged
            ? { dismissedForDate: null, notifiedReminderKeys: [] }
            : {}),
        };
      })
    );
  };

  const handleMarkCardPaid = (method: PaymentMethodItem, nextDueDate: string) => {
    persistPaymentMethods(
      paymentMethods.map((m) =>
        m.id === method.id ? { ...m, dismissedForDate: nextDueDate } : m
      )
    );
    setSaveToast(t.notifications.cardMarkedPaidToast);
    window.setTimeout(() => setSaveToast(null), 2600);
  };

  const handleRemovePaymentMethod = (id: string) => {
    persistPaymentMethods(paymentMethods.filter((m) => m.id !== id));
  };

  const persistPreviewCustomCategories = (nextCategories: Category[]) => {
    try {
      const customOnly = nextCategories.filter((c) => c.isSystem === false);
      window.localStorage.setItem(
        CUSTOM_CATEGORIES_STORAGE_KEY,
        JSON.stringify(customOnly)
      );
    } catch {
      // ignore storage failures
    }
  };

  const handleSaveCategory = async (
    input: CategoryFormInput,
    editingId?: string
  ) => {
    if (liveMode && userId) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        if (editingId) {
          const updated = await updateCategoryRecord(supabase, editingId, input);
          setCategories((prev) =>
            prev.map((c) => (c.id === editingId ? updated : c))
          );
        } else {
          const created = await createCategoryRecord(
            supabase,
            userId,
            family?.id ?? null,
            input
          );
          setCategories((prev) => [...prev, created]);
          if (addExpenseOpen) {
            setQuickCreatedCategoryId(created.id);
          }
        }
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
      return;
    }

    if (editingId) {
      const next = categories.map((c) =>
        c.id === editingId
          ? {
              ...c,
              nameZh: input.name,
              nameEn: input.name,
              emoji: input.emoji,
              color: input.color,
            }
          : c
      );
      setCategories(next);
      persistPreviewCustomCategories(next);
    } else {
      const created: Category = {
        id: `custom-${Date.now()}`,
        slug: `custom-${Date.now()}`,
        nameZh: input.name,
        nameEn: input.name,
        emoji: input.emoji,
        color: input.color,
        isSystem: false,
      };
      const next = [...categories, created];
      setCategories(next);
      persistPreviewCustomCategories(next);
      if (addExpenseOpen) {
        setQuickCreatedCategoryId(created.id);
      }
    }
  };

  const handleDeleteCategory = async (categoryId: string) => {
    const fallbackOtherId =
      categories.find((c) => c.slug === "other")?.id ??
      categories.find((c) => c.id !== categoryId)?.id ??
      "other";

    const nextCategories = categories.filter((c) => c.id !== categoryId);
    setCategories(nextCategories);
    setExpenses((prev) =>
      prev.map((e) =>
        e.categoryId === categoryId ? { ...e, categoryId: fallbackOtherId } : e
      )
    );

    if (liveMode) {
      const supabase = createClient();
      if (!supabase) return;
      inFlightWritesRef.current += 1;
      suppressRealtimeUntilRef.current = Date.now() + 2500;
      try {
        await deleteCategoryRecord(supabase, categoryId);
      } catch {
        await loadLiveWorkspace();
        showSyncError(
          "刪除分類失敗，請重試。",
          "Failed to delete category. Please try again."
        );
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    } else {
      persistPreviewCustomCategories(nextCategories);
    }
  };

  const handleLanguageChange = async (next: Locale) => {
    setLocale(next);
    if (liveMode && userId) {
      const supabase = createClient();
      if (supabase) {
        await updateProfileLocale(supabase, userId, next);
      }
    }
  };

  const checkForAppUpdate = useCallback(async (): Promise<boolean> => {
    const currentBuildId = process.env.NEXT_PUBLIC_APP_BUILD_ID;
    if (!currentBuildId) return false;
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { buildId?: string };
      if (data.buildId && data.buildId !== currentBuildId) {
        window.location.reload();
        return true;
      }
    } catch {
      // ignore offline errors
    }
    return false;
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkForAppUpdate();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [checkForAppUpdate]);

  const handleManualReload = useCallback(async () => {
    if (refreshing) return;
    if (isBrowserOffline()) {
      setIsOnline(false);
      setSaveToast(t.offline.reloadOfflineToast);
      window.setTimeout(() => setSaveToast(null), 2200);
      return;
    }
    setRefreshing(true);
    const startedAt = Date.now();
    try {
      const reloading = await checkForAppUpdate();
      if (reloading) return;
      if (liveMode) {
        await flushPendingOfflineChanges({ silent: true });
        await loadLiveWorkspace();
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed < 380) {
        await new Promise((r) => window.setTimeout(r, 380 - elapsed));
      }
      setSaveToast(locale === "zh-TW" ? "資料已更新" : "Data refreshed");
      window.setTimeout(() => setSaveToast(null), 1600);
    } catch {
      showSyncError("重新整理失敗，請確認網路連線。", "Failed to refresh data.");
    } finally {
      setRefreshing(false);
    }
  }, [
    refreshing,
    checkForAppUpdate,
    liveMode,
    flushPendingOfflineChanges,
    loadLiveWorkspace,
    locale,
    showSyncError,
    t.offline.reloadOfflineToast,
  ]);

  const handleSignOut = async () => {
    signingOutForIdleRef.current = true;
    clearLastActivity();
    clearDeviceSessionId();
    clearOfflineStorage();
    const supabase = createClient();
    if (supabase) {
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // proceed even if offline
      }
      router.push("/login");
      router.refresh();
    }
  };

  // Sync per-device auto-lock preference (off by default => stay signed in with no 10-min timeout)
  useEffect(() => {
    setAutoLockEnabledState(getAutoLockEnabled());
    const onAutoLockChanged = () => {
      setAutoLockEnabledState(getAutoLockEnabled());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === AUTO_LOCK_STORAGE_KEY) {
        setAutoLockEnabledState(getAutoLockEnabled());
      }
    };
    window.addEventListener(AUTO_LOCK_CHANGED_EVENT, onAutoLockChanged);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(AUTO_LOCK_CHANGED_EVENT, onAutoLockChanged);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Auto sign-out after 10 minutes of inactivity (only when user enables Auto-Lock on this device)
  useEffect(() => {
    if (!liveMode || loading || !autoLockEnabled) return;

    const triggerIdleSignOut = async () => {
      if (signingOutForIdleRef.current) return;
      signingOutForIdleRef.current = true;
      clearLastActivity();
      clearDeviceSessionId();
      const supabase = createClient();
      if (supabase) {
        try {
          await supabase.auth.signOut({ scope: "local" });
        } catch {
          // proceed to login redirect even if offline
        }
      }
      router.replace("/login?reason=timeout");
      router.refresh();
    };

    const existingLast = getLastActivity();
    if (existingLast !== null && Date.now() - existingLast >= INACTIVITY_TIMEOUT_MS) {
      void triggerIdleSignOut();
      return;
    }
    touchLastActivity(Date.now());

    let lastRecorded = Date.now();
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastRecorded >= 5000) {
        lastRecorded = now;
        touchLastActivity(now);
      }
    };

    const checkInactivity = () => {
      const last = getLastActivity() ?? lastRecorded;
      if (Date.now() - last >= INACTIVITY_TIMEOUT_MS) {
        void triggerIdleSignOut();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkInactivity();
      }
    };

    const activityEvents: (keyof WindowEventMap)[] = [
      "pointerdown",
      "keydown",
      "touchstart",
      "scroll",
      "wheel",
      "click",
    ];
    for (const ev of activityEvents) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", checkInactivity);
    window.addEventListener("pageshow", checkInactivity);

    const intervalId = window.setInterval(checkInactivity, 15_000);

    return () => {
      for (const ev of activityEvents) {
        window.removeEventListener(ev, recordActivity);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", checkInactivity);
      window.removeEventListener("pageshow", checkInactivity);
      window.clearInterval(intervalId);
    };
  }, [liveMode, loading, autoLockEnabled, router]);

  const ledgerName = (l: Ledger) => (locale === "zh-TW" ? l.nameZh : l.nameEn);

  const displayDeleteLoan = useLastNonNull(pendingDeleteLoan);
  const displayDeleteLedger = useLastNonNull(pendingDeleteLedger);
  const displayDeleteExpense = useLastNonNull(pendingDeleteExpense);
  const displayDeleteIncome = useLastNonNull(pendingDeleteIncome);

  const isAppReady = !loading && Boolean(activeLedger);

  return (
    <>
      <StartupSplash ready={isAppReady} />
      {isAppReady && activeLedger && (
        <div className="mx-auto flex min-h-dvh w-full max-w-[460px] flex-col bg-[var(--fl-bg)] sm:border-x sm:border-[var(--fl-border)]">
      {/* Top Bar with 1-Tap Ledger Switcher (Feed tab only) */}
      {activeTab === "expenses" && (
        <header className="sticky top-0 z-30 border-b border-[var(--fl-border)] bg-[var(--fl-surface)]/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSwitcherOpen((o) => !o)}
            className="flex items-center gap-2 rounded-[var(--fl-radius-full)] bg-[var(--fl-surface-subtle)] py-1.5 pr-3 pl-2.5 text-left transition active:scale-[0.98]"
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-full text-white"
              style={
                isCentral
                  ? { background: "linear-gradient(135deg, #0f172a, #2563eb)" }
                  : { backgroundColor: activeLedger.accentColor }
              }
            >
              {isCentral ? (
                <Layers className="h-3.5 w-3.5" />
              ) : (
                <LedgerIcon name={activeLedger.icon} className="h-3.5 w-3.5" />
              )}
            </span>
            <span className="max-w-[200px] truncate text-sm font-semibold">
              {ledgerName(activeLedger)}
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-[var(--fl-text-muted)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.35,0.64,1)]",
                switcherOpen ? "rotate-180 text-[var(--fl-accent)]" : ""
              )}
            />
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {!isCentral && (() => {
              const ledStats = getCommentStats("ledger", activeLedger.id);
              return (
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    const target = buildCommentTarget("ledger", activeLedger.id);
                    if (target) openCommentsFor(target);
                  }}
                  aria-label={t.comments.title}
                  className={cn(
                    "relative flex h-9 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-semibold transition active:scale-90",
                    ledStats.unread > 0
                      ? "bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                      : "bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)] hover:text-[var(--fl-text)]"
                  )}
                >
                  <MessageCircle className="h-4 w-4" />
                  {ledStats.count > 0 && (
                    <span className="tabular-nums">{ledStats.count}</span>
                  )}
                  {ledStats.unread > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--fl-accent)] ring-2 ring-[var(--fl-surface)]" />
                  )}
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => {
                setBellAnimKey((k) => k + 1);
                setSwitcherOpen(false);
                setNotificationsOpen(true);
              }}
              aria-label={t.notifications.bellLabel}
              className={cn(
                "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-90",
                unreadNotificationCount > 0
                  ? "bg-[var(--fl-warning-soft)] text-[var(--fl-warning)]"
                  : "bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)] hover:text-[var(--fl-text)]"
              )}
            >
              <Bell
                key={bellAnimKey}
                className={cn("h-4.5 w-4.5", bellAnimKey > 0 && "fl-bell-ring")}
              />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[var(--fl-danger)] px-1 text-[10px] leading-none font-bold text-white ring-2 ring-[var(--fl-surface)]">
                  {unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Ledger Switcher Dropdown */}
        {switcherOpen && (
          <div className="fl-pop-dropdown mt-3 space-y-1.5 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-2 shadow-[var(--fl-shadow-float)]">
            <div className="flex items-center justify-between px-2 py-1">
              <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.ledger.switchTitle}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  setEditingLedger(null);
                  setNewLedgerOpen(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fl-accent)]"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.ledger.newLedger}
              </button>
            </div>

            {/* Pinned Centralized All Ledgers Option */}
            <button
              type="button"
              onClick={() => {
                setActiveLedgerId(CENTRAL_LEDGER_ID);
                setSelectedMonth(getTodayLocalYmd().slice(0, 7));
                setSwitcherOpen(false);
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-[var(--fl-radius-sm)] px-2.5 py-2 text-left text-sm transition",
                isCentral
                  ? "bg-[var(--fl-accent-soft)] font-semibold text-[var(--fl-accent)]"
                  : "hover:bg-[var(--fl-surface-subtle)]"
              )}
            >
              <span className="flex items-center gap-2">
                <Layers className="h-4 w-4" />
                <span>{t.ledger.centralName}</span>
              </span>
              <span className="text-xs text-[var(--fl-text-muted)]">
                {includedLedgerIds.length}/{ledgers.length}
              </span>
            </button>

            <div className="my-1 border-t border-[var(--fl-border)]" />

            {ledgers.map((l) => {
              const selected = !isCentral && l.id === activeLedger.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setActiveLedgerId(l.id);
                    setSelectedMonth(getTodayLocalYmd().slice(0, 7));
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
                    <LedgerIcon name={l.icon} className="h-4 w-4" />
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
      )}

      {/* Main Content Area with Stiffer Rubber-Band Boundary Stretch on All Pages */}
      <RubberBandScroll
        enabled
        onRefresh={activeTab === "settings" ? undefined : handleManualReload}
        refreshing={activeTab === "settings" ? false : refreshing}
        className="flex-1 space-y-4 px-4 pt-4 pb-36"
      >
        {liveMode && (!isOnline || syncingOffline || pendingOfflineCount > 0) && (
          <div className="flex justify-center">
            {syncingOffline ? (
              <div className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)]/35 bg-[var(--fl-accent-soft)] px-3.5 py-1 text-xs font-semibold text-[var(--fl-accent)] shadow-xs">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>{t.offline.bannerSyncing}</span>
              </div>
            ) : !isOnline ? (
              <div className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] border border-[var(--fl-warning)]/40 bg-[var(--fl-warning-soft)] px-3.5 py-1 text-xs font-semibold text-[var(--fl-warning)] shadow-xs">
                <WifiOff className="h-3.5 w-3.5" />
                <span>
                  {t.offline.bannerOffline}
                  {pendingOfflineCount > 0
                    ? locale === "zh-TW"
                      ? `・${pendingOfflineCount} ${t.offline.bannerPending}`
                      : ` · ${pendingOfflineCount} ${t.offline.bannerPending}`
                    : ""}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void flushPendingOfflineChanges().then((synced) => {
                    if (synced) void loadLiveWorkspace().catch(() => {});
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] border border-[var(--fl-accent)]/35 bg-[var(--fl-accent-soft)] px-3.5 py-1 text-xs font-semibold text-[var(--fl-accent)] shadow-xs transition active:scale-95"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>
                  {locale === "zh-TW"
                    ? `${pendingOfflineCount} ${t.offline.bannerPending}・${t.offline.bannerTapSync}`
                    : `${pendingOfflineCount} ${t.offline.bannerPending} · ${t.offline.bannerTapSync}`}
                </span>
              </button>
            )}
          </div>
        )}
        {saveToast && (
          <div className="rounded-[var(--fl-radius-full)] bg-[var(--fl-success)] px-4 py-1.5 text-center text-xs font-semibold text-white shadow">
            ✓ {saveToast}
          </div>
        )}
        {syncError && (
          <div className="flex items-center justify-between gap-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-danger)]/40 bg-[var(--fl-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--fl-danger)]">
            <span>{syncError}</span>
            <button type="button" onClick={() => setSyncError(null)} className="font-bold">
              ✕
            </button>
          </div>
        )}
        {activeTab === "expenses" && (
          <>
            {/* Summary Card */}
            <Card className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                    {isIncomeOnlyLedger
                      ? selectedMonth === "all"
                        ? t.income.incomeNet
                        : `${selectedMonth} ${t.income.incomeNet}`
                      : hasIncomeInScope
                        ? selectedMonth === "all"
                          ? t.income.netBalance
                          : `${selectedMonth} ${t.income.netBalance}`
                        : selectedMonth === "all"
                          ? t.ledger.totalSpending
                          : `${selectedMonth} ${t.ledger.totalSpending}`}
                  </p>
                  <p
                    className={cn(
                      "mt-1 text-3xl font-bold tracking-tight tabular-nums",
                      isIncomeOnlyLedger || (hasIncomeInScope && netCashflowBase > 0)
                        ? "text-[var(--fl-success)]"
                        : ""
                    )}
                  >
                    {isIncomeOnlyLedger
                      ? `+${formatMoney(totalIncomeBaseNet, activeLedger.baseCurrency, locale)}`
                      : hasIncomeInScope
                        ? `${netCashflowBase > 0 ? "+" : ""}${formatMoney(
                            netCashflowBase,
                            activeLedger.baseCurrency,
                            locale
                          )}`
                        : formatMoney(
                            totalBaseAmount > 0 ? -totalBaseAmount : 0,
                            activeLedger.baseCurrency,
                            locale
                          )}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  {!isCentral && activeLedger.dateRange && (
                    <Badge variant="accent">{activeLedger.dateRange}</Badge>
                  )}
                  <MonthWheelPicker
                    value={selectedMonth}
                    onChange={setSelectedMonth}
                    minYear={earliestExpenseYear}
                  />
                </div>
              </div>

              {/* Gross & Deductions Breakdown Pills (Income-Only Ledger like Salary) */}
              {isIncomeOnlyLedger && totalIncomeBaseGross > 0 && (
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/70 px-3 py-2">
                    <span className="block text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {locale === "zh-TW" ? "應發總額" : "Gross Pay"}
                    </span>
                    <span className="mt-0.5 block text-sm font-bold text-[var(--fl-text)] tabular-nums">
                      {formatMoney(totalIncomeBaseGross, activeLedger.baseCurrency, locale)}
                    </span>
                  </div>
                  <div className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/70 px-3 py-2">
                    <span className="block text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {t.income.totalDeductions}
                    </span>
                    <span className="mt-0.5 block text-sm font-bold text-[var(--fl-danger)] tabular-nums">
                      -{formatMoney(totalIncomeBaseDeductions, activeLedger.baseCurrency, locale)}
                    </span>
                  </div>
                </div>
              )}

              {/* Income & Spending Cashflow Summary Pills (Any Mixed Ledger or All Ledgers with Income) */}
              {!isIncomeOnlyLedger && hasIncomeInScope && (
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFeedFilter((prev) => (prev === "income" ? "all" : "income"))
                    }
                    className={cn(
                      "rounded-[var(--fl-radius-sm)] border px-3 py-2 text-left transition active:scale-[0.98]",
                      feedFilter === "income"
                        ? "border-[var(--fl-success)] bg-[var(--fl-success-soft)]"
                        : "border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/70"
                    )}
                  >
                    <span className="block text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {t.income.incomeNet}
                    </span>
                    <span className="mt-0.5 block text-sm font-bold text-[var(--fl-success)] tabular-nums">
                      +{formatMoney(totalIncomeBaseNet, activeLedger.baseCurrency, locale)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFeedFilter((prev) => (prev === "expense" ? "all" : "expense"))
                    }
                    className={cn(
                      "rounded-[var(--fl-radius-sm)] border px-3 py-2 text-left transition active:scale-[0.98]",
                      feedFilter === "expense"
                        ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)]"
                        : "border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/70"
                    )}
                  >
                    <span className="block text-[10px] font-medium text-[var(--fl-text-muted)]">
                      {t.income.spendingLabel}
                    </span>
                    <span className="mt-0.5 block text-sm font-bold text-[var(--fl-text)] tabular-nums">
                      {formatMoney(
                        totalBaseAmount > 0 ? -totalBaseAmount : 0,
                        activeLedger.baseCurrency,
                        locale
                      )}
                    </span>
                  </button>
                </div>
              )}

              {/* 1-Tap Ledger + Loans Include/Exclude Chips in Central Ledger */}
              {isCentral && (ledgers.length > 0 || loans.length > 0) && (
                <div className="mt-4 border-t border-[var(--fl-border)] pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    {ledgers.map((l) => {
                      const included = !excludedLedgerIds.includes(l.id);
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => handleToggleLedgerInCentral(l.id)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] border px-2.5 py-1 text-xs font-medium transition active:scale-95",
                            included
                              ? "border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] text-[var(--fl-text)]"
                              : "border-transparent bg-transparent text-[var(--fl-text-subtle)] line-through opacity-55"
                          )}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: l.accentColor }}
                          />
                          <span>{ledgerName(l)}</span>
                          {included && <Check className="h-3 w-3 text-[var(--fl-success)]" />}
                        </button>
                      );
                    })}
                    {loans.length > 0 && (
                      <button
                        type="button"
                        onClick={handleToggleLoansInCentral}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] border px-2.5 py-1 text-xs font-medium transition active:scale-95",
                          includeLoansInCentral
                            ? "border-indigo-500/35 bg-indigo-500/10 text-[var(--fl-text)]"
                            : "border-transparent bg-transparent text-[var(--fl-text-subtle)] line-through opacity-55"
                        )}
                      >
                        <span className="h-2 w-2 rounded-full bg-indigo-500" />
                        <span>🏦 {t.loan.loansChipLabel}</span>
                        {includeLoansInCentral && (
                          <Check className="h-3 w-3 text-[var(--fl-success)]" />
                        )}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--fl-text-subtle)]">
                    {t.ledger.centralTapHint}
                  </p>
                </div>
              )}
            </Card>

            {/* 3-Way Feed Filter (All | Expenses | Income) */}
            {!isIncomeOnlyLedger && hasIncomeInScope && (
              <div className="grid grid-cols-3 gap-1 rounded-[var(--fl-radius-md)] bg-[var(--fl-surface-subtle)] p-1 text-xs font-semibold">
                {(
                  [
                    { id: "all", label: t.income.filterAll },
                    { id: "expense", label: t.income.filterExpenses },
                    { id: "income", label: t.income.filterIncome },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFeedFilter(tab.id)}
                    className={cn(
                      "rounded-[var(--fl-radius-sm)] py-1.5 transition",
                      feedFilter === tab.id
                        ? "bg-[var(--fl-surface)] text-[var(--fl-text)] shadow-xs"
                        : "text-[var(--fl-text-muted)]"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Unified Expense & Income Feed Grouped by Date */}
            {groupedFeedByDate.length === 0 ? (
              <Card className="p-8 text-center text-sm text-[var(--fl-text-muted)]">
                {isIncomeOnlyLedger
                  ? t.income.statsEmptyIncome
                  : isCentral && includedLedgerIds.length === 0
                    ? t.ledger.noIncludedLedgers
                    : t.expense.empty}
              </Card>
            ) : (
              groupedFeedByDate.map(([date, entries]) => {
                const dayNet = entries.reduce(
                  (sum, e) =>
                    sum +
                    (e.kind === "income"
                      ? e.row.effectiveBaseNet
                      : -e.row.effectiveBaseAmount),
                  0
                );
                const hasIncomeOnDay = entries.some((e) => e.kind === "income");
                return (
                  <section key={date} className="space-y-2">
                    <div className="flex items-center justify-between px-1 text-xs font-medium text-[var(--fl-text-muted)]">
                      <span>{date}</span>
                      <span
                        className={cn(
                          "tabular-nums",
                          hasIncomeOnDay && dayNet > 0 ? "font-semibold text-[var(--fl-success)]" : ""
                        )}
                      >
                        {hasIncomeOnDay
                          ? `${dayNet > 0 ? "+" : ""}${formatMoney(dayNet, activeLedger.baseCurrency, locale)}`
                          : formatMoney(Math.abs(dayNet), activeLedger.baseCurrency, locale)}
                      </span>
                    </div>
                    <Card className="divide-y divide-[var(--fl-border)] overflow-hidden">
                      {entries.map((entry) => {
                        if (entry.kind === "income") {
                          const incRow = entry.row;
                          return (
                            <SwipeableIncomeRow
                              key={incRow.key}
                              income={incRow.income}
                              occurrence={incRow.occurrence}
                              recurringSummary={incRow.recurringSummary}
                              sourceLedger={
                                isCentral
                                  ? ledgerById.get(incRow.income.ledgerId)
                                  : undefined
                              }
                              recipientAvatarUrl={getAvatarForPayer(
                                incRow.income.receivedById,
                                incRow.income.receivedBy
                              )}
                              baseCurrency={activeLedger.baseCurrency}
                              locale={locale}
                              editLabel={t.loan.editRateBtn}
                              deleteLabel={t.expense.delete}
                              commentLabel={t.comments.commentAction}
                              isOpen={openSwipeId === incRow.key}
                              onOpenChange={(open) =>
                                setOpenSwipeId(
                                  open
                                    ? incRow.key
                                    : openSwipeId === incRow.key
                                      ? null
                                      : openSwipeId
                                )
                              }
                              onEdit={(inc) => {
                                setEditingExpense(null);
                                setEditingIncome(inc);
                                setAddModalInitialMode("income");
                                setAddExpenseOpen(true);
                              }}
                              onRequestDelete={(inc) => setPendingDeleteIncome(inc)}
                              commentCount={getCommentStats("income", incRow.income.id).count}
                              unreadCommentCount={getCommentStats("income", incRow.income.id).unread}
                              onOpenComments={(inc) => {
                                const target = buildCommentTarget("income", inc.id);
                                if (target) openCommentsFor(target);
                              }}
                            />
                          );
                        }

                        const row = entry.row;
                        const item = row.expense;
                        const cat =
                          categories.find((c) => c.id === item.categoryId) ??
                          categories.find((c) => c.slug === "other") ??
                          categories[categories.length - 1] ??
                          DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];
                        return (
                          <SwipeableExpenseRow
                            key={row.key}
                            item={item}
                            installmentOccurrence={row.installmentOccurrence}
                            recurringOccurrence={row.recurringOccurrence}
                            recurringSummary={row.recurringSummary}
                            loanOccurrence={row.loanOccurrence}
                            loanSummary={row.loanSummary}
                            category={cat}
                            sourceLedger={
                              isCentral
                                ? row.loan
                                  ? {
                                      id: "__loans__",
                                      nameZh: "貸款",
                                      nameEn: "Loans",
                                      type: "daily",
                                      icon: "book",
                                      isShared: row.loan.isShared,
                                      baseCurrency: activeLedger.baseCurrency,
                                      defaultEntryCurrency: row.loan.currency,
                                      accentColor: "#4f46e5",
                                    }
                                  : ledgerById.get(item.ledgerId)
                                : undefined
                            }
                            payerAvatarUrl={getAvatarForPayer(item.paidById, item.paidBy)}
                            paymentMethods={paymentMethods}
                            baseCurrency={activeLedger.baseCurrency}
                            locale={locale}
                            editLabel={t.loan.editRateBtn}
                            deleteLabel={t.expense.delete}
                            commentLabel={t.comments.commentAction}
                            isOpen={openSwipeId === row.key}
                            onOpenChange={(open) =>
                              setOpenSwipeId(
                                open ? row.key : openSwipeId === row.key ? null : openSwipeId
                              )
                            }
                            onInspect={(expense) => {
                              if (row.loan) {
                                setInspectingLoan(row.loan);
                              } else {
                                setEditingIncome(null);
                                setEditingExpense(expense);
                                setAddModalInitialMode("expense");
                                setAddExpenseOpen(true);
                              }
                            }}
                            onEdit={(expense) => {
                              if (row.loan) {
                                setEditingLoan(row.loan);
                                setLoanModalOpen(true);
                              } else {
                                setEditingIncome(null);
                                setEditingExpense(expense);
                                setAddModalInitialMode("expense");
                                setAddExpenseOpen(true);
                              }
                            }}
                            onRequestDelete={(expense) => {
                              if (row.loan) {
                                setPendingDeleteLoan(row.loan);
                              } else {
                                setPendingDeleteExpense(expense);
                              }
                            }}
                            commentCount={
                              row.loan
                                ? getCommentStats("loan", row.loan.id).count
                                : getCommentStats("expense", item.id).count
                            }
                            unreadCommentCount={
                              row.loan
                                ? getCommentStats("loan", row.loan.id).unread
                                : getCommentStats("expense", item.id).unread
                            }
                            onOpenComments={(expense) => {
                              const target = row.loan
                                ? buildCommentTarget("loan", row.loan.id)
                                : buildCommentTarget("expense", expense.id);
                              if (target) openCommentsFor(target);
                            }}
                          />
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
            <div className="flex items-center justify-between px-1">
              <h1 className="text-lg font-bold">{t.nav.ledgers}</h1>
              <button
                type="button"
                onClick={() => {
                  setEditingLedger(null);
                  setNewLedgerOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] bg-[var(--fl-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.ledger.newLedger}
              </button>
            </div>

            {/* Centralized Overview Card in Ledgers Tab */}
            <Card className="border-[var(--fl-accent)]/30 p-4">
              <button
                type="button"
                onClick={() => {
                  setActiveLedgerId(CENTRAL_LEDGER_ID);
                  setSelectedMonth(getTodayLocalYmd().slice(0, 7));
                  setActiveTab("expenses");
                }}
                className="flex w-full items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-11 w-11 items-center justify-center rounded-2xl text-white"
                    style={{ background: "linear-gradient(135deg, #0f172a, #2563eb)" }}
                  >
                    <Layers className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{t.ledger.centralName}</p>
                    <p className="text-xs text-[var(--fl-text-muted)]">
                      {t.ledger.centralIncluded} {includedLedgerIds.length} / {ledgers.length}
                    </p>
                  </div>
                </div>
                <Badge variant="accent">{t.ledger.centralBadge}</Badge>
              </button>
            </Card>

            <ReorderableLedgerList
              ledgers={ledgers}
              locale={locale}
              liveMode={liveMode}
              userId={userId}
              openSwipeId={openLedgerSwipeId}
              onOpenSwipeChange={setOpenLedgerSwipeId}
              getDisplayName={ledgerName}
              sharedLabel={t.ledger.shared}
              privateLabel={t.ledger.private}
              syncToggleLabel={t.ledger.syncToggle}
              editLabel={t.loan.editRateBtn}
              deleteLabel={t.expense.delete}
              commentLabel={t.comments.commentAction}
              getCommentStats={(ledgerId) => getCommentStats("ledger", ledgerId)}
              onSelect={(l) => {
                setActiveLedgerId(l.id);
                setSelectedMonth(getTodayLocalYmd().slice(0, 7));
                setActiveTab("expenses");
              }}
              onEdit={(l) => {
                setEditingLedger(l);
                setNewLedgerOpen(true);
              }}
              onToggleSync={(l) => handleToggleLedgerSync(l)}
              onRequestDelete={(l) => setPendingDeleteLedger(l)}
              onOpenComments={(l) => {
                const target = buildCommentTarget("ledger", l.id);
                if (target) openCommentsFor(target);
              }}
              onReorder={handleReorderLedgers}
            />
          </section>
        )}

        {activeTab === "loans" && (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h1 className="text-lg font-bold">{t.loan.sectionTitle}</h1>
              <button
                type="button"
                onClick={() => {
                  setEditingLoan(null);
                  setLoanModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] bg-[var(--fl-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--fl-accent-fg)] shadow-sm active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.loan.addLoan}
              </button>
            </div>

            {loans.length > 0 && (
              <Card className="p-4">
                <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                  {t.loan.totalRemainingDebt}
                </p>
                <p className="mt-1 text-2xl font-bold tracking-tight">
                  {formatMoney(loansOverviewTotals.totalRemaining, "TWD", locale)}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--fl-border)] pt-3 text-xs">
                  <div>
                    <p className="text-[11px] text-[var(--fl-text-subtle)]">
                      {t.loan.totalMonthlyBurden}
                    </p>
                    <p className="mt-0.5 font-semibold text-[var(--fl-accent)]">
                      {formatMoney(loansOverviewTotals.totalMonthly, "TWD", locale)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[var(--fl-text-subtle)]">
                      {t.loan.totalInterest}
                    </p>
                    <p className="mt-0.5 font-semibold text-[var(--fl-warning)]">
                      {formatMoney(loansOverviewTotals.totalInterest, "TWD", locale)}
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {loans.length === 0 ? (
              <Card className="p-8 text-center text-sm leading-relaxed text-[var(--fl-text-muted)]">
                {t.loan.empty}
              </Card>
            ) : (
              <ReorderableLoanList
                loans={loans}
                baseCurrency="TWD"
                locale={locale}
                liveMode={liveMode}
                userId={userId}
                openSwipeId={openLoanSwipeId}
                onOpenSwipeChange={setOpenLoanSwipeId}
                sharedLabel={t.ledger.shared}
                privateLabel={t.ledger.private}
                syncToggleLabel={t.ledger.syncToggle}
                deleteLabel={t.expense.delete}
                editLabel={t.loan.editRateBtn}
                commentLabel={t.comments.commentAction}
                getCommentStats={(loanId) => getCommentStats("loan", loanId)}
                onInspect={(target) => setInspectingLoan(target)}
                onEdit={(target) => {
                  setEditingLoan(target);
                  setLoanModalOpen(true);
                }}
                onToggleSync={handleToggleLoanSync}
                onRequestDelete={(target) => setPendingDeleteLoan(target)}
                onOpenComments={(targetLoan) => {
                  const target = buildCommentTarget("loan", targetLoan.id);
                  if (target) openCommentsFor(target);
                }}
                onReorder={handleReorderLoans}
              />
            )}
          </section>
        )}

        {activeTab === "stats" && (
          <section className="space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <h1 className="text-lg font-bold">{t.stats.title}</h1>
                <MonthWheelPicker
                  value={selectedMonth}
                  onChange={setSelectedMonth}
                  minYear={earliestExpenseYear}
                />
              </div>

              {/* 3-Way Stats View Switch: Spending | Income | Cashflow */}
              <div className="grid grid-cols-3 gap-1 rounded-[var(--fl-radius-md)] bg-[var(--fl-surface-subtle)] p-1 text-xs font-semibold">
                {(
                  [
                    { id: "spending", label: t.income.statsTabSpending },
                    { id: "income", label: t.income.statsTabIncome },
                    { id: "cashflow", label: t.income.statsTabCashflow },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatsViewMode(tab.id)}
                    className={cn(
                      "rounded-[var(--fl-radius-sm)] py-1.5 transition",
                      statsViewMode === tab.id
                        ? "bg-[var(--fl-surface)] text-[var(--fl-text)] shadow-xs"
                        : "text-[var(--fl-text-muted)]"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Independent Multi-Select Ledger & Loan Filter (for Spending & Cashflow) */}
              {statsViewMode !== "income" && (() => {
                const singleLedger =
                  statsIncludedLedgers.length === 1 && statsIncludedLoans.length === 0
                    ? statsIncludedLedgers[0]
                    : null;
                const singleLoan =
                  statsIncludedLedgers.length === 0 && statsIncludedLoans.length === 1
                    ? statsIncludedLoans[0]
                    : null;
                const allSelected =
                  statsTotalSourceCount > 0 &&
                  statsSelectedSourceCount === statsTotalSourceCount;

                const primaryLabel =
                  statsSelectedSourceCount === 0
                    ? t.stats.noneSelected
                    : allSelected
                      ? loans.length > 0
                        ? t.stats.allSources
                        : t.stats.allLedgersOnly
                      : singleLedger
                        ? ledgerName(singleLedger)
                        : singleLoan
                          ? singleLoan.name
                          : locale === "zh-TW"
                            ? `已選 ${statsSelectedSourceCount} / ${statsTotalSourceCount} 項`
                            : `${statsSelectedSourceCount} of ${statsTotalSourceCount} ${t.stats.selectedCount}`;

                const selectedPreviewNames =
                  !allSelected && !singleLedger && !singleLoan && statsSelectedSourceCount > 1
                    ? [
                        ...statsIncludedLedgers.map((l) => ledgerName(l)),
                        ...statsIncludedLoans.map((loan) => loan.name),
                      ].join(locale === "zh-TW" ? "、" : ", ")
                    : null;

                return (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setStatsSwitcherOpen((o) => !o)}
                      className="flex w-full items-center justify-between gap-2 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-3.5 py-2.5 text-left transition hover:border-[var(--fl-accent)]/40 active:scale-[0.99]"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white"
                          style={
                            singleLedger
                              ? { backgroundColor: singleLedger.accentColor }
                              : singleLoan
                                ? { backgroundColor: "#4f46e5" }
                                : { background: "linear-gradient(135deg, #0f172a, #2563eb)" }
                          }
                        >
                          {singleLedger ? (
                            <LedgerIcon name={singleLedger.icon} className="h-3.5 w-3.5" />
                          ) : singleLoan ? (
                            <Landmark className="h-3.5 w-3.5" />
                          ) : (
                            <Layers className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-[var(--fl-text)]">
                            {primaryLabel}
                          </span>
                          {selectedPreviewNames && (
                            <span className="block truncate text-[11px] text-[var(--fl-text-muted)]">
                              {selectedPreviewNames}
                            </span>
                          )}
                        </span>
                      </span>

                      <span className="flex shrink-0 items-center gap-1.5">
                        <Badge variant={statsSelectedSourceCount > 0 ? "accent" : "muted"}>
                          {statsSelectedSourceCount}/{statsTotalSourceCount}
                        </Badge>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 text-[var(--fl-text-muted)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.35,0.64,1)]",
                            statsSwitcherOpen ? "rotate-180 text-[var(--fl-accent)]" : ""
                          )}
                        />
                      </span>
                    </button>

                    {statsSwitcherOpen && (
                      <div className="fl-pop-dropdown mt-2 space-y-2 rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-2.5 shadow-[var(--fl-shadow-float)]">
                        {/* Top Header: Prompt + Select All / Clear */}
                        <div className="flex items-center justify-between border-b border-[var(--fl-border)] px-1 pb-2">
                          <span className="text-[11px] font-medium text-[var(--fl-text-subtle)]">
                            {t.stats.filterPrompt}
                          </span>
                          <div className="flex items-center gap-2.5 text-xs font-semibold">
                            <button
                              type="button"
                              onClick={handleSelectAllStats}
                              className="text-[var(--fl-accent)] hover:underline"
                            >
                              {t.stats.selectAll}
                            </button>
                            <button
                              type="button"
                              onClick={handleClearAllStats}
                              className="text-[var(--fl-text-muted)] hover:text-[var(--fl-text)]"
                            >
                              {t.stats.clearAll}
                            </button>
                          </div>
                        </div>

                        {/* Ledgers Group */}
                        <div className="space-y-0.5">
                          <p className="px-1.5 pb-0.5 text-[10px] font-semibold tracking-wide text-[var(--fl-text-subtle)] uppercase">
                            {t.stats.ledgersGroup}
                          </p>
                          {ledgers.map((l) => {
                            const checked = !statsExcludedLedgerIds.includes(l.id);
                            return (
                              <div
                                key={l.id}
                                onClick={() => handleToggleStatsLedger(l.id)}
                                className="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--fl-radius-sm)] px-2 py-2 transition hover:bg-[var(--fl-surface-subtle)]"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <span
                                    className={cn(
                                      "flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[5px] border transition",
                                      checked
                                        ? "border-[var(--fl-accent)] bg-[var(--fl-accent)] text-[var(--fl-accent-fg)]"
                                        : "border-[var(--fl-border)] bg-[var(--fl-bg)]"
                                    )}
                                  >
                                    {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                                  </span>
                                  <span
                                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
                                    style={{ backgroundColor: l.accentColor }}
                                  >
                                    <LedgerIcon name={l.icon} className="h-3 w-3" />
                                  </span>
                                  <span
                                    className={cn(
                                      "truncate text-sm",
                                      checked
                                        ? "font-medium text-[var(--fl-text)]"
                                        : "text-[var(--fl-text-muted)]"
                                    )}
                                  >
                                    {ledgerName(l)}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectOnlyStatsLedger(l.id);
                                  }}
                                  className="shrink-0 rounded-full border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-text-muted)] transition hover:border-[var(--fl-accent)] hover:text-[var(--fl-accent)]"
                                >
                                  {t.stats.onlyThis}
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        {/* Individual Loans Group */}
                        {loans.length > 0 && (
                          <div className="space-y-0.5 border-t border-[var(--fl-border)] pt-2">
                            <p className="px-1.5 pb-0.5 text-[10px] font-semibold tracking-wide text-[var(--fl-text-subtle)] uppercase">
                              {t.stats.loansGroup}
                            </p>
                            {loans.map((loan) => {
                              const checked = !statsExcludedLoanIds.includes(loan.id);
                              return (
                                <div
                                  key={loan.id}
                                  onClick={() => handleToggleStatsLoan(loan.id)}
                                  className="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--fl-radius-sm)] px-2 py-2 transition hover:bg-[var(--fl-surface-subtle)]"
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <span
                                      className={cn(
                                        "flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[5px] border transition",
                                        checked
                                          ? "border-[var(--fl-accent)] bg-[var(--fl-accent)] text-[var(--fl-accent-fg)]"
                                          : "border-[var(--fl-border)] bg-[var(--fl-bg)]"
                                      )}
                                    >
                                      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                                    </span>
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-500">
                                      <Landmark className="h-3 w-3" />
                                    </span>
                                    <span
                                      className={cn(
                                        "truncate text-sm",
                                        checked
                                          ? "font-medium text-[var(--fl-text)]"
                                          : "text-[var(--fl-text-muted)]"
                                      )}
                                    >
                                      {loan.name}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSelectOnlyStatsLoan(loan.id);
                                    }}
                                    className="shrink-0 rounded-full border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-text-muted)] transition hover:border-[var(--fl-accent)] hover:text-[var(--fl-accent)]"
                                  >
                                    {t.stats.onlyThis}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {statsViewMode === "income" ? (
              statsIncomeRows.length === 0 ? (
                <Card className="p-8 text-center text-sm text-[var(--fl-text-muted)]">
                  {t.income.statsEmptyIncome}
                </Card>
              ) : (
                <>
                  {/* Gross -> Deductions -> Net Pay Card */}
                  <Card className="space-y-3 p-4">
                    <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                      {t.income.statsGrossToNet}
                    </p>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-2xl font-bold text-[var(--fl-success)] tabular-nums">
                        +{formatMoney(statsIncomeTotals.net, "TWD", locale)}
                      </p>
                      <span className="text-xs text-[var(--fl-text-muted)] tabular-nums">
                        {locale === "zh-TW" ? "應發" : "Gross"}{" "}
                        {formatMoney(statsIncomeTotals.gross, "TWD", locale)}
                      </span>
                    </div>
                    <div className="flex h-3 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
                      <AnimatedBar
                        percent={statsIncomeTotals.takeHomePct}
                        color="var(--fl-success)"
                      />
                      <AnimatedBar
                        percent={Math.max(0, 100 - statsIncomeTotals.takeHomePct)}
                        delayMs={120}
                        color="var(--fl-danger)"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--fl-text-muted)] tabular-nums">
                      <span>
                        🟢 {t.income.statsTakeHome} {statsIncomeTotals.takeHomePct}%
                      </span>
                      <span className="text-[var(--fl-danger)]">
                        -{formatMoney(statsIncomeTotals.deductions, "TWD", locale)} (
                        {Math.max(0, 100 - statsIncomeTotals.takeHomePct)}%)
                      </span>
                    </div>
                  </Card>

                  {/* Income by Source Donut & Bars */}
                  <Card className="space-y-4 p-4">
                    <DonutChart
                      slices={statsIncomeTotals.byType.map(({ meta, amount }) => ({
                        id: meta.id,
                        label: locale === "zh-TW" ? meta.labelZh : meta.labelEn,
                        value: amount,
                        color: meta.color,
                      }))}
                      centerLabel={
                        selectedMonth === "all" ? t.income.incomeNet : selectedMonth
                      }
                      centerValue={`+${formatMoney(statsIncomeTotals.net, "TWD", locale)}`}
                    />
                    <h2 className="text-sm font-semibold">{t.income.statsBySource}</h2>
                    {statsIncomeTotals.byType.map(({ meta, amount, pct }, idx) => (
                      <div key={meta.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">
                            {meta.emoji} {locale === "zh-TW" ? meta.labelZh : meta.labelEn}
                          </span>
                          <span className="text-[var(--fl-text-muted)] tabular-nums">
                            +{formatMoney(amount, "TWD", locale)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
                          <AnimatedBar
                            percent={pct}
                            delayMs={Math.min(idx * 45, 360)}
                            color={meta.color}
                            className="rounded-full"
                          />
                        </div>
                      </div>
                    ))}
                  </Card>

                  {/* Deductions Roll-Up */}
                  {statsIncomeTotals.deductionsBreakdown.length > 0 && (
                    <Card className="space-y-3 p-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold">{t.income.statsDeductions}</h2>
                        <span className="text-xs font-semibold text-[var(--fl-danger)] tabular-nums">
                          -{formatMoney(statsIncomeTotals.deductions, "TWD", locale)}
                        </span>
                      </div>
                      {statsIncomeTotals.deductionsBreakdown.map(({ label, amount, pct }, idx) => (
                        <div key={label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="truncate font-medium text-[var(--fl-text)]">
                              {label}
                            </span>
                            <span className="shrink-0 text-[var(--fl-danger)] tabular-nums">
                              -{formatMoney(amount, "TWD", locale)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
                            <AnimatedBar
                              percent={pct}
                              delayMs={Math.min(idx * 45, 360)}
                              color="var(--fl-danger)"
                              className="rounded-full"
                            />
                          </div>
                        </div>
                      ))}
                    </Card>
                  )}

                  {/* Income by Recipient */}
                  <Card className="space-y-3 p-4">
                    <h2 className="text-sm font-semibold">{t.income.statsByRecipient}</h2>
                    {statsIncomeTotals.byRecipient.map(({ recipient, receivedById, amount, pct }) => (
                      <div key={recipient} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 font-medium">
                          <UserAvatar
                            name={recipient}
                            avatarUrl={getAvatarForPayer(receivedById, recipient)}
                            size="md"
                          />
                          <span>{recipient}</span>
                        </span>
                        <span className="font-semibold text-[var(--fl-success)] tabular-nums">
                          +{formatMoney(amount, "TWD", locale)} ({pct}%)
                        </span>
                      </div>
                    ))}
                  </Card>
                </>
              )
            ) : statsViewMode === "cashflow" ? (
              (() => {
                const netSavings = statsIncomeTotals.net - statsTotalBaseAmount;
                const savingsRate =
                  statsIncomeTotals.net > 0
                    ? Math.round((netSavings / statsIncomeTotals.net) * 100)
                    : 0;
                const maxBar = Math.max(statsIncomeTotals.net, statsTotalBaseAmount, 1);
                const incPct = Math.round((statsIncomeTotals.net / maxBar) * 100);
                const expPct = Math.round((statsTotalBaseAmount / maxBar) * 100);
                return (
                  <Card className="space-y-4 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                          {selectedMonth === "all"
                            ? t.income.statsNetSavings
                            : `${selectedMonth} ${t.income.statsNetSavings}`}
                        </p>
                        <p
                          className={cn(
                            "mt-1 text-3xl font-bold tracking-tight tabular-nums",
                            netSavings >= 0 ? "text-[var(--fl-success)]" : "text-[var(--fl-danger)]"
                          )}
                        >
                          {netSavings > 0 ? "+" : ""}
                          {formatMoney(netSavings, statsBaseCurrency, locale)}
                        </p>
                      </div>
                      {statsIncomeTotals.net > 0 && (
                        <Badge variant={savingsRate >= 0 ? "success" : "muted"}>
                          {t.income.statsSavingsRate} {savingsRate}%
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-3 border-t border-[var(--fl-border)] pt-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--fl-text)]">
                            {t.income.incomeNet}
                          </span>
                          <span className="font-bold text-[var(--fl-success)] tabular-nums">
                            +{formatMoney(statsIncomeTotals.net, statsBaseCurrency, locale)}
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
                          <AnimatedBar
                            percent={incPct}
                            color="var(--fl-success)"
                            className="rounded-full"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--fl-text)]">
                            {t.income.spendingLabel}
                          </span>
                          <span className="font-bold text-[var(--fl-text)] tabular-nums">
                            -{formatMoney(statsTotalBaseAmount, statsBaseCurrency, locale)}
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
                          <AnimatedBar
                            percent={expPct}
                            delayMs={100}
                            color="var(--fl-accent)"
                            className="rounded-full"
                          />
                        </div>
                      </div>
                    </div>

                    {statsIncomeTotals.deductions > 0 && (
                      <div className="flex items-center justify-between border-t border-[var(--fl-border)] pt-3 text-[11px] text-[var(--fl-text-muted)] tabular-nums">
                        <span>
                          {locale === "zh-TW" ? "應發收入" : "Gross Income"}:{" "}
                          {formatMoney(statsIncomeTotals.gross, statsBaseCurrency, locale)}
                        </span>
                        <span className="text-[var(--fl-danger)]">
                          {locale === "zh-TW" ? "扣項合計" : "Deductions"}: -
                          {formatMoney(statsIncomeTotals.deductions, statsBaseCurrency, locale)}
                        </span>
                      </div>
                    )}
                  </Card>
                );
              })()
            ) : statsSelectedSourceCount === 0 ? (
              <Card className="space-y-3 p-8 text-center">
                <p className="text-sm text-[var(--fl-text-muted)]">
                  {t.stats.noSourceHint}
                </p>
                <button
                  type="button"
                  onClick={handleSelectAllStats}
                  className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] bg-[var(--fl-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--fl-accent-fg)] active:scale-95"
                >
                  {t.stats.selectAll}
                </button>
              </Card>
            ) : statsByCategory.length === 0 ? (
              <Card className="p-8 text-center text-sm text-[var(--fl-text-muted)]">
                {t.stats.empty}
              </Card>
            ) : (
              <>
                <Card className="space-y-4 p-4">
                  <DonutChart
                    slices={statsByCategory.map(({ category, amount }) => ({
                      id: category.id,
                      label: locale === "zh-TW" ? category.nameZh : category.nameEn,
                      value: amount,
                      color: category.color,
                    }))}
                    centerLabel={
                      selectedMonth === "all"
                        ? t.ledger.totalSpending
                        : selectedMonth
                    }
                    centerValue={formatMoney(statsTotalBaseAmount, statsBaseCurrency, locale)}
                  />
                  <h2 className="text-sm font-semibold">{t.stats.byCategory}</h2>
                  {statsByCategory.map(({ category, amount, pct }, idx) => (
                    <div key={category.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">
                          {category.emoji}{" "}
                          {locale === "zh-TW" ? category.nameZh : category.nameEn}
                        </span>
                        <span className="text-[var(--fl-text-muted)]">
                          {formatMoney(amount, statsBaseCurrency, locale)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--fl-surface-subtle)]">
                        <AnimatedBar
                          percent={pct}
                          delayMs={Math.min(idx * 45, 360)}
                          color={category.color}
                          className="rounded-full"
                        />
                      </div>
                    </div>
                  ))}
                </Card>

                <Card className="space-y-3 p-4">
                  <h2 className="text-sm font-semibold">{t.stats.byPayer}</h2>
                  {statsByPayer.map(({ payer, paidById, amount, pct }) => (
                    <div key={payer} className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 font-medium">
                        <UserAvatar
                          name={payer}
                          avatarUrl={getAvatarForPayer(paidById, payer)}
                          size="md"
                        />
                        <span>{payer}</span>
                      </span>
                      <span className="text-[var(--fl-text-muted)]">
                        {formatMoney(amount, statsBaseCurrency, locale)} ({pct}%)
                      </span>
                    </div>
                  ))}
                </Card>
              </>
            )}
          </section>
        )}

        {activeTab === "settings" && (
          <section className="space-y-3">
            <h1 className="px-1 text-lg font-bold">{t.settings.title}</h1>

            {/* Foldable Account Section */}
            <CollapsibleCard
              icon={<Cloud className="h-4 w-4 text-[var(--fl-accent)]" />}
              title={t.settings.account}
              summary={
                <span className="inline-flex items-center gap-1.5">
                  <UserAvatar
                    name={displayName || userEmail || "Me"}
                    avatarUrl={avatarUrl}
                    size="sm"
                  />
                  <Badge variant={liveMode ? "success" : "muted"}>
                    {displayName || (liveMode ? t.settings.modeLive : t.settings.modePreview)}
                  </Badge>
                </span>
              }
            >
              <div className="space-y-4">
                {/* Profile Picture Uploader (Camera + Photo Library) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                      {t.settings.avatar}
                    </span>
                    {avatarSavedToast && (
                      <span className="text-xs font-semibold text-[var(--fl-success)]">
                        ✓ {t.settings.avatarSaved}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3.5">
                    <UserAvatar
                      name={displayName || userEmail || "Me"}
                      avatarUrl={avatarUrl}
                      size="lg"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => cameraInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-xs font-medium text-[var(--fl-text)] hover:border-[var(--fl-accent)] disabled:opacity-50"
                      >
                        <Camera className="h-3.5 w-3.5 text-[var(--fl-accent)]" />
                        {t.settings.takePhoto}
                      </button>

                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => photoInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-xs font-medium text-[var(--fl-text)] hover:border-[var(--fl-accent)] disabled:opacity-50"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-[var(--fl-accent)]" />
                        {t.settings.choosePhoto}
                      </button>

                      {avatarUrl && (
                        <button
                          type="button"
                          disabled={uploadingAvatar}
                          onClick={handleRemoveAvatar}
                          className="inline-flex items-center gap-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-2.5 py-2 text-xs font-medium text-[var(--fl-danger)] hover:bg-[var(--fl-danger-soft)] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t.settings.removePhoto}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Hidden file inputs for Camera & Photo Library */}
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={handleAvatarSelected}
                    className="hidden"
                  />
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarSelected}
                    className="hidden"
                  />

                  {avatarError && (
                    <p className="text-xs font-medium text-[var(--fl-danger)]">{avatarError}</p>
                  )}
                </div>

                <form
                  onSubmit={handleSaveDisplayName}
                  className="space-y-1.5 border-t border-[var(--fl-border)] pt-3"
                >
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="settings-display-name"
                      className="text-xs font-medium text-[var(--fl-text-muted)]"
                    >
                      {t.settings.displayName}
                    </label>
                    {nameSavedToast && (
                      <span className="text-xs font-semibold text-[var(--fl-success)]">
                        ✓ {t.settings.nameSaved}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      id="settings-display-name"
                      type="text"
                      required
                      value={displayNameDraft}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      placeholder={t.auth.displayNamePlaceholder}
                      className="flex-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={
                        savingName ||
                        !displayNameDraft.trim() ||
                        displayNameDraft.trim() === displayName
                      }
                      className="shrink-0 rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--fl-accent-fg)] disabled:opacity-40"
                    >
                      {savingName ? "..." : t.settings.saveName}
                    </button>
                  </div>
                  {nameError && (
                    <p className="text-xs font-medium text-[var(--fl-danger)]">{nameError}</p>
                  )}
                </form>

                {liveMode && (
                  <div className="flex items-center justify-between border-t border-[var(--fl-border)] pt-3 text-xs">
                    <span className="truncate text-[var(--fl-text-muted)]">{userEmail}</span>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--fl-danger)]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      {t.auth.signOut}
                    </button>
                  </div>
                )}
              </div>
            </CollapsibleCard>

            {/* Foldable Security & Biometrics Panel */}
            <BiometricsPanel
              liveMode={liveMode}
              userEmail={userEmail}
              userId={userId}
            />

            {/* Foldable Push Notifications & Reminders Panel */}
            <NotificationsPanel liveMode={liveMode} />

            {/* Foldable 30-Day Trash Bin Panel */}
            <TrashPanel
              trashedExpenses={trashedExpenses}
              trashedLedgers={trashedLedgers}
              trashedLoans={trashedLoans}
              trashedIncomes={trashedIncomes}
              categories={categories}
              baseCurrency={activeLedger.baseCurrency}
              onRestoreExpense={handleRestoreExpense}
              onRestoreLedger={handleRestoreLedger}
              onRestoreLoan={handleRestoreLoan}
              onRestoreIncome={handleRestoreIncome}
              onPermanentDeleteExpense={handlePermanentDeleteExpense}
              onPermanentDeleteLedger={handlePermanentDeleteLedger}
              onPermanentDeleteLoan={handlePermanentDeleteLoan}
              onPermanentDeleteIncome={handlePermanentDeleteIncome}
              onEmptyTrash={handleEmptyTrash}
            />

            {/* Foldable Manual Data Export Panel (CSV / JSON) */}
            <DataExportPanel
              ledgers={ledgers}
              categories={categories}
              expenses={expenses}
              loans={loans}
              incomes={incomes}
            />

            {/* Foldable Payment Methods & Credit Cards Panel */}
            <PaymentMethodsPanel
              methods={paymentMethods}
              onAdd={handleAddPaymentMethod}
              onUpdate={handleUpdatePaymentMethod}
              onRemove={handleRemovePaymentMethod}
              onReorder={persistPaymentMethods}
            />

            {/* Foldable Custom Expense Categories Panel */}
            <CategoriesPanel
              categories={categories}
              hasFamily={Boolean(family)}
              onAdd={() => {
                setEditingCategory(null);
                setCategoryModalOpen(true);
              }}
              onEdit={(cat) => {
                setEditingCategory(cat);
                setCategoryModalOpen(true);
              }}
              onDelete={handleDeleteCategory}
            />

            {/* Foldable Family Group Pairing & Management Panel */}
            <FamilyPanel
              family={family}
              currentUserId={effectiveCommentUserId}
              onCreateFamily={handleCreateFamily}
              onJoinFamily={handleJoinFamily}
              onRenameFamily={handleRenameFamily}
              onRegenerateInviteCode={handleRegenerateInviteCode}
              onRemoveMember={handleRemoveFamilyMember}
              onLeaveFamily={handleLeaveFamily}
              onDeleteFamily={handleDeleteFamily}
            />

            {/* Foldable Appearance / Theme Switch */}
            <CollapsibleCard
              icon={
                theme === "dark" ? (
                  <Moon className="h-4 w-4 text-[var(--fl-accent)]" />
                ) : theme === "light" ? (
                  <Sun className="h-4 w-4 text-[var(--fl-accent)]" />
                ) : (
                  <Monitor className="h-4 w-4 text-[var(--fl-accent)]" />
                )
              }
              title={t.settings.theme}
              summary={
                <Badge variant="muted">
                  {theme === "dark"
                    ? t.settings.themeDark
                    : theme === "light"
                      ? t.settings.themeLight
                      : t.settings.themeSystem}
                </Badge>
              }
            >
              <div className="grid grid-cols-3 gap-2 text-xs font-medium">
                {(
                  [
                    { id: "system", label: t.settings.themeSystem, Icon: Monitor },
                    { id: "light", label: t.settings.themeLight, Icon: Sun },
                    { id: "dark", label: t.settings.themeDark, Icon: Moon },
                  ] as { id: ThemePreference; label: string; Icon: typeof Monitor }[]
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTheme(id)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-[var(--fl-radius-sm)] border py-2.5 transition",
                      theme === id
                        ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] font-semibold text-[var(--fl-accent)]"
                        : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </CollapsibleCard>

            {/* Foldable Bilingual Language Switch */}
            <CollapsibleCard
              icon={<Globe className="h-4 w-4 text-[var(--fl-accent)]" />}
              title={t.settings.language}
              summary={
                <Badge variant="muted">
                  {locale === "zh-TW" ? "繁體中文" : "English"}
                </Badge>
              }
            >
              <div className="grid grid-cols-2 gap-2 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => handleLanguageChange("zh-TW")}
                  className={cn(
                    "rounded-[var(--fl-radius-sm)] border py-2.5 transition",
                    locale === "zh-TW"
                      ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] font-semibold text-[var(--fl-accent)]"
                      : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                  )}
                >
                  繁體中文
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageChange("en")}
                  className={cn(
                    "rounded-[var(--fl-radius-sm)] border py-2.5 transition",
                    locale === "en"
                      ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] font-semibold text-[var(--fl-accent)]"
                      : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                  )}
                >
                  English
                </button>
              </div>
            </CollapsibleCard>

            {/* Foldable Issue & Feedback Report Panel */}
            <FeedbackPanel
              reporterName={displayName}
              reporterEmail={userEmail}
              isOnline={isOnline}
            />
          </section>
        )}
      </RubberBandScroll>

      {/* Floating AI Bar (visible on Feed tab) with subtle fade backdrop */}
      {activeTab === "expenses" && (
        <div
          style={{ bottom: "calc(52px + max(0.75rem, env(safe-area-inset-bottom)))" }}
          className="pointer-events-none fixed right-0 left-0 z-30 mx-auto max-w-[460px] bg-gradient-to-t from-[var(--fl-bg)] via-[var(--fl-bg)]/90 to-transparent px-4 pt-5 pb-3"
        >
          <div className="pointer-events-auto">
            <AiQuickBar
              activeLedger={activeLedger}
              isCentral={isCentral}
              allLedgers={ledgers}
              includedLedgerIds={includedLedgerIds}
              includeLoansInCentral={includeLoansInCentral}
              paymentMethods={paymentMethods}
              categories={categories}
              payers={payers}
              currentUserId={effectiveCommentUserId}
              expenses={expenses}
              isOnline={isOnline}
              onConfirmExpense={(p) => handleSaveExpense(p, "ai")}
              onConfirmIncome={(p) => handleSaveIncome(p, "ai")}
              onManualAdd={() => {
                setEditingExpense(null);
                setEditingIncome(null);
                setAddModalInitialMode(
                  isIncomeOnlyLedger || feedFilter === "income" ? "income" : "expense"
                );
                setAddExpenseOpen(true);
              }}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      <NewLedgerModal
        open={newLedgerOpen}
        hasFamily={Boolean(family)}
        editingLedger={editingLedger}
        onClose={() => {
          setNewLedgerOpen(false);
          setEditingLedger(null);
        }}
        onSubmit={handleSaveLedger}
      />

      <AddExpenseModal
        open={addExpenseOpen}
        initialMode={addModalInitialMode}
        activeLedger={activeLedger}
        ledgers={ledgers}
        requireLedgerSelection={isCentral}
        hasFamily={Boolean(family)}
        categories={categories}
        payers={payers}
        paymentMethods={paymentMethods}
        currentUserId={effectiveCommentUserId}
        editingExpense={editingExpense}
        editingIncome={editingIncome}
        incomeTemplates={incomeTemplates}
        selectedCategoryOverride={quickCreatedCategoryId}
        onQuickAddCategory={() => {
          setEditingCategory(null);
          setCategoryModalOpen(true);
        }}
        onClose={() => {
          setAddExpenseOpen(false);
          setEditingExpense(null);
          setEditingIncome(null);
          setQuickCreatedCategoryId(null);
        }}
        onSave={(p, editingId) => handleSaveExpense(p, "manual", editingId)}
        onSaveIncome={(inc, editingId) => handleSaveIncome(inc, "manual", editingId)}
        onSaveIncomeTemplate={handleSaveIncomeTemplate}
        onDeleteIncomeTemplate={handleDeleteIncomeTemplate}
      />

      <NotificationCenterModal
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        activeAlerts={activeRenewalAlerts}
        upcomingReminders={upcomingScheduledReminders}
        activeCardAlerts={activeCardAlerts}
        upcomingCardReminders={upcomingCardReminders}
        commentAlerts={commentAlerts}
        baseCurrency={activeLedger.baseCurrency}
        onKeepRenew={handleKeepRenewSubscription}
        onCancelSubscription={handleCancelSubscription}
        onMarkCardPaid={handleMarkCardPaid}
        onMarkRead={handleMarkReminderRead}
        onMarkAllRead={handleMarkAllRemindersRead}
        onEditExpense={(exp) => {
          setNotificationsOpen(false);
          setEditingExpense(exp);
          setAddExpenseOpen(true);
        }}
        onOpenCardSettings={() => {
          setNotificationsOpen(false);
          setActiveTab("settings");
        }}
        onOpenCommentAlert={(entry) => {
          setNotificationsOpen(false);
          const target = buildCommentTarget(
            entry.comment.targetType,
            entry.comment.targetId
          );
          if (target) openCommentsFor(target);
        }}
      />

      <CategoryModal
        open={categoryModalOpen}
        editingCategory={editingCategory}
        onClose={() => {
          setCategoryModalOpen(false);
          setEditingCategory(null);
        }}
        onSave={handleSaveCategory}
      />

      <LoanModal
        open={loanModalOpen}
        hasFamily={Boolean(family)}
        baseCurrency="TWD"
        categories={categories}
        payers={payers}
        paymentMethods={paymentMethods}
        currentUserId={effectiveCommentUserId}
        editingLoan={editingLoan}
        onClose={() => {
          setLoanModalOpen(false);
          setEditingLoan(null);
        }}
        onSave={handleSaveLoan}
      />

      <LoanDetailModal
        loan={inspectingLoan}
        baseCurrency="TWD"
        onClose={() => setInspectingLoan(null)}
        onEdit={(loan) => {
          setEditingLoan(loan);
          setLoanModalOpen(true);
        }}
        commentCount={
          inspectingLoan ? getCommentStats("loan", inspectingLoan.id).count : 0
        }
        unreadCommentCount={
          inspectingLoan ? getCommentStats("loan", inspectingLoan.id).unread : 0
        }
        onOpenComments={(loan) => {
          const target = buildCommentTarget("loan", loan.id);
          if (target) openCommentsFor(target);
        }}
      />

      <CommentsModal
        open={Boolean(activeCommentTarget)}
        target={activeCommentTarget}
        comments={
          activeCommentTarget
            ? (commentsByTarget.get(
                getCommentTargetKey(
                  activeCommentTarget.targetType,
                  activeCommentTarget.targetId
                )
              ) ?? [])
            : []
        }
        currentUserId={effectiveCommentUserId}
        members={payers}
        onClose={() => setActiveCommentTarget(null)}
        onAddComment={handleAddComment}
        onEditComment={handleEditComment}
        onDeleteComment={handleDeleteComment}
        onToggleReaction={handleToggleCommentReaction}
      />

      {/* Delete Loan Confirmation Modal */}
      <AnimatedDialog
        open={Boolean(pendingDeleteLoan)}
        onClose={() => setPendingDeleteLoan(null)}
      >
        {displayDeleteLoan && (
          <>
            <h2 className="text-base font-bold text-[var(--fl-text)]">
              {t.loan.deleteConfirmTitle}
            </h2>
            <div className="mt-3 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm">
              <p className="font-medium text-[var(--fl-text)]">{displayDeleteLoan.name}</p>
              <p className="mt-0.5 text-xs text-[var(--fl-text-muted)]">
                {formatMoney(displayDeleteLoan.principal, displayDeleteLoan.currency, locale)} ·{" "}
                {displayDeleteLoan.annualRate}%
              </p>
            </div>
            <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
              {t.loan.deleteConfirmDesc}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteLoan(null)}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              >
                {t.ai.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteLoan}
                className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98]"
              >
                {t.expense.deleteConfirmAction}
              </button>
            </div>
          </>
        )}
      </AnimatedDialog>

      {/* Delete Ledger Confirmation Modal */}
      <AnimatedDialog
        open={Boolean(pendingDeleteLedger)}
        onClose={() => setPendingDeleteLedger(null)}
      >
        {displayDeleteLedger && (
          <>
            <h2 className="text-base font-bold text-[var(--fl-text)]">
              {t.ledger.deleteConfirmTitle}
            </h2>
            <div className="mt-3 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm">
              <p className="font-medium text-[var(--fl-text)]">
                {ledgerName(displayDeleteLedger)}
              </p>
            </div>
            <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
              {(() => {
                const count = expenses.filter((e) => e.ledgerId === displayDeleteLedger.id).length;
                return locale === "zh-TW"
                  ? `此帳本內的 ${count} 筆消費紀錄將一併永久刪除，且無法復原。`
                  : `All ${count} expense(s) inside this ledger will be permanently deleted and cannot be undone.`;
              })()}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteLedger(null)}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              >
                {t.ai.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteLedger}
                className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98]"
              >
                {t.ledger.deleteConfirmAction}
              </button>
            </div>
          </>
        )}
      </AnimatedDialog>

      {/* Delete Income Confirmation Modal */}
      <AnimatedDialog
        open={Boolean(pendingDeleteIncome)}
        onClose={() => setPendingDeleteIncome(null)}
      >
        {displayDeleteIncome && (
          <>
            <h2 className="text-base font-bold text-[var(--fl-text)]">
              {t.income.deleteConfirmTitle}
            </h2>
            <div className="mt-3 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm">
              <p className="font-medium text-[var(--fl-text)]">
                {displayDeleteIncome.title}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--fl-success)]">
                {displayDeleteIncome.incomeDate} · +
                {formatMoney(
                  displayDeleteIncome.netAmount,
                  displayDeleteIncome.currency,
                  locale
                )}
              </p>
            </div>
            <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
              {t.income.deleteConfirmDesc}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteIncome(null)}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              >
                {t.ai.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteIncome}
                className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98]"
              >
                {t.expense.deleteConfirmAction}
              </button>
            </div>
          </>
        )}
      </AnimatedDialog>

      {/* Delete Expense Confirmation Modal */}
      <AnimatedDialog
        open={Boolean(pendingDeleteExpense)}
        onClose={() => setPendingDeleteExpense(null)}
      >
        {displayDeleteExpense && (
          <>
            <h2 className="text-base font-bold text-[var(--fl-text)]">
              {t.expense.deleteConfirmTitle}
            </h2>
            <div className="mt-3 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm">
              <p className="font-medium text-[var(--fl-text)]">
                {displayDeleteExpense.title}
              </p>
              <p className="mt-0.5 text-xs text-[var(--fl-text-muted)]">
                {displayDeleteExpense.expenseDate} ·{" "}
                {formatMoney(
                  displayDeleteExpense.baseAmount,
                  activeLedger.baseCurrency,
                  locale
                )}
              </p>
            </div>
            <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
              {displayDeleteExpense.installment
                ? t.expense.installmentDeleteNote
                : displayDeleteExpense.recurring
                  ? t.expense.recurringDeleteNote
                  : t.expense.deleteConfirmDesc}
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteExpense(null)}
                className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              >
                {t.ai.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteExpense}
                className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98]"
              >
                {t.expense.deleteConfirmAction}
              </button>
            </div>
          </>
        )}
      </AnimatedDialog>

      {/* Dynamic Bottom Tab Navigation */}
      <BottomNav
        activeTab={activeTab}
        unreadCount={unreadNotificationCount}
        labels={{
          expenses: t.nav.expenses,
          ledgers: t.nav.ledgers,
          loans: t.nav.loans,
          stats: t.nav.stats,
          settings: t.nav.settings,
        }}
        onSelect={(id) => {
          setSwitcherOpen(false);
          setStatsSwitcherOpen(false);
          setActiveTab(id);
        }}
      />
        </div>
      )}
    </>
  );
}
