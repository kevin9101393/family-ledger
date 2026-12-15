import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  createAdminSupabaseClient,
  isSupabaseAdminConfigured,
} from "@/lib/supabase/admin";

export async function GET() {
  const configured = isSupabaseAdminConfigured();
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ configured: false, enabled: false, count: 0, passkeys: [] });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!configured) {
    return NextResponse.json({
      configured: false,
      enabled: false,
      count: 0,
      passkeys: [],
    });
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json({ configured: false, enabled: false, count: 0, passkeys: [] });
  }

  const { data, error } = await admin
    .from("user_passkeys")
    .select("id, credential_id, device_name, created_at, last_used_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    const missingTable = error.message?.includes("user_passkeys");
    return NextResponse.json({
      configured: true,
      migrationNeeded: Boolean(missingTable),
      enabled: false,
      count: 0,
      passkeys: [],
    });
  }

  const passkeys = (data ?? []).map((row) => ({
    id: row.id as string,
    credentialId: row.credential_id as string,
    deviceName: (row.device_name as string) || "Device",
    createdAt: row.created_at as string,
    lastUsedAt: (row.last_used_at as string | null) ?? null,
  }));

  return NextResponse.json({
    configured: true,
    migrationNeeded: false,
    enabled: passkeys.length > 0,
    count: passkeys.length,
    passkeys,
  });
}

export async function DELETE(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  let credentialId: string | undefined;
  try {
    const body = (await request.json()) as { credentialId?: string };
    if (typeof body?.credentialId === "string" && body.credentialId.trim()) {
      credentialId = body.credentialId.trim();
    }
  } catch {
    // Empty body = remove all passkeys for this user
  }

  let query = admin.from("user_passkeys").delete().eq("user_id", user.id);
  if (credentialId) {
    query = query.eq("credential_id", credentialId);
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
