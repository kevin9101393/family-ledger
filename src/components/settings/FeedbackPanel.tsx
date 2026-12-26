"use client";

import React, { useState } from "react";
import { Bug, CheckCircle2, Lightbulb, MessageSquare, MessageSquarePlus, Send } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { useTheme } from "@/components/theme/ThemeProvider";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { cn } from "@/lib/utils";

type FeedbackKind = "bug" | "suggestion" | "feedback";

const FALLBACK_RECIPIENT = "kevin9101393@gmail.com";

interface FeedbackPanelProps {
  reporterName: string;
  reporterEmail: string;
  isOnline: boolean;
}

export function FeedbackPanel({
  reporterName,
  reporterEmail,
  isOnline,
}: FeedbackPanelProps) {
  const { locale, t } = useI18n();
  const { theme } = useTheme();

  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{
    type: "success" | "mailto" | "error";
    text: string;
  } | null>(null);

  const buildDiagnostics = () => {
    const standalone =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(display-mode: standalone)").matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true);
    const viewport =
      typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : "";
    return {
      locale,
      theme,
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
      viewport,
      standalone,
      online: isOnline,
      timestamp: new Date().toISOString(),
    };
  };

  const openMailtoFallback = (recipient: string) => {
    const kindLabel =
      kind === "bug"
        ? "Bug Report"
        : kind === "suggestion"
          ? "Feature Request"
          : "Feedback";
    const mailSubject = subject.trim()
      ? `[Ledger · 帳] [${kindLabel}] ${subject.trim()}`
      : `[Ledger · 帳] [${kindLabel}] from ${reporterName || "User"}`;
    const diag = includeDiagnostics ? buildDiagnostics() : null;
    const bodyLines = [
      message.trim(),
      "",
      `From: ${reporterName || "User"}${reporterEmail ? ` (${reporterEmail})` : ""}`,
      ...(diag
        ? [
            "",
            "--- Diagnostics ---",
            `Time: ${diag.timestamp}`,
            `Locale: ${diag.locale} | Theme: ${diag.theme}`,
            `Mode: ${diag.standalone ? "Installed PWA" : "Browser"} | Viewport: ${diag.viewport}`,
            `Device: ${diag.userAgent}`,
          ]
        : []),
    ];
    const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
      mailSubject
    )}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
    window.location.href = mailtoUrl;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedMsg = message.trim();
    if (trimmedMsg.length < 3 || sending) return;
    setStatus(null);

    if (!isOnline) {
      openMailtoFallback(FALLBACK_RECIPIENT);
      setStatus({
        type: "mailto",
        text: t.settings.feedbackMailtoOpened,
      });
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          subject: subject.trim(),
          message: trimmedMsg,
          reporterName,
          reporterEmail,
          includeDiagnostics,
          diagnostics: includeDiagnostics ? buildDiagnostics() : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        setSubject("");
        setMessage("");
        setStatus({
          type: "success",
          text: t.settings.feedbackSent,
        });
        return;
      }

      if (res.ok && data.configured === false) {
        openMailtoFallback(
          typeof data.recipient === "string" && data.recipient
            ? data.recipient
            : FALLBACK_RECIPIENT
        );
        setStatus({
          type: "mailto",
          text: t.settings.feedbackMailtoFallback,
        });
        return;
      }

      setStatus({
        type: "error",
        text:
          typeof data.error === "string" && data.error
            ? data.error
            : t.settings.feedbackFailed,
      });
    } catch {
      openMailtoFallback(FALLBACK_RECIPIENT);
      setStatus({
        type: "mailto",
        text: t.settings.feedbackMailtoOpened,
      });
    } finally {
      setSending(false);
    }
  };

  const kinds: {
    id: FeedbackKind;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "bug", label: t.settings.feedbackTypeBug, Icon: Bug },
    { id: "suggestion", label: t.settings.feedbackTypeSuggestion, Icon: Lightbulb },
    { id: "feedback", label: t.settings.feedbackTypeGeneral, Icon: MessageSquare },
  ];

  return (
    <CollapsibleCard
      icon={<MessageSquarePlus className="h-4 w-4 text-[var(--fl-accent)]" />}
      title={t.settings.feedbackTitle}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <p className="text-[11px] leading-relaxed text-[var(--fl-text-muted)]">
          {t.settings.feedbackDesc}
        </p>

        {/* Feedback Type Selector */}
        <div className="grid grid-cols-3 gap-1.5 text-xs font-medium">
          {kinds.map(({ id, label, Icon }) => {
            const active = kind === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setKind(id)}
                className={cn(
                  "flex items-center justify-center gap-1 rounded-[var(--fl-radius-sm)] border px-2 py-2 transition active:scale-[0.98]",
                  active
                    ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] font-semibold text-[var(--fl-accent)]"
                    : "border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-text-muted)]"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Optional Subject */}
        <input
          type="text"
          maxLength={120}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={t.settings.feedbackSubjectPlaceholder}
          className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-xs outline-none focus:border-[var(--fl-accent)]"
        />

        {/* Message Body */}
        <textarea
          rows={4}
          required
          maxLength={3000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t.settings.feedbackMessagePlaceholder}
          className="w-full resize-none rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-xs leading-relaxed outline-none focus:border-[var(--fl-accent)]"
        />

        {/* Include Device / App Diagnostics */}
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--fl-text-muted)]">
          <input
            type="checkbox"
            checked={includeDiagnostics}
            onChange={(e) => setIncludeDiagnostics(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--fl-accent)]"
          />
          <span>{t.settings.feedbackIncludeDiagnostics}</span>
        </label>

        {status && (
          <div
            className={cn(
              "flex items-start gap-1.5 rounded-[var(--fl-radius-sm)] px-3 py-2 text-xs font-medium",
              status.type === "success"
                ? "bg-[var(--fl-success-soft)] text-[var(--fl-success)]"
                : status.type === "mailto"
                  ? "bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                  : "bg-[var(--fl-danger-soft)] text-[var(--fl-danger)]"
            )}
          >
            {status.type === "success" && (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={sending || message.trim().length < 3}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--fl-accent-fg)] shadow-xs transition active:scale-[0.98] disabled:opacity-45"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{sending ? t.settings.feedbackSending : t.settings.feedbackSendBtn}</span>
        </button>
      </form>
    </CollapsibleCard>
  );
}
