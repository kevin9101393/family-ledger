"use client";

import React, { useEffect, useRef, useState } from "react";
import { GripVertical, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { LedgerIcon } from "@/lib/ledger-icons";
import type { Ledger } from "@/types/ledger";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const SINGLE_ACTION_WIDTH = 80;
const DUAL_ACTION_WIDTH = 152;
const TRIPLE_ACTION_WIDTH = 216;
const OPEN_THRESHOLD = 44;

interface SwipeableLedgerCardProps {
  ledger: Ledger;
  displayName: string;
  isOwner: boolean;
  sharedLabel: string;
  privateLabel: string;
  syncToggleLabel: string;
  editLabel: string;
  deleteLabel: string;
  commentLabel?: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: () => void;
  onEdit: () => void;
  onToggleSync: () => void;
  onRequestDelete: () => void;
  commentCount?: number;
  unreadCommentCount?: number;
  onOpenComments?: () => void;
  canReorder?: boolean;
  isDragging?: boolean;
  isAnyDragging?: boolean;
  dragOffsetY?: number;
  onArmDrag?: (clientX: number, clientY: number) => void;
  onCancelArmDrag?: () => void;
  onCheckArmMove?: (clientX: number, clientY: number) => void;
  justDraggedUntilRef?: React.MutableRefObject<number>;
}

export function SwipeableLedgerCard({
  ledger,
  displayName,
  isOwner,
  sharedLabel,
  privateLabel,
  syncToggleLabel,
  editLabel,
  deleteLabel,
  commentLabel = "Comment",
  isOpen,
  onOpenChange,
  onSelect,
  onEdit,
  onToggleSync,
  onRequestDelete,
  commentCount = 0,
  unreadCommentCount = 0,
  onOpenComments,
  canReorder = false,
  isDragging = false,
  isAnyDragging = false,
  dragOffsetY = 0,
  onArmDrag,
  onCancelArmDrag,
  onCheckArmMove,
  justDraggedUntilRef,
}: SwipeableLedgerCardProps) {
  const canSwipe = isOwner || Boolean(onOpenComments);
  const actionWidth = isOwner
    ? onOpenComments
      ? TRIPLE_ACTION_WIDTH
      : DUAL_ACTION_WIDTH
    : SINGLE_ACTION_WIDTH;
  const openThreshold = isOwner ? OPEN_THRESHOLD : 36;
  const [offsetX, setOffsetX] = useState(isOpen ? -actionWidth : 0);
  const [swiping, setSwiping] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const didSwipeRef = useRef(false);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!swiping) {
      setOffsetX(isOpen ? -actionWidth : 0);
    }
  }, [isOpen, swiping, actionWidth]);

  useEffect(() => {
    if (isDragging) {
      pointerActiveRef.current = false;
      lockRef.current = null;
      didSwipeRef.current = false;
      setSwiping(false);
      setOffsetX(0);
    }
  }, [isDragging]);

  const handleStart = (
    clientX: number,
    clientY: number,
    target: EventTarget | null
  ) => {
    if (isAnyDragging) return;
    const el = target instanceof HTMLElement ? target : null;
    const hitNoDragControl = Boolean(el?.closest("[data-no-drag='true']"));

    if (canReorder && !isOpen && !hitNoDragControl) {
      onArmDrag?.(clientX, clientY);
    }

    if (!canSwipe) return;
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -actionWidth : 0;
    lockRef.current = null;
    didSwipeRef.current = false;
    pointerActiveRef.current = true;
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (isDragging || isAnyDragging) return;
    onCheckArmMove?.(clientX, clientY);
    if (!canSwipe || !pointerActiveRef.current) return;
    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;

    if (lockRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      onCancelArmDrag?.();
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      if (lockRef.current === "horizontal") {
        setSwiping(true);
        didSwipeRef.current = true;
      }
    }

    if (lockRef.current !== "horizontal") return;
    const raw = startOffsetRef.current + dx;
    setOffsetX(Math.min(0, Math.max(-actionWidth - 16, raw)));
  };

  const handleEnd = () => {
    onCancelArmDrag?.();
    if (!canSwipe || !pointerActiveRef.current) return;
    pointerActiveRef.current = false;

    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -openThreshold;
      setSwiping(false);
      setOffsetX(shouldOpen ? -actionWidth : 0);
      onOpenChange(shouldOpen);
    }
    lockRef.current = null;
  };

  const showActions = !isDragging && (swiping || offsetX < -1);

  return (
    <div
      style={{
        transform: isDragging ? `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` : undefined,
        transition: isDragging
          ? "box-shadow 160ms ease"
          : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease",
        WebkitTouchCallout: "none",
      }}
      onContextMenu={(e) => {
        if (canReorder) e.preventDefault();
      }}
      className={cn(
        "relative overflow-hidden rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] shadow-[var(--fl-shadow-card)] select-none",
        isDragging &&
          "z-30 cursor-grabbing border-[var(--fl-accent)]/70 shadow-[0_16px_36px_rgba(0,0,0,0.32)] ring-2 ring-[var(--fl-accent)]/55"
      )}
    >
      {/* Revealed Sky Comment + Amber Edit + Red Delete Actions Behind Card */}
      {canSwipe && (
        <div
          aria-hidden={!showActions}
          className={cn(
            "absolute inset-y-0 right-0 flex items-stretch transition-opacity duration-150",
            showActions ? "opacity-100" : "pointer-events-none opacity-0"
          )}
          style={{ width: actionWidth }}
        >
          {onOpenComments && (
            <button
              type="button"
              onClick={() => {
                setOffsetX(0);
                onOpenChange(false);
                onOpenComments();
              }}
              className="relative flex h-full flex-1 flex-col items-center justify-center gap-1 bg-sky-500 text-xs font-semibold text-white transition active:brightness-90"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{commentLabel}</span>
              {unreadCommentCount > 0 && (
                <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-white ring-2 ring-sky-500" />
              )}
            </button>
          )}
          {isOwner && (
            <>
              <button
                type="button"
                onClick={() => {
                  setOffsetX(0);
                  onOpenChange(false);
                  onEdit();
                }}
                className="flex h-full flex-1 flex-col items-center justify-center gap-1 bg-amber-500 text-xs font-semibold text-white transition active:brightness-90"
              >
                <Pencil className="h-4 w-4" />
                <span>{editLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOffsetX(0);
                  onOpenChange(false);
                  onRequestDelete();
                }}
                className="flex h-full flex-1 flex-col items-center justify-center gap-1 bg-[var(--fl-danger)] text-xs font-semibold text-white transition active:brightness-90"
              >
                <Trash2 className="h-4 w-4" />
                <span>{deleteLabel}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Foreground Sliding Card */}
      <div
        onTouchStart={(e) =>
          handleStart(e.touches[0].clientX, e.touches[0].clientY, e.target)
        }
        onTouchMove={(e) => handleMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handleEnd}
        onTouchCancel={handleEnd}
        onMouseDown={(e) => {
          if (e.button === 0) handleStart(e.clientX, e.clientY, e.target);
        }}
        onMouseMove={(e) => handleMove(e.clientX, e.clientY)}
        onMouseUp={handleEnd}
        onMouseLeave={() => {
          if (!isDragging) handleEnd();
        }}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: swiping ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: isDragging ? "none" : "pan-y",
        }}
        className="relative z-10 bg-[var(--fl-surface)] p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (
                justDraggedUntilRef &&
                Date.now() < justDraggedUntilRef.current
              ) {
                return;
              }
              if (didSwipeRef.current) {
                didSwipeRef.current = false;
                return;
              }
              if (isOpen) {
                onOpenChange(false);
                return;
              }
              onSelect();
            }}
            className="flex items-center gap-2.5 text-left"
          >
            {canReorder && (
              <GripVertical
                className={cn(
                  "-ml-1 h-4 w-4 shrink-0 transition-colors",
                  isDragging ? "text-[var(--fl-accent)]" : "text-[var(--fl-text-subtle)]/55"
                )}
              />
            )}
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
              style={{ backgroundColor: ledger.accentColor }}
            >
              <LedgerIcon name={ledger.icon} className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold">{displayName}</p>
              <p className="text-xs text-[var(--fl-text-muted)]">
                {ledger.defaultEntryCurrency}
                {ledger.dateRange ? ` · ${ledger.dateRange}` : ""}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {onOpenComments && commentCount > 0 && (
              <button
                type="button"
                data-no-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenComments();
                }}
                aria-label={commentLabel}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition active:scale-95",
                  unreadCommentCount > 0
                    ? "border-[var(--fl-accent)]/40 bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                    : "border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)]"
                )}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span className="tabular-nums">{commentCount}</span>
                {unreadCommentCount > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--fl-accent)]" />
                )}
              </button>
            )}
            <Badge variant={ledger.isShared ? "success" : "muted"}>
              {ledger.isShared ? sharedLabel : privateLabel}
            </Badge>
          </div>
        </div>

        {isOwner && (
          <div className="mt-3.5 flex items-center justify-between border-t border-[var(--fl-border)] pt-3">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {syncToggleLabel}
            </span>
            <button
              type="button"
              data-no-drag="true"
              role="switch"
              aria-checked={ledger.isShared}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSync();
              }}
              className={cn(
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                ledger.isShared ? "bg-[var(--fl-success)]" : "bg-[var(--fl-border)]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform",
                  ledger.isShared ? "translate-x-5" : "translate-x-0.5"
                )}
              />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
