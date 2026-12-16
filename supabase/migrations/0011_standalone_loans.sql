-- 0011: Make Loans standalone (no required ledger_id) with per-loan Family Sync

alter table public.loans
  alter column ledger_id drop not null;

alter table public.loans
  add column if not exists owner_id uuid references public.profiles (id) on delete cascade,
  add column if not exists family_id uuid references public.families (id) on delete set null,
  add column if not exists is_shared boolean not null default false;

-- Backfill owner_id / family_id / is_shared for any existing loans created under 0010
update public.loans l
set
  owner_id = coalesce(l.owner_id, l.created_by),
  is_shared = coalesce(led.is_shared, l.is_shared, false),
  family_id = coalesce(l.family_id, led.family_id)
from public.ledgers led
where l.ledger_id = led.id
  and l.owner_id is null;

update public.loans
set owner_id = created_by
where owner_id is null;

alter table public.loans
  alter column owner_id set not null;

create index if not exists idx_loans_owner_id on public.loans (owner_id);
create index if not exists idx_loans_family_id on public.loans (family_id);

-- Replace ledger-scoped RLS policies with standalone owner + family_sync policies
drop policy if exists "loans_select_accessible_ledger" on public.loans;
drop policy if exists "loans_insert_accessible_ledger" on public.loans;
drop policy if exists "loans_update_accessible_ledger" on public.loans;
drop policy if exists "loans_delete_accessible_ledger" on public.loans;

drop policy if exists "loans_select_accessible" on public.loans;
create policy "loans_select_accessible"
  on public.loans for select
  using (
    owner_id = auth.uid()
    or (is_shared = true and family_id is not null and public.is_family_member(family_id))
  );

drop policy if exists "loans_insert_own" on public.loans;
create policy "loans_insert_own"
  on public.loans for insert
  with check (
    owner_id = auth.uid()
    and created_by = auth.uid()
    and (family_id is null or public.is_family_member(family_id))
  );

drop policy if exists "loans_update_accessible" on public.loans;
create policy "loans_update_accessible"
  on public.loans for update
  using (
    owner_id = auth.uid()
    or (is_shared = true and family_id is not null and public.is_family_member(family_id))
  )
  with check (
    owner_id = auth.uid()
    or (is_shared = true and family_id is not null and public.is_family_member(family_id))
  );

drop policy if exists "loans_delete_own" on public.loans;
create policy "loans_delete_own"
  on public.loans for delete
  using (owner_id = auth.uid());
