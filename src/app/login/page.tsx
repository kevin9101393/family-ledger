"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Wallet, ArrowRight, Globe } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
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
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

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
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) throw signInErr;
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
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--fl-accent)] text-white shadow-sm">
            <Wallet className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-tight">{t.appName}</h1>
            <p className="text-xs text-[var(--fl-text-muted)]">Family Ledger</p>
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
            disabled={loading || !configured}
            className="w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm transition active:scale-[0.99] disabled:opacity-50"
          >
            {loading ? "..." : mode === "signin" ? t.auth.signIn : t.auth.signUp}
          </button>
        </form>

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
