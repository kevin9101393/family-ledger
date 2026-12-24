import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrencyCode } from "@/lib/currency";
import {
  createCommentRecord,
  createExpenseRecord,
  createIncomeRecord,
  createIncomeTemplateRecord,
  createLedgerRecord,
  createLoanRecord,
  deleteCommentRecord,
  deleteIncomeTemplateRecord,
  softDeleteExpenseRecord,
  softDeleteIncomeRecord,
  softDeleteLedgerRecord,
  softDeleteLoanRecord,
  toggleCommentReactionRecord,
  updateCommentRecord,
  updateExpenseRecord,
  updateExpenseRecurring,
  updateIncomeRecord,
  updateLedgerRecord,
  updateLoanRecord,
  type WorkspaceSnapshot,
} from "@/lib/supabase/repository";
import type {
  CommentReactionEmoji,
  CommentTargetType,
  IncomeFormInput,
  IncomeTemplateInput,
  InstallmentPlan,
  LoanFormInput,
  RecurringPlan,
} from "@/types/ledger";

export const OFFLINE_SNAPSHOT_KEY = "fl-offline-snapshot-v1";
export const OFFLINE_QUEUE_KEY = "fl-offline-queue-v1";

interface PersistedSnapshotEnvelope {
  version: 1;
  savedAt: number;
  snapshot: WorkspaceSnapshot;
}

export type OfflineMutation =
  | {
      id: string;
      createdAt: number;
      type: "ledger:create";
      tempId: string;
      payload: {
        name: string;
        icon: string;
        isShared: boolean;
        baseCurrency: CurrencyCode;
        defaultEntryCurrency: CurrencyCode;
        color: string;
        startDate?: string;
        endDate?: string;
      };
    }
  | {
      id: string;
      createdAt: number;
      type: "ledger:update";
      ledgerId: string;
      payload: {
        name: string;
        icon: string;
        isShared: boolean;
        defaultEntryCurrency: CurrencyCode;
        color: string;
        startDate?: string;
        endDate?: string;
      };
    }
  | {
      id: string;
      createdAt: number;
      type: "ledger:delete";
      ledgerId: string;
    }
  | {
      id: string;
      createdAt: number;
      type: "expense:create";
      tempId: string;
      payload: {
        ledgerId: string;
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
        source: "manual" | "ai";
        installment?: InstallmentPlan | null;
        recurring?: RecurringPlan | null;
      };
    }
  | {
      id: string;
      createdAt: number;
      type: "expense:update";
      expenseId: string;
      payload: {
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
      };
    }
  | {
      id: string;
      createdAt: number;
      type: "expense:recurring";
      expenseId: string;
      recurring: RecurringPlan | null;
    }
  | {
      id: string;
      createdAt: number;
      type: "expense:delete";
      expenseId: string;
    }
  | {
      id: string;
      createdAt: number;
      type: "loan:create";
      tempId: string;
      payload: LoanFormInput;
    }
  | {
      id: string;
      createdAt: number;
      type: "loan:update";
      loanId: string;
      payload: LoanFormInput & { hadRateChanges?: boolean };
    }
  | {
      id: string;
      createdAt: number;
      type: "loan:delete";
      loanId: string;
    }
  | {
      id: string;
      createdAt: number;
      type: "income:create";
      tempId: string;
      payload: IncomeFormInput & { source: "manual" | "ai" };
    }
  | {
      id: string;
      createdAt: number;
      type: "income:update";
      incomeId: string;
      payload: IncomeFormInput;
    }
  | {
      id: string;
      createdAt: number;
      type: "income:delete";
      incomeId: string;
    }
  | {
      id: string;
      createdAt: number;
      type: "income_template:create";
      tempId: string;
      payload: IncomeTemplateInput;
    }
  | {
      id: string;
      createdAt: number;
      type: "income_template:delete";
      templateId: string;
    }
  | {
      id: string;
      createdAt: number;
      type: "comment:create";
      tempId: string;
      payload: {
        targetType: CommentTargetType;
        targetId: string;
        body: string;
      };
    }
  | {
      id: string;
      createdAt: number;
      type: "comment:update";
      commentId: string;
      body: string;
    }
  | {
      id: string;
      createdAt: number;
      type: "comment:delete";
      commentId: string;
    }
  | {
      id: string;
      createdAt: number;
      type: "comment:react";
      commentId: string;
      emoji: CommentReactionEmoji;
    };

export type NewOfflineMutation =
  | Omit<Extract<OfflineMutation, { type: "ledger:create" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "ledger:update" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "ledger:delete" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "expense:create" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "expense:update" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "expense:recurring" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "expense:delete" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "loan:create" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "loan:update" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "loan:delete" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "income:create" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "income:update" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "income:delete" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "income_template:create" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "income_template:delete" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "comment:create" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "comment:update" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "comment:delete" }>, "id" | "createdAt">
  | Omit<Extract<OfflineMutation, { type: "comment:react" }>, "id" | "createdAt">;

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (typeof err === "object" && err !== null) {
    const record = err as { name?: unknown; status?: unknown; __isAuthError?: unknown };
    if (record.name === "AuthRetryableFetchError") return true;
    if (record.__isAuthError && record.status === 0) return true;
  }
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === "object" && err !== null && "message" in err
        ? `${String((err as { name?: unknown }).name ?? "")} ${String((err as { message?: unknown }).message ?? "")}`
        : typeof err === "string"
          ? err
          : "";
  return /failed to fetch|networkerror|load failed|fetch failed|network request failed|internet_disconnected|err_network|offline|network\s+error|aborterror|timed?\s*out|authretryablefetcherror/i.test(
    msg
  );
}

export function saveOfflineSnapshot(snapshot: WorkspaceSnapshot): void {
  if (typeof window === "undefined") return;
  const envelope: PersistedSnapshotEnvelope = {
    version: 1,
    savedAt: Date.now(),
    snapshot,
  };
  try {
    window.localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(envelope));
  } catch {
    // Retry without large inline avatar data URLs if storage quota is tight
    try {
      const compact: WorkspaceSnapshot = {
        ...snapshot,
        profile: { ...snapshot.profile, avatarUrl: null },
        family: snapshot.family
          ? {
              ...snapshot.family,
              members: snapshot.family.members.map((m) => ({ ...m, avatarUrl: null })),
            }
          : null,
      };
      window.localStorage.setItem(
        OFFLINE_SNAPSHOT_KEY,
        JSON.stringify({ version: 1, savedAt: Date.now(), snapshot: compact })
      );
    } catch {
      // ignore quota failure
    }
  }
}

export function loadOfflineSnapshot(): WorkspaceSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSnapshotEnvelope>;
    const snap = parsed?.snapshot;
    if (
      !snap ||
      typeof snap.userId !== "string" ||
      !Array.isArray(snap.ledgers) ||
      !Array.isArray(snap.expenses) ||
      !Array.isArray(snap.loans)
    ) {
      return null;
    }
    return snap;
  } catch {
    return null;
  }
}

export function getOfflineQueue(): OfflineMutation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineMutation[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(queue: OfflineMutation[]): void {
  if (typeof window === "undefined") return;
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearOfflineQueue(): void {
  saveOfflineQueue([]);
}

export function clearOfflineStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(OFFLINE_SNAPSHOT_KEY);
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // ignore
  }
}

function makeMutationId(): string {
  return `mut-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function enqueueOfflineMutation(input: NewOfflineMutation): OfflineMutation[] {
  const queue = getOfflineQueue();
  const next: OfflineMutation[] = [...queue];

  // Smart compaction for edits/deletes on items created while offline (temp-* IDs)
  if (input.type === "expense:update") {
    if (input.expenseId.startsWith("temp-")) {
      const idx = next.findIndex(
        (m) => m.type === "expense:create" && m.tempId === input.expenseId
      );
      if (idx !== -1) {
        const existing = next[idx] as Extract<OfflineMutation, { type: "expense:create" }>;
        next[idx] = {
          ...existing,
          payload: {
            ...existing.payload,
            ledgerId: input.payload.ledgerId ?? existing.payload.ledgerId,
            categoryId: input.payload.categoryId,
            paidBy: input.payload.paidBy,
            amount: input.payload.amount,
            currency: input.payload.currency,
            exchangeRate: input.payload.exchangeRate,
            expenseDate: input.payload.expenseDate,
            title: input.payload.title,
            note: input.payload.note,
            location: input.payload.location,
            paymentMethod: input.payload.paymentMethod,
            installment: input.payload.installment ?? null,
            recurring: input.payload.recurring ?? null,
          },
        };
        saveOfflineQueue(next);
        return next;
      }
    } else {
      const idx = next.findIndex(
        (m) => m.type === "expense:update" && m.expenseId === input.expenseId
      );
      if (idx !== -1) {
        next[idx] = {
          ...(next[idx] as Extract<OfflineMutation, { type: "expense:update" }>),
          payload: input.payload,
          createdAt: Date.now(),
        };
        saveOfflineQueue(next);
        return next;
      }
    }
  } else if (input.type === "expense:recurring") {
    if (input.expenseId.startsWith("temp-")) {
      const idx = next.findIndex(
        (m) => m.type === "expense:create" && m.tempId === input.expenseId
      );
      if (idx !== -1) {
        const existing = next[idx] as Extract<OfflineMutation, { type: "expense:create" }>;
        next[idx] = {
          ...existing,
          payload: { ...existing.payload, recurring: input.recurring },
        };
        saveOfflineQueue(next);
        return next;
      }
    } else {
      const idx = next.findIndex(
        (m) => m.type === "expense:recurring" && m.expenseId === input.expenseId
      );
      if (idx !== -1) {
        next[idx] = {
          ...(next[idx] as Extract<OfflineMutation, { type: "expense:recurring" }>),
          recurring: input.recurring,
          createdAt: Date.now(),
        };
        saveOfflineQueue(next);
        return next;
      }
    }
  } else if (input.type === "expense:delete") {
    if (input.expenseId.startsWith("temp-")) {
      const filtered = next.filter(
        (m) =>
          !(
            (m.type === "expense:create" && m.tempId === input.expenseId) ||
            ((m.type === "expense:update" || m.type === "expense:recurring") &&
              m.expenseId === input.expenseId)
          )
      );
      saveOfflineQueue(filtered);
      return filtered;
    }
  } else if (input.type === "ledger:update") {
    if (input.ledgerId.startsWith("temp-")) {
      const idx = next.findIndex(
        (m) => m.type === "ledger:create" && m.tempId === input.ledgerId
      );
      if (idx !== -1) {
        const existing = next[idx] as Extract<OfflineMutation, { type: "ledger:create" }>;
        next[idx] = {
          ...existing,
          payload: {
            ...existing.payload,
            ...input.payload,
          },
        };
        saveOfflineQueue(next);
        return next;
      }
    } else {
      const idx = next.findIndex(
        (m) => m.type === "ledger:update" && m.ledgerId === input.ledgerId
      );
      if (idx !== -1) {
        next[idx] = {
          ...(next[idx] as Extract<OfflineMutation, { type: "ledger:update" }>),
          payload: input.payload,
          createdAt: Date.now(),
        };
        saveOfflineQueue(next);
        return next;
      }
    }
  } else if (input.type === "ledger:delete") {
    if (input.ledgerId.startsWith("temp-")) {
      const filtered = next.filter((m) => {
        if (m.type === "ledger:create" && m.tempId === input.ledgerId) return false;
        if (m.type === "ledger:update" && m.ledgerId === input.ledgerId) return false;
        if (m.type === "expense:create" && m.payload.ledgerId === input.ledgerId) return false;
        if (m.type === "income:create" && m.payload.ledgerId === input.ledgerId) return false;
        return true;
      });
      saveOfflineQueue(filtered);
      return filtered;
    }
  } else if (input.type === "loan:update") {
    if (input.loanId.startsWith("temp-")) {
      const idx = next.findIndex(
        (m) => m.type === "loan:create" && m.tempId === input.loanId
      );
      if (idx !== -1) {
        const existing = next[idx] as Extract<OfflineMutation, { type: "loan:create" }>;
        const { hadRateChanges: _ignored, ...restLoanInput } = input.payload;
        void _ignored;
        next[idx] = {
          ...existing,
          payload: restLoanInput,
        };
        saveOfflineQueue(next);
        return next;
      }
    } else {
      const idx = next.findIndex(
        (m) => m.type === "loan:update" && m.loanId === input.loanId
      );
      if (idx !== -1) {
        next[idx] = {
          ...(next[idx] as Extract<OfflineMutation, { type: "loan:update" }>),
          payload: input.payload,
          createdAt: Date.now(),
        };
        saveOfflineQueue(next);
        return next;
      }
    }
  } else if (input.type === "loan:delete") {
    if (input.loanId.startsWith("temp-")) {
      const filtered = next.filter(
        (m) =>
          !(
            (m.type === "loan:create" && m.tempId === input.loanId) ||
            (m.type === "loan:update" && m.loanId === input.loanId)
          )
      );
      saveOfflineQueue(filtered);
      return filtered;
    }
  } else if (input.type === "income:update") {
    if (input.incomeId.startsWith("temp-")) {
      const idx = next.findIndex(
        (m) => m.type === "income:create" && m.tempId === input.incomeId
      );
      if (idx !== -1) {
        const existing = next[idx] as Extract<OfflineMutation, { type: "income:create" }>;
        next[idx] = {
          ...existing,
          payload: { ...input.payload, source: existing.payload.source },
        };
        saveOfflineQueue(next);
        return next;
      }
    } else {
      const idx = next.findIndex(
        (m) => m.type === "income:update" && m.incomeId === input.incomeId
      );
      if (idx !== -1) {
        next[idx] = {
          ...(next[idx] as Extract<OfflineMutation, { type: "income:update" }>),
          payload: input.payload,
          createdAt: Date.now(),
        };
        saveOfflineQueue(next);
        return next;
      }
    }
  } else if (input.type === "income:delete") {
    if (input.incomeId.startsWith("temp-")) {
      const filtered = next.filter(
        (m) =>
          !(
            (m.type === "income:create" && m.tempId === input.incomeId) ||
            (m.type === "income:update" && m.incomeId === input.incomeId)
          )
      );
      saveOfflineQueue(filtered);
      return filtered;
    }
  } else if (input.type === "income_template:delete") {
    if (input.templateId.startsWith("temp-")) {
      const filtered = next.filter(
        (m) => !(m.type === "income_template:create" && m.tempId === input.templateId)
      );
      saveOfflineQueue(filtered);
      return filtered;
    }
  } else if (input.type === "comment:update") {
    if (input.commentId.startsWith("temp-")) {
      const idx = next.findIndex(
        (m) => m.type === "comment:create" && m.tempId === input.commentId
      );
      if (idx !== -1) {
        const existing = next[idx] as Extract<OfflineMutation, { type: "comment:create" }>;
        next[idx] = {
          ...existing,
          payload: { ...existing.payload, body: input.body },
        };
        saveOfflineQueue(next);
        return next;
      }
    } else {
      const idx = next.findIndex(
        (m) => m.type === "comment:update" && m.commentId === input.commentId
      );
      if (idx !== -1) {
        next[idx] = {
          ...(next[idx] as Extract<OfflineMutation, { type: "comment:update" }>),
          body: input.body,
          createdAt: Date.now(),
        };
        saveOfflineQueue(next);
        return next;
      }
    }
  } else if (input.type === "comment:delete") {
    if (input.commentId.startsWith("temp-")) {
      const filtered = next.filter(
        (m) =>
          !(
            (m.type === "comment:create" && m.tempId === input.commentId) ||
            (m.type === "comment:update" && m.commentId === input.commentId) ||
            (m.type === "comment:react" && m.commentId === input.commentId)
          )
      );
      saveOfflineQueue(filtered);
      return filtered;
    }
  }

  const record = {
    ...input,
    id: makeMutationId(),
    createdAt: Date.now(),
  } as OfflineMutation;

  next.push(record);
  saveOfflineQueue(next);
  return next;
}

function remapMutationIds(
  mutation: OfflineMutation,
  idMap: Map<string, string>
): OfflineMutation {
  const resolve = (id: string) => idMap.get(id) ?? id;
  switch (mutation.type) {
    case "ledger:create":
    case "loan:create":
      return mutation;
    case "ledger:update":
      return { ...mutation, ledgerId: resolve(mutation.ledgerId) };
    case "ledger:delete":
      return { ...mutation, ledgerId: resolve(mutation.ledgerId) };
    case "expense:create":
      return {
        ...mutation,
        payload: {
          ...mutation.payload,
          ledgerId: resolve(mutation.payload.ledgerId),
        },
      };
    case "expense:update":
      return {
        ...mutation,
        expenseId: resolve(mutation.expenseId),
        payload: {
          ...mutation.payload,
          ...(mutation.payload.ledgerId
            ? { ledgerId: resolve(mutation.payload.ledgerId) }
            : {}),
        },
      };
    case "expense:recurring":
      return { ...mutation, expenseId: resolve(mutation.expenseId) };
    case "expense:delete":
      return { ...mutation, expenseId: resolve(mutation.expenseId) };
    case "loan:update":
      return { ...mutation, loanId: resolve(mutation.loanId) };
    case "loan:delete":
      return { ...mutation, loanId: resolve(mutation.loanId) };
    case "income:create":
      return {
        ...mutation,
        payload: {
          ...mutation.payload,
          ledgerId: resolve(mutation.payload.ledgerId),
        },
      };
    case "income_template:create":
      return {
        ...mutation,
        payload: {
          ...mutation.payload,
          ...(mutation.payload.ledgerId
            ? { ledgerId: resolve(mutation.payload.ledgerId) }
            : {}),
        },
      };
    case "income:update":
      return {
        ...mutation,
        incomeId: resolve(mutation.incomeId),
        payload: {
          ...mutation.payload,
          ledgerId: resolve(mutation.payload.ledgerId),
        },
      };
    case "income:delete":
      return { ...mutation, incomeId: resolve(mutation.incomeId) };
    case "income_template:delete":
      return { ...mutation, templateId: resolve(mutation.templateId) };
    case "comment:create":
      return {
        ...mutation,
        payload: {
          ...mutation.payload,
          targetId: resolve(mutation.payload.targetId),
        },
      };
    case "comment:update":
      return { ...mutation, commentId: resolve(mutation.commentId) };
    case "comment:delete":
      return { ...mutation, commentId: resolve(mutation.commentId) };
    case "comment:react":
      return { ...mutation, commentId: resolve(mutation.commentId) };
  }
}

export interface FlushOfflineResult {
  synced: number;
  remaining: number;
  failed: number;
  idMap: Record<string, string>;
}

export async function flushOfflineQueue(
  supabase: SupabaseClient,
  ctx: { userId: string; familyId: string | null }
): Promise<FlushOfflineResult> {
  const queue = getOfflineQueue();
  if (queue.length === 0) {
    return { synced: 0, remaining: 0, failed: 0, idMap: {} };
  }

  const idMap = new Map<string, string>();
  let synced = 0;
  let failed = 0;

  for (let i = 0; i < queue.length; i += 1) {
    const raw = queue[i];
    const m = remapMutationIds(raw, idMap);

    try {
      switch (m.type) {
        case "ledger:create": {
          const created = await createLedgerRecord(supabase, {
            ownerId: ctx.userId,
            familyId: ctx.familyId,
            ...m.payload,
          });
          if (created?.id) {
            idMap.set(m.tempId, String(created.id));
          }
          break;
        }
        case "ledger:update": {
          if (m.ledgerId.startsWith("temp-")) break;
          await updateLedgerRecord(supabase, m.ledgerId, {
            familyId: ctx.familyId,
            ...m.payload,
          });
          break;
        }
        case "ledger:delete": {
          if (m.ledgerId.startsWith("temp-")) break;
          await softDeleteLedgerRecord(supabase, m.ledgerId);
          break;
        }
        case "expense:create": {
          if (m.payload.ledgerId.startsWith("temp-")) {
            failed += 1;
            continue;
          }
          const created = await createExpenseRecord(supabase, {
            createdBy: ctx.userId,
            ...m.payload,
          });
          if (created?.id) {
            idMap.set(m.tempId, String(created.id));
          }
          break;
        }
        case "expense:update": {
          if (m.expenseId.startsWith("temp-")) break;
          await updateExpenseRecord(supabase, m.expenseId, m.payload);
          break;
        }
        case "expense:recurring": {
          if (m.expenseId.startsWith("temp-")) break;
          await updateExpenseRecurring(supabase, m.expenseId, m.recurring);
          break;
        }
        case "expense:delete": {
          if (m.expenseId.startsWith("temp-")) break;
          await softDeleteExpenseRecord(supabase, m.expenseId);
          break;
        }
        case "loan:create": {
          const created = await createLoanRecord(supabase, {
            ...m.payload,
            ownerId: ctx.userId,
            familyId: ctx.familyId,
          });
          if (created?.id) {
            idMap.set(m.tempId, String(created.id));
          }
          break;
        }
        case "loan:update": {
          if (m.loanId.startsWith("temp-")) break;
          await updateLoanRecord(supabase, m.loanId, {
            ...m.payload,
            familyId: ctx.familyId,
            fallbackPaidBy: ctx.userId,
          });
          break;
        }
        case "loan:delete": {
          if (m.loanId.startsWith("temp-")) break;
          await softDeleteLoanRecord(supabase, m.loanId);
          break;
        }
        case "income:create": {
          if (m.payload.ledgerId.startsWith("temp-")) {
            failed += 1;
            continue;
          }
          const created = await createIncomeRecord(supabase, {
            ...m.payload,
            ownerId: ctx.userId,
            familyId: ctx.familyId,
          });
          if (created?.id) {
            idMap.set(m.tempId, String(created.id));
          }
          break;
        }
        case "income:update": {
          if (m.incomeId.startsWith("temp-")) break;
          await updateIncomeRecord(supabase, m.incomeId, {
            ...m.payload,
            familyId: ctx.familyId,
            fallbackReceivedBy: ctx.userId,
          });
          break;
        }
        case "income:delete": {
          if (m.incomeId.startsWith("temp-")) break;
          await softDeleteIncomeRecord(supabase, m.incomeId);
          break;
        }
        case "income_template:create": {
          const created = await createIncomeTemplateRecord(supabase, ctx.userId, m.payload);
          if (created?.id) {
            idMap.set(m.tempId, created.id);
          }
          break;
        }
        case "income_template:delete": {
          if (m.templateId.startsWith("temp-")) break;
          await deleteIncomeTemplateRecord(supabase, m.templateId);
          break;
        }
        case "comment:create": {
          if (m.payload.targetId.startsWith("temp-")) {
            failed += 1;
            continue;
          }
          const created = await createCommentRecord(supabase, {
            targetType: m.payload.targetType,
            targetId: m.payload.targetId,
            authorId: ctx.userId,
            body: m.payload.body,
          });
          if (created?.id) {
            idMap.set(m.tempId, String(created.id));
          }
          break;
        }
        case "comment:update": {
          if (m.commentId.startsWith("temp-")) break;
          await updateCommentRecord(supabase, m.commentId, m.body);
          break;
        }
        case "comment:delete": {
          if (m.commentId.startsWith("temp-")) break;
          await deleteCommentRecord(supabase, m.commentId);
          break;
        }
        case "comment:react": {
          if (m.commentId.startsWith("temp-")) break;
          await toggleCommentReactionRecord(supabase, m.commentId, m.emoji);
          break;
        }
      }
      synced += 1;
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        // Network dropped mid-flush: persist remaining items (with already-remapped IDs)
        const remainingQueue = queue
          .slice(i)
          .map((item) => remapMutationIds(item, idMap));
        saveOfflineQueue(remainingQueue);
        return {
          synced,
          remaining: remainingQueue.length,
          failed,
          idMap: Object.fromEntries(idMap.entries()),
        };
      }
      // Non-network error (e.g., record already deleted remotely) — skip so queue stays unblocked
      failed += 1;
    }
  }

  saveOfflineQueue([]);
  return {
    synced,
    remaining: 0,
    failed,
    idMap: Object.fromEntries(idMap.entries()),
  };
}
