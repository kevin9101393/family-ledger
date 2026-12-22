"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe, Fingerprint } from "lucide-react";
import { startAuthentication } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  clearStoredBiometricDevice,
  generateDeviceSessionId,
  getAutoLockEnabled,
  getStoredBiometricDevice,
  isPlatformBiometricSupported,
  setAutoLockEnabled,
  setDeviceSessionId,
  setStoredBiometricDevice,
} from "@/lib/biometrics-client";
import { updateProfileActiveSession } from "@/lib/supabase/repository";
import { useI18n } from "@/i18n/context";
import { Card } from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const configured = isSupabaseConfigured();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [staySignedIn, setStaySignedIn] = useState(true);
  const [timeoutNotice, setTimeoutNotice] = useState(false);
  const [otherDeviceNotice, setOtherDeviceNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setStaySignedIn(!getAutoLockEnabled());
    const params = new URLSearchParams(window.location.search);
    const reason = params.get("reason");
    if (reason === "timeout") {
      setTimeoutNotice(true);
    } else if (reason === "other_device") {
      setOtherDeviceNotice(true);
    }
  }, []);

  const handleBiometricSignIn = async () => {
    setError(null);
    setInfo(null);

    if (!configured) {
      setError(t.auth.previewModeNotice);
      return;
    }

    const cap = await isPlatformBiometricSupported();
    if (!cap.secureContext) {
      setError(t.auth.biometricHttpsRequired);
      return;
    }
    if (!cap.supported) {
      setError(t.auth.biometricUnsupported);
      return;
    }

    setBiometricLoading(true);
    try {
      const localDevice = getStoredBiometricDevice();

      const optRes = await fetch("/api/auth/biometric/login-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credentialId: localDevice?.credentialId,
        }),
      });
      const optData = (await optRes.json()) as {
        options?: PublicKeyCredentialRequestOptionsJSON;
        code?: string;
        error?: string;
      };
      if (!optRes.ok || !optData.options) {
        if (optData.code === "MISSING_ADMIN_KEY") {
          throw new Error(t.settings.biometricsServerMissing);
        }
        throw new Error(optData.error || "Could not start biometric sign-in");
      }

      const credential = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch("/api/auth/biometric/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        credentialId?: string;
        email?: string;
        deviceSessionId?: string;
        code?: string;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.verified) {
        if (verifyData.code === "PASSKEY_NOT_FOUND") {
          clearStoredBiometricDevice();
          throw new Error(t.auth.biometricNotSetup);
        }
        throw new Error(verifyData.error || "Biometric sign-in failed");
      }

      if (verifyData.credentialId) {
        setStoredBiometricDevice({
          credentialId: verifyData.credentialId,
          email: verifyData.email || localDevice?.email || "",
        });
      }

      if (verifyData.deviceSessionId) {
        setDeviceSessionId(verifyData.deviceSessionId);
      }

      setAutoLockEnabled(!staySignedIn);
      router.push("/");
      router.refresh();
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "AbortError") {
        setError(t.auth.biometricCancelled);
      } else {
        setError(err instanceof Error ? err.message : "Biometric sign-in failed");
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const supabase = createClient();
    if (!supabase) {
      setError(t.auth.previewModeNotice);
      return;
    }

    setLoading(true);
    try {
      if (mode === "signin") {
        const { data: signInData, error: signInErr } =
          await supabase.auth.signInWithPassword({
            email,
            password,
          });
        if (signInErr) throw signInErr;

        // Enforce single active device: stamp fresh session ID & kick out other devices
        const deviceSessionId = generateDeviceSessionId();
        setDeviceSessionId(deviceSessionId);
        if (signInData.user?.id) {
          await updateProfileActiveSession(supabase, signInData.user.id, deviceSessionId).catch(
            () => {}
          );
        }
        await supabase.auth.signOut({ scope: "others" }).catch(() => {});

        setAutoLockEnabled(!staySignedIn);
        router.push("/");
        router.refresh();
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              display_name: displayName.trim() || email.split("@")[0],
            },
          },
        });
        if (signUpErr) throw signUpErr;
        if (data.session) {
          const deviceSessionId = generateDeviceSessionId();
          setDeviceSessionId(deviceSessionId);
          if (data.user?.id) {
            await updateProfileActiveSession(supabase, data.user.id, deviceSessionId).catch(
              () => {}
            );
          }
          await supabase.auth.signOut({ scope: "others" }).catch(() => {});

          setAutoLockEnabled(!staySignedIn);
          router.push("/");
          router.refresh();
        } else {
          setInfo(t.auth.checkEmail);
          setMode("signin");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[460px] flex-col justify-center bg-[var(--fl-bg)] px-5 py-10">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/icon.svg?v=5"
            alt={t.appName}
            className="h-11 w-11 rounded-2xl border border-[var(--fl-border)] bg-white p-1.5 shadow-sm"
          />
          <div>
            <h1 className="text-lg font-bold tracking-tight">{t.appName}</h1>
            <p className="text-xs text-[var(--fl-text-muted)]">
              {locale === "zh-TW" ? "Ledger" : "帳"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setLocale(locale === "zh-TW" ? "en" : "zh-TW")}
          className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-3 py-1.5 text-xs font-medium text-[var(--fl-text-muted)]"
        >
          <Globe className="h-3.5 w-3.5" />
          {locale === "zh-TW" ? "EN" : "繁中"}
        </button>
      </div>

      {!configured && (
        <Card className="mb-4 border-[var(--fl-warning)]/40 bg-[var(--fl-warning-soft)] p-4 text-xs">
          <p className="font-medium text-[var(--fl-warning)]">{t.auth.previewModeNotice}</p>
          <Link
            href="/"
            className="mt-2 inline-flex items-center gap-1 font-semibold text-[var(--fl-accent)] underline"
          >
            {t.auth.backToPreview}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>
      )}

      {timeoutNotice && (
        <Card className="mb-4 border-[var(--fl-accent)]/35 bg-[var(--fl-accent-soft)] px-4 py-3 text-xs font-medium text-[var(--fl-accent)]">
          ⏱ {t.auth.biometricTimeoutBanner}
        </Card>
      )}

      {otherDeviceNotice && (
        <Card className="mb-4 border-[var(--fl-warning)]/45 bg-[var(--fl-warning-soft)] px-4 py-3 text-xs font-medium text-[var(--fl-warning)]">
          🔒 {t.auth.otherDeviceBanner}
        </Card>
      )}

      <Card className="p-6">
        <h2 className="mb-4 text-base font-bold">
          {mode === "signin" ? t.auth.signIn : t.auth.signUp}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "signup" && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.auth.displayName}
              </span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t.auth.displayNamePlaceholder}
                className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.auth.email}
            </span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.auth.password}
            </span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--fl-accent)]"
            />
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)]/70 px-3 py-2.5">
            <input
              type="checkbox"
              checked={staySignedIn}
              onChange={(e) => {
                const next = e.target.checked;
                setStaySignedIn(next);
                setAutoLockEnabled(!next);
              }}
              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--fl-accent)]"
            />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-[var(--fl-text)]">
                {t.auth.staySignedInLabel}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-[var(--fl-text-muted)]">
                {t.auth.staySignedInHint}
              </span>
            </span>
          </label>

          {error && (
            <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--fl-danger)]">
              {error}
            </p>
          )}

          {info && (
            <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-success-soft)] px-3 py-2 text-xs font-medium text-[var(--fl-success)]">
              {info}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || biometricLoading || !configured}
            className="w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm transition active:scale-[0.99] disabled:opacity-50"
          >
            {loading ? "..." : mode === "signin" ? t.auth.signIn : t.auth.signUp}
          </button>
        </form>

        {mode === "signin" && (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-3 text-[11px] text-[var(--fl-text-subtle)]">
              <span className="h-px flex-1 bg-[var(--fl-border)]" />
              <span>{t.auth.orDivider}</span>
              <span className="h-px flex-1 bg-[var(--fl-border)]" />
            </div>

            <button
              type="button"
              disabled={biometricLoading || loading || !configured}
              onClick={handleBiometricSignIn}
              className="flex w-full items-center justify-center gap-2 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/45 bg-[var(--fl-accent-soft)] py-2.5 text-sm font-semibold text-[var(--fl-accent)] transition hover:border-[var(--fl-accent)] active:scale-[0.99] disabled:opacity-50"
            >
              <Fingerprint className="h-4 w-4" />
              <span>
                {biometricLoading ? t.auth.biometricChecking : t.auth.biometricSignIn}
              </span>
            </button>
          </div>
        )}

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setInfo(null);
              setMode(mode === "signin" ? "signup" : "signin");
            }}
            className="text-xs font-medium text-[var(--fl-accent)] hover:underline"
          >
            {mode === "signin" ? t.auth.switchToSignUp : t.auth.switchToSignIn}
          </button>
        </div>
      </Card>
    </div>
  );
}
