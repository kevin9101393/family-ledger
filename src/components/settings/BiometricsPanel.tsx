"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Fingerprint, Lock, ShieldCheck } from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { useI18n } from "@/i18n/context";
import { Badge } from "@/components/ui/badge";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import {
  clearStoredBiometricDevice,
  getAutoLockEnabled,
  getDeviceDisplayLabel,
  getStoredBiometricDevice,
  isPlatformBiometricSupported,
  setAutoLockEnabled,
  setStoredBiometricDevice,
} from "@/lib/biometrics-client";
import { cn } from "@/lib/utils";

interface BiometricsPanelProps {
  liveMode: boolean;
  userEmail: string;
  userId?: string;
}

export function BiometricsPanel({ liveMode, userEmail, userId }: BiometricsPanelProps) {
  const { t } = useI18n();
  const [autoLockEnabled, setAutoLockState] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(liveMode);
  const [busy, setBusy] = useState(false);
  const [serverConfigured, setServerConfigured] = useState(true);
  const [supported, setSupported] = useState(true);
  const [secureContext, setSecureContext] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    const cap = await isPlatformBiometricSupported();
    setSupported(cap.supported);
    setSecureContext(cap.secureContext);

    if (!liveMode) {
      setEnabled(Boolean(getStoredBiometricDevice()));
      setLoadingStatus(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/biometric/status");
      if (!res.ok) {
        setLoadingStatus(false);
        return;
      }
      const data = (await res.json()) as {
        configured?: boolean;
        enabled?: boolean;
        passkeys?: { credentialId: string }[];
      };
      setServerConfigured(data.configured !== false);

      const localDevice = getStoredBiometricDevice();
      const serverIds = new Set((data.passkeys ?? []).map((p) => p.credentialId));
      const hasLocalValid = Boolean(localDevice && serverIds.has(localDevice.credentialId));

      if (localDevice && !hasLocalValid && data.configured !== false) {
        // Stale local credential no longer on server
        clearStoredBiometricDevice();
      }
      setEnabled(Boolean(data.enabled));
    } catch {
      // keep default state
    } finally {
      setLoadingStatus(false);
    }
  }, [liveMode]);

  useEffect(() => {
    setAutoLockState(getAutoLockEnabled());
    void loadStatus();
  }, [loadStatus]);

  const handleToggleAutoLock = () => {
    const next = !autoLockEnabled;
    setAutoLockEnabled(next);
    setAutoLockState(next);
    setFeedback({
      type: "ok",
      text: next ? t.settings.autoLockSavedOn : t.settings.autoLockSavedOff,
    });
  };

  const handleToggle = async () => {
    if (busy || loadingStatus) return;
    setFeedback(null);

    // Turning OFF
    if (enabled) {
      setBusy(true);
      try {
        if (liveMode) {
          const res = await fetch("/api/auth/biometric/status", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          });
          if (!res.ok) {
            const data = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(data.error || "Failed to disable biometric sign-in");
          }
        }
        clearStoredBiometricDevice();
        setEnabled(false);
        setFeedback({ type: "ok", text: t.settings.biometricsDisabled });
      } catch (err) {
        setFeedback({
          type: "err",
          text: err instanceof Error ? err.message : "Failed to disable biometrics",
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Turning ON
    if (!secureContext) {
      setFeedback({ type: "err", text: t.auth.biometricHttpsRequired });
      return;
    }
    if (!supported) {
      setFeedback({ type: "err", text: t.auth.biometricUnsupported });
      return;
    }
    if (!liveMode) {
      setFeedback({ type: "err", text: t.auth.previewModeNotice });
      return;
    }

    setBusy(true);
    try {
      const optRes = await fetch("/api/auth/biometric/register-options", {
        method: "POST",
      });
      const optData = (await optRes.json()) as {
        options?: PublicKeyCredentialCreationOptionsJSON;
        code?: string;
        error?: string;
      };
      if (!optRes.ok || !optData.options) {
        if (optData.code === "MISSING_ADMIN_KEY") {
          setServerConfigured(false);
          throw new Error(t.settings.biometricsServerMissing);
        }
        throw new Error(optData.error || "Could not start biometric setup");
      }

      const credential = await startRegistration({ optionsJSON: optData.options });

      const verifyRes = await fetch("/api/auth/biometric/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credential,
          deviceName: getDeviceDisplayLabel(),
        }),
      });
      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        credentialId?: string;
        email?: string;
        userId?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified || !verifyData.credentialId) {
        throw new Error(verifyData.error || "Biometric verification failed");
      }

      setStoredBiometricDevice({
        credentialId: verifyData.credentialId,
        email: verifyData.email || userEmail,
        userId: verifyData.userId || userId,
      });
      setEnabled(true);
      setFeedback({ type: "ok", text: t.settings.biometricsSaved });
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "AbortError") {
        setFeedback({ type: "err", text: t.auth.biometricCancelled });
      } else {
        setFeedback({
          type: "err",
          text: err instanceof Error ? err.message : "Failed to enable biometric sign-in",
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <CollapsibleCard
      icon={<ShieldCheck className="h-4 w-4 text-[var(--fl-accent)]" />}
      title={t.settings.securityBiometrics}
      summary={
        <Badge variant={autoLockEnabled ? "success" : "muted"}>
          {autoLockEnabled ? t.settings.autoLockBadgeOn : t.settings.autoLockBadgeOff}
        </Badge>
      }
    >
      <div className="space-y-3">
        {/* Auto Sign-Out Lock Toggle */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]">
                <Lock className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold text-[var(--fl-text)]">
                {t.settings.autoLockToggleLabel}
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoLockEnabled}
              onClick={handleToggleAutoLock}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                autoLockEnabled ? "bg-[var(--fl-accent)]" : "bg-[var(--fl-border)]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform",
                  autoLockEnabled ? "translate-x-5" : "translate-x-0.5"
                )}
              />
            </button>
          </div>

          <p className="text-xs leading-relaxed text-[var(--fl-text-muted)]">
            {autoLockEnabled
              ? t.settings.autoLockEnabledDesc
              : t.settings.autoLockDisabledDesc}
          </p>
        </div>

        <div className="border-t border-[var(--fl-border)] pt-3">
          <div className="flex items-center justify-between gap-3 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]">
                <Fingerprint className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold text-[var(--fl-text)]">
                {t.settings.biometricsToggleLabel}
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              disabled={busy || loadingStatus}
              onClick={handleToggle}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50",
                enabled ? "bg-[var(--fl-accent)]" : "bg-[var(--fl-border)]"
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

          <p className="mt-2 text-xs leading-relaxed text-[var(--fl-text-muted)]">
            {t.settings.biometricsDesc}
          </p>
        </div>

        {!secureContext && (
          <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-warning-soft)] px-3 py-2 text-[11px] font-medium text-[var(--fl-warning)]">
            {t.auth.biometricHttpsRequired}
          </p>
        )}

        {liveMode && !serverConfigured && (
          <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-warning-soft)] px-3 py-2 text-[11px] font-medium text-[var(--fl-warning)]">
            {t.settings.biometricsServerMissing}
          </p>
        )}

        {feedback && (
          <p
            className={cn(
              "rounded-[var(--fl-radius-sm)] px-3 py-2 text-xs font-medium",
              feedback.type === "ok"
                ? "bg-[var(--fl-success-soft)] text-[var(--fl-success)]"
                : "bg-[var(--fl-danger-soft)] text-[var(--fl-danger)]"
            )}
          >
            {feedback.type === "ok" ? `✓ ${feedback.text}` : feedback.text}
          </p>
        )}
      </div>
    </CollapsibleCard>
  );
}
