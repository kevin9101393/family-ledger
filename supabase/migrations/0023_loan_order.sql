-- 0023: Per-user synced custom order for Loans
-- Stored on profiles (just like excluded_ledger_ids and ledger_order) so every family member
-- can arrange both personal and shared loans in their own preferred order.

alter table public.profiles
  add column if not exists loan_order uuid[] not null default '{}';
