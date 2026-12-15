import { NextResponse } from "next/server";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  clearChallengeCookie,
  getWebAuthnRpInfo,
  readChallengeCookie,
} from "@/lib/webauthn";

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
      { error: "SUPABASE_SERVICE_ROLE_KEY is not configured." },
      { status: 503 }
    );
  }

  let body: { credential?: RegistrationResponseJSON; deviceName?: string };
  try {
    body = (await request.json()) as {
      credential?: RegistrationResponseJSON;
      deviceName?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  if (!body.credential) {
    return NextResponse.json({ error: "Missing credential response" }, { status: 400 });
  }

  const challengeData = await readChallengeCookie("register", user.id);
  if (!challengeData) {
    return NextResponse.json(
      { error: "Biometric registration session expired. Please try again." },
      { status: 400 }
    );
  }

  const { rpID, origin } = getWebAuthnRpInfo(request);

  try {
    const verification = await verifyRegistrationResponse({
      response: body.credential,
      expectedChallenge: challengeData.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: "Biometric verification failed." },
        { status: 400 }
      );
    }

    const { credential } = verification.registrationInfo;
    const publicKeyB64 = Buffer.from(credential.publicKey).toString("base64url");
    const transports = credential.transports ?? body.credential.response.transports ?? [];
    const deviceName = (body.deviceName || "Device").slice(0, 60);

    const { error: insertErr } = await admin.from("user_passkeys").upsert(
      {
        user_id: user.id,
        credential_id: credential.id,
        public_key: publicKeyB64,
        counter: credential.counter,
        transports,
        device_name: deviceName,
      },
      { onConflict: "credential_id" }
    );

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    await clearChallengeCookie();

    return NextResponse.json({
      verified: true,
      credentialId: credential.id,
      email: user.email ?? "",
      userId: user.id,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to verify biometric setup" },
      { status: 400 }
    );
  }
}
