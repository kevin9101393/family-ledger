import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Category,
  Expense,
  FamilyInfo,
  InstallmentPlan,
  Ledger,
  LedgerType,
  Locale,
  MemberProfile,
  PaymentMethodItem,
  RecurringPlan,
} from "@/types/ledger";
import type { CurrencyCode } from "@/lib/currency";
import { convertToBase } from "@/lib/currency";
import { normalizeInstallmentPlan } from "@/lib/installments";
import { normalizeRecurringPlan } from "@/lib/recurring";

export interface WorkspaceSnapshot {
  userId: string;
  userEmail: string;
  profile: MemberProfile & {
    preferredLocale: Locale;
    defaultCurrency: CurrencyCode;
    excludedLedgerIds: string[];
    paymentMethods: PaymentMethodItem[];
  };
  family: FamilyInfo | null;
  ledgers: Ledger[];
  categories: Category[];
  expenses: Expense[];
}

function formatDateRange(start?: string | null, end?: string | null): string | undefined {
  if (!start && !end) return undefined;
  const s = start ? start.replaceAll("-", "/") : "";
  const e = end ? end.slice(5).replaceAll("-", "/") : "";
  if (s && e) return `${s} – ${e}`;
  return s || e;
}

export async function fetchWorkspaceData(
  supabase: SupabaseClient
): Promise<WorkspaceSnapshot | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profileRow }, { data: membershipRows }, { data: ledgerRows }, { data: categoryRows }] =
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

  const ledgers: Ledger[] = (ledgerRows ?? []).map((row) => ({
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
  }));

  const categories: Category[] = (categoryRows ?? []).map((row) => ({
    id: row.id,
    slug: row.slug ?? undefined,
    nameZh: row.name_zh,
    nameEn: row.name_en,
    emoji: row.icon || "✨",
    color: row.color || "#64748b",
  }));

  const ledgerIds = ledgers.map((l) => l.id);
  let expenses: Expense[] = [];

  if (ledgerIds.length > 0) {
    const { data: expenseRows } = await supabase
      .from("expenses")
      .select("*")
      .in("ledger_id", ledgerIds)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300);

    expenses = (expenseRows ?? []).map((row) => {
      const hasTitle = typeof row.title === "string" && row.title.trim().length > 0;
      return {
        id: row.id,
        ledgerId: row.ledger_id,
        categoryId: row.category_id ?? categories[categories.length - 1]?.id ?? "other",
        amount: Number(row.amount),
        currency: row.currency,
        exchangeRate: Number(row.exchange_rate),
        baseAmount: Number(row.base_amount),
        expenseDate: row.expense_date,
        title: hasTitle ? row.title : row.note || "",
        note: hasTitle ? row.note || "" : "",
        location: typeof row.location === "string" ? row.location : "",
        paymentMethod:
          typeof row.payment_method === "string" && row.payment_method.trim()
            ? row.payment_method
            : "cash",
        paidBy: profileNameMap.get(row.paid_by) ?? "Member",
        paidById: row.paid_by,
        source: row.source === "ai" ? "ai" : "manual",
        installment: normalizeInstallmentPlan(row.installment, row.expense_date),
        recurring: normalizeRecurringPlan(row.recurring, row.expense_date),
      };
    });
  }

  const rawExcluded = profileRow?.excluded_ledger_ids;
  const excludedLedgerIds: string[] = Array.isArray(rawExcluded)
    ? rawExcluded.filter((v): v is string => typeof v === "string")
    : [];

  const rawMethods = profileRow?.payment_methods;
  const paymentMethods: PaymentMethodItem[] = Array.isArray(rawMethods)
    ? rawMethods.filter(
        (m): m is PaymentMethodItem =>
          typeof m === "object" &&
          m !== null &&
          typeof (m as PaymentMethodItem).id === "string" &&
          typeof (m as PaymentMethodItem).name === "string"
      )
    : [];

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
      paymentMethods,
    },
    family,
    ledgers,
    categories,
    expenses,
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
