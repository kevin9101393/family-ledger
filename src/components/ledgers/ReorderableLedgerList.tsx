"use client";

import React, { useEffect, useRef, useState } from "react";
import type { Ledger, Locale } from "@/types/ledger";
import { SwipeableLedgerCard } from "@/components/ledgers/SwipeableLedgerCard";

const LONG_PRESS_MS = 260;

interface ReorderableLedgerListProps {
  ledgers: Ledger[];
  locale: Locale;
  liveMode: boolean;
  userId?: string;
  openSwipeId: string | null;
  onOpenSwipeChange: (id: string | null) => void;
  getDisplayName: (ledger: Ledger) => string;
  sharedLabel: string;
  privateLabel: string;
  syncToggleLabel: string;
  editLabel: string;
  deleteLabel: string;
  commentLabel: string;
  getCommentStats: (ledgerId: string) => { count: number; unread: number };
  onSelect: (ledger: Ledger) => void;
  onEdit: (ledger: Ledger) => void;
  onToggleSync: (ledger: Ledger) => void;
  onRequestDelete: (ledger: Ledger) => void;
  onOpenComments: (ledger: Ledger) => void;
  onReorder: (nextLedgers: Ledger[]) => void;
}

export function ReorderableLedgerList({
  ledgers,
  locale,
  liveMode,
  userId,
  openSwipeId,
  onOpenSwipeChange,
  getDisplayName,
  sharedLabel,
  privateLabel,
  syncToggleLabel,
  editLabel,
  deleteLabel,
  commentLabel,
  getCommentStats,
  onSelect,
  onEdit,
  onToggleSync,
  onRequestDelete,
  onOpenComments,
  onReorder,
}: ReorderableLedgerListProps) {
  const [draftLedgers, setDraftLedgers] = useState<Ledger[] | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const rowElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const ledgersRef = useRef(ledgers);
  ledgersRef.current = ledgers;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const justDraggedUntilRef = useRef(0);

  const armRef = useRef<{
    timer: number | null;
    ledgerId: string;
    startX: number;
    startY: number;
    latestY: number;
  } | null>(null);

  const dragRef = useRef<{
    id: string;
    anchorY: number;
    lastDy: number;
    list: Ledger[];
    initialKey: string;
  } | null>(null);

  const canReorder = ledgers.length > 1;
  const displayLedgers = draftLedgers ?? ledgers;

  const cancelArmDrag = () => {
    if (armRef.current?.timer !== null && armRef.current?.timer !== undefined) {
      window.clearTimeout(armRef.current.timer);
    }
    armRef.current = null;
  };

  const armDrag = (ledgerId: string, clientX: number, clientY: number) => {
    cancelArmDrag();
    if (!canReorder) return;
    const timer = window.setTimeout(() => {
      const armed = armRef.current;
      if (!armed || armed.ledgerId !== ledgerId) return;
      armRef.current = null;

      const snapshot = [...ledgersRef.current];
      if (!snapshot.some((l) => l.id === ledgerId)) return;

      onOpenSwipeChange(null);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(20);
        } catch {
          // ignore
        }
      }

      dragRef.current = {
        id: ledgerId,
        anchorY: armed.latestY,
        lastDy: 0,
        list: snapshot,
        initialKey: snapshot.map((l) => l.id).join(","),
      };
      setDraftLedgers(snapshot);
      setDraggingId(ledgerId);
      setDragOffsetY(0);
    }, LONG_PRESS_MS);

    armRef.current = {
      timer,
      ledgerId,
      startX: clientX,
      startY: clientY,
      latestY: clientY,
    };
  };

  const checkArmMove = (clientX: number, clientY: number) => {
    const armed = armRef.current;
    if (!armed) return;
    armed.latestY = clientY;
    if (Math.hypot(clientX - armed.startX, clientY - armed.startY) > 8) {
      cancelArmDrag();
    }
  };

  useEffect(() => {
    if (!draggingId) return;

    const handleMoveY = (clientY: number) => {
      const session = dragRef.current;
      if (!session) return;

      const idx = session.list.findIndex((l) => l.id === session.id);
      if (idx === -1) return;

      const draggedEl = rowElementsRef.current.get(session.id);
      let dy = clientY - session.anchorY;

      if (draggedEl) {
        const rect = draggedEl.getBoundingClientRect();
        const untransformedTop = rect.top - session.lastDy;
        const visualCenterY = untransformedTop + dy + rect.height / 2;

        // Swap upward
        if (idx > 0) {
          const prevItem = session.list[idx - 1];
          const prevEl = rowElementsRef.current.get(prevItem.id);
          if (prevEl) {
            const prevRect = prevEl.getBoundingClientRect();
            if (visualCenterY < prevRect.top + prevRect.height / 2) {
              const gap = Math.max(0, untransformedTop - (prevRect.top + prevRect.height));
              const nextList = [...session.list];
              [nextList[idx - 1], nextList[idx]] = [nextList[idx], nextList[idx - 1]];
              session.list = nextList;
              session.anchorY -= prevRect.height + gap;
              dy = clientY - session.anchorY;
              if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                try {
                  navigator.vibrate(8);
                } catch {
                  // ignore
                }
              }
              setDraftLedgers(nextList);
            }
          }
        }

        // Swap downward
        const newIdx = session.list.findIndex((l) => l.id === session.id);
        if (newIdx !== -1 && newIdx < session.list.length - 1) {
          const nextItem = session.list[newIdx + 1];
          const nextEl = rowElementsRef.current.get(nextItem.id);
          if (nextEl) {
            const nextRect = nextEl.getBoundingClientRect();
            const currentUntransformedTop = draggedEl.getBoundingClientRect().top - session.lastDy;
            const updatedCenterY = currentUntransformedTop + dy + rect.height / 2;
            if (updatedCenterY > nextRect.top + nextRect.height / 2) {
              const gap = Math.max(0, nextRect.top - (currentUntransformedTop + rect.height));
              const nextList = [...session.list];
              [nextList[newIdx], nextList[newIdx + 1]] = [nextList[newIdx + 1], nextList[newIdx]];
              session.list = nextList;
              session.anchorY += nextRect.height + gap;
              dy = clientY - session.anchorY;
              if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                try {
                  navigator.vibrate(8);
                } catch {
                  // ignore
                }
              }
              setDraftLedgers(nextList);
            }
          }
        }
      }

      const finalIdx = session.list.findIndex((l) => l.id === session.id);
      if (finalIdx === 0 && dy < -20) dy = -20;
      if (finalIdx === session.list.length - 1 && dy > 20) dy = 20;

      session.lastDy = dy;
      setDragOffsetY(dy);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      e.preventDefault();
      handleMoveY(e.touches[0].clientY);
    };

    const handleMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      handleMoveY(e.clientY);
    };

    const finishDrag = () => {
      const session = dragRef.current;
      dragRef.current = null;
      justDraggedUntilRef.current = Date.now() + 350;
      setDraggingId(null);
      setDragOffsetY(0);
      setDraftLedgers(null);
      if (session) {
        const finalKey = session.list.map((l) => l.id).join(",");
        if (finalKey !== session.initialKey) {
          onReorderRef.current(session.list);
        }
      }
    };

    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", finishDrag);
    window.addEventListener("touchcancel", finishDrag);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", finishDrag);

    return () => {
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", finishDrag);
      window.removeEventListener("touchcancel", finishDrag);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", finishDrag);
    };
  }, [draggingId]);

  useEffect(() => {
    return () => {
      cancelArmDrag();
    };
  }, []);

  return (
    <div className="space-y-3">
      {displayLedgers.map((l) => {
        const isOwner = !liveMode || !l.ownerId || l.ownerId === userId;
        const stats = getCommentStats(l.id);
        return (
          <div
            key={l.id}
            ref={(el) => {
              if (el) {
                rowElementsRef.current.set(l.id, el);
              } else {
                rowElementsRef.current.delete(l.id);
              }
            }}
          >
            <SwipeableLedgerCard
              ledger={l}
              displayName={getDisplayName(l)}
              isOwner={isOwner}
              sharedLabel={sharedLabel}
              privateLabel={privateLabel}
              syncToggleLabel={syncToggleLabel}
              editLabel={editLabel}
              deleteLabel={deleteLabel}
              commentLabel={commentLabel}
              isOpen={openSwipeId === l.id}
              onOpenChange={(open) =>
                onOpenSwipeChange(open ? l.id : openSwipeId === l.id ? null : openSwipeId)
              }
              onSelect={() => onSelect(l)}
              onEdit={() => onEdit(l)}
              onToggleSync={() => onToggleSync(l)}
              onRequestDelete={() => onRequestDelete(l)}
              commentCount={stats.count}
              unreadCommentCount={stats.unread}
              onOpenComments={() => onOpenComments(l)}
              canReorder={canReorder}
              isDragging={draggingId === l.id}
              isAnyDragging={Boolean(draggingId)}
              dragOffsetY={draggingId === l.id ? dragOffsetY : 0}
              onArmDrag={(x, y) => armDrag(l.id, x, y)}
              onCancelArmDrag={cancelArmDrag}
              onCheckArmMove={checkArmMove}
              justDraggedUntilRef={justDraggedUntilRef}
            />
          </div>
        );
      })}
      {canReorder && (
        <p className="px-1 text-[11px] text-[var(--fl-text-subtle)]">
          {locale === "zh-TW"
            ? "長按拖曳可調整帳本順序・向左滑可留言、編輯或刪除"
            : "Hold & drag to reorder ledgers · Swipe left to comment, edit or delete"}
        </p>
      )}
    </div>
  );
}
