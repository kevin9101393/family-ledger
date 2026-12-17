import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getVapidConfig, sendWebPush } from "@/lib/web-push";

export async function POST(request: Request) {
  if (!getVapidConfig().configured) {
    return NextResponse.json(
      { error: "VAPID keys are not configured on the server." },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { locale?: string };
  const isZh = body.locale !== "en";

  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!subs || subs.length === 0) {
    return NextResponse.json(
      { error: "No active push subscriptions found for this account." },
      { status: 404 }
    );
  }

  let sent = 0;
  for (const sub of subs) {
    const res = await sendWebPush(sub, {
      title: isZh ? "🔔 Family Ledger 續訂提醒測試" : "🔔 Family Ledger Test Reminder",
      body: isZh
        ? "推播通知運作正常！訂閱即將扣款前，我們會在這裡提醒你決定續訂或退訂。"
        : "Push notifications are working! We'll remind you here before upcoming subscriptions renew.",
      url: "/",
      tag: "fl-test-push",
    });
    if (res.ok) {
      sent += 1;
    } else if (res.expired) {
      await supabase.from("push_subscriptions").delete().eq("id", sub.id);
    }
  }

  if (sent === 0) {
    return NextResponse.json(
      { error: "Push delivery failed. Try toggling notifications off and on again." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true, sent });
}
