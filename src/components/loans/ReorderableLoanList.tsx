"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CurrencyCode } from "@/lib/currency";
import type { Loan, Locale } from "@/types/ledger";
import { SwipeableLoanCard } from "@/components/loans/SwipeableLoanCard";

const LONG_PRESS_MS = 260;

interface ReorderableLoanListProps {
  loans: Loan[];
  baseCurrency: CurrencyCode;
  locale: Locale;
  liveMode: boolean;
  userId?: string;
  openSwipeId: string | null;
  onOpenSwipeChange: (id: string | null) => void;
  sharedLabel: string;
  privateLabel: string;
  syncToggleLabel: string;
  deleteLabel: string;
  editLabel: string;
  commentLabel: string;
  getCommentStats: (loanId: string) => { count: number; unread: number };
  onInspect: (loan: Loan) => void;
  onEdit: (loan: Loan) => void;
  onToggleSync: (loan: Loan) => void;
  onRequestDelete: (loan: Loan) => void;
  onOpenComments: (loan: Loan) => void;
  onReorder: (nextLoans: Loan[]) => void;
}

export function ReorderableLoanList({
  loans,
  baseCurrency,
  locale,
  liveMode,
  userId,
  openSwipeId,
  onOpenSwipeChange,
  sharedLabel,
  privateLabel,
  syncToggleLabel,
  deleteLabel,
  editLabel,
  commentLabel,
  getCommentStats,
  onInspect,
  onEdit,
  onToggleSync,
  onRequestDelete,
  onOpenComments,
  onReorder,
}: ReorderableLoanListProps) {
  const [draftLoans, setDraftLoans] = useState<Loan[] | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const rowElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const loansRef = useRef(loans);
  loansRef.current = loans;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const justDraggedUntilRef = useRef(0);

  const armRef = useRef<{
    timer: number | null;
    loanId: string;
    startX: number;
    startY: number;
    latestY: number;
  } | null>(null);

  const dragRef = useRef<{
    id: string;
    anchorY: number;
    list: Loan[];
    initialKey: string;
  } | null>(null);
  const pendingCommitRef = useRef(false);

  useLayoutEffect(() => {
    pendingCommitRef.current = false;
  }, [draftLoans]);

  const canReorder = loans.length > 1;
  const displayLoans = draftLoans ?? loans;

  const cancelArmDrag = () => {
    if (armRef.current?.timer !== null && armRef.current?.timer !== undefined) {
      window.clearTimeout(armRef.current.timer);
    }
    armRef.current = null;
  };

  const armDrag = (loanId: string, clientX: number, clientY: number) => {
    cancelArmDrag();
    if (!canReorder) return;
    const timer = window.setTimeout(() => {
      const armed = armRef.current;
      if (!armed || armed.loanId !== loanId) return;
      armRef.current = null;

      const snapshot = [...loansRef.current];
      if (!snapshot.some((l) => l.id === loanId)) return;

      onOpenSwipeChange(null);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(20);
        } catch {
          // ignore
        }
      }

      dragRef.current = {
        id: loanId,
        anchorY: armed.latestY,
        list: snapshot,
        initialKey: snapshot.map((l) => l.id).join(","),
      };
      pendingCommitRef.current = false;
      setDraftLoans(snapshot);
      setDraggingId(loanId);
      setDragOffsetY(0);
    }, LONG_PRESS_MS);

    armRef.current = {
      timer,
      loanId,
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

      if (draggedEl && !pendingCommitRef.current) {
        const rect = draggedEl.getBoundingClientRect();
        let swapped = false;

        // Swap upward when pointer crosses previous card's midpoint
        if (idx > 0) {
          const prevItem = session.list[idx - 1];
          const prevEl = rowElementsRef.current.get(prevItem.id);
          if (prevEl) {
            const prevRect = prevEl.getBoundingClientRect();
            if (clientY < prevRect.top + prevRect.height / 2) {
              const gap = Math.max(0, rect.top - (prevRect.top + prevRect.height));
              const nextList = [...session.list];
              [nextList[idx - 1], nextList[idx]] = [nextList[idx], nextList[idx - 1]];
              session.list = nextList;
              session.anchorY -= prevRect.height + gap;
              dy = clientY - session.anchorY;
              swapped = true;
              pendingCommitRef.current = true;
              if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                try {
                  navigator.vibrate(8);
                } catch {
                  // ignore
                }
              }
              setDraftLoans(nextList);
            }
          }
        }

        // Swap downward when pointer crosses next card's midpoint
        if (!swapped && idx < session.list.length - 1) {
          const nextItem = session.list[idx + 1];
          const nextEl = rowElementsRef.current.get(nextItem.id);
          if (nextEl) {
            const nextRect = nextEl.getBoundingClientRect();
            if (clientY > nextRect.top + nextRect.height / 2) {
              const gap = Math.max(0, nextRect.top - (rect.top + rect.height));
              const nextList = [...session.list];
              [nextList[idx], nextList[idx + 1]] = [nextList[idx + 1], nextList[idx]];
              session.list = nextList;
              session.anchorY += nextRect.height + gap;
              dy = clientY - session.anchorY;
              pendingCommitRef.current = true;
              if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                try {
                  navigator.vibrate(8);
                } catch {
                  // ignore
                }
              }
              setDraftLoans(nextList);
            }
          }
        }
      }

      const finalIdx = session.list.findIndex((l) => l.id === session.id);
      if (finalIdx === 0 && dy < -20) dy = -20;
      if (finalIdx === session.list.length - 1 && dy > 20) dy = 20;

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
      setDraftLoans(null);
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
      {displayLoans.map((loan) => {
        const isOwner = !liveMode || !loan.ownerId || loan.ownerId === userId;
        const stats = getCommentStats(loan.id);
        return (
          <div
            key={loan.id}
            ref={(el) => {
              if (el) {
                rowElementsRef.current.set(loan.id, el);
              } else {
                rowElementsRef.current.delete(loan.id);
              }
            }}
          >
            <SwipeableLoanCard
              loan={loan}
              isOwner={isOwner}
              baseCurrency={baseCurrency}
              locale={locale}
              sharedLabel={sharedLabel}
              privateLabel={privateLabel}
              syncToggleLabel={syncToggleLabel}
              deleteLabel={deleteLabel}
              editLabel={editLabel}
              commentLabel={commentLabel}
              isOpen={openSwipeId === loan.id}
              onOpenChange={(open) =>
                onOpenSwipeChange(open ? loan.id : openSwipeId === loan.id ? null : openSwipeId)
              }
              onInspect={onInspect}
              onEdit={onEdit}
              onToggleSync={onToggleSync}
              onRequestDelete={onRequestDelete}
              commentCount={stats.count}
              unreadCommentCount={stats.unread}
              onOpenComments={onOpenComments}
              canReorder={canReorder}
              isDragging={draggingId === loan.id}
              isAnyDragging={Boolean(draggingId)}
              dragOffsetY={draggingId === loan.id ? dragOffsetY : 0}
              onArmDrag={(x, y) => armDrag(loan.id, x, y)}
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
            ? "長按拖曳可調整貸款順序・向左滑可留言、編輯或刪除"
            : "Hold & drag to reorder loans · Swipe left to comment, edit or delete"}
        </p>
      )}
    </div>
  );
}
