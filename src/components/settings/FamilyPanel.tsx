"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Users,
  Copy,
  Check,
  RefreshCw,
  UserMinus,
  LogOut,
  Trash2,
  X,
  Crown,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import type { FamilyInfo, MemberProfile } from "@/types/ledger";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/ui/user-avatar";

interface FamilyPanelProps {
  family: FamilyInfo | null;
  currentUserId?: string;
  onCreateFamily: (name: string) => Promise<void>;
  onJoinFamily: (code: string) => Promise<void>;
  onRenameFamily: (name: string) => Promise<void>;
  onRegenerateInviteCode: () => Promise<void>;
  onRemoveMember: (member: MemberProfile) => Promise<void>;
  onLeaveFamily: () => Promise<void>;
  onDeleteFamily: () => Promise<void>;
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
  currentUserId,
  onCreateFamily,
  onJoinFamily,
  onRenameFamily,
  onRegenerateInviteCode,
  onRemoveMember,
  onLeaveFamily,
  onDeleteFamily,
}: FamilyPanelProps) {
  const { locale, t } = useI18n();
  const [familyName, setFamilyName] = useState("");
  const [renameDraft, setRenameDraft] = useState(family?.name ?? "");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [savedNameToast, setSavedNameToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [viewingMember, setViewingMember] = useState<MemberProfile | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<MemberProfile | null>(null);
  const [confirmLeaveOrDelete, setConfirmLeaveOrDelete] = useState<"leave" | "delete" | null>(
    null
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setRenameDraft(family?.name ?? "");
  }, [family?.name]);

  const currentMember = family?.members.find((m) => m.id === currentUserId);
  const isOwner = currentMember?.role === "owner";

  const sortedMembers = family
    ? [...family.members].sort((a, b) => {
        if (a.role === "owner" && b.role !== "owner") return -1;
        if (b.role === "owner" && a.role !== "owner") return 1;
        return a.displayName.localeCompare(b.displayName);
      })
    : [];

  const handleCopy = async () => {
    if (!family) return;
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(family.inviteCode);
    }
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

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!family || !renameDraft.trim() || renameDraft.trim() === family.name) return;
    setError(null);
    setBusy(true);
    try {
      await onRenameFamily(renameDraft.trim());
      setSavedNameToast(true);
      window.setTimeout(() => setSavedNameToast(false), 2000);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to rename group"));
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    if (!family || regenerating) return;
    setError(null);
    setRegenerating(true);
    try {
      await onRegenerateInviteCode();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to regenerate invite code"));
    } finally {
      setRegenerating(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemoveMember) return;
    const target = confirmRemoveMember;
    setConfirmRemoveMember(null);
    setError(null);
    setBusy(true);
    try {
      await onRemoveMember(target);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to remove member"));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmLeaveOrDelete = async () => {
    if (!confirmLeaveOrDelete) return;
    const action = confirmLeaveOrDelete;
    setConfirmLeaveOrDelete(null);
    setError(null);
    setBusy(true);
    try {
      if (action === "delete") {
        await onDeleteFamily();
      } else {
        await onLeaveFamily();
      }
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          action === "delete" ? "Failed to dissolve group" : "Failed to leave group"
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const viewingInitial = (viewingMember?.displayName || "?").trim().charAt(0).toUpperCase();

  return (
    <>
      <CollapsibleCard
        icon={<Users className="h-4 w-4 text-[var(--fl-success)]" />}
        title={t.settings.familySync}
        summary={family ? <Badge variant="success">{family.name}</Badge> : undefined}
      >
        <div className="space-y-4">
          {family ? (
            <div className="space-y-3.5">
              {/* Group Name (Editable for Owner) */}
              {isOwner ? (
                <form onSubmit={handleRename} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="family-group-name"
                      className="text-xs font-medium text-[var(--fl-text-muted)]"
                    >
                      {t.settings.familyGroupName}
                    </label>
                    {savedNameToast && (
                      <span className="text-xs font-semibold text-[var(--fl-success)]">
                        ✓ {t.settings.nameSaved}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      id="family-group-name"
                      type="text"
                      required
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="flex-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--fl-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={
                        busy || !renameDraft.trim() || renameDraft.trim() === family.name
                      }
                      className="shrink-0 rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--fl-accent-fg)] disabled:opacity-40"
                    >
                      {t.settings.saveName}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3 py-2 text-xs">
                  <span className="text-[var(--fl-text-muted)]">{t.settings.familyGroupName}</span>
                  <span className="font-semibold text-[var(--fl-text)]">{family.name}</span>
                </div>
              )}

              {/* Invite Code Box */}
              <div className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] p-3">
                <p className="text-[11px] text-[var(--fl-text-muted)]">
                  {t.settings.inviteCodeLabel}
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-lg font-bold tracking-[0.2em]">
                    {family.inviteCode}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {isOwner && (
                      <button
                        type="button"
                        disabled={regenerating}
                        onClick={handleRegenerate}
                        title={t.settings.regenerateCode}
                        className="inline-flex items-center gap-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2 py-1 text-xs font-medium text-[var(--fl-text-muted)] hover:text-[var(--fl-text)] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1 text-xs font-medium"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[var(--fl-success)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? t.settings.copied : t.settings.copyCode}
                    </button>
                  </div>
                </div>
              </div>

              {/* Members List (Tap Name/Avatar to View Big Profile Photo + Owner Remove) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-xs font-medium text-[var(--fl-text-muted)]">
                    {t.settings.members} ({family.members.length})
                  </p>
                  <p className="text-[10px] text-[var(--fl-text-subtle)]">
                    {t.settings.familyTapAvatarHint}
                  </p>
                </div>

                <div className="divide-y divide-[var(--fl-border)] overflow-hidden rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] bg-[var(--fl-bg)]">
                  {sortedMembers.map((m) => {
                    const isSelf = m.id === currentUserId;
                    const memberIsOwner = m.role === "owner";
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 px-3 py-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => setViewingMember(m)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition active:opacity-75"
                        >
                          <UserAvatar
                            name={m.displayName}
                            avatarUrl={m.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[var(--fl-text)]">
                              {m.displayName}
                              {isSelf && (
                                <span className="ml-1.5 text-[11px] font-normal text-[var(--fl-text-muted)]">
                                  ({t.settings.familyYou})
                                </span>
                              )}
                            </p>
                            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--fl-text-subtle)]">
                              {memberIsOwner && (
                                <Crown className="h-3 w-3 text-[var(--fl-warning)]" />
                              )}
                              {memberIsOwner ? t.settings.familyOwner : t.settings.familyMember}
                            </span>
                          </div>
                        </button>

                        {isOwner && !isSelf && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmRemoveMember(m)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-danger)]/35 bg-[var(--fl-danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--fl-danger)] transition active:scale-95 disabled:opacity-50"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            <span>{t.settings.familyRemoveMember}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Group Danger Action: Dissolve (Owner) or Leave (Member) */}
              <div className="border-t border-[var(--fl-border)] pt-3">
                {isOwner ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmLeaveOrDelete("delete")}
                    className="flex w-full items-center justify-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-danger)]/40 bg-[var(--fl-danger-soft)] py-2 text-xs font-semibold text-[var(--fl-danger)] transition active:scale-[0.99] disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.settings.familyDeleteBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmLeaveOrDelete("leave")}
                    className="flex w-full items-center justify-center gap-1.5 rounded-[var(--fl-radius-sm)] border border-[var(--fl-danger)]/40 bg-[var(--fl-danger-soft)] py-2 text-xs font-semibold text-[var(--fl-danger)] transition active:scale-[0.99] disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t.settings.familyLeaveBtn}</span>
                  </button>
                )}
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

      {/* Big Profile Picture Preview Lightbox (Portaled to document.body) */}
      {mounted &&
        viewingMember &&
        createPortal(
          <div
            onClick={() => setViewingMember(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex w-full max-w-[320px] flex-col items-center rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] px-6 pt-8 pb-6 shadow-[var(--fl-shadow-float)]"
            >
              <button
                type="button"
                onClick={() => setViewingMember(null)}
                aria-label="Close"
                className="absolute top-3 right-3 rounded-full p-1.5 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
              >
                <X className="h-5 w-5" />
              </button>

              {viewingMember.avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={viewingMember.avatarUrl}
                  alt={viewingMember.displayName}
                  className="h-52 w-52 rounded-full border-4 border-[var(--fl-surface-subtle)] object-cover shadow-lg"
                />
              ) : (
                <div className="flex h-52 w-52 items-center justify-center rounded-full border-4 border-[var(--fl-surface-subtle)] bg-[var(--fl-accent-soft)] text-6xl font-bold text-[var(--fl-accent)] shadow-lg">
                  {viewingInitial}
                </div>
              )}

              <h3 className="mt-4 text-lg font-bold text-[var(--fl-text)]">
                {viewingMember.displayName}
              </h3>
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--fl-surface-subtle)] px-3 py-0.5 text-xs font-medium text-[var(--fl-text-muted)]">
                {viewingMember.role === "owner" && (
                  <Crown className="h-3.5 w-3.5 text-[var(--fl-warning)]" />
                )}
                {viewingMember.role === "owner"
                  ? t.settings.familyOwner
                  : t.settings.familyMember}
                {viewingMember.id === currentUserId
                  ? locale === "zh-TW"
                    ? " · 你"
                    : " · You"
                  : ""}
              </p>
            </div>
          </div>,
          document.body
        )}

      {/* Remove Member Confirmation Modal */}
      {mounted &&
        confirmRemoveMember &&
        createPortal(
          <div
            onClick={() => setConfirmRemoveMember(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
              <h2 className="text-base font-bold text-[var(--fl-text)]">
                {t.settings.familyRemoveConfirmTitle}
              </h2>
              <div className="mt-3 flex items-center gap-2.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm">
                <UserAvatar
                  name={confirmRemoveMember.displayName}
                  avatarUrl={confirmRemoveMember.avatarUrl}
                  size="md"
                />
                <span className="font-medium text-[var(--fl-text)]">
                  {confirmRemoveMember.displayName}
                </span>
              </div>
              <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
                {t.settings.familyRemoveConfirmDesc}
              </p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRemoveMember(null)}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRemove}
                  className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98]"
                >
                  {t.settings.familyRemoveMember}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Leave or Dissolve Family Confirmation Modal */}
      {mounted &&
        confirmLeaveOrDelete &&
        createPortal(
          <div
            onClick={() => setConfirmLeaveOrDelete(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
              <h2 className="text-base font-bold text-[var(--fl-text)]">
                {confirmLeaveOrDelete === "delete"
                  ? t.settings.familyDeleteConfirmTitle
                  : t.settings.familyLeaveConfirmTitle}
              </h2>
              <p className="mt-2.5 text-xs text-[var(--fl-text-muted)]">
                {confirmLeaveOrDelete === "delete"
                  ? t.settings.familyDeleteConfirmDesc
                  : t.settings.familyLeaveConfirmDesc}
              </p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLeaveOrDelete(null)}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmLeaveOrDelete}
                  className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98]"
                >
                  {confirmLeaveOrDelete === "delete"
                    ? t.settings.familyDeleteBtn
                    : t.settings.familyLeaveBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
