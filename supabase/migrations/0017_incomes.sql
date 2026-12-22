-- 0017: Standalone Income Tracking (Salary, Bonus, Payslip Earnings/Deductions) & Reusable Templates

create table if not exists public.incomes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  family_id uuid references public.families (id) on delete set null,
  is_shared boolean not null default false,
  income_type text not null default 'salary'
    check (income_type in ('salary', 'bonus', 'investment', 'side', 'refund', 'gift', 'other')),
  title text not null,
  payer text not null default '',
  deposit_account text not null default '',
  received_by uuid not null references public.profiles (id) on delete cascade,
  income_date date not null default current_date,
  currency text not null default 'TWD',
  exchange_rate numeric(14, 6) not null default 1 check (exchange_rate > 0),
  base_amount_raw numeric(14, 2) not null default 0 check (base_amount_raw >= 0),
  earnings jsonb not null default '[]'::jsonb,
  deductions jsonb not null default '[]'::jsonb,
  gross_amount numeric(14, 2) not null default 0,
  net_amount numeric(14, 2) not null default 0,
  base_net_amount numeric(14, 2) not null default 0,
  recurring jsonb,
  note text not null default '',
  source text not null default 'manual' check (source in ('manual', 'ai')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_incomes_owner_id on public.incomes (owner_id);
create index if not exists idx_incomes_family_id on public.incomes (family_id);
create index if not exists idx_incomes_income_date on public.incomes (income_date desc);
create index if not exists idx_incomes_deleted_at on public.incomes (deleted_at) where deleted_at is not null;

alter table public.incomes enable row level security;

drop policy if exists "incomes_select_accessible" on public.incomes;
create policy "incomes_select_accessible"
  on public.incomes for select
  using (
    owner_id = auth.uid()
    or (is_shared = true and family_id is not null and public.is_family_member(family_id))
  );

drop policy if exists "incomes_insert_own" on public.incomes;
create policy "incomes_insert_own"
  on public.incomes for insert
  with check (
    owner_id = auth.uid()
    and created_by = auth.uid()
    and (family_id is null or public.is_family_member(family_id))
  );

drop policy if exists "incomes_update_accessible" on public.incomes;
create policy "incomes_update_accessible"
  on public.incomes for update
  using (
    owner_id = auth.uid()
    or (is_shared = true and family_id is not null and public.is_family_member(family_id))
  )
  with check (
    owner_id = auth.uid()
    or (is_shared = true and family_id is not null and public.is_family_member(family_id))
  );

drop policy if exists "incomes_delete_own" on public.incomes;
create policy "incomes_delete_own"
  on public.incomes for delete
  using (owner_id = auth.uid());

-- Reusable Payslip Templates (owner-scoped)
create table if not exists public.income_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  income_type text not null default 'salary'
    check (income_type in ('salary', 'bonus', 'investment', 'side', 'refund', 'gift', 'other')),
  title text not null default '',
  payer text not null default '',
  deposit_account text not null default '',
  currency text not null default 'TWD',
  base_amount_raw numeric(14, 2) not null default 0 check (base_amount_raw >= 0),
  earnings jsonb not null default '[]'::jsonb,
  deductions jsonb not null default '[]'::jsonb,
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_income_templates_owner_id on public.income_templates (owner_id);

alter table public.income_templates enable row level security;

drop policy if exists "income_templates_owner_all" on public.income_templates;
create policy "income_templates_owner_all"
  on public.income_templates for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Enable Realtime on both tables (idempotent)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'incomes'
  ) then
    alter publication supabase_realtime add table public.incomes;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'income_templates'
  ) then
    alter publication supabase_realtime add table public.income_templates;
  end if;
end $$;
