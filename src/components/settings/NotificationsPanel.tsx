"use client";

import React, { useEffect, useState } from "react";
import { Bell, Send } from "lucide-react";
import { useI18n } from "@/i18n/context";
import {
  disableDevicePushNotifications,
  enableDevicePushNotifications,
  getActivePushEndpoint,
  isWebPushSupported,
  sendTestPushNotification,
} from "@/lib/notifications-client";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface NotificationsPanelProps {
  liveMode: boolean;
}

export function NotificationsPanel({ liveMode }: NotificationsPanelProps) {
  const { locale, t } = useI18n();
  const [supported, setSupported] = useState(true);
  const [vapidConfigured, setVapidConfigured] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const canPush = isWebPushSupported();
    setSupported(canPush);

    if (canPush) {
      getActivePushEndpoint()
        .then((ep) => setEnabled(Boolean(ep)))
        .catch(() => {});
    }

    if (liveMode) {
      fetch("/api/notifications/subscribe")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { vapidConfigured?: boolean } | null) => {
          if (data && typeof data.vapidConfigured === "boolean") {
            setVapidConfigured(data.vapidConfigured);
          }
        })
        .catch(() => {});
    }
  }, [liveMode]);

  const handleToggle = async () => {
    if (busy) return;
    setMessage(null);
    setBusy(true);
    try {
      if (enabled) {
        await disableDevicePushNotifications();
        setEnabled(false);
      } else {
        const res = await enableDevicePushNotifications();
        if (res.ok) {
          setEnabled(true);
        } else if (res.error === "SERVER_VAPID_MISSING") {
          setMessage({ type: "err", text: t.settings.pushServerMissing });
        } else if (res.error === "PERMISSION_DENIED") {
          setMessage({ type: "err", text: t.settings.pushDenied });
        } else {
          setMessage({ type: "err", text: res.error || "Failed to enable notifications." });
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    if (testing) return;
    setMessage(null);
    setTesting(true);
    try {
      const res = await sendTestPushNotification(locale);
      if (res.ok) {
        setMessage({ type: "ok", text: t.settings.pushTestSent });
      } else {
        setMessage({ type: "err", text: res.error || "Failed to send test push." });
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <CollapsibleCard
      icon={<Bell className="h-4 w-4 text-[var(--fl-accent)]" />}
      title={t.settings.notificationsTitle}
      summary={
        <Badge variant={enabled ? "success" : "muted"}>
          {enabled ? t.settings.pushEnabled : t.settings.pushOff}
        </Badge>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--fl-text)]">
              {t.settings.pushToggleLabel}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--fl-text-muted)]">
              {t.settings.pushDesc}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            disabled={busy || !supported || !liveMode}
            onClick={handleToggle}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40",
              enabled ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
            )}
          >
            <span
              className={cn(
                "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform",
                enabled ? "translate-x-5" : "translate-x-0.5"
              )}
            />
          </button>
        </div>

        {!supported && (
          <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-[11px] text-[var(--fl-text-muted)]">
            {t.settings.pushUnsupported}
          </p>
        )}

        {supported && liveMode && !vapidConfigured && (
          <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-warning-soft)] px-3 py-2 text-[11px] text-[var(--fl-warning)]">
            {t.settings.pushServerMissing}
          </p>
        )}

        {enabled && liveMode && (
          <button
            type="button"
            disabled={testing}
            onClick={handleSendTest}
            className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-xs font-semibold text-[var(--fl-text)] transition hover:border-[var(--fl-accent)] active:scale-[0.98] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5 text-[var(--fl-accent)]" />
            <span>{testing ? "..." : t.settings.pushSendTest}</span>
          </button>
        )}

        {message && (
          <p
            className={cn(
              "rounded-[var(--fl-radius-sm)] px-3 py-2 text-xs font-medium",
              message.type === "ok"
                ? "bg-[var(--fl-success-soft)] text-[var(--fl-success)]"
                : "bg-[var(--fl-danger-soft)] text-[var(--fl-danger)]"
            )}
          >
            {message.text}
          </p>
        )}
      </div>
    </CollapsibleCard>
  );
}
