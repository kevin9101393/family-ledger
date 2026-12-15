import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import type { AuthenticatorTransport } from "@simplewebauthn/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getWebAuthnRpInfo, setChallengeCookie } from "@/lib/webauthn";

export async function POST(request: Request) {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return NextResponse.json(
      {
        code: "MISSING_ADMIN_KEY",
        error:
          "Server missing SUPABASE_SERVICE_ROLE_KEY. Please add it to Vercel / .env.local to use biometric sign-in.",
      },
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
    // Allow empty body (discoverable passkey flow)
  }

  const allowCredentials: {
    id: string;
    transports?: AuthenticatorTransport[];
  }[] = [];

  if (credentialId) {
    const { data: row, error } = await admin
      .from("user_passkeys")
      .select("credential_id, transports")
      .eq("credential_id", credentialId)
      .maybeSingle();

    if (error && error.message?.includes("user_passkeys")) {
      return NextResponse.json(
        {
          code: "MISSING_MIGRATION",
          error: "Please run SQL migration 0006_passkeys.sql in Supabase first.",
        },
        { status: 503 }
      );
    }

    if (row) {
      allowCredentials.push({
        id: row.credential_id as string,
        transports: Array.isArray(row.transports)
          ? (row.transports as AuthenticatorTransport[])
          : undefined,
      });
    }
  }

  const { rpID, origin } = getWebAuthnRpInfo(request);

  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    ...(allowCredentials.length > 0 ? { allowCredentials } : {}),
  });

  await setChallengeCookie(
    {
      challenge: options.challenge,
      action: "login",
    },
    origin.startsWith("https://")
  );

  return NextResponse.json({ options });
}
