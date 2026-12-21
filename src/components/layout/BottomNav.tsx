"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

export type NavTabId = "expenses" | "ledgers" | "loans" | "stats" | "settings";

const TAB_ORDER: NavTabId[] = ["expenses", "ledgers", "loans", "stats", "settings"];

interface BottomNavProps {
  activeTab: NavTabId;
  unreadCount: number;
  labels: Record<NavTabId, string>;
  onSelect: (tab: NavTabId) => void;
}

function NavIcon({
  id,
  active,
  animKey,
}: {
  id: NavTabId;
  active: boolean;
  animKey: number;
}) {
  const playAnim = active && animKey > 0;

  if (id === "expenses") {
    return (
      <svg
        key={playAnim ? `exp-${animKey}` : "exp-idle"}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn("h-5 w-5 overflow-visible", playAnim && "fl-nav-anim-feed")}
      >
        <g className="fl-receipt-body">
          <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
          <path className="fl-receipt-line-1" d="M8 8h8" />
          <path className="fl-receipt-line-2" d="M8 12h8" />
          <path className="fl-receipt-line-3" d="M8 16h5" />
        </g>
      </svg>
    );
  }

  if (id === "ledgers") {
    return (
      <svg
        key={playAnim ? `led-${animKey}` : "led-idle"}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn("h-5 w-5 overflow-visible", playAnim && "fl-nav-anim-ledgers")}
      >
        <path
          className="fl-book-left"
          d="M12 7v14H6a4 4 0 0 1-4-4V3h6a4 4 0 0 1 4 4Z"
        />
        <path
          className="fl-book-right"
          d="M12 7v14h6a4 4 0 0 0 4-4V3h-6a4 4 0 0 0-4 4Z"
        />
      </svg>
    );
  }

  if (id === "loans") {
    return (
      <svg
        key={playAnim ? `loan-${animKey}` : "loan-idle"}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn("h-5 w-5 overflow-visible", playAnim && "fl-nav-anim-loans")}
      >
        <line x1="3" x2="21" y1="22" y2="22" />
        <line className="fl-loan-pillar fl-loan-p1" x1="6" x2="6" y1="18" y2="11" />
        <line className="fl-loan-pillar fl-loan-p2" x1="10" x2="10" y1="18" y2="11" />
        <line className="fl-loan-pillar fl-loan-p3" x1="14" x2="14" y1="18" y2="11" />
        <line className="fl-loan-pillar fl-loan-p4" x1="18" x2="18" y1="18" y2="11" />
        <polygon className="fl-loan-roof" points="12 2 20 7 4 7" />
      </svg>
    );
  }

  if (id === "stats") {
    return (
      <svg
        key={playAnim ? `stats-${animKey}` : "stats-idle"}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(
          "h-5 w-5 overflow-visible",
          active && "fl-nav-stats-active",
          playAnim && "fl-nav-anim-stats"
        )}
      >
        <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
        <path className="fl-pie-slice" d="M22 12A10 10 0 0 0 12 2v10z" />
      </svg>
    );
  }

  return (
    <svg
      key={playAnim ? `set-${animKey}` : "set-idle"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("h-5 w-5 overflow-visible", playAnim && "fl-nav-anim-settings")}
    >
      <g className="fl-gear-wheel">
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </g>
    </svg>
  );
}

export function BottomNav({
  activeTab,
  unreadCount,
  labels,
  onSelect,
}: BottomNavProps) {
  const [animKeys, setAnimKeys] = useState<Record<NavTabId, number>>({
    expenses: 0,
    ledgers: 0,
    loans: 0,
    stats: 0,
    settings: 0,
  });

  const activeIdx = Math.max(0, TAB_ORDER.indexOf(activeTab));

  const handlePress = (id: NavTabId) => {
    setAnimKeys((prev) => ({ ...prev, [id]: prev[id] + 1 }));
    onSelect(id);
  };

  return (
    <nav className="pb-safe fixed right-0 bottom-0 left-0 z-40 mx-auto max-w-[460px] border-t border-[var(--fl-border)] bg-[var(--fl-surface)]/95 px-1.5 pt-1.5 backdrop-blur-md select-none">
      <div className="relative grid grid-cols-5">
        {/* Smooth Sliding Active Pill Indicator */}
        <div
          aria-hidden="true"
          style={{
            width: "20%",
            transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
            transition: "transform 310ms cubic-bezier(0.32, 1.14, 0.54, 1)",
          }}
          className="pointer-events-none absolute inset-y-0 left-0 z-0 px-1 py-0.5 will-change-transform"
        >
          <div className="h-full w-full rounded-[14px] border border-[var(--fl-accent)]/25 bg-[var(--fl-accent-soft)]" />
        </div>

        {TAB_ORDER.map((id) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handlePress(id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative z-10 flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] transition-[color,transform] duration-150 active:scale-[0.93]",
                active
                  ? "font-semibold text-[var(--fl-accent)]"
                  : "font-medium text-[var(--fl-text-muted)]"
              )}
            >
              <span className="relative flex h-5 w-5 items-center justify-center">
                <NavIcon id={id} active={active} animKey={animKeys[id]} />
                {id === "expenses" && unreadCount > 0 && !active && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-[var(--fl-danger)] ring-2 ring-[var(--fl-surface)]"
                  />
                )}
              </span>
              <span>{labels[id]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
