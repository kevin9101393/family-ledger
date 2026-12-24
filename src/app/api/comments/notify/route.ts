import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getVapidConfig, sendWebPush } from "@/lib/web-push";
import type { CommentTargetType } from "@/types/ledger";

interface NotifyCommentRequest {
  targetType?: CommentTargetType;
  targetId?: string;
  body?: string;
}

export async function POST(request: Request) {
  if (!getVapidConfig().configured) {
    return NextResponse.json({ ok: true, skipped: "vapid_unconfigured", sent: 0 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ ok: true, skipped: "supabase_unconfigured", sent: 0 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request.json().catch(() => ({}))) as NotifyCommentRequest;
  const targetType = payload.targetType;
  const targetId = typeof payload.targetId === "string" ? payload.targetId.trim() : "";
  const commentBody = typeof payload.body === "string" ? payload.body.trim() : "";

  if (
    !targetId ||
    !commentBody ||
    (targetType !== "expense" &&
      targetType !== "income" &&
      targetType !== "loan" &&
      targetType !== "ledger")
  ) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json({ ok: true, skipped: "admin_unconfigured", sent: 0 });
  }

  let familyId: string | null = null;
  let itemTitle = "";

  if (targetType === "expense") {
    const { data: exp } = await admin
      .from("expenses")
      .select("id, title, note, ledger_id")
      .eq("id", targetId)
      .maybeSingle();
    if (!exp) return NextResponse.json({ ok: true, sent: 0 });

    const { data: ledger } = await admin
      .from("ledgers")
      .select("id, owner_id, family_id, is_shared, name")
      .eq("id", exp.ledger_id)
      .maybeSingle();
    if (!ledger || !ledger.is_shared || !ledger.family_id) {
      return NextResponse.json({ ok: true, sent: 0 });
    }
    familyId = String(ledger.family_id);
    const rawTitle = typeof exp.title === "string" && exp.title.trim() ? exp.title.trim() : "";
    const rawNote = typeof exp.note === "string" && exp.note.trim() ? exp.note.trim() : "";
    itemTitle = rawTitle || rawNote || String(ledger.name || "Expense");
  } else if (targetType === "ledger") {
    const { data: ledger } = await admin
      .from("ledgers")
      .select("id, owner_id, family_id, is_shared, name")
      .eq("id", targetId)
      .maybeSingle();
    if (!ledger || !ledger.is_shared || !ledger.family_id) {
      return NextResponse.json({ ok: true, sent: 0 });
    }
    familyId = String(ledger.family_id);
    itemTitle = String(ledger.name || "Ledger");
  } else if (targetType === "income") {
    const { data: inc } = await admin
      .from("incomes")
      .select("id, owner_id, ledger_id, family_id, is_shared, title")
      .eq("id", targetId)
      .maybeSingle();
    if (!inc) return NextResponse.json({ ok: true, sent: 0 });

    if (inc.ledger_id) {
      const { data: ledger } = await admin
        .from("ledgers")
        .select("id, family_id, is_shared")
        .eq("id", inc.ledger_id)
        .maybeSingle();
      if (!ledger || !ledger.is_shared || !ledger.family_id) {
        return NextResponse.json({ ok: true, sent: 0 });
      }
      familyId = String(ledger.family_id);
    } else if (inc.is_shared && inc.family_id) {
      familyId = String(inc.family_id);
    } else {
      return NextResponse.json({ ok: true, sent: 0 });
    }
    itemTitle = String(inc.title || "Income");
  } else if (targetType === "loan") {
    const { data: loan } = await admin
      .from("loans")
      .select("id, owner_id, family_id, is_shared, name")
      .eq("id", targetId)
      .maybeSingle();
    if (!loan || !loan.is_shared || !loan.family_id) {
      return NextResponse.json({ ok: true, sent: 0 });
    }
    familyId = String(loan.family_id);
    itemTitle = String(loan.name || "Loan");
  }

  if (!familyId) {
    return NextResponse.json({ ok: true, sent: 0 });
  }

  // Verify the caller actually belongs to this family
  const { data: familyMembers } = await admin
    .from("family_members")
    .select("user_id")
    .eq("family_id", familyId);

  const memberIds = (familyMembers ?? []).map((m) => String(m.user_id));
  if (!memberIds.includes(user.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const recipientIds = memberIds.filter((id) => id !== user.id);
  if (recipientIds.length === 0) {
    return NextResponse.json({ ok: true, sent: 0 });
  }

  const [{ data: profiles }, { data: subs }] = await Promise.all([
    admin
      .from("profiles")
      .select("id, display_name, preferred_locale")
      .in("id", [user.id, ...recipientIds]),
    admin
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .in("user_id", recipientIds),
  ]);

  if (!subs || subs.length === 0) {
    return NextResponse.json({ ok: true, sent: 0 });
  }

  const profileMap = new Map<string, { displayName: string; locale: string }>();
  for (const p of profiles ?? []) {
    profileMap.set(String(p.id), {
      displayName:
        typeof p.display_name === "string" && p.display_name.trim()
          ? p.display_name.trim()
          : "Member",
      locale: p.preferred_locale === "en" ? "en" : "zh-TW",
    });
  }

  const authorName = profileMap.get(user.id)?.displayName ?? "Member";
  const preview =
    commentBody.length > 100 ? `${commentBody.slice(0, 97)}...` : commentBody;

  let sent = 0;
  for (const sub of subs) {
    const recLocale = profileMap.get(String(sub.user_id))?.locale ?? "zh-TW";
    const isZh = recLocale !== "en";
    const title = isZh
      ? `💬 ${authorName} 在「${itemTitle}」留言`
      : `💬 ${authorName} commented on "${itemTitle}"`;

    const res = await sendWebPush(sub, {
      title,
      body: preview,
      url: "/",
      tag: `fl-comment-${targetType}-${targetId}`,
    });

    if (res.ok) {
      sent += 1;
    } else if (res.expired) {
      await admin.from("push_subscriptions").delete().eq("id", sub.id);
    }
  }

  return NextResponse.json({ ok: true, sent });
}
