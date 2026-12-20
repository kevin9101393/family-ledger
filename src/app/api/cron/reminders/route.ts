import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { formatMoney } from "@/lib/currency";
import {
  getDueCardReminderRules,
  normalizePaymentMethodItem,
  type DueCardReminderRuleMatch,
} from "@/lib/payment-methods";
import {
  getDueReminderRules,
  normalizeRecurringPlan,
  type DueReminderRuleMatch,
} from "@/lib/recurring";
import { getVapidConfig, sendWebPush } from "@/lib/web-push";
import type { PaymentMethodItem } from "@/types/ledger";

function getNowTaipei(): { date: string; time: string } {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hh = timeParts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = timeParts.find((p) => p.type === "minute")?.value ?? "00";
  return { date, time: `${hh === "24" ? "00" : hh}:${mm}` };
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") || "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  if (!getVapidConfig().configured) {
    return NextResponse.json(
      { ok: false, skipped: "VAPID keys not configured" },
      { status: 200 }
    );
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, skipped: "SUPABASE_SERVICE_ROLE_KEY not configured" },
      { status: 200 }
    );
  }

  const nowTaipei = getNowTaipei();

  // Auto-purge expired Trash Bin records (> 30 days) once per hour at minute :00
  if (nowTaipei.time.endsWith(":00")) {
    const trashCutoffIso = new Date(Date.now() - 30 * 86_400_000).toISOString();
    await Promise.all([
      admin.from("expenses").delete().not("deleted_at", "is", null).lt("deleted_at", trashCutoffIso),
      admin.from("loans").delete().not("deleted_at", "is", null).lt("deleted_at", trashCutoffIso),
      admin.from("ledgers").delete().not("deleted_at", "is", null).lt("deleted_at", trashCutoffIso),
    ]);
  }

  // Fetch recurring expenses and profile credit cards in parallel
  const [{ data: expenseRows }, { data: allProfilesWithMethods }] = await Promise.all([
    admin
      .from("expenses")
      .select("id, ledger_id, title, note, amount, currency, expense_date, recurring, deleted_at")
      .not("recurring", "is", null),
    admin
      .from("profiles")
      .select("id, preferred_locale, payment_methods")
      .not("payment_methods", "is", null),
  ]);

  // 1) Collect due subscription reminder candidates
  type ExpenseCandidate = {
    id: string;
    ledgerId: string;
    title: string;
    amount: number;
    currency: string;
    plan: NonNullable<ReturnType<typeof normalizeRecurringPlan>>;
    dueMatches: DueReminderRuleMatch[];
  };

  const expenseCandidates: ExpenseCandidate[] = [];
  for (const row of expenseRows ?? []) {
    if (row.deleted_at) continue;
    const plan = normalizeRecurringPlan(row.recurring, String(row.expense_date || nowTaipei.date));
    if (!plan || !plan.reminders || plan.reminders.length === 0) continue;

    const dueMatches = getDueReminderRules(
      { expenseDate: String(row.expense_date || nowTaipei.date), recurring: plan },
      nowTaipei.date,
      nowTaipei.time
    );
    if (dueMatches.length === 0) continue;

    expenseCandidates.push({
      id: String(row.id),
      ledgerId: String(row.ledger_id),
      title: String(row.title || row.note || "Subscription"),
      amount: Number(row.amount || 0),
      currency: String(row.currency || "TWD"),
      plan,
      dueMatches,
    });
  }

  // 2) Collect due credit card bill reminder candidates
  type CardCandidate = {
    userId: string;
    locale: "zh-TW" | "en";
    allMethods: PaymentMethodItem[];
    dueCards: {
      card: PaymentMethodItem;
      dueMatches: DueCardReminderRuleMatch[];
    }[];
  };

  const cardCandidates: CardCandidate[] = [];
  for (const prof of allProfilesWithMethods ?? []) {
    const rawMethods = prof.payment_methods;
    if (!Array.isArray(rawMethods) || rawMethods.length === 0) continue;
    const methods = rawMethods
      .map((m) => normalizePaymentMethodItem(m))
      .filter((m): m is PaymentMethodItem => m !== null);
    const dueCards: { card: PaymentMethodItem; dueMatches: DueCardReminderRuleMatch[] }[] = [];
    for (const m of methods) {
      if (m.type !== "credit_card" || !m.paymentDueDay) continue;
      const dueMatches = getDueCardReminderRules(m, nowTaipei.date, nowTaipei.time);
      if (dueMatches.length > 0) {
        dueCards.push({ card: m, dueMatches });
      }
    }
    if (dueCards.length > 0) {
      cardCandidates.push({
        userId: String(prof.id),
        locale: prof.preferred_locale === "en" ? "en" : "zh-TW",
        allMethods: methods,
        dueCards,
      });
    }
  }

  if (expenseCandidates.length === 0 && cardCandidates.length === 0) {
    return NextResponse.json({
      ok: true,
      now: `${nowTaipei.date} ${nowTaipei.time}`,
      checkedExpenses: (expenseRows ?? []).length,
      dueExpenses: 0,
      dueCards: 0,
      sent: 0,
    });
  }

  // Resolve recipients for subscription candidates
  const recipientUsersByCandidate = new Map<string, Set<string>>();
  const allTargetUserIds = new Set<string>();

  for (const cc of cardCandidates) {
    allTargetUserIds.add(cc.userId);
  }

  if (expenseCandidates.length > 0) {
    const ledgerIds = Array.from(new Set(expenseCandidates.map((c) => c.ledgerId)));
    const { data: ledgerRows } = await admin
      .from("ledgers")
      .select("id, owner_id, family_id, is_shared, deleted_at")
      .in("id", ledgerIds);

    const ledgerMap = new Map<
      string,
      { ownerId: string; familyId: string | null; isShared: boolean }
    >();
    const familyIds = new Set<string>();
    for (const l of ledgerRows ?? []) {
      if (l.deleted_at) continue;
      const familyId = (l.family_id as string | null) ?? null;
      const isShared = Boolean(l.is_shared);
      ledgerMap.set(String(l.id), {
        ownerId: String(l.owner_id),
        familyId,
        isShared,
      });
      if (isShared && familyId) familyIds.add(familyId);
    }

    const familyMembersMap = new Map<string, string[]>();
    if (familyIds.size > 0) {
      const { data: fmRows } = await admin
        .from("family_members")
        .select("family_id, user_id")
        .in("family_id", Array.from(familyIds));
      for (const fm of fmRows ?? []) {
        const fId = String(fm.family_id);
        const list = familyMembersMap.get(fId) ?? [];
        list.push(String(fm.user_id));
        familyMembersMap.set(fId, list);
      }
    }

    for (const c of expenseCandidates) {
      const ledger = ledgerMap.get(c.ledgerId);
      if (!ledger) continue;
      const users = new Set<string>([ledger.ownerId]);
      if (ledger.isShared && ledger.familyId) {
        for (const uid of familyMembersMap.get(ledger.familyId) ?? []) {
          users.add(uid);
        }
      }
      recipientUsersByCandidate.set(c.id, users);
      users.forEach((u) => allTargetUserIds.add(u));
    }
  }

  if (allTargetUserIds.size === 0) {
    return NextResponse.json({
      ok: true,
      now: `${nowTaipei.date} ${nowTaipei.time}`,
      checkedExpenses: (expenseRows ?? []).length,
      dueExpenses: expenseCandidates.length,
      dueCards: cardCandidates.reduce((sum, c) => sum + c.dueCards.length, 0),
      sent: 0,
    });
  }

  const targetUserList = Array.from(allTargetUserIds);
  const [{ data: subRows }, { data: profileRows }] = await Promise.all([
    admin
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .in("user_id", targetUserList),
    admin
      .from("profiles")
      .select("id, preferred_locale")
      .in("id", targetUserList),
  ]);

  const localeMap = new Map<string, "zh-TW" | "en">();
  for (const p of profileRows ?? []) {
    localeMap.set(String(p.id), p.preferred_locale === "en" ? "en" : "zh-TW");
  }

  const subsByUser = new Map<
    string,
    { id: string; endpoint: string; p256dh: string; auth: string }[]
  >();
  for (const s of subRows ?? []) {
    const uid = String(s.user_id);
    const list = subsByUser.get(uid) ?? [];
    list.push({
      id: String(s.id),
      endpoint: String(s.endpoint),
      p256dh: String(s.p256dh),
      auth: String(s.auth),
    });
    subsByUser.set(uid, list);
  }

  let totalSent = 0;
  let notifiedRules = 0;

  // Send subscription renewal push notifications
  for (const c of expenseCandidates) {
    const targetUsers = recipientUsersByCandidate.get(c.id);
    if (!targetUsers || targetUsers.size === 0) continue;

    const latestMatch = c.dueMatches[c.dueMatches.length - 1];
    let sentForCandidate = 0;

    for (const uid of targetUsers) {
      const userSubs = subsByUser.get(uid) ?? [];
      if (userSubs.length === 0) continue;

      const loc = localeMap.get(uid) ?? "zh-TW";
      const amtStr = formatMoney(c.amount, c.currency, loc);
      const whenTextZh =
        latestMatch.daysUntil === 0
          ? "今天"
          : latestMatch.daysUntil === 1
            ? "明天"
            : `${latestMatch.daysUntil} 天後`;
      const whenTextEn =
        latestMatch.daysUntil === 0
          ? "today"
          : latestMatch.daysUntil === 1
            ? "tomorrow"
            : `in ${latestMatch.daysUntil} days`;

      const title =
        loc === "zh-TW"
          ? `⏰ 訂閱即將扣款：${c.title}`
          : `⏰ Upcoming Renewal: ${c.title}`;
      const body =
        loc === "zh-TW"
          ? `${amtStr} 將於 ${whenTextZh}（${latestMatch.nextBillingDate}）扣款。點此決定續訂或退訂。`
          : `${amtStr} bills ${whenTextEn} (${latestMatch.nextBillingDate}). Tap to renew or cancel.`;

      for (const sub of userSubs) {
        const res = await sendWebPush(sub, {
          title,
          body,
          url: "/",
          tag: `fl-renewal-${c.id}-${latestMatch.notifiedKey}`,
        });
        if (res.ok) {
          sentForCandidate += 1;
          totalSent += 1;
        } else if (res.expired) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }

    if (sentForCandidate > 0) {
      notifiedRules += c.dueMatches.length;
      const existingKeys = (c.plan.notifiedReminderKeys ?? []).filter(
        (k) => k >= nowTaipei.date
      );
      const nextKeys = Array.from(
        new Set([...existingKeys, ...c.dueMatches.map((m) => m.notifiedKey)])
      ).slice(-40);

      await admin
        .from("expenses")
        .update({
          recurring: {
            ...c.plan,
            notifiedReminderKeys: nextKeys,
            lastNotifiedForDate: latestMatch.nextBillingDate,
          },
        })
        .eq("id", c.id);
    }
  }

  // Send credit card bill due push notifications
  let dueCardCount = 0;
  for (const cc of cardCandidates) {
    const userSubs = subsByUser.get(cc.userId) ?? [];
    if (userSubs.length === 0) continue;

    const loc = localeMap.get(cc.userId) ?? cc.locale;
    let updatedAnyCard = false;
    const updatedMethods = [...cc.allMethods];

    for (const { card, dueMatches } of cc.dueCards) {
      dueCardCount += 1;
      const latestMatch = dueMatches[dueMatches.length - 1];
      let sentForCard = 0;

      const whenTextZh =
        latestMatch.daysUntil === 0
          ? "今天"
          : latestMatch.daysUntil === 1
            ? "明天"
            : `${latestMatch.daysUntil} 天後`;
      const whenTextEn =
        latestMatch.daysUntil === 0
          ? "today"
          : latestMatch.daysUntil === 1
            ? "tomorrow"
            : `in ${latestMatch.daysUntil} days`;

      const title =
        loc === "zh-TW"
          ? `💳 信用卡繳費提醒：${card.name}`
          : `💳 Card Bill Due: ${card.name}`;
      const body =
        loc === "zh-TW"
          ? `${card.name} 繳費截止日為${whenTextZh}（${latestMatch.nextDueDate}），記得繳納卡費！`
          : `${card.name} bill is due ${whenTextEn} (${latestMatch.nextDueDate}). Tap to check your card spend.`;

      for (const sub of userSubs) {
        const res = await sendWebPush(sub, {
          title,
          body,
          url: "/",
          tag: `fl-card-${card.id}-${latestMatch.notifiedKey}`,
        });
        if (res.ok) {
          sentForCard += 1;
          totalSent += 1;
        } else if (res.expired) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }

      if (sentForCard > 0) {
        updatedAnyCard = true;
        notifiedRules += dueMatches.length;
        const idx = updatedMethods.findIndex((m) => m.id === card.id);
        if (idx >= 0) {
          const existingKeys = (updatedMethods[idx].notifiedReminderKeys ?? []).filter(
            (k) => k >= nowTaipei.date
          );
          const nextKeys = Array.from(
            new Set([...existingKeys, ...dueMatches.map((m) => m.notifiedKey)])
          ).slice(-40);
          updatedMethods[idx] = {
            ...updatedMethods[idx],
            notifiedReminderKeys: nextKeys,
          };
        }
      }
    }

    if (updatedAnyCard) {
      await admin
        .from("profiles")
        .update({ payment_methods: updatedMethods })
        .eq("id", cc.userId);
    }
  }

  return NextResponse.json({
    ok: true,
    now: `${nowTaipei.date} ${nowTaipei.time}`,
    checkedExpenses: (expenseRows ?? []).length,
    dueExpenses: expenseCandidates.length,
    dueCards: dueCardCount,
    notifiedRules,
    sent: totalSent,
  });
}
