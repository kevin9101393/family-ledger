-- Add per-user synced Central Ledger exclusion list to profiles
-- Storing excluded IDs ensures newly created ledgers are included by default.

alter table public.profiles
  add column if not exists excluded_ledger_ids uuid[] not null default '{}';
