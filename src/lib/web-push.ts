import * as webpush from "web-push";

export interface StoredPushSubscription {
  id?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function getVapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:notifications@family-ledger.app";
  return {
    publicKey,
    privateKey,
    subject,
    configured: Boolean(publicKey && privateKey),
  };
}

let configuredOnce = false;

export function ensureWebPushConfigured(): boolean {
  const { publicKey, privateKey, subject, configured } = getVapidConfig();
  if (!configured) return false;
  if (!configuredOnce) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    configuredOnce = true;
  }
  return true;
}

export async function sendWebPush(
  sub: StoredPushSubscription,
  payload: PushPayload
): Promise<{ ok: boolean; expired?: boolean; error?: string }> {
  if (!ensureWebPushConfigured()) {
    return { ok: false, error: "VAPID keys are not configured" };
  }

  try {
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
      },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 12 }
    );
    return { ok: true };
  } catch (err: unknown) {
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode?: number }).statusCode)
        : 0;
    if (statusCode === 404 || statusCode === 410) {
      return { ok: false, expired: true, error: `Subscription expired (${statusCode})` };
    }
    const message = err instanceof Error ? err.message : "Push failed";
    return { ok: false, error: message };
  }
}
