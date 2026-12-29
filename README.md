# Ledger (帳)

A mobile-first, bilingual (`繁體中文` / `English`), multi-currency PWA for household daily bookkeeping, travel ledgers, income & payslip tracking, subscriptions, credit card bills, and loan tracking — powered by **Next.js 15**, **Tailwind CSS v4**, **Supabase** (PostgreSQL + Auth + RLS + Realtime), and **Google Gemini AI**.

---

## Screenshots

<table>
  <tr>
    <td align="center"><strong>Feed & AI Assistant</strong></td>
    <td align="center"><strong>Notification Center</strong></td>
    <td align="center"><strong>Ledgers & Family Sync</strong></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/feed.png" alt="Feed and AI Voice/Text Bar" width="240" /></td>
    <td align="center"><img src="docs/screenshots/notifications.png" alt="Notification Center with Subscription and Credit Card Alerts" width="240" /></td>
    <td align="center"><img src="docs/screenshots/ledgers.png" alt="Ledgers and Family Sync Controls" width="240" /></td>
  </tr>
  <tr>
    <td align="center"><strong>Loan Tracking</strong></td>
    <td align="center"><strong>Spending Stats</strong></td>
    <td align="center"><strong>Settings</strong></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/loans.png" alt="Loan Tracking and Amortization Summary" width="240" /></td>
    <td align="center"><img src="docs/screenshots/stats.png" alt="Multi-Source Spending Stats and Donut Chart" width="240" /></td>
    <td align="center"><img src="docs/screenshots/settings.png" alt="Foldable Settings Panel" width="240" /></td>
  </tr>
</table>

---

## Key Features

### Ledgers & Family Sync
- **Centralized All Ledgers Overview:** Aggregate spending across all selected ledgers and loans with 1-tap include/exclude chips.
- **Daily & Travel Ledgers:** Separate ledgers with custom icons, accent colors, date ranges, and per-ledger default currencies.
- **Per-Ledger Family Sync:** Create or join a Family Group with a 6-character invite code, toggle `Sync with Family` per ledger or loan (enforced by PostgreSQL RLS; all expenses and incomes inside a ledger automatically inherit its Family Sync setting), manage members, and upload circular profile photos with tap-to-zoom preview.
- **Shared Item Comments & Emoji Reactions:** Swipe left (`[ Comment ][ Edit ][ Delete ]`) on any **Expense**, **Income**, **Loan**, or **Ledger** (or tap its `💬 N` badge) to open its live comment thread. Any family member who shares the item can post comments, swipe left on their own comments to edit or delete, react with quick emojis (`👍`, `❤️`, `😂`, `✅`) or tap `+` to pick any Unicode emoji, receive unread badges on items and in the Notification Center, and trigger instant lock-screen Web Push alerts (`/api/comments/notify`) to other shared members.

### Expenses, Installments & Recurring Subscriptions
- **Multi-Currency Bookkeeping:** Supports `TWD`, `RMB`, `JPY`, `USD`, `EUR`, `KRW`, and `GBP` with live exchange rates (`/api/rates`) and automatic base-currency conversion.
- **Feed & Period Picker:** Defaults to the current month (`This Month`), displays signed net spending at the top, and provides a smooth spin-wheel Year & Month picker (`All Time`, `This Month`, or any month).
- **Installment Plans:** Record monthly or yearly installment purchases with a collapsed single-item view and an expandable per-period schedule.
- **Flexible Recurring Expenses / Subscriptions:** Track ongoing recurring bills on any custom cadence — every `N` **days**, **weeks**, **months** (e.g. quarterly every 3 months, every 4 months, semi-annually), or **years**, with quick presets, optional end dates, multi-occurrence monthly feed support, and cumulative billed totals.
- **Unified Gesture UX:** Consistent slide-left `[ Comment ][ Edit ][ Delete ]` actions across expenses, incomes, ledgers, and loans, slide-left `[ Edit ][ Delete ]` actions on your own comments, payment methods, categories, rate changes, and reminders, plus tap-and-hold drag-to-reorder for **Ledgers**, **Loans**, and **Payment Methods & Cards** (persisted locally and synced via Supabase).

### Income Tracking & Payslip Breakdown
- **Ledger-Scoped Salary, Bonus & Refunds:** Add income to **any ledger** — place salaries and bonuses in a dedicated normal `Salary` (`薪資`) ledger, or log refunds, cashbacks, and reimbursements right inside your Daily or Travel ledgers alongside the matching expenses. Every income entry automatically inherits its ledger's `Sync with Family` / `Private Only` setting, with `Received by` member, employer/payer, deposit account, multi-currency conversion, and optional monthly/yearly recurrence.
- **Adaptive Income Form & Salary Payslips:** Income form labels, placeholders, and templates adapt dynamically to each income type (`Salary`, `Bonus`, `Investment`, `Side Hustle`, `Refund`, `Gift`, `Other`). When **Salary** is selected, customizable `+` earnings/allowances (meal allowance, overtime, transport, full attendance, etc.) and `-` deductions (labor insurance, health insurance, income tax, voluntary pension 6%, 2nd-gen NHI, welfare fee, etc.) appear with live **Gross → Deductions → Net Pay** calculation and tap-to-expand payslip drawers in the Feed; non-salary types stay streamlined without payslip clutter.
- **1-Tap Reusable Payslip Templates:** Save any salary or bonus layout (including its target ledger) as a personal template and prefill future paychecks in a single tap.
- **Smart Per-Ledger Cashflow Feed & Unified Stats:** Keep the 5-tab navigation clean — pure-expense ledgers stay uncluttered, income-only ledgers (such as `Salary`) show `+Net Income` with Gross/Deductions pills and default `+` to Add Income, and mixed ledgers or **All Ledgers** display signed **Net Balance (`Income − Spending`)** with clickable Income/Spending pills and an `All | Expenses | Income` filter. In **Stats**, your multi-ledger selection uniformly controls the **Spending**, **Income** (Gross/Deductions/Net stacked bar, source Donut chart, deductions roll-up), and **Cashflow** (Net Savings & Savings Rate %) tabs.

### Standalone Loan Tracking
- **Full Amortization Engine:** Track mortgages, renovation loans, and auto loans with principal, annual rate, loan term, grace period, origination fee, and **Equal Payment (本息平均攤還)** or **Equal Principal (本金平均攤還)** schedules.
- **Interest Rate History:** Add, edit, or remove mid-term rate changes that re-amortize remaining principal over remaining periods without altering past payments, with a dedicated `Rate` column in the Amortization Schedule.

### Built-in AI Voice & Text Assistant
- **Voice & Text Expense & Income Entry:** Speak or type single or multiple expenses (including installments and recurring subscriptions) or income/payslips (salary, bonus, custom earnings & deductions) into the floating AI bar; optimized for low-latency voice capture (24 kbps mono Opus with noise suppression, Asia-pinned Vercel serverless region `hnd1`/`sin1`, and skipped FX lookups for local currency), while Gemini automatically learns from your frequently visited stores/locations for accurate voice/text merchant matching and parses entries into an editable **Confirm-Before-Save** card or queue.
- **Spending & Income Q&A:** Ask natural-language questions over voice or text (e.g., *"summarize my spendings this month"*, *"what was my biggest expense?"*, *"how much income did I earn this year?"*) backed by live RLS-scoped data across expenses, incomes, installments, subscriptions, and loans.

### Notifications, Subscription & Credit Card Bill Reminders
- **Multi-Reminder Exact-Time Scheduling:** Configure multiple reminders per subscription or credit card down to exact `days before` + `HH:MM`.
- **Credit Card Due Dates:** Set a monthly payment due day (`1–31`) on any credit card in Settings; alerts also show your current month's recorded spend on that card with a 1-tap **Mark Paid** action.
- **In-App Notification Center:** Circular Feed header Bell icon with red unread count badge, cross-tab red dot on the bottom nav, **Family Comments** alerts (tap to jump straight into the thread), **Active Alerts** (`Keep / Renew`, `Cancel Sub`, `Mark Paid`, `Mark as Read`), and **Upcoming Scheduled** list.
- **OS Lock-Screen Web Push:** Real mobile/desktop push notifications via Service Worker (`public/sw.js`), Web Push (`web-push`), `/api/cron/reminders` (subscription & credit card reminders), and `/api/comments/notify` (instant shared comment alerts).

### Spending Stats & Custom Categories
- **Multi-Source Stats Filter:** Independently pick any combination of individual ledgers and loans in Stats (`Select All`, `Clear`, per-row `Only`), with an interactive SVG Donut chart and category/payer breakdowns.
- **Built-in & Custom Categories:** 24 built-in household categories (including separate **Dining Out / 外食**, **Ingredients / 食材**, and **Groceries / 日用品** categories) plus family-shared custom categories with 84 curated icons (or any custom emoji) and custom colors.

### Security, Theme & Native-Like PWA Polish
- **Offline Mode & Auto-Sync:** Service Worker app-shell and static asset caching (`public/sw.js`) paired with a local workspace snapshot and persistent offline mutation queue (`src/lib/offline-store.ts`) — browse all expenses, incomes, ledgers, loans, comments, and stats completely offline, add/edit/delete expenses (including quick offline text entry in the AI bar), incomes, payslip templates, ledgers, loans, and comments/reactions while offline, and automatically sync in FIFO order with temp-ID remapping as soon as connectivity returns.
- **Single Active Device Enforcement:** Restricts each account to one active device at a time — signing in on a new device (via password or biometrics) revokes previous Supabase sessions and immediately signs out the earlier device via Supabase Realtime.
- **Flexible Sign-In Security:** Choose per device between **Stay Signed In** (no timeout — opens straight to your ledger) or **10-Minute Auto-Lock** on both the Login page and Settings.
- **Biometric Quick Sign-In:** WebAuthn passkey support (Face ID / Touch ID / Fingerprint) via `@simplewebauthn`.
- **System / Light / Dark Theme:** Zero-flash theme switching persisted per device.
- **Dynamic UI Motion:** Animated startup splash screen (the Hearth Ledger SVG parts — circular plate, blue & emerald ledger pages, chevron roof, and golden hearth dot — assemble dynamically before dissolving into the Feed), dynamic bottom navigation bar (smooth sliding active pill + bespoke SVG micro-animations for all 5 tabs), spring-animated pop-out sheets/dialogs/dropdowns, smooth collapsible Settings cards, animated Donut chart slice drawing and growing status/progress bars across Stats and Loans, pull-down-to-reload with automatic PWA update checks (`/api/version`), and elastic rubber-band scrolling.

### Data Safety, Trash Bin & Backups
- **30-Day Trash Bin:** Deleted expenses, incomes, ledgers, and loans move to Settings → Trash for 30 days with 1-tap Restore, permanent delete, Empty Trash, and automatic hourly purge.
- **Manual Export:** One-tap UTF-8 CSV (expenses & itemized income payslips) and full JSON export in Settings.
- **In-App Issue & Feedback Reporting:** Built-in Settings form (`Bug` / `Idea` / `Feedback` with optional device/locale diagnostics) that emails reports directly via `/api/feedback` (Resend) with automatic `mailto:` fallback if `RESEND_API_KEY` is not yet set.
- **Local Mirror Backup:** Automated script (`scripts/backup-supabase.mjs`) to mirror Supabase tables locally plus a restore utility (`scripts/restore-supabase.mjs`).

---

## Getting Started

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Environment Variables

| Variable | Scope | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public / Config | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public / Config | Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server Secret | Required for WebAuthn biometric login, `/api/cron/reminders`, and local backup scripts |
| `GEMINI_API_KEY` | Server Secret | Google Gemini API key for `/api/ai/chat` |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-3.5-flash-lite` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Public / Config | Web Push VAPID public key |
| `VAPID_PRIVATE_KEY` | Server Secret | Web Push VAPID private key |
| `CRON_SECRET` | Server Secret | Bearer token protecting `/api/cron/reminders` |
| `RESEND_API_KEY` | Optional Server Secret | Resend API key for direct background email delivery in `/api/feedback` (falls back to `mailto:` if unset) |
| `FEEDBACK_TO_EMAIL` | Optional | Recipient email for `/api/feedback` (defaults to `kevin9101393@gmail.com`) |
| `NEXT_PUBLIC_DEFAULT_CURRENCY` | Optional | Default base currency (defaults to `TWD`) |
| `NEXT_PUBLIC_DEFAULT_LOCALE` | Optional | Default UI locale (`zh-TW` or `en`) |

---

## Database Migrations

Apply SQL migrations in order via the Supabase SQL Editor (`supabase/migrations/`):

1. `0001_initial_schema.sql` — Core tables (`profiles`, `families`, `family_members`, `ledgers`, `categories`, `expenses`) & RLS policies
2. `0002_fix_family_rpcs.sql` — Family create/join RPC fixes
3. `0003_central_ledger_prefs.sql` — Excluded ledger preferences for All Ledgers
4. `0004_expense_details_and_payments.sql` — Expense title, location, payment methods & profile cards JSONB
5. `0005_installments.sql` — Installment plan JSONB on `expenses`
6. `0006_passkeys.sql` — WebAuthn passkey credentials & challenges
7. `0007_recurring.sql` — Recurring expense & reminder JSONB on `expenses`
8. `0008_more_categories.sql` — Expanded built-in categories
9. `0009_family_management.sql` — Family rename, member removal, leave & dissolve RPCs
10. `0010_loans.sql` — Loans table & RLS policies
11. `0011_standalone_loans.sql` — Standalone loans decoupled from ledgers
12. `0012_loan_rate_changes.sql` — Mid-term interest rate change history JSONB on `loans`
13. `0013_custom_categories.sql` — Family-shared custom categories & 6 new built-ins
14. `0014_push_subscriptions.sql` — Web Push subscription storage
15. `0015_trash_bin.sql` — 30-day soft-delete `deleted_at` columns & indexes on `expenses`, `ledgers`, and `loans`
16. `0016_single_device_session.sql` — Single active device `active_session_id` column on `profiles` + Realtime publication
17. `0017_incomes.sql` — Standalone `incomes` (payslip earnings/deductions JSONB + Family Sync RLS + 30-day Trash) and `income_templates` tables + Realtime publication
18. `0018_comments.sql` — Shared polymorphic `item_comments` table (expenses, incomes, loans, ledgers) with Family Sync RLS, atomic `toggle_comment_reaction` emoji RPC, orphan cleanup triggers, and Realtime publication
19. `0019_any_emoji_reactions.sql` — Expands `toggle_comment_reaction` to accept any Unicode emoji (1–16 chars) instead of only 4 preset emojis
20. `0020_ledger_scoped_incomes.sql` — Adds `ledger_id` to `incomes` and `income_templates`, auto-creates a normal `薪資` / `Salary` ledger for existing incomes, and updates RLS & comment access checks to inherit each ledger's Family Sync setting
21. `0021_dining_out_and_ingredients.sql` — Splits `餐飲` / `Food & Dining` into separate built-in **外食 / Dining Out** (`food`, renamed in-place) and **🥬 食材 / Ingredients** (`ingredients`) categories (24 built-in categories total)
22. `0022_ledger_order.sql` — Adds `ledger_order uuid[]` on `profiles` so each user's custom hold-and-drag ledger order syncs across devices
23. `0023_loan_order.sql` — Adds `loan_order uuid[]` on `profiles` so each user's custom hold-and-drag loan order syncs across devices
24. `0024_snacks_and_drinks.sql` — Renames built-in `coffee` category in-place from `咖啡飲品` to **`🧋 點心飲料` / `Snacks & Drinks`**

---

## Scripts & Automation

```bash
npm run typecheck          # TypeScript check (tsc --noEmit)
npm run build              # Production Next.js build
npm run backup             # Mirror Supabase tables locally (~/backups/family-ledger/latest/)
node scripts/restore-supabase.mjs <backup-dir>   # Restore from a local mirror backup
node scripts/trigger-reminders.mjs               # Minute-granularity cron trigger for /api/cron/reminders
```
