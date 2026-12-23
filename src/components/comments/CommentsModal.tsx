"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  MessageCircle,
  Pencil,
  Send,
  SmilePlus,
  Trash2,
  Users,
  Lock,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import {
  COMMENT_REACTION_EMOJIS,
  formatCommentTime,
} from "@/lib/comments";
import {
  getBackdropMotionClass,
  getSheetMotionClass,
  useAnimatedPresence,
  useLastNonNull,
} from "@/lib/use-animated-presence";
import { UserAvatar } from "@/components/ui/user-avatar";
import { cn } from "@/lib/utils";
import type {
  CommentReactionEmoji,
  CommentTargetType,
  ItemComment,
  MemberProfile,
} from "@/types/ledger";

export interface CommentSheetTarget {
  targetType: CommentTargetType;
  targetId: string;
  title: string;
  subtitle?: string;
  emoji?: string;
  isShared?: boolean;
}

interface CommentsModalProps {
  open: boolean;
  target: CommentSheetTarget | null;
  comments: ItemComment[];
  currentUserId: string;
  members: MemberProfile[];
  onClose: () => void;
  onAddComment: (
    targetType: CommentTargetType,
    targetId: string,
    body: string
  ) => Promise<void> | void;
  onEditComment: (commentId: string, body: string) => Promise<void> | void;
  onDeleteComment: (commentId: string) => Promise<void> | void;
  onToggleReaction: (
    commentId: string,
    emoji: CommentReactionEmoji
  ) => Promise<void> | void;
}

export function CommentsModal({
  open,
  target,
  comments,
  currentUserId,
  members,
  onClose,
  onAddComment,
  onEditComment,
  onDeleteComment,
  onToggleReaction,
}: CommentsModalProps) {
  const { t, locale } = useI18n();
  const { rendered, visible } = useAnimatedPresence(open, 220);
  const displayTarget = useLastNonNull(target);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openPickerId, setOpenPickerId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef<number>(0);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [open]);

  // Reset inline states when switching targets or closing
  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setEditDraft("");
      setConfirmDeleteId(null);
      setOpenPickerId(null);
      setErrorMsg(null);
    }
  }, [open, target?.targetType, target?.targetId]);

  // Auto-scroll to bottom when opening or when a new comment arrives
  useEffect(() => {
    if (!open) {
      prevCountRef.current = 0;
      return;
    }
    if (comments.length > prevCountRef.current) {
      const timer = setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: prevCountRef.current === 0 ? "auto" : "smooth" });
      }, 40);
      prevCountRef.current = comments.length;
      return () => clearTimeout(timer);
    }
    prevCountRef.current = comments.length;
  }, [open, comments.length]);

  if (!rendered || !displayTarget || typeof document === "undefined") return null;

  const activeTarget = displayTarget;

  const memberNameById = new Map<string, string>();
  for (const m of members) {
    memberNameById.set(m.id, m.displayName);
  }

  const targetTypeLabel = (() => {
    switch (activeTarget.targetType) {
      case "expense":
        return t.comments.targetExpense;
      case "income":
        return t.comments.targetIncome;
      case "loan":
        return t.comments.targetLoan;
      case "ledger":
        return t.comments.targetLedger;
    }
  })();

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onAddComment(activeTarget.targetType, activeTarget.targetId, trimmed);
      setDraft("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : t.comments.failedToPost
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (commentId: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed || savingEdit) return;
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      await onEditComment(commentId, trimmed);
      setEditingId(null);
      setEditDraft("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : t.comments.failedToEdit
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setErrorMsg(null);
    try {
      await onDeleteComment(commentId);
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : t.comments.failedToDelete
      );
    }
  };

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-[70] flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center",
        getBackdropMotionClass(visible)
      )}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.comments.title}
        className={cn(
          "flex max-h-[82dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[24px] border border-[var(--fl-border)] bg-[var(--fl-surface)] shadow-2xl sm:rounded-[24px]",
          getSheetMotionClass(visible)
        )}
        onClick={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--fl-border)] px-5 py-4 touch-none">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] bg-[var(--fl-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-accent)]">
                <MessageCircle className="h-3 w-3" />
                {targetTypeLabel}
              </span>
              {activeTarget.isShared !== undefined && (
                <span className="inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] bg-[var(--fl-surface-muted)] px-2 py-0.5 text-[10px] font-medium text-[var(--fl-text-muted)]">
                  {activeTarget.isShared ? (
                    <>
                      <Users className="h-2.5 w-2.5" />
                      {t.ledger.shared}
                    </>
                  ) : (
                    <>
                      <Lock className="h-2.5 w-2.5" />
                      {t.ledger.private}
                    </>
                  )}
                </span>
              )}
              <span className="text-[11px] font-semibold text-[var(--fl-text-muted)]">
                · {comments.length}
              </span>
            </div>
            <h2 className="mt-1.5 flex items-center gap-1.5 truncate text-base font-bold text-[var(--fl-text)]">
              {activeTarget.emoji && <span className="shrink-0">{activeTarget.emoji}</span>}
              <span className="truncate">{activeTarget.title}</span>
            </h2>
            {activeTarget.subtitle && (
              <p className="mt-0.5 truncate text-xs text-[var(--fl-text-muted)]">
                {activeTarget.subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.comments.close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fl-surface-muted)] text-[var(--fl-text-muted)] transition-colors hover:text-[var(--fl-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Thread */}
        <div className="min-h-[180px] flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {comments.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--fl-surface-muted)] text-[var(--fl-text-muted)]">
                <MessageCircle className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[var(--fl-text)]">
                {t.comments.emptyTitle}
              </p>
              <p className="mt-1 max-w-[270px] text-xs text-[var(--fl-text-muted)]">
                {activeTarget.isShared
                  ? t.comments.emptySharedHint
                  : t.comments.emptyPrivateHint}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {comments.map((comment) => {
                const isMine = comment.authorId === currentUserId;
                const isEditing = editingId === comment.id;
                const isConfirmingDelete = confirmDeleteId === comment.id;
                const isPickerOpen = openPickerId === comment.id;
                const activeReactions = COMMENT_REACTION_EMOJIS.filter(
                  (emoji) => (comment.reactions[emoji]?.length ?? 0) > 0
                );

                return (
                  <div
                    key={comment.id}
                    className="rounded-[16px] border border-[var(--fl-border)] bg-[var(--fl-bg)]/60 p-3"
                  >
                    {/* Author + Time + Own Actions */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <UserAvatar
                          name={comment.authorName}
                          avatarUrl={comment.authorAvatarUrl}
                          size="xs"
                        />
                        <span className="truncate text-xs font-semibold text-[var(--fl-text)]">
                          {comment.authorName}
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--fl-text-muted)]">
                          {formatCommentTime(comment.createdAt, locale)}
                        </span>
                        {comment.editedAt && (
                          <span className="shrink-0 text-[10px] italic text-[var(--fl-text-muted)]">
                            ({t.comments.edited})
                          </span>
                        )}
                      </div>

                      {isMine && !isEditing && (
                        <div className="flex shrink-0 items-center gap-1">
                          {isConfirmingDelete ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDelete(comment.id)}
                                className="rounded-md bg-[var(--fl-danger)] px-2 py-0.5 text-[10px] font-semibold text-white"
                              >
                                {t.comments.delete}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md bg-[var(--fl-surface-muted)] px-2 py-0.5 text-[10px] font-medium text-[var(--fl-text-muted)]"
                              >
                                {t.comments.cancel}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(comment.id);
                                  setEditDraft(comment.body);
                                  setConfirmDeleteId(null);
                                }}
                                aria-label={t.comments.edit}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--fl-text-muted)] transition-colors hover:bg-[var(--fl-surface-muted)] hover:text-[var(--fl-text)]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(comment.id)}
                                aria-label={t.comments.delete}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--fl-text-muted)] transition-colors hover:bg-[var(--fl-danger-soft)] hover:text-[var(--fl-danger)]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Body or Inline Edit */}
                    {isEditing ? (
                      <div className="mt-2 space-y-2">
                        <textarea
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          rows={2}
                          maxLength={2000}
                          autoFocus
                          className="w-full resize-none rounded-xl border border-[var(--fl-accent)] bg-[var(--fl-surface)] px-3 py-2 text-sm text-[var(--fl-text)] outline-none"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditDraft("");
                            }}
                            className="rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] px-2.5 py-1 text-xs font-medium text-[var(--fl-text-muted)]"
                          >
                            {t.comments.cancel}
                          </button>
                          <button
                            type="button"
                            disabled={!editDraft.trim() || savingEdit}
                            onClick={() => void handleSaveEdit(comment.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[var(--fl-accent)] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t.comments.save}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--fl-text)]">
                        {comment.body}
                      </p>
                    )}

                    {/* Reactions Row */}
                    {!isEditing && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {activeReactions.map((emoji) => {
                          const userIds = comment.reactions[emoji] ?? [];
                          const iReacted = userIds.includes(currentUserId);
                          const reactorNames = userIds
                            .map((uid) => memberNameById.get(uid) ?? "")
                            .filter(Boolean)
                            .join(", ");

                          return (
                            <button
                              key={emoji}
                              type="button"
                              title={reactorNames || undefined}
                              onClick={() => void onToggleReaction(comment.id, emoji)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition-all active:scale-95",
                                iReacted
                                  ? "border-[var(--fl-accent)]/50 bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                                  : "border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-text-muted)] hover:border-[var(--fl-text-muted)]/40"
                              )}
                            >
                              <span>{emoji}</span>
                              <span className="tabular-nums text-[11px]">
                                {userIds.length}
                              </span>
                            </button>
                          );
                        })}

                        <div className="relative flex items-center">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPickerId(isPickerOpen ? null : comment.id)
                            }
                            aria-label={t.comments.addReaction}
                            className={cn(
                              "inline-flex h-6 items-center justify-center rounded-full border px-1.5 text-[var(--fl-text-muted)] transition-colors",
                              isPickerOpen
                                ? "border-[var(--fl-accent)]/50 bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                                : "border-transparent bg-[var(--fl-surface-muted)]/80 hover:text-[var(--fl-text)]"
                            )}
                          >
                            <SmilePlus className="h-3.5 w-3.5" />
                          </button>

                          {isPickerOpen && (
                            <div className="ml-1.5 inline-flex items-center gap-0.5 rounded-full border border-[var(--fl-border)] bg-[var(--fl-surface)] px-1.5 py-0.5 shadow-md">
                              {COMMENT_REACTION_EMOJIS.map((emoji) => {
                                const iReacted = (
                                  comment.reactions[emoji] ?? []
                                ).includes(currentUserId);
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => {
                                      setOpenPickerId(null);
                                      void onToggleReaction(comment.id, emoji);
                                    }}
                                    className={cn(
                                      "flex h-6 w-6 items-center justify-center rounded-full text-sm transition-transform hover:scale-110 active:scale-95",
                                      iReacted && "bg-[var(--fl-accent-soft)]"
                                    )}
                                  >
                                    {emoji}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={listEndRef} />
            </div>
          )}
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="shrink-0 border-t border-[var(--fl-danger)]/20 bg-[var(--fl-danger-soft)] px-4 py-1.5 text-xs font-medium text-[var(--fl-danger)]">
            {errorMsg}
          </div>
        )}

        {/* Pinned Composer */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex shrink-0 items-end gap-2 border-t border-[var(--fl-border)] bg-[var(--fl-surface)] px-4 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] touch-none"
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={t.comments.placeholder}
            rows={1}
            maxLength={2000}
            className="max-h-28 min-h-[40px] flex-1 resize-none rounded-2xl border border-[var(--fl-border)] bg-[var(--fl-bg)] px-3.5 py-2.5 text-sm text-[var(--fl-text)] outline-none placeholder:text-[var(--fl-text-muted)] focus:border-[var(--fl-accent)]"
          />
          <button
            type="submit"
            disabled={!draft.trim() || submitting}
            aria-label={t.comments.send}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fl-accent)] text-white shadow-sm transition-transform active:scale-95 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
