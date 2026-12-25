-- 0022: Per-user synced custom order for Ledgers
-- Stored on profiles (just like excluded_ledger_ids) so every family member
-- can arrange both personal and shared ledgers in their own preferred order.

alter table public.profiles
  add column if not exists ledger_order uuid[] not null default '{}';
