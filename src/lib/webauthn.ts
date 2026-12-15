import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getServiceRoleKey } from "@/lib/supabase/admin";

export const WEBAUTHN_CHALLENGE_COOKIE = "fl_webauthn_challenge";
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export interface ChallengeCookiePayload {
  challenge: string;
  action: "register" | "login";
  userId?: string;
  exp: number;
}

export function getWebAuthnRpInfo(request: Request): {
  rpID: string;
  rpName: string;
  origin: string;
} {
  const reqOrigin = request.headers.get("origin");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host") || "localhost:3005";
  const proto =
    forwardedProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");

  let origin = reqOrigin || `${proto}://${host}`;
  let rpID = host.split(":")[0];

  try {
    const parsed = new URL(origin);
    origin = parsed.origin;
    rpID = parsed.hostname;
  } catch {
    // Keep fallback origin and rpID
  }

  return {
    rpID,
    rpName: "Family Ledger",
    origin,
  };
}

function getSigningSecret(): string {
  const base = getServiceRoleKey() || process.env.GEMINI_API_KEY || "family-ledger-dev-secret";
  return crypto.createHash("sha256").update(`fl-webauthn:${base}`).digest("hex");
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");
}

export async function setChallengeCookie(
  data: Omit<ChallengeCookiePayload, "exp">,
  isSecure: boolean
) {
  const payload: ChallengeCookiePayload = {
    ...data,
    exp: Date.now() + CHALLENGE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  const cookieStore = await cookies();
  cookieStore.set(WEBAUTHN_CHALLENGE_COOKIE, `${encoded}.${sig}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge: Math.floor(CHALLENGE_TTL_MS / 1000),
  });
}

export async function readChallengeCookie(
  expectedAction: "register" | "login",
  expectedUserId?: string
): Promise<ChallengeCookiePayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(WEBAUTHN_CHALLENGE_COOKIE)?.value;
  if (!raw) return null;

  const dotIdx = raw.indexOf(".");
  if (dotIdx <= 0) return null;

  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const expectedSig = signPayload(encoded);

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as ChallengeCookiePayload;

    if (!parsed.challenge || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.action !== expectedAction) return null;
    if (expectedUserId && parsed.userId !== expectedUserId) return null;

    return parsed;
  } catch {
    return null;
  }
}

export async function clearChallengeCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(WEBAUTHN_CHALLENGE_COOKIE);
}
