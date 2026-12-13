# Family Ledger (家庭記帳本)

A mobile-first, bilingual (`繁體中文` / `English`), multi-currency PWA expense tracker built for shared household daily bookkeeping and separate travel ledgers—powered by **Next.js**, **Supabase**, and **Google Gemini AI**.

## Core Features
- **iOS & Android PWA:** Install directly to Home Screen with zero app-store friction.
- **Unified Daily & Travel Ledgers:** Switch between daily expenses and trip-specific ledgers (with local currency + automatic base-currency conversion).
- **Per-Ledger Family Sync:** Toggle `Sync with Family` ON or OFF per ledger, enforced by PostgreSQL Row-Level Security (RLS).
- **Built-in AI Assistant:** Natural-language entry (e.g., `"幫我記帳中餐200元"`) with an editable **Confirm-Before-Save Card**, plus spending Q&A.
- **Figma-Ready Styling:** Centralized CSS tokens in `src/styles/tokens.css` and isolated UI primitives in `src/components/ui/`.

## Getting Started

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Milestones
- [x] **Milestone 1:** Repo scaffold, Next.js + Tailwind + PWA, design tokens, bilingual `zh-TW`/`en`, minimalist mobile shell & interactive AI confirmation preview.
- [x] **Milestone 2:** Supabase PostgreSQL schema, RLS policies, Auth, Family invite pairing, Daily/Travel ledger modal & live Realtime sync.
- [x] **Milestone 3:** Multi-currency expense editing, live exchange rates (`/api/rates` incl. RMB), month filtering & SVG Donut chart.
- [x] **Milestone 4:** Live Google Gemini API `/api/ai/chat` tool-calling (`propose_expense` & `query_expenses`).
- [x] **Milestone 5:** Native PNG PWA icons (iOS/Android) & Vercel HTTPS deployment ready.
