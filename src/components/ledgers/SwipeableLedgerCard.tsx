"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { LedgerIcon } from "@/lib/ledger-icons";
import type { Ledger } from "@/types/ledger";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const ACTION_WIDTH = 84;
const OPEN_THRESHOLD = 40;

interface SwipeableLedgerCardProps {
  ledger: Ledger;
  displayName: string;
  isOwner: boolean;
  sharedLabel: string;
  privateLabel: string;
  syncToggleLabel: string;
  editLabel: string;
  deleteLabel: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: () => void;
  onEdit: () => void;
  onToggleSync: () => void;
  onRequestDelete: () => void;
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
  isOpen,
  onOpenChange,
  onSelect,
  onEdit,
  onToggleSync,
  onRequestDelete,
}: SwipeableLedgerCardProps) {
  const [offsetX, setOffsetX] = useState(isOpen ? -ACTION_WIDTH : 0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const didSwipeRef = useRef(false);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!dragging) {
      setOffsetX(isOpen ? -ACTION_WIDTH : 0);
    }
  }, [isOpen, dragging]);

  const handleStart = (clientX: number, clientY: number) => {
    if (!isOwner) return;
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -ACTION_WIDTH : 0;
    lockRef.current = null;
    didSwipeRef.current = false;
    pointerActiveRef.current = true;
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!isOwner || !pointerActiveRef.current) return;
    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;

    if (lockRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      if (lockRef.current === "horizontal") {
        setDragging(true);
        didSwipeRef.current = true;
      }
    }

    if (lockRef.current !== "horizontal") return;
    const raw = startOffsetRef.current + dx;
    setOffsetX(Math.min(0, Math.max(-ACTION_WIDTH - 16, raw)));
  };

  const handleEnd = () => {
    if (!isOwner || !pointerActiveRef.current) return;
    pointerActiveRef.current = false;

    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -OPEN_THRESHOLD;
      setDragging(false);
      setOffsetX(shouldOpen ? -ACTION_WIDTH : 0);
      onOpenChange(shouldOpen);
    }
    lockRef.current = null;
  };

  return (
    <div
      data-swipeable-row={isOwner ? "true" : undefined}
      data-swipe-open={isOpen ? "true" : "false"}
      className="relative overflow-hidden rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] shadow-[var(--fl-shadow-card)] select-none"
    >
      {/* Revealed Red Delete Action Behind Card (owners only) */}
      {isOwner && (
        <div
          className="absolute inset-y-0 right-0 flex items-stretch"
          style={{ width: ACTION_WIDTH }}
        >
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onRequestDelete();
            }}
            className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[var(--fl-danger)] text-xs font-semibold text-white transition active:brightness-90"
          >
            <Trash2 className="h-4 w-4" />
            <span>{deleteLabel}</span>
          </button>
        </div>
      )}

      {/* Foreground Sliding Card */}
      <div
        onTouchStart={(e) => handleStart(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => handleMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handleEnd}
        onTouchCancel={handleEnd}
        onMouseDown={(e) => {
          if (e.button === 0) handleStart(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => handleMove(e.clientX, e.clientY)}
        onMouseUp={handleEnd}
        onMouseLeave={handleEnd}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
        className="relative z-10 bg-[var(--fl-surface)] p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => {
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
            className="flex items-center gap-3 text-left"
          >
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

          <div className="flex items-center gap-1.5">
            <Badge variant={ledger.isShared ? "success" : "muted"}>
              {ledger.isShared ? sharedLabel : privateLabel}
            </Badge>
            {isOwner && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isOpen) {
                    onOpenChange(false);
                    return;
                  }
                  onEdit();
                }}
                aria-label={editLabel}
                className="rounded-full p-1.5 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)] hover:text-[var(--fl-text)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {isOwner && (
          <div className="mt-3.5 flex items-center justify-between border-t border-[var(--fl-border)] pt-3">
            <span className="text-xs font-medium text-[var(--fl-text-muted)]">
              {syncToggleLabel}
            </span>
            <button
              type="button"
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
