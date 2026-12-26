import type { SupabaseClient } from "@supabase/supabase-js";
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
  InstallmentPlan,
  ItemComment,
  Ledger,
  LedgerType,
  Loan,
  LoanFormInput,
  LoanRateChange,
  LoanRepaymentMethod,
  Locale,
  MemberProfile,
  PaymentMethodItem,
  RecurringPlan,
} from "@/types/ledger";
import type { CurrencyCode } from "@/lib/currency";
import { convertToBase } from "@/lib/currency";
import { normalizeInstallmentPlan } from "@/lib/installments";
import { normalizePaymentMethodItem } from "@/lib/payment-methods";
import { normalizeRecurringPlan } from "@/lib/recurring";
import { normalizeLoanRateChanges } from "@/lib/loans";
import {
  computeIncomeTotals,
  normalizeIncomeLineItems,
  normalizeIncomeRecurring,
  normalizeIncomeType,
} from "@/lib/incomes";
import { normalizeCommentReactions } from "@/lib/comments";

export interface WorkspaceSnapshot {
  userId: string;
  userEmail: string;
  profile: MemberProfile & {
    preferredLocale: Locale;
    defaultCurrency: CurrencyCode;
    excludedLedgerIds: string[];
    ledgerOrder?: string[];
    loanOrder?: string[];
    paymentMethods: PaymentMethodItem[];
    /** undefined when migration 0016 is not yet applied; null when unclaimed; string when claimed */
    activeSessionId?: string | null;
  };
  family: FamilyInfo | null;
  ledgers: Ledger[];
  categories: Category[];
  expenses: Expense[];
  loans: Loan[];
  incomes?: Income[];
  incomeTemplates?: IncomeTemplate[];
  comments?: ItemComment[];
  trashedLedgers: Ledger[];
  trashedExpenses: Expense[];
  trashedLoans: Loan[];
  trashedIncomes?: Income[];
}

export const TRASH_RETENTION_DAYS = 30;

function isTrashExpired(deletedAt?: string | null, days = TRASH_RETENTION_DAYS): boolean {
  if (!deletedAt) return false;
  const ts = Date.parse(deletedAt);
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts > days * 86_400_000;
}

function formatDateRange(start?: string | null, end?: string | null): string | undefined {
  if (!start && !end) return undefined;
  const s = start ? start.replaceAll("-", "/") : "";
  const e = end ? end.slice(5).replaceAll("-", "/") : "";
  if (s && e) return `${s} – ${e}`;
  return s || e;
}

function isSupabaseNetworkError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: unknown; message?: unknown; status?: unknown; __isAuthError?: unknown };
  if (e.name === "AuthRetryableFetchError") return true;
  if (e.__isAuthError && e.status === 0) return true;
  const text = `${String(e.name ?? "")} ${String(e.message ?? "")}`;
  return /failed to fetch|networkerror|load failed|fetch failed|internet_disconnected|err_network|network\s+error|timed?\s*out/i.test(
    text
  );
}

export async function fetchWorkspaceData(
  supabase: SupabaseClient
): Promise<WorkspaceSnapshot | null> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError && isSupabaseNetworkError(authError)) {
    throw authError;
  }
  if (!user) return null;

  const [profileRes, membershipRes, ledgerRes, categoryRes] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("family_members")
        .select("family_id, role, families(id, name, invite_code)")
        .eq("user_id", user.id)
        .limit(1),
      supabase.from("ledgers").select("*").is("archived_at", null).order("created_at", { ascending: true }),
      supabase.from("categories").select("*").order("sort_order", { ascending: true }),
    ]);

  const firstNetworkErr = [
    profileRes.error,
    membershipRes.error,
    ledgerRes.error,
    categoryRes.error,
  ].find((e) => isSupabaseNetworkError(e));
  if (firstNetworkErr) {
    throw firstNetworkErr;
  }

  const profileRow = profileRes.data;
  const membershipRows = membershipRes.data;
  const ledgerRows = ledgerRes.data;
  const categoryRows = categoryRes.data;

  let family: FamilyInfo | null = null;
  const profileNameMap = new Map<string, string>();

  const displayName =
    profileRow?.display_name || user.email?.split("@")[0] || "Member";
  profileNameMap.set(user.id, displayName);

  const firstMembership = membershipRows?.[0] as
    | {
        family_id: string;
        role: "owner" | "member";
        families: { id: string; name: string; invite_code: string } | { id: string; name: string; invite_code: string }[] | null;
      }
    | undefined;

  const famObj = Array.isArray(firstMembership?.families)
    ? firstMembership?.families[0]
    : firstMembership?.families;

  if (famObj) {
    const { data: memberRows } = await supabase
      .from("family_members")
      .select("user_id, role, profiles(id, display_name, avatar_url)")
      .eq("family_id", famObj.id);

    const members: MemberProfile[] = (memberRows ?? []).map((row) => {
      const p = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      const name = p?.display_name || "Member";
      profileNameMap.set(row.user_id, name);
      return {
        id: row.user_id,
        displayName: name,
        avatarUrl: p?.avatar_url ?? null,
        role: row.role as "owner" | "member",
      };
    });

    family = {
      id: famObj.id,
      name: famObj.name,
      inviteCode: famObj.invite_code,
      members,
    };
  }

  const allLedgers: Ledger[] = (ledgerRows ?? []).map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    familyId: row.family_id,
    nameZh: row.name,
    nameEn: row.name,
    type: row.type as LedgerType,
    icon: row.icon || (row.type === "travel" ? "plane" : "book"),
    isShared: Boolean(row.is_shared),
    baseCurrency: row.base_currency || "TWD",
    defaultEntryCurrency: row.default_entry_currency || "TWD",
    accentColor: row.color || "#2563eb",
    startDate: row.start_date,
    endDate: row.end_date,
    dateRange: formatDateRange(row.start_date, row.end_date),
    deletedAt: (row.deleted_at as string | null) ?? null,
  }));

  const ledgers = allLedgers.filter((l) => !l.deletedAt);
  const trashedLedgers = allLedgers.filter(
    (l) => Boolean(l.deletedAt) && !isTrashExpired(l.deletedAt)
  );
  const trashedLedgerIdSet = new Set(
    allLedgers.filter((l) => Boolean(l.deletedAt)).map((l) => l.id)
  );

  const categories: Category[] = (categoryRows ?? []).map((row) => ({
    id: row.id,
    slug: row.slug ?? undefined,
    nameZh: row.name_zh,
    nameEn: row.name_en,
    emoji: row.icon || "✨",
    color: row.color || "#64748b",
    isSystem: Boolean(row.is_system),
    ownerId: (row.owner_id as string | null) ?? undefined,
    familyId: (row.family_id as string | null) ?? null,
  }));

  const allLedgerIds = allLedgers.map((l) => l.id);
  let allExpenses: Expense[] = [];
  let allLoans: Loan[] = [];
  let allIncomes: Income[] = [];
  let incomeTemplates: IncomeTemplate[] = [];
  let comments: ItemComment[] = [];

  const [expenseResult, loanResult, incomeResult, templateResult, commentResult] = await Promise.all([
    allLedgerIds.length > 0
      ? supabase
          .from("expenses")
          .select("*")
          .in("ledger_id", allLedgerIds)
          .order("expense_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(400)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    supabase.from("loans").select("*").order("created_at", { ascending: false }),
    supabase
      .from("incomes")
      .select("*")
      .order("income_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("income_templates")
      .select("*")
      .order("created_at", { ascending: true }),
    supabase
      .from("item_comments")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(1000),
  ]);

  const expenseRows = expenseResult.data ?? [];
  allExpenses = expenseRows.map((row) => {
    const r = row as Record<string, unknown>;
    const rawTitle = r.title;
    const rawNote = typeof r.note === "string" ? r.note : "";
    const hasTitle = typeof rawTitle === "string" && rawTitle.trim().length > 0;
    const expDate = String(r.expense_date ?? "");
    return {
      id: String(r.id),
      ledgerId: String(r.ledger_id),
      categoryId:
        (r.category_id as string | null) ??
        categories.find((c) => c.slug === "other")?.id ??
        categories[categories.length - 1]?.id ??
        "other",
      amount: Number(r.amount),
      currency: String(r.currency || "TWD"),
      exchangeRate: Number(r.exchange_rate),
      baseAmount: Number(r.base_amount),
      expenseDate: expDate,
      title: hasTitle ? String(rawTitle) : rawNote,
      note: hasTitle ? rawNote : "",
      location: typeof r.location === "string" ? r.location : "",
      paymentMethod:
        typeof r.payment_method === "string" && r.payment_method.trim()
          ? r.payment_method
          : "cash",
      paidBy: profileNameMap.get(String(r.paid_by)) ?? "Member",
      paidById: String(r.paid_by),
      source: r.source === "ai" ? "ai" : "manual",
      installment: normalizeInstallmentPlan(r.installment, expDate),
      recurring: normalizeRecurringPlan(r.recurring, expDate),
      deletedAt: (r.deleted_at as string | null) ?? null,
    };
  });

  if (!loanResult.error && Array.isArray(loanResult.data)) {
    const defaultLoanCatId =
      categories.find((c) => c.slug === "loan")?.id ??
      categories.find((c) => c.slug === "bills")?.id ??
      categories.find((c) => c.slug === "other")?.id ??
      categories[categories.length - 1]?.id ??
      "other";

    allLoans = loanResult.data.map((row) => ({
      id: row.id as string,
      ownerId: (row.owner_id as string | null) ?? (row.created_by as string | undefined),
      familyId: (row.family_id as string | null) ?? null,
      isShared: Boolean(row.is_shared),
      ledgerId: (row.ledger_id as string | null) ?? null,
      categoryId: (row.category_id as string | null) ?? defaultLoanCatId,
      name: (row.name as string) || "Loan",
      principal: Number(row.principal) || 0,
      currency: (row.currency as CurrencyCode) || "TWD",
      exchangeRate: Number(row.exchange_rate) || 1,
      annualRate: Number(row.annual_rate) || 0,
      rateChanges: normalizeLoanRateChanges(row.rate_changes),
      termMonths: Math.max(1, Number(row.term_months) || 12),
      graceMonths: Math.max(0, Number(row.grace_months) || 0),
      repaymentMethod:
        row.repayment_method === "equal_principal"
          ? ("equal_principal" as LoanRepaymentMethod)
          : ("equal_payment" as LoanRepaymentMethod),
      startDate: (row.start_date as string) || new Date().toISOString().slice(0, 10),
      billingDay: Math.min(31, Math.max(1, Number(row.billing_day) || 1)),
      handlingFee: Math.max(0, Number(row.handling_fee) || 0),
      paymentMethod:
        typeof row.payment_method === "string" && row.payment_method.trim()
          ? row.payment_method
          : "cash",
      paidBy: profileNameMap.get(row.paid_by) ?? "Member",
      paidById: row.paid_by as string,
      note: typeof row.note === "string" ? row.note : "",
      deletedAt: (row.deleted_at as string | null) ?? null,
    }));
  }

  const ledgerById = new Map<string, Ledger>();
  for (const l of allLedgers) {
    ledgerById.set(l.id, l);
  }
  const fallbackLedgerId = ledgers[0]?.id ?? allLedgers[0]?.id ?? "";

  if (!incomeResult.error && Array.isArray(incomeResult.data)) {
    allIncomes = incomeResult.data.map((row) => {
      const r = row as Record<string, unknown>;
      const incomeDate = String(r.income_date ?? new Date().toISOString().slice(0, 10));
      const baseAmountRaw = Number(r.base_amount_raw) || 0;
      const exchangeRate = Number(r.exchange_rate) || 1;
      const earnings = normalizeIncomeLineItems(r.earnings);
      const deductions = normalizeIncomeLineItems(r.deductions);
      const totals = computeIncomeTotals(baseAmountRaw, earnings, deductions, exchangeRate);
      const receivedById = String(r.received_by ?? r.owner_id ?? user.id);
      const rawLedgerId =
        typeof r.ledger_id === "string" && r.ledger_id.trim()
          ? r.ledger_id.trim()
          : fallbackLedgerId;
      const parentLedger = ledgerById.get(rawLedgerId);
      return {
        id: String(r.id),
        ledgerId: rawLedgerId,
        ownerId: (r.owner_id as string | null) ?? undefined,
        familyId: parentLedger?.familyId ?? ((r.family_id as string | null) ?? null),
        isShared: parentLedger ? parentLedger.isShared : Boolean(r.is_shared),
        incomeType: normalizeIncomeType(r.income_type),
        title: String(r.title || "Income"),
        payer: typeof r.payer === "string" ? r.payer : "",
        depositAccount: typeof r.deposit_account === "string" ? r.deposit_account : "",
        receivedBy: profileNameMap.get(receivedById) ?? "Member",
        receivedById,
        incomeDate,
        currency: (r.currency as CurrencyCode) || "TWD",
        exchangeRate,
        baseAmountRaw: totals.baseAmountRaw,
        earnings,
        deductions,
        grossAmount: totals.grossAmount,
        netAmount: totals.netAmount,
        baseNetAmount: totals.baseNetAmount,
        recurring: normalizeIncomeRecurring(r.recurring, incomeDate),
        note: typeof r.note === "string" ? r.note : "",
        source: r.source === "ai" ? "ai" : "manual",
        deletedAt: (r.deleted_at as string | null) ?? null,
      };
    });
  }

  if (!templateResult.error && Array.isArray(templateResult.data)) {
    incomeTemplates = templateResult.data.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id),
        ledgerId: typeof r.ledger_id === "string" ? r.ledger_id : null,
        ownerId: (r.owner_id as string | null) ?? undefined,
        name: String(r.name || "Template"),
        incomeType: normalizeIncomeType(r.income_type),
        title: typeof r.title === "string" ? r.title : "",
        payer: typeof r.payer === "string" ? r.payer : "",
        depositAccount: typeof r.deposit_account === "string" ? r.deposit_account : "",
        currency: (r.currency as CurrencyCode) || "TWD",
        baseAmountRaw: Number(r.base_amount_raw) || 0,
        earnings: normalizeIncomeLineItems(r.earnings),
        deductions: normalizeIncomeLineItems(r.deductions),
        isShared: Boolean(r.is_shared),
      };
    });
  }

  const profileAvatarMap = new Map<string, string | null>();
  profileAvatarMap.set(user.id, profileRow?.avatar_url ?? null);
  for (const member of family?.members ?? []) {
    profileAvatarMap.set(member.id, member.avatarUrl ?? null);
  }

  if (!commentResult.error && Array.isArray(commentResult.data)) {
    comments = commentResult.data
      .map((row): ItemComment | null => {
        const r = row as Record<string, unknown>;
        const targetType = r.target_type;
        if (
          targetType !== "expense" &&
          targetType !== "income" &&
          targetType !== "loan" &&
          targetType !== "ledger"
        ) {
          return null;
        }
        const authorId = String(r.author_id ?? "");
        return {
          id: String(r.id),
          targetType,
          targetId: String(r.target_id ?? ""),
          authorId,
          authorName: profileNameMap.get(authorId) ?? "Member",
          authorAvatarUrl: profileAvatarMap.get(authorId) ?? null,
          body: typeof r.body === "string" ? r.body : "",
          reactions: normalizeCommentReactions(r.reactions),
          editedAt: typeof r.edited_at === "string" ? r.edited_at : null,
          createdAt: String(r.created_at ?? new Date().toISOString()),
          updatedAt: String(r.updated_at ?? r.created_at ?? new Date().toISOString()),
        };
      })
      .filter((c): c is ItemComment => c !== null);
  }

  const expenses = allExpenses.filter(
    (e) => !e.deletedAt && !trashedLedgerIdSet.has(e.ledgerId)
  );
  const trashedExpenses = allExpenses.filter(
    (e) => Boolean(e.deletedAt) && !isTrashExpired(e.deletedAt)
  );

  const loans = allLoans.filter((loan) => !loan.deletedAt);
  const trashedLoans = allLoans.filter(
    (loan) => Boolean(loan.deletedAt) && !isTrashExpired(loan.deletedAt)
  );

  const incomes = allIncomes.filter(
    (inc) => !inc.deletedAt && !trashedLedgerIdSet.has(inc.ledgerId)
  );
  const trashedIncomes = allIncomes.filter(
    (inc) => Boolean(inc.deletedAt) && !isTrashExpired(inc.deletedAt)
  );

  // Fire-and-forget cleanup of any trashed items older than 30 days
  const hasExpiredTrash =
    allLedgers.some((l) => isTrashExpired(l.deletedAt)) ||
    allExpenses.some((e) => isTrashExpired(e.deletedAt)) ||
    allLoans.some((loan) => isTrashExpired(loan.deletedAt)) ||
    allIncomes.some((inc) => isTrashExpired(inc.deletedAt));
  if (hasExpiredTrash) {
    void purgeExpiredTrashRecords(supabase).catch(() => {});
  }

  const rawExcluded = profileRow?.excluded_ledger_ids;
  const excludedLedgerIds: string[] = Array.isArray(rawExcluded)
    ? rawExcluded.filter((v): v is string => typeof v === "string")
    : [];

  const rawLedgerOrder = (profileRow as Record<string, unknown> | null)?.ledger_order;
  const ledgerOrder: string[] = Array.isArray(rawLedgerOrder)
    ? rawLedgerOrder.filter((v): v is string => typeof v === "string")
    : [];

  const orderedLedgers =
    ledgerOrder.length > 0
      ? [...ledgers].sort((a, b) => {
          const ia = ledgerOrder.indexOf(a.id);
          const ib = ledgerOrder.indexOf(b.id);
          if (ia === -1 && ib === -1) return 0;
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          return ia - ib;
        })
      : ledgers;

  const rawLoanOrder = (profileRow as Record<string, unknown> | null)?.loan_order;
  const loanOrder: string[] = Array.isArray(rawLoanOrder)
    ? rawLoanOrder.filter((v): v is string => typeof v === "string")
    : [];

  const orderedLoans =
    loanOrder.length > 0
      ? [...loans].sort((a, b) => {
          const ia = loanOrder.indexOf(a.id);
          const ib = loanOrder.indexOf(b.id);
          if (ia === -1 && ib === -1) return 0;
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          return ia - ib;
        })
      : loans;

  const rawMethods = profileRow?.payment_methods;
  const paymentMethods: PaymentMethodItem[] = Array.isArray(rawMethods)
    ? rawMethods
        .map((m) => normalizePaymentMethodItem(m))
        .filter((m): m is PaymentMethodItem => m !== null)
    : [];

  const hasSessionColumn =
    profileRow !== null &&
    typeof profileRow === "object" &&
    Object.prototype.hasOwnProperty.call(profileRow, "active_session_id");
  const activeSessionId: string | null | undefined = hasSessionColumn
    ? typeof (profileRow as Record<string, unknown>).active_session_id === "string"
      ? String((profileRow as Record<string, unknown>).active_session_id)
      : null
    : undefined;

  return {
    userId: user.id,
    userEmail: user.email ?? "",
    profile: {
      id: user.id,
      displayName,
      avatarUrl: profileRow?.avatar_url ?? null,
      preferredLocale: profileRow?.preferred_locale === "en" ? "en" : "zh-TW",
      defaultCurrency: profileRow?.default_currency || "TWD",
      excludedLedgerIds,
      ledgerOrder,
      loanOrder,
      paymentMethods,
      activeSessionId,
    },
    family,
    ledgers: orderedLedgers,
    categories,
    expenses,
    loans: orderedLoans,
    incomes,
    incomeTemplates,
    comments,
    trashedLedgers,
    trashedExpenses,
    trashedLoans,
    trashedIncomes,
  };
}

export async function createFamilyGroup(supabase: SupabaseClient, name: string) {
  const { data, error } = await supabase.rpc("create_family_group", {
    family_name: name,
  });
  if (error) throw error;
  return data;
}

export async function joinFamilyByCode(supabase: SupabaseClient, code: string) {
  const { data, error } = await supabase.rpc("join_family_by_invite_code", {
    code: code.trim().toUpperCase(),
  });
  if (error) throw error;
  return data;
}

export async function renameFamilyGroup(
  supabase: SupabaseClient,
  familyId: string,
  name: string
) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Group name cannot be empty");
  const { error } = await supabase
    .from("families")
    .update({ name: trimmed })
    .eq("id", familyId);
  if (error) throw error;
}

export async function regenerateFamilyInviteCode(
  supabase: SupabaseClient,
  familyId: string
): Promise<string> {
  const nextCode = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "X");
  const { data, error } = await supabase
    .from("families")
    .update({ invite_code: nextCode })
    .eq("id", familyId)
    .select("invite_code")
    .single();
  if (error) throw error;
  return (data?.invite_code as string) || nextCode;
}

export async function removeFamilyMember(
  supabase: SupabaseClient,
  familyId: string,
  memberId: string
) {
  const { error } = await supabase.rpc("remove_family_member", {
    p_family_id: familyId,
    p_member_id: memberId,
  });
  if (error) throw error;
}

export async function leaveFamilyGroup(
  supabase: SupabaseClient,
  familyId: string,
  userId: string
) {
  const { error } = await supabase.rpc("leave_family_group", {
    p_family_id: familyId,
  });
  if (error) {
    // Graceful fallback if 0009_family_management.sql hasn't been run yet
    if (error.message?.includes("leave_family_group")) {
      const { error: delErr } = await supabase
        .from("family_members")
        .delete()
        .eq("family_id", familyId)
        .eq("user_id", userId);
      if (delErr) throw delErr;
      return;
    }
    throw error;
  }
}

export async function deleteFamilyGroup(
  supabase: SupabaseClient,
  familyId: string
) {
  const { error } = await supabase.rpc("delete_family_group", {
    p_family_id: familyId,
  });
  if (error) throw error;
}

export async function createLedgerRecord(
  supabase: SupabaseClient,
  input: {
    ownerId: string;
    familyId: string | null;
    name: string;
    icon: string;
    isShared: boolean;
    baseCurrency: CurrencyCode;
    defaultEntryCurrency: CurrencyCode;
    color: string;
    startDate?: string;
    endDate?: string;
  }
) {
  const inferredType: LedgerType = input.startDate || input.endDate ? "travel" : "daily";
  const { data, error } = await supabase
    .from("ledgers")
    .insert({
      owner_id: input.ownerId,
      family_id: input.isShared ? input.familyId : null,
      name: input.name,
      type: inferredType,
      is_shared: input.isShared && Boolean(input.familyId),
      base_currency: input.baseCurrency,
      default_entry_currency: input.defaultEntryCurrency,
      icon: input.icon || "book",
      color: input.color,
      start_date: input.startDate || null,
      end_date: input.endDate || null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateLedgerRecord(
  supabase: SupabaseClient,
  ledgerId: string,
  input: {
    familyId: string | null;
    name: string;
    icon: string;
    isShared: boolean;
    defaultEntryCurrency: CurrencyCode;
    color: string;
    startDate?: string;
    endDate?: string;
  }
) {
  const inferredType: LedgerType = input.startDate || input.endDate ? "travel" : "daily";
  const { data, error } = await supabase
    .from("ledgers")
    .update({
      name: input.name,
      type: inferredType,
      icon: input.icon || "book",
      color: input.color,
      default_entry_currency: input.defaultEntryCurrency,
      is_shared: input.isShared && Boolean(input.familyId),
      family_id: input.isShared ? input.familyId : null,
      start_date: input.startDate || null,
      end_date: input.endDate || null,
    })
    .eq("id", ledgerId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteLedgerRecord(supabase: SupabaseClient, ledgerId: string) {
  const { error } = await supabase.from("ledgers").delete().eq("id", ledgerId);
  if (error) throw error;
}

export async function updateLedgerSharing(
  supabase: SupabaseClient,
  ledgerId: string,
  isShared: boolean,
  familyId: string | null
) {
  const { error } = await supabase
    .from("ledgers")
    .update({
      is_shared: isShared && Boolean(familyId),
      family_id: isShared ? familyId : null,
    })
    .eq("id", ledgerId);
  if (error) throw error;
}

export async function createExpenseRecord(
  supabase: SupabaseClient,
  input: {
    ledgerId: string;
    categoryId: string;
    createdBy: string;
    paidBy: string;
    amount: number;
    currency: CurrencyCode;
    exchangeRate: number;
    expenseDate: string;
    title: string;
    note: string;
    location: string;
    paymentMethod: string;
    source: "manual" | "ai";
    installment?: InstallmentPlan | null;
    recurring?: RecurringPlan | null;
  }
) {
  const baseAmount = convertToBase(input.amount, input.exchangeRate);
  const insertPayload: Record<string, unknown> = {
    ledger_id: input.ledgerId,
    category_id: input.categoryId,
    created_by: input.createdBy,
    paid_by: input.paidBy,
    amount: input.amount,
    currency: input.currency,
    exchange_rate: input.exchangeRate,
    base_amount: baseAmount,
    expense_date: input.expenseDate,
    title: input.title,
    note: input.note,
    location: input.location,
    payment_method: input.paymentMethod || "cash",
    source: input.source,
  };
  if (input.installment) {
    insertPayload.installment = input.installment;
  }
  if (input.recurring) {
    insertPayload.recurring = input.recurring;
  }
  const { data, error } = await supabase
    .from("expenses")
    .insert(insertPayload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateExpenseRecord(
  supabase: SupabaseClient,
  expenseId: string,
  input: {
    ledgerId?: string;
    categoryId: string;
    paidBy: string;
    amount: number;
    currency: CurrencyCode;
    exchangeRate: number;
    expenseDate: string;
    title: string;
    note: string;
    location: string;
    paymentMethod: string;
    installment?: InstallmentPlan | null;
    hadInstallment?: boolean;
    recurring?: RecurringPlan | null;
    hadRecurring?: boolean;
  }
) {
  const baseAmount = convertToBase(input.amount, input.exchangeRate);
  const payload: Record<string, unknown> = {
    category_id: input.categoryId,
    paid_by: input.paidBy,
    amount: input.amount,
    currency: input.currency,
    exchange_rate: input.exchangeRate,
    base_amount: baseAmount,
    expense_date: input.expenseDate,
    title: input.title,
    note: input.note,
    location: input.location,
    payment_method: input.paymentMethod || "cash",
  };
  if (input.ledgerId) {
    payload.ledger_id = input.ledgerId;
  }
  if (input.installment || input.hadInstallment) {
    payload.installment = input.installment ?? null;
  }
  if (input.recurring || input.hadRecurring) {
    payload.recurring = input.recurring ?? null;
  }
  const { data, error } = await supabase
    .from("expenses")
    .update(payload)
    .eq("id", expenseId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteExpenseRecord(supabase: SupabaseClient, expenseId: string) {
  const { error } = await supabase.from("expenses").delete().eq("id", expenseId);
  if (error) throw error;
}

function isMissingDeletedAtColumn(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    /deleted_at/i.test(err.message || "")
  );
}

export async function softDeleteExpenseRecord(
  supabase: SupabaseClient,
  expenseId: string
): Promise<string> {
  const deletedAt = new Date().toISOString();
  const { error } = await supabase
    .from("expenses")
    .update({ deleted_at: deletedAt })
    .eq("id", expenseId);
  if (error) {
    if (isMissingDeletedAtColumn(error)) {
      await deleteExpenseRecord(supabase, expenseId);
      return deletedAt;
    }
    throw error;
  }
  return deletedAt;
}

export async function restoreExpenseRecord(supabase: SupabaseClient, expenseId: string) {
  const { error } = await supabase
    .from("expenses")
    .update({ deleted_at: null })
    .eq("id", expenseId);
  if (error) throw error;
}

export async function softDeleteLedgerRecord(
  supabase: SupabaseClient,
  ledgerId: string
): Promise<string> {
  const deletedAt = new Date().toISOString();
  const { error } = await supabase
    .from("ledgers")
    .update({ deleted_at: deletedAt })
    .eq("id", ledgerId);
  if (error) {
    if (isMissingDeletedAtColumn(error)) {
      await deleteLedgerRecord(supabase, ledgerId);
      return deletedAt;
    }
    throw error;
  }
  return deletedAt;
}

export async function restoreLedgerRecord(supabase: SupabaseClient, ledgerId: string) {
  const { error } = await supabase
    .from("ledgers")
    .update({ deleted_at: null })
    .eq("id", ledgerId);
  if (error) throw error;
}

export async function softDeleteLoanRecord(
  supabase: SupabaseClient,
  loanId: string
): Promise<string> {
  const deletedAt = new Date().toISOString();
  const { error } = await supabase
    .from("loans")
    .update({ deleted_at: deletedAt })
    .eq("id", loanId);
  if (error) {
    if (isMissingDeletedAtColumn(error)) {
      await deleteLoanRecord(supabase, loanId);
      return deletedAt;
    }
    throw error;
  }
  return deletedAt;
}

export async function restoreLoanRecord(supabase: SupabaseClient, loanId: string) {
  const { error } = await supabase
    .from("loans")
    .update({ deleted_at: null })
    .eq("id", loanId);
  if (error) throw error;
}

export async function purgeExpiredTrashRecords(
  supabase: SupabaseClient,
  days = TRASH_RETENTION_DAYS
) {
  const cutoffIso = new Date(Date.now() - days * 86_400_000).toISOString();
  await Promise.all([
    supabase.from("expenses").delete().not("deleted_at", "is", null).lt("deleted_at", cutoffIso),
    supabase.from("loans").delete().not("deleted_at", "is", null).lt("deleted_at", cutoffIso),
    supabase.from("ledgers").delete().not("deleted_at", "is", null).lt("deleted_at", cutoffIso),
    supabase.from("incomes").delete().not("deleted_at", "is", null).lt("deleted_at", cutoffIso),
  ]);
}

export async function updateExpenseRecurring(
  supabase: SupabaseClient,
  expenseId: string,
  recurring: RecurringPlan | null
) {
  const { error } = await supabase
    .from("expenses")
    .update({ recurring })
    .eq("id", expenseId);
  if (error) throw error;
}

export async function createLoanRecord(
  supabase: SupabaseClient,
  input: LoanFormInput & { ownerId: string; familyId: string | null }
) {
  const payload: Record<string, unknown> = {
    owner_id: input.ownerId,
    family_id: input.isShared ? input.familyId : null,
    is_shared: input.isShared && Boolean(input.familyId),
    ledger_id: null,
    category_id: input.categoryId,
    created_by: input.ownerId,
    paid_by: input.paidById ?? input.ownerId,
    name: input.name,
    principal: input.principal,
    currency: input.currency,
    exchange_rate: input.exchangeRate,
    annual_rate: input.annualRate,
    term_months: input.termMonths,
    grace_months: input.graceMonths,
    repayment_method: input.repaymentMethod,
    start_date: input.startDate,
    billing_day: input.billingDay,
    handling_fee: input.handlingFee,
    payment_method: input.paymentMethod || "cash",
    note: input.note,
  };
  if (input.rateChanges && input.rateChanges.length > 0) {
    payload.rate_changes = input.rateChanges;
  }
  const { data, error } = await supabase
    .from("loans")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateLoanRecord(
  supabase: SupabaseClient,
  loanId: string,
  input: LoanFormInput & {
    familyId: string | null;
    fallbackPaidBy: string;
    hadRateChanges?: boolean;
  }
) {
  const payload: Record<string, unknown> = {
    family_id: input.isShared ? input.familyId : null,
    is_shared: input.isShared && Boolean(input.familyId),
    category_id: input.categoryId,
    paid_by: input.paidById ?? input.fallbackPaidBy,
    name: input.name,
    principal: input.principal,
    currency: input.currency,
    exchange_rate: input.exchangeRate,
    annual_rate: input.annualRate,
    term_months: input.termMonths,
    grace_months: input.graceMonths,
    repayment_method: input.repaymentMethod,
    start_date: input.startDate,
    billing_day: input.billingDay,
    handling_fee: input.handlingFee,
    payment_method: input.paymentMethod || "cash",
    note: input.note,
  };
  if ((input.rateChanges && input.rateChanges.length > 0) || input.hadRateChanges) {
    payload.rate_changes = input.rateChanges ?? [];
  }
  const { data, error } = await supabase
    .from("loans")
    .update(payload)
    .eq("id", loanId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateLoanRateChanges(
  supabase: SupabaseClient,
  loanId: string,
  rateChanges: LoanRateChange[]
) {
  const { error } = await supabase
    .from("loans")
    .update({ rate_changes: rateChanges })
    .eq("id", loanId);
  if (error) throw error;
}

export async function updateLoanSharing(
  supabase: SupabaseClient,
  loanId: string,
  isShared: boolean,
  familyId: string | null
) {
  const { error } = await supabase
    .from("loans")
    .update({
      is_shared: isShared && Boolean(familyId),
      family_id: isShared ? familyId : null,
    })
    .eq("id", loanId);
  if (error) throw error;
}

export async function deleteLoanRecord(supabase: SupabaseClient, loanId: string) {
  const { error } = await supabase.from("loans").delete().eq("id", loanId);
  if (error) throw error;
}

export async function createIncomeRecord(
  supabase: SupabaseClient,
  input: IncomeFormInput & {
    ownerId: string;
    familyId: string | null;
    source: "manual" | "ai";
  }
) {
  const totals = computeIncomeTotals(
    input.baseAmountRaw,
    input.earnings,
    input.deductions,
    input.exchangeRate
  );
  const payload: Record<string, unknown> = {
    ledger_id: input.ledgerId,
    owner_id: input.ownerId,
    created_by: input.ownerId,
    family_id: input.isShared ? input.familyId : null,
    is_shared: Boolean(input.isShared) && Boolean(input.familyId),
    income_type: input.incomeType,
    title: input.title,
    payer: input.payer,
    deposit_account: input.depositAccount,
    received_by: input.receivedById ?? input.ownerId,
    income_date: input.incomeDate,
    currency: input.currency,
    exchange_rate: input.exchangeRate,
    base_amount_raw: totals.baseAmountRaw,
    earnings: input.earnings,
    deductions: input.deductions,
    gross_amount: totals.grossAmount,
    net_amount: totals.netAmount,
    base_net_amount: totals.baseNetAmount,
    recurring: input.recurring ?? null,
    note: input.note,
    source: input.source,
  };
  let res = await supabase
    .from("incomes")
    .insert(payload)
    .select("*")
    .single();
  if (res.error && res.error.message?.includes("ledger_id")) {
    const { ledger_id: _omitted, ...legacyPayload } = payload;
    void _omitted;
    res = await supabase
      .from("incomes")
      .insert(legacyPayload)
      .select("*")
      .single();
  }
  if (res.error) throw res.error;
  return res.data;
}

export async function updateIncomeRecord(
  supabase: SupabaseClient,
  incomeId: string,
  input: IncomeFormInput & {
    familyId: string | null;
    fallbackReceivedBy: string;
  }
) {
  const totals = computeIncomeTotals(
    input.baseAmountRaw,
    input.earnings,
    input.deductions,
    input.exchangeRate
  );
  const payload: Record<string, unknown> = {
    ledger_id: input.ledgerId,
    family_id: input.isShared ? input.familyId : null,
    is_shared: Boolean(input.isShared) && Boolean(input.familyId),
    income_type: input.incomeType,
    title: input.title,
    payer: input.payer,
    deposit_account: input.depositAccount,
    received_by: input.receivedById ?? input.fallbackReceivedBy,
    income_date: input.incomeDate,
    currency: input.currency,
    exchange_rate: input.exchangeRate,
    base_amount_raw: totals.baseAmountRaw,
    earnings: input.earnings,
    deductions: input.deductions,
    gross_amount: totals.grossAmount,
    net_amount: totals.netAmount,
    base_net_amount: totals.baseNetAmount,
    recurring: input.recurring ?? null,
    note: input.note,
    updated_at: new Date().toISOString(),
  };
  let res = await supabase
    .from("incomes")
    .update(payload)
    .eq("id", incomeId)
    .select("*")
    .single();
  if (res.error && res.error.message?.includes("ledger_id")) {
    const { ledger_id: _omitted, ...legacyPayload } = payload;
    void _omitted;
    res = await supabase
      .from("incomes")
      .update(legacyPayload)
      .eq("id", incomeId)
      .select("*")
      .single();
  }
  if (res.error) throw res.error;
  return res.data;
}

export async function softDeleteIncomeRecord(
  supabase: SupabaseClient,
  incomeId: string
): Promise<string> {
  const deletedAt = new Date().toISOString();
  const { error } = await supabase
    .from("incomes")
    .update({ deleted_at: deletedAt })
    .eq("id", incomeId);
  if (error) throw error;
  return deletedAt;
}

export async function restoreIncomeRecord(supabase: SupabaseClient, incomeId: string) {
  const { error } = await supabase
    .from("incomes")
    .update({ deleted_at: null })
    .eq("id", incomeId);
  if (error) throw error;
}

export async function deleteIncomeRecord(supabase: SupabaseClient, incomeId: string) {
  const { error } = await supabase.from("incomes").delete().eq("id", incomeId);
  if (error) throw error;
}

export async function createIncomeTemplateRecord(
  supabase: SupabaseClient,
  ownerId: string,
  input: IncomeTemplateInput
): Promise<IncomeTemplate> {
  const rowPayload: Record<string, unknown> = {
    owner_id: ownerId,
    ledger_id: input.ledgerId ?? null,
    name: input.name.trim(),
    income_type: input.incomeType,
    title: input.title,
    payer: input.payer,
    deposit_account: input.depositAccount,
    currency: input.currency,
    base_amount_raw: input.baseAmountRaw,
    earnings: input.earnings,
    deductions: input.deductions,
    is_shared: Boolean(input.isShared),
  };
  let res = await supabase
    .from("income_templates")
    .insert(rowPayload)
    .select("*")
    .single();
  if (res.error && res.error.message?.includes("ledger_id")) {
    const { ledger_id: _omitted, ...legacyRow } = rowPayload;
    void _omitted;
    res = await supabase
      .from("income_templates")
      .insert(legacyRow)
      .select("*")
      .single();
  }
  if (res.error) throw res.error;
  const data = res.data;
  return {
    id: String(data.id),
    ledgerId: typeof data.ledger_id === "string" ? data.ledger_id : null,
    ownerId: data.owner_id ?? undefined,
    name: String(data.name),
    incomeType: normalizeIncomeType(data.income_type),
    title: typeof data.title === "string" ? data.title : "",
    payer: typeof data.payer === "string" ? data.payer : "",
    depositAccount: typeof data.deposit_account === "string" ? data.deposit_account : "",
    currency: (data.currency as CurrencyCode) || "TWD",
    baseAmountRaw: Number(data.base_amount_raw) || 0,
    earnings: normalizeIncomeLineItems(data.earnings),
    deductions: normalizeIncomeLineItems(data.deductions),
    isShared: Boolean(data.is_shared),
  };
}

export async function deleteIncomeTemplateRecord(
  supabase: SupabaseClient,
  templateId: string
) {
  const { error } = await supabase.from("income_templates").delete().eq("id", templateId);
  if (error) throw error;
}

export async function updateProfileAvatar(
  supabase: SupabaseClient,
  userId: string,
  avatarUrl: string | null
) {
  const { error } = await supabase
    .from("profiles")
    .update({ avatar_url: avatarUrl })
    .eq("id", userId);
  if (error) throw error;
}

export async function updateProfileDisplayName(
  supabase: SupabaseClient,
  userId: string,
  displayName: string
) {
  const trimmed = displayName.trim();
  if (!trimmed) throw new Error("Display name cannot be empty");

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: trimmed })
    .eq("id", userId);
  if (error) throw error;

  await supabase.auth.updateUser({
    data: { display_name: trimmed },
  });
}

export async function updateProfileExcludedLedgers(
  supabase: SupabaseClient,
  userId: string,
  excludedLedgerIds: string[]
) {
  const { error } = await supabase
    .from("profiles")
    .update({ excluded_ledger_ids: excludedLedgerIds })
    .eq("id", userId);
  if (error) throw error;
}

export async function updateProfileLedgerOrder(
  supabase: SupabaseClient,
  userId: string,
  ledgerOrder: string[]
) {
  const { error } = await supabase
    .from("profiles")
    .update({ ledger_order: ledgerOrder })
    .eq("id", userId);
  if (error) throw error;
}

export async function updateProfileLoanOrder(
  supabase: SupabaseClient,
  userId: string,
  loanOrder: string[]
) {
  const { error } = await supabase
    .from("profiles")
    .update({ loan_order: loanOrder })
    .eq("id", userId);
  if (error) throw error;
}

export async function updateProfilePaymentMethods(
  supabase: SupabaseClient,
  userId: string,
  paymentMethods: PaymentMethodItem[]
) {
  const { error } = await supabase
    .from("profiles")
    .update({ payment_methods: paymentMethods })
    .eq("id", userId);
  if (error) throw error;
}

export async function updateProfileActiveSession(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string | null
): Promise<boolean> {
  const { error } = await supabase
    .from("profiles")
    .update({ active_session_id: sessionId })
    .eq("id", userId);
  // Gracefully ignore when SQL migration 0016 hasn't been applied yet
  if (error && error.message?.includes("active_session_id")) {
    return false;
  }
  return !error;
}

export async function fetchProfileActiveSession(
  supabase: SupabaseClient,
  userId: string
): Promise<string | null | undefined> {
  const { data, error } = await supabase
    .from("profiles")
    .select("active_session_id")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    // Column not yet migrated or transient error => do not falsely kick out
    return undefined;
  }
  if (!data) return null;
  const raw = (data as Record<string, unknown>).active_session_id;
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
}

export async function createCategoryRecord(
  supabase: SupabaseClient,
  userId: string,
  familyId: string | null,
  input: CategoryFormInput
): Promise<Category> {
  const trimmed = input.name.trim();
  const slug = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const { data, error } = await supabase
    .from("categories")
    .insert({
      owner_id: userId,
      family_id: familyId,
      slug,
      name_zh: trimmed,
      name_en: trimmed,
      icon: input.emoji.trim() || "✨",
      color: input.color || "#64748b",
      sort_order: 100,
      is_system: false,
    })
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    slug: data.slug ?? undefined,
    nameZh: data.name_zh,
    nameEn: data.name_en,
    emoji: data.icon || "✨",
    color: data.color || "#64748b",
    isSystem: false,
    ownerId: data.owner_id ?? undefined,
    familyId: data.family_id ?? null,
  };
}

export async function updateCategoryRecord(
  supabase: SupabaseClient,
  categoryId: string,
  input: CategoryFormInput
): Promise<Category> {
  const trimmed = input.name.trim();
  const { data, error } = await supabase
    .from("categories")
    .update({
      name_zh: trimmed,
      name_en: trimmed,
      icon: input.emoji.trim() || "✨",
      color: input.color || "#64748b",
    })
    .eq("id", categoryId)
    .select("*")
    .single();
  if (error) throw error;
  return {
    id: data.id,
    slug: data.slug ?? undefined,
    nameZh: data.name_zh,
    nameEn: data.name_en,
    emoji: data.icon || "✨",
    color: data.color || "#64748b",
    isSystem: false,
    ownerId: data.owner_id ?? undefined,
    familyId: data.family_id ?? null,
  };
}

export async function deleteCategoryRecord(
  supabase: SupabaseClient,
  categoryId: string
) {
  const { error } = await supabase.from("categories").delete().eq("id", categoryId);
  if (error) throw error;
}

export async function updateProfileLocale(
  supabase: SupabaseClient,
  userId: string,
  locale: Locale
) {
  await supabase
    .from("profiles")
    .update({ preferred_locale: locale })
    .eq("id", userId);
}

export async function createCommentRecord(
  supabase: SupabaseClient,
  input: {
    targetType: CommentTargetType;
    targetId: string;
    authorId: string;
    body: string;
  }
) {
  const trimmed = input.body.trim();
  const { data, error } = await supabase
    .from("item_comments")
    .insert({
      target_type: input.targetType,
      target_id: input.targetId,
      author_id: input.authorId,
      body: trimmed,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateCommentRecord(
  supabase: SupabaseClient,
  commentId: string,
  body: string
) {
  const trimmed = body.trim();
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("item_comments")
    .update({
      body: trimmed,
      edited_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", commentId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCommentRecord(
  supabase: SupabaseClient,
  commentId: string
) {
  const { error } = await supabase.from("item_comments").delete().eq("id", commentId);
  if (error) throw error;
}

export async function toggleCommentReactionRecord(
  supabase: SupabaseClient,
  commentId: string,
  emoji: CommentReactionEmoji
): Promise<Record<string, string[]>> {
  const { data, error } = await supabase.rpc("toggle_comment_reaction", {
    p_comment_id: commentId,
    p_emoji: emoji,
  });
  if (error) throw error;
  return normalizeCommentReactions(data);
}
