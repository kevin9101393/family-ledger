"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface StartupSplashProps {
  ready: boolean;
}

const MIN_ASSEMBLY_MS = 3750;
const EXIT_FADE_MS = 820;

export function StartupSplash({ ready }: StartupSplashProps) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setMinElapsed(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setMinElapsed(true);
    }, MIN_ASSEMBLY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !minElapsed || exiting || dismissed) return;
    setExiting(true);
    const timer = window.setTimeout(() => {
      setDismissed(true);
    }, EXIT_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [ready, minElapsed, exiting, dismissed]);

  if (dismissed) return null;

  return (
    <div
      aria-label="Loading Ledger"
      role="status"
      className={cn(
        "fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0b1120] select-none transition-all duration-[800ms] ease-in-out",
        exiting ? "pointer-events-none scale-[1.03] opacity-0" : "scale-100 opacity-100"
      )}
    >
      <div className="relative flex items-center justify-center">
        {/* Soft ambient sky + emerald aura behind the medallion */}
        <div
          aria-hidden="true"
          className="fl-splash-aura pointer-events-none absolute h-52 w-52 rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle at 38% 35%, rgba(56, 189, 248, 0.28), rgba(52, 211, 153, 0.16) 52%, transparent 74%)",
          }}
        />

        {/* Animated Hearth Ledger SVG Emblem — parts assemble into final icon */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 512 512"
          className="relative h-36 w-36 drop-shadow-[0_18px_40px_rgba(0,0,0,0.55)]"
        >
          <defs>
            <radialGradient id="splash-hearth-bg" cx="34%" cy="24%" r="82%">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#0b1120" />
            </radialGradient>
            <linearGradient
              id="splash-hearth-roof"
              gradientUnits="userSpaceOnUse"
              x1="116"
              y1="124"
              x2="396"
              y2="238"
            >
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
            <linearGradient id="splash-hearth-left" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
            <linearGradient id="splash-hearth-right" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>

          {/* 1. Circular Midnight Medallion Plate */}
          <g className="fl-splash-plate">
            <circle cx="256" cy="256" r="248" fill="url(#splash-hearth-bg)" />
            <circle
              cx="256"
              cy="256"
              r="247"
              fill="none"
              stroke="rgba(148, 163, 184, 0.18)"
              strokeWidth="2.5"
            />
          </g>

          {/* Inner Emblem — exact Hearth Ledger icon proportions */}
          <g transform="translate(256 256) scale(1.16) translate(-256 -244)">
            {/* 2. Left Blue Ledger Page */}
            <path
              className="fl-splash-page-left"
              d="M150 264 C150 250 162 240 176 242 L242 256 L242 374 L168 358 C157 356 150 347 150 336 Z"
              fill="url(#splash-hearth-left)"
            />

            {/* 3. Right Emerald Ledger Page */}
            <path
              className="fl-splash-page-right"
              d="M362 264 C362 250 350 240 336 242 L270 256 L270 374 L344 358 C355 356 362 347 362 336 Z"
              fill="url(#splash-hearth-right)"
            />

            {/* 4. Blue Roof Chevron — unfolds symmetrically from peak and settles */}
            <g className="fl-splash-roof-group">
              <path
                className="fl-splash-roof-arm"
                d="M256 124 L116 238"
                fill="none"
                stroke="url(#splash-hearth-roof)"
                strokeWidth="38"
                strokeLinecap="round"
              />
              <path
                className="fl-splash-roof-arm"
                d="M256 124 L396 238"
                fill="none"
                stroke="url(#splash-hearth-roof)"
                strokeWidth="38"
                strokeLinecap="round"
              />
            </g>

            {/* 5. Golden Hearth Ripple + Warm Amber Hearth Dot */}
            <circle
              className="fl-splash-hearth-ring"
              cx="256"
              cy="204"
              r="22"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="4"
            />
            <g className="fl-splash-hearth-breathe">
              <circle
                className="fl-splash-hearth"
                cx="256"
                cy="204"
                r="22"
                fill="#fbbf24"
              />
            </g>
          </g>
        </svg>
      </div>

      {/* Brand Wordmark */}
      <div className="fl-splash-wordmark mt-5 flex flex-col items-center gap-2">
        <p className="text-base font-semibold tracking-[0.18em] text-slate-100">
          Ledger <span className="text-sky-400">·</span> 帳
        </p>
        {!ready && minElapsed && (
          <span className="h-1 w-14 overflow-hidden rounded-full bg-slate-800">
            <span className="fl-splash-waitbar block h-full w-1/2 rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-300" />
          </span>
        )}
      </div>
    </div>
  );
}
