import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const preferredRegion = ["hnd1", "sin1"];

const DEFAULT_RECIPIENT = "kevin9101393@gmail.com";
const DEFAULT_FROM = "Ledger Feedback <onboarding@resend.dev>";

type FeedbackKind = "bug" | "suggestion" | "feedback";

interface FeedbackRequestBody {
  kind?: FeedbackKind;
  subject?: string;
  message?: string;
  reporterName?: string;
  reporterEmail?: string;
  includeDiagnostics?: boolean;
  diagnostics?: {
    locale?: string;
    theme?: string;
    userAgent?: string;
    viewport?: string;
    standalone?: boolean;
    online?: boolean;
    timestamp?: string;
  };
}

// Simple per-user in-memory rate limit (max 5 submissions per 10 minutes per warm instance)
const rateLimitMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (rateLimitMap.get(key) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateLimitMap.set(key, recent);
    return true;
  }
  recent.push(now);
  rateLimitMap.set(key, recent);
  return false;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatKindLabel(kind: FeedbackKind): { en: string; zh: string; badgeBg: string; badgeFg: string } {
  if (kind === "bug") {
    return { en: "Bug Report", zh: "問題回報", badgeBg: "#fee2e2", badgeFg: "#b91c1c" };
  }
  if (kind === "suggestion") {
    return { en: "Feature Request", zh: "功能建議", badgeBg: "#fef3c7", badgeFg: "#b45309" };
  }
  return { en: "Feedback", zh: "一般意見", badgeBg: "#dbeafe", badgeFg: "#1d4ed8" };
}

export async function POST(request: Request) {
  let body: FeedbackRequestBody;
  try {
    body = (await request.json()) as FeedbackRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  let verifiedEmail = (body.reporterEmail ?? "").trim();
  let rateKey = "local-preview";
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    verifiedEmail = user.email ?? verifiedEmail;
    rateKey = user.id;
  }

  const kind: FeedbackKind =
    body.kind === "bug" || body.kind === "suggestion" || body.kind === "feedback"
      ? body.kind
      : "bug";
  const subjectRaw = (body.subject ?? "").trim().slice(0, 120);
  const messageRaw = (body.message ?? "").trim().slice(0, 3000);
  const reporterName = (body.reporterName ?? "").trim().slice(0, 80) || "Ledger User";

  if (messageRaw.length < 3) {
    return NextResponse.json({ error: "Message is too short" }, { status: 400 });
  }

  if (isRateLimited(rateKey)) {
    return NextResponse.json(
      { error: "Too many reports sent recently. Please try again in a few minutes." },
      { status: 429 }
    );
  }

  const recipient = (process.env.FEEDBACK_TO_EMAIL || DEFAULT_RECIPIENT).trim();
  const resendApiKey = (process.env.RESEND_API_KEY || "").trim();

  if (!resendApiKey) {
    return NextResponse.json({
      ok: false,
      configured: false,
      recipient,
    });
  }

  const kindMeta = formatKindLabel(kind);
  const emailSubject = subjectRaw
    ? `[Ledger · 帳] [${kindMeta.en}] ${subjectRaw}`
    : `[Ledger · 帳] [${kindMeta.en}] from ${reporterName}`;

  const diag = body.includeDiagnostics ? body.diagnostics : undefined;
  const diagLines: string[] = [];
  if (diag) {
    if (diag.timestamp) diagLines.push(`Time: ${diag.timestamp}`);
    if (diag.locale) diagLines.push(`Locale: ${diag.locale}`);
    if (diag.theme) diagLines.push(`Theme: ${diag.theme}`);
    if (typeof diag.standalone === "boolean") {
      diagLines.push(`Mode: ${diag.standalone ? "Installed PWA" : "Browser"}`);
    }
    if (diag.viewport) diagLines.push(`Viewport: ${diag.viewport}`);
    if (diag.userAgent) diagLines.push(`Device: ${diag.userAgent}`);
  }

  const textBody = [
    `Type: ${kindMeta.en} (${kindMeta.zh})`,
    `From: ${reporterName}${verifiedEmail ? ` <${verifiedEmail}>` : ""}`,
    subjectRaw ? `Subject: ${subjectRaw}` : null,
    "",
    messageRaw,
    ...(diagLines.length > 0 ? ["", "--- Diagnostics ---", ...diagLines] : []),
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans TC', sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
      <div style="padding: 18px 20px; border-radius: 12px; border: 1px solid #e2e8f0; background: #ffffff;">
        <div style="margin-bottom: 12px;">
          <span style="display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: ${kindMeta.badgeBg}; color: ${kindMeta.badgeFg};">
            ${escapeHtml(kindMeta.en)} · ${escapeHtml(kindMeta.zh)}
          </span>
        </div>
        ${
          subjectRaw
            ? `<h2 style="margin: 0 0 8px; font-size: 18px; color: #0f172a;">${escapeHtml(subjectRaw)}</h2>`
            : ""
        }
        <p style="margin: 0 0 14px; font-size: 13px; color: #475569;">
          From: <strong>${escapeHtml(reporterName)}</strong>${
            verifiedEmail ? ` &lt;${escapeHtml(verifiedEmail)}&gt;` : ""
          }
        </p>
        <div style="padding: 14px 16px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; white-space: pre-wrap; font-size: 14px; line-height: 1.6; color: #0f172a;">${escapeHtml(
          messageRaw
        )}</div>
        ${
          diagLines.length > 0
            ? `<div style="margin-top: 16px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; line-height: 1.6;">
                <strong style="color: #475569;">Diagnostics</strong><br/>
                ${diagLines.map((l) => escapeHtml(l)).join("<br/>")}
              </div>`
            : ""
        }
      </div>
    </div>
  `.trim();

  const fromHeader = (process.env.FEEDBACK_FROM_EMAIL || DEFAULT_FROM).trim();

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [recipient],
        ...(verifiedEmail ? { reply_to: verifiedEmail } : {}),
        subject: emailSubject,
        text: textBody,
        html: htmlBody,
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[/api/feedback] Resend error:", res.status, detail.slice(0, 300));
      return NextResponse.json(
        { error: "Failed to deliver email via mail provider." },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, configured: true });
  } catch (err) {
    console.error("[/api/feedback] Network error:", err);
    return NextResponse.json(
      { error: "Failed to connect to mail provider." },
      { status: 502 }
    );
  }
}
