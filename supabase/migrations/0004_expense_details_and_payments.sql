-- Migration 0004:
-- 1. Separate expense item name (`title`) from extra remarks (`note`)
-- 2. Add `location` (where the expense happened)
-- 3. Default `payment_method` to 'cash'
-- 4. Add extendable per-user `payment_methods` (credit cards, e-wallets, etc.) to `profiles`

alter table public.expenses
  add column if not exists title text not null default '',
  add column if not exists location text not null default '';

alter table public.expenses
  alter column payment_method set default 'cash';

-- Backfill existing rows: move old item name from `note` -> `title`, and default payment_method -> 'cash'
update public.expenses
set title = note,
    note = ''
where title = '' and note <> '';

update public.expenses
set payment_method = 'cash'
where payment_method is null or trim(payment_method) = '';

alter table public.profiles
  add column if not exists payment_methods jsonb not null default '[]'::jsonb;
