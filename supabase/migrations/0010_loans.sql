-- 0010: Loan Tracking table, RLS policies, Realtime, and Loan category seed

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null references public.ledgers (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  paid_by uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  principal numeric(14, 2) not null check (principal > 0),
  currency text not null default 'TWD',
  exchange_rate numeric(14, 6) not null default 1 check (exchange_rate > 0),
  annual_rate numeric(7, 4) not null default 0 check (annual_rate >= 0),
  term_months integer not null check (term_months >= 1),
  grace_months integer not null default 0 check (grace_months >= 0),
  repayment_method text not null default 'equal_payment'
    check (repayment_method in ('equal_payment', 'equal_principal')),
  start_date date not null default current_date,
  billing_day integer not null default 1 check (billing_day between 1 and 31),
  handling_fee numeric(14, 2) not null default 0 check (handling_fee >= 0),
  payment_method text not null default 'cash',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_loans_ledger_id on public.loans (ledger_id);

alter table public.loans enable row level security;

drop policy if exists "loans_select_accessible_ledger" on public.loans;
create policy "loans_select_accessible_ledger"
  on public.loans for select
  using (public.can_access_ledger(ledger_id));

drop policy if exists "loans_insert_accessible_ledger" on public.loans;
create policy "loans_insert_accessible_ledger"
  on public.loans for insert
  with check (
    public.can_access_ledger(ledger_id)
    and created_by = auth.uid()
  );

drop policy if exists "loans_update_accessible_ledger" on public.loans;
create policy "loans_update_accessible_ledger"
  on public.loans for update
  using (public.can_access_ledger(ledger_id))
  with check (public.can_access_ledger(ledger_id));

drop policy if exists "loans_delete_accessible_ledger" on public.loans;
create policy "loans_delete_accessible_ledger"
  on public.loans for delete
  using (public.can_access_ledger(ledger_id));

-- Add dedicated Loan category (and push Other to the end)
insert into public.categories (slug, name_zh, name_en, icon, color, sort_order, is_system)
values
  ('loan',  '貸款', 'Loan',  '🏦', '#4f46e5', 16, true),
  ('other', '其他', 'Other', '✨', '#64748b', 17, true)
on conflict (slug) do update set
  name_zh = excluded.name_zh,
  name_en = excluded.name_en,
  icon = excluded.icon,
  color = excluded.color,
  sort_order = excluded.sort_order;

-- Enable Supabase Realtime on public.loans
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'loans'
  ) then
    alter publication supabase_realtime add table public.loans;
  end if;
end;
$$;
