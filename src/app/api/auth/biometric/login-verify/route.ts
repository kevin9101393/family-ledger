import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransport,
} from "@simplewebauthn/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  clearChallengeCookie,
  getWebAuthnRpInfo,
  readChallengeCookie,
} from "@/lib/webauthn";

export async function POST(request: Request) {
  const admin = createAdminSupabaseClient();
  const serverSupabase = await createServerSupabaseClient();
  if (!admin || !serverSupabase) {
    return NextResponse.json(
      { error: "Biometric sign-in is not configured on the server." },
      { status: 503 }
    );
  }

  let body: { credential?: AuthenticationResponseJSON };
  try {
    body = (await request.json()) as { credential?: AuthenticationResponseJSON };
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  if (!body.credential?.id) {
    return NextResponse.json({ error: "Missing biometric credential" }, { status: 400 });
  }

  const challengeData = await readChallengeCookie("login");
  if (!challengeData) {
    return NextResponse.json(
      { error: "Biometric login challenge expired. Please try again." },
      { status: 400 }
    );
  }

  const { data: passkeyRow, error: lookupErr } = await admin
    .from("user_passkeys")
    .select("id, user_id, credential_id, public_key, counter, transports")
    .eq("credential_id", body.credential.id)
    .maybeSingle();

  if (lookupErr) {
    return NextResponse.json({ error: lookupErr.message }, { status: 500 });
  }

  if (!passkeyRow) {
    return NextResponse.json(
      {
        code: "PASSKEY_NOT_FOUND",
        error: "No registered biometric passkey found for this device. Please sign in with password and enable biometrics in Settings.",
      },
      { status: 404 }
    );
  }

  const { rpID, origin } = getWebAuthnRpInfo(request);

  try {
    const verification = await verifyAuthenticationResponse({
      response: body.credential,
      expectedChallenge: challengeData.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkeyRow.credential_id as string,
        publicKey: new Uint8Array(Buffer.from(passkeyRow.public_key as string, "base64url")),
        counter: Number(passkeyRow.counter) || 0,
        transports: Array.isArray(passkeyRow.transports)
          ? (passkeyRow.transports as AuthenticatorTransport[])
          : undefined,
      },
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: "Biometric verification failed." },
        { status: 401 }
      );
    }

    await admin
      .from("user_passkeys")
      .update({
        counter: verification.authenticationInfo.newCounter,
        last_used_at: new Date().toISOString(),
      })
      .eq("id", passkeyRow.id);

    const { data: userLookup, error: userErr } = await admin.auth.admin.getUserById(
      passkeyRow.user_id as string
    );
    const userEmail = userLookup?.user?.email;
    if (userErr || !userEmail) {
      return NextResponse.json(
        { error: "Could not resolve account email for this passkey." },
        { status: 404 }
      );
    }

    // Generate a one-time server-side magiclink token (does NOT send any email)
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: userEmail,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkErr || !hashedToken) {
      return NextResponse.json(
        { error: linkErr?.message || "Failed to generate sign-in session." },
        { status: 500 }
      );
    }

    // Exchange the hashed_token on the cookie-aware SSR client so real Supabase Auth cookies are set
    const { error: otpErr } = await serverSupabase.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });

    if (otpErr) {
      return NextResponse.json({ error: otpErr.message }, { status: 500 });
    }

    // Enforce single active device: stamp a fresh session ID and revoke all other sessions
    const deviceSessionId = crypto.randomUUID();
    try {
      await admin
        .from("profiles")
        .update({ active_session_id: deviceSessionId })
        .eq("id", passkeyRow.user_id as string);
    } catch {
      // Graceful fallback if SQL migration 0016 hasn't been applied yet
    }
    try {
      await serverSupabase.auth.signOut({ scope: "others" });
    } catch {
      // Non-fatal if revoking other tokens fails
    }

    await clearChallengeCookie();

    return NextResponse.json({
      verified: true,
      credentialId: passkeyRow.credential_id,
      email: userEmail,
      deviceSessionId,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Biometric authentication failed" },
      { status: 401 }
    );
  }
}
