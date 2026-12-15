"use client";

import React, { useState } from "react";
import { Users, Copy, Check } from "lucide-react";
import { useI18n } from "@/i18n/context";
import type { FamilyInfo } from "@/types/ledger";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/ui/user-avatar";

interface FamilyPanelProps {
  family: FamilyInfo | null;
  onCreateFamily: (name: string) => Promise<void>;
  onJoinFamily: (code: string) => Promise<void>;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }
  return fallback;
}

export function FamilyPanel({
  family,
  onCreateFamily,
  onJoinFamily,
}: FamilyPanelProps) {
  const { t } = useI18n();
  const [familyName, setFamilyName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!family) return;
    await navigator.clipboard.writeText(family.inviteCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!familyName.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await onCreateFamily(familyName.trim());
      setFamilyName("");
    } catch (err) {
      setError(getErrorMessage(err, "Failed to create family"));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await onJoinFamily(inviteCode.trim());
      setInviteCode("");
    } catch (err) {
      setError(getErrorMessage(err, "Invalid invite code"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CollapsibleCard
      icon={<Users className="h-4 w-4 text-[var(--fl-success)]" />}
      title={t.settings.familySync}
      summary={family ? <Badge variant="success">{family.name}</Badge> : undefined}
    >
      <div className="space-y-4">
        {family ? (
        <div className="space-y-3">
          <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] p-3">
            <p className="text-[11px] text-[var(--fl-text-muted)]">
              {t.settings.inviteCodeLabel}
            </p>
            <div className="mt-1.5 flex items-center justify-between">
              <span className="font-mono text-lg font-bold tracking-[0.2em]">
                {family.inviteCode}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1 text-xs font-medium"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[var(--fl-success)]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t.settings.copied : t.settings.copyCode}
              </button>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-[var(--fl-text-muted)]">
              {t.settings.members} ({family.members.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {family.members.map((m) => (
                <Badge key={m.id} variant="accent" className="py-1 pr-2.5 pl-1">
                  <UserAvatar name={m.displayName} avatarUrl={m.avatarUrl} size="sm" />
                  <span>{m.displayName}</span>
                </Badge>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleCreate} className="space-y-2">
            <p className="text-xs font-medium text-[var(--fl-text-muted)]">
              {t.settings.familyCreateTitle}
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder={t.settings.familyNamePlaceholder}
                className="flex-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
              />
              <button
                type="submit"
                disabled={busy}
                className="shrink-0 rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--fl-accent-fg)] disabled:opacity-50"
              >
                {t.settings.familyCreateBtn}
              </button>
            </div>
          </form>

          <div className="border-t border-[var(--fl-border)] pt-3">
            <form onSubmit={handleJoin} className="space-y-2">
              <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                {t.settings.familyJoinTitle}
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder={t.settings.inviteCodePlaceholder}
                  className="flex-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 font-mono text-sm uppercase outline-none focus:border-[var(--fl-accent)]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="shrink-0 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] px-3.5 py-2 text-xs font-semibold"
                >
                  {t.settings.familyJoinBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--fl-danger)]">
          {error}
        </p>
      )}
      </div>
    </CollapsibleCard>
  );
}
