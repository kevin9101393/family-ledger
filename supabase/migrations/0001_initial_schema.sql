-- Family Ledger — Initial PostgreSQL Schema, RLS Policies, Triggers & Seed Categories
-- Run this in Supabase SQL Editor (or via `supabase db push`).

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. Tables
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  preferred_locale text not null default 'zh-TW' check (preferred_locale in ('zh-TW', 'en')),
  default_currency text not null default 'TWD',
  created_at timestamptz not null default now()
);

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create table if not exists public.ledgers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  family_id uuid references public.families (id) on delete set null,
  name text not null,
  type text not null default 'daily' check (type in ('daily', 'travel')),
  is_shared boolean not null default false,
  base_currency text not null default 'TWD',
  default_entry_currency text not null default 'TWD',
  icon text not null default 'book',
  color text not null default '#2563eb',
  start_date date,
  end_date date,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid references public.ledgers (id) on delete cascade,
  slug text unique,
  name_zh text not null,
  name_en text not null,
  icon text not null default '✨',
  color text not null default '#64748b',
  sort_order int not null default 0,
  is_system boolean not null default false
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null references public.ledgers (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  paid_by uuid not null references public.profiles (id) on delete cascade,
  amount numeric(14, 2) not null check (amount >= 0),
  currency text not null default 'TWD',
  exchange_rate numeric(14, 6) not null default 1 check (exchange_rate > 0),
  base_amount numeric(14, 2) not null check (base_amount >= 0),
  expense_date date not null default current_date,
  note text not null default '',
  payment_method text,
  source text not null default 'manual' check (source in ('manual', 'ai')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  ledger_id uuid not null references public.ledgers (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  proposed_expense jsonb,
  status text not null default 'info' check (status in ('pending', 'confirmed', 'cancelled', 'info')),
  created_at timestamptz not null default now()
);

-- Indexes for fast mobile feed & stats queries
create index if not exists idx_family_members_user on public.family_members (user_id);
create index if not exists idx_ledgers_owner on public.ledgers (owner_id);
create index if not exists idx_ledgers_family on public.ledgers (family_id) where is_shared = true;
create index if not exists idx_expenses_ledger_date on public.expenses (ledger_id, expense_date desc);
create index if not exists idx_ai_messages_user_ledger on public.ai_messages (user_id, ledger_id, created_at desc);

-- ============================================================================
-- 2. Security Helper Functions (avoid RLS recursion)
-- ============================================================================

create or replace function public.is_family_member(target_family_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.family_members
    where family_id = target_family_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.can_access_ledger(target_ledger_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.ledgers l
    where l.id = target_ledger_id
      and (
        l.owner_id = auth.uid()
        or (
          l.is_shared = true
          and l.family_id is not null
          and public.is_family_member(l.family_id)
        )
      )
  );
$$;

-- Check if two users share a family (lets partners read each other's display_name)
create or replace function public.shares_family_with(other_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.family_members fm1
    join public.family_members fm2 on fm1.family_id = fm2.family_id
    where fm1.user_id = auth.uid()
      and fm2.user_id = other_user_id
  );
$$;

-- ============================================================================
-- 3. Row-Level Security (RLS) Policies
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.ledgers enable row level security;
alter table public.categories enable row level security;
alter table public.expenses enable row level security;
alter table public.ai_messages enable row level security;

-- profiles: read own + family members; update own
create policy "profiles_select_own_or_family"
  on public.profiles for select
  using (id = auth.uid() or public.shares_family_with(id));

create policy "profiles_update_own"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- families: members can view their families
create policy "families_select_member"
  on public.families for select
  using (public.is_family_member(id));

create policy "families_update_creator"
  on public.families for update
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- family_members: members can see other members in the same family; users can leave
create policy "family_members_select_same_family"
  on public.family_members for select
  using (public.is_family_member(family_id));

create policy "family_members_delete_self"
  on public.family_members for delete
  using (user_id = auth.uid());

-- ledgers: owner has full control; family members can view shared ledgers
create policy "ledgers_select_accessible"
  on public.ledgers for select
  using (
    owner_id = auth.uid()
    or (is_shared = true and family_id is not null and public.is_family_member(family_id))
  );

create policy "ledgers_insert_own"
  on public.ledgers for insert
  with check (
    owner_id = auth.uid()
    and (family_id is null or public.is_family_member(family_id))
  );

create policy "ledgers_update_own"
  on public.ledgers for update
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and (family_id is null or public.is_family_member(family_id))
  );

create policy "ledgers_delete_own"
  on public.ledgers for delete
  using (owner_id = auth.uid());

-- categories: everyone can read system categories; ledger members can manage custom ledger categories
create policy "categories_select_system_or_ledger"
  on public.categories for select
  using (is_system = true or (ledger_id is not null and public.can_access_ledger(ledger_id)));

create policy "categories_insert_ledger"
  on public.categories for insert
  with check (is_system = false and ledger_id is not null and public.can_access_ledger(ledger_id));

create policy "categories_update_ledger"
  on public.categories for update
  using (is_system = false and ledger_id is not null and public.can_access_ledger(ledger_id));

create policy "categories_delete_ledger"
  on public.categories for delete
  using (is_system = false and ledger_id is not null and public.can_access_ledger(ledger_id));

-- expenses: full CRUD for any user with access to the parent ledger
create policy "expenses_select_accessible_ledger"
  on public.expenses for select
  using (public.can_access_ledger(ledger_id));

create policy "expenses_insert_accessible_ledger"
  on public.expenses for insert
  with check (
    public.can_access_ledger(ledger_id)
    and created_by = auth.uid()
  );

create policy "expenses_update_accessible_ledger"
  on public.expenses for update
  using (public.can_access_ledger(ledger_id))
  with check (public.can_access_ledger(ledger_id));

create policy "expenses_delete_accessible_ledger"
  on public.expenses for delete
  using (public.can_access_ledger(ledger_id));

-- ai_messages: private to the user
create policy "ai_messages_all_own"
  on public.ai_messages for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_access_ledger(ledger_id));

-- ============================================================================
-- 4. Triggers & Atomic RPCs (Onboarding + Family Pairing)
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists expenses_set_updated_at on public.expenses;
create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- Automatically create profile + starter Daily Ledger when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  fallback_name text;
begin
  fallback_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(coalesce(new.email, 'Member'), '@', 1)
  );

  insert into public.profiles (id, display_name)
  values (new.id, fallback_name)
  on conflict (id) do nothing;

  insert into public.ledgers (owner_id, name, type, is_shared, base_currency, default_entry_currency, icon, color)
  values (new.id, '日常家庭帳本', 'daily', false, 'TWD', 'TWD', 'book', '#2563eb');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- RPC: Create a Family Group with a readable 6-character invite code
create or replace function public.create_family_group(family_name text)
returns public.families
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_family public.families;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.families (name, invite_code, created_by)
  values (coalesce(nullif(trim(family_name), ''), 'Our Family'), v_code, auth.uid())
  returning * into v_family;

  insert into public.family_members (family_id, user_id, role)
  values (v_family.id, auth.uid(), 'owner');

  return v_family;
end;
$$;

-- RPC: Join a Family Group using a 6-character invite code
create or replace function public.join_family_by_invite_code(code text)
returns public.families
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family public.families;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_family
  from public.families
  where upper(invite_code) = upper(trim(code))
  limit 1;

  if v_family.id is null then
    raise exception 'Invalid invite code';
  end if;

  insert into public.family_members (family_id, user_id, role)
  values (v_family.id, auth.uid(), 'member')
  on conflict (family_id, user_id) do nothing;

  return v_family;
end;
$$;

-- ============================================================================
-- 5. Default Bilingual Categories Seed
-- ============================================================================

insert into public.categories (slug, name_zh, name_en, icon, color, sort_order, is_system)
values
  ('food',      '餐飲',     'Food & Dining',   '🍜', '#f97316', 1, true),
  ('coffee',    '咖啡飲品', 'Coffee & Drinks', '☕', '#a16207', 2, true),
  ('groceries', '日用品',   'Groceries',       '🛒', '#10b981', 3, true),
  ('transport', '交通',     'Transport',       '🚇', '#3b82f6', 4, true),
  ('shopping',  '購物',     'Shopping',        '🛍️', '#ec4899', 5, true),
  ('hotel',     '住宿',     'Lodging',         '🏨', '#8b5cf6', 6, true),
  ('tickets',   '門票娛樂', 'Activities',      '🎟️', '#06b6d4', 7, true),
  ('bills',     '帳單水電', 'Bills & Home',    '🏠', '#6366f1', 8, true),
  ('health',    '醫療保健', 'Health',          '💊', '#ef4444', 9, true),
  ('other',     '其他',     'Other',           '✨', '#64748b', 10, true)
on conflict (slug) do update set
  name_zh = excluded.name_zh,
  name_en = excluded.name_en,
  icon = excluded.icon,
  color = excluded.color,
  sort_order = excluded.sort_order;

-- ============================================================================
-- 6. Enable Supabase Realtime on expenses & ledgers
-- ============================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'expenses'
  ) then
    alter publication supabase_realtime add table public.expenses;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ledgers'
  ) then
    alter publication supabase_realtime add table public.ledgers;
  end if;
end;
$$;
