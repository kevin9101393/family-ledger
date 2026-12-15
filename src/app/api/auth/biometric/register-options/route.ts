import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import type { AuthenticatorTransport } from "@simplewebauthn/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getWebAuthnRpInfo, setChallengeCookie } from "@/lib/webauthn";

export async function POST(request: Request) {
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
      {
        code: "MISSING_ADMIN_KEY",
        error:
          "Server missing SUPABASE_SERVICE_ROLE_KEY. Please add it to Vercel / .env.local to enable biometric sign-in.",
      },
      { status: 503 }
    );
  }

  const { data: existingRows, error: fetchErr } = await admin
    .from("user_passkeys")
    .select("credential_id, transports")
    .eq("user_id", user.id);

  if (fetchErr) {
    if (fetchErr.message?.includes("user_passkeys")) {
      return NextResponse.json(
        {
          code: "MISSING_MIGRATION",
          error: "Please run SQL migration 0006_passkeys.sql in Supabase first.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }

  const { rpID, rpName, origin } = getWebAuthnRpInfo(request);

  const excludeCredentials = (existingRows ?? []).map((row) => ({
    id: row.credential_id as string,
    transports: Array.isArray(row.transports)
      ? (row.transports as AuthenticatorTransport[])
      : undefined,
  }));

  const displayName =
    (user.user_metadata?.display_name as string | undefined) ||
    user.email?.split("@")[0] ||
    "Member";

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email || displayName,
    userDisplayName: displayName,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    excludeCredentials,
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      userVerification: "required",
      residentKey: "preferred",
    },
  });

  await setChallengeCookie(
    {
      challenge: options.challenge,
      action: "register",
      userId: user.id,
    },
    origin.startsWith("https://")
  );

  return NextResponse.json({ options });
}
