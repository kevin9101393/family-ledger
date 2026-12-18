-- 0015: 30-Day Trash Bin (soft-delete via deleted_at on expenses, ledgers, and loans)
-- Deleted items stay in Trash for 30 days (1-tap restore or permanent delete)
-- and are automatically purged after 30 days.

alter table public.expenses
  add column if not exists deleted_at timestamptz;

alter table public.ledgers
  add column if not exists deleted_at timestamptz;

alter table public.loans
  add column if not exists deleted_at timestamptz;

create index if not exists idx_expenses_deleted_at on public.expenses (deleted_at) where deleted_at is not null;
create index if not exists idx_ledgers_deleted_at on public.ledgers (deleted_at) where deleted_at is not null;
create index if not exists idx_loans_deleted_at on public.loans (deleted_at) where deleted_at is not null;
