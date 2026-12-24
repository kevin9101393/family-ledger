-- 0020: Ledger-Scoped Incomes (allow adding income to any ledger; inherit ledger Family Sync)

alter table public.incomes
  add column if not exists ledger_id uuid references public.ledgers (id) on delete cascade;

alter table public.income_templates
  add column if not exists ledger_id uuid references public.ledgers (id) on delete set null;

create index if not exists idx_incomes_ledger_id
  on public.incomes (ledger_id, income_date desc);

-- Auto-create a normal "薪資" / "Salary" ledger for any user who has existing standalone incomes
do $$
declare
  rec record;
  v_ledger_id uuid;
  v_locale text;
  v_ledger_name text;
  v_family_id uuid;
begin
  for rec in
    select
      i.owner_id,
      bool_or(i.is_shared) as any_shared,
      max(i.family_id::text)::uuid as existing_family_id
    from public.incomes i
    where i.ledger_id is null
    group by i.owner_id
  loop
    select preferred_locale
    into v_locale
    from public.profiles
    where id = rec.owner_id;

    v_ledger_name := case when v_locale = 'en' then 'Salary' else '薪資' end;

    -- Reuse an existing Salary/薪資 ledger if already created (idempotent re-run)
    select id
    into v_ledger_id
    from public.ledgers
    where owner_id = rec.owner_id
      and deleted_at is null
      and name in ('薪資', 'Salary')
    order by created_at asc
    limit 1;

    if v_ledger_id is null then
      v_family_id := rec.existing_family_id;
      if v_family_id is null then
        select family_id
        into v_family_id
        from public.family_members
        where user_id = rec.owner_id
        limit 1;
      end if;

      insert into public.ledgers (
        owner_id,
        family_id,
        name,
        type,
        is_shared,
        base_currency,
        default_entry_currency,
        icon,
        color
      )
      values (
        rec.owner_id,
        v_family_id,
        v_ledger_name,
        'daily',
        coalesce(rec.any_shared, false),
        'TWD',
        'TWD',
        'wallet',
        '#10b981'
      )
      returning id into v_ledger_id;
    end if;

    update public.incomes
    set ledger_id = v_ledger_id
    where owner_id = rec.owner_id
      and ledger_id is null;

    update public.income_templates
    set ledger_id = v_ledger_id
    where owner_id = rec.owner_id
      and ledger_id is null;
  end loop;
end $$;

-- Update RLS policies on public.incomes to inherit sharing from the target ledger (matching expenses)
drop policy if exists "incomes_select_accessible" on public.incomes;
create policy "incomes_select_accessible"
  on public.incomes for select
  using (
    (ledger_id is not null and public.can_access_ledger(ledger_id))
    or (ledger_id is null and owner_id = auth.uid())
  );

drop policy if exists "incomes_insert_own" on public.incomes;
drop policy if exists "incomes_insert_accessible" on public.incomes;
create policy "incomes_insert_accessible"
  on public.incomes for insert
  with check (
    created_by = auth.uid()
    and ledger_id is not null
    and public.can_access_ledger(ledger_id)
  );

drop policy if exists "incomes_update_accessible" on public.incomes;
create policy "incomes_update_accessible"
  on public.incomes for update
  using (
    (ledger_id is not null and public.can_access_ledger(ledger_id))
    or (ledger_id is null and owner_id = auth.uid())
  )
  with check (
    (ledger_id is not null and public.can_access_ledger(ledger_id))
    or (ledger_id is null and owner_id = auth.uid())
  );

drop policy if exists "incomes_delete_own" on public.incomes;
drop policy if exists "incomes_delete_accessible" on public.incomes;
create policy "incomes_delete_accessible"
  on public.incomes for delete
  using (
    (ledger_id is not null and public.can_access_ledger(ledger_id))
    or (ledger_id is null and owner_id = auth.uid())
  );

-- Keep comment access helper in sync with ledger-scoped incomes
create or replace function public.can_access_comment_target(
  p_target_type text,
  p_target_id uuid
)
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if auth.uid() is null or p_target_id is null then
    return false;
  end if;

  if p_target_type = 'expense' then
    return exists (
      select 1
      from public.expenses e
      where e.id = p_target_id
        and public.can_access_ledger(e.ledger_id)
    );
  elsif p_target_type = 'ledger' then
    return public.can_access_ledger(p_target_id);
  elsif p_target_type = 'income' then
    return exists (
      select 1
      from public.incomes i
      where i.id = p_target_id
        and (
          (i.ledger_id is not null and public.can_access_ledger(i.ledger_id))
          or (i.ledger_id is null and i.owner_id = auth.uid())
        )
    );
  elsif p_target_type = 'loan' then
    return exists (
      select 1
      from public.loans l
      where l.id = p_target_id
        and (
          l.owner_id = auth.uid()
          or (l.is_shared = true and l.family_id is not null and public.is_family_member(l.family_id))
        )
    );
  end if;

  return false;
end;
$$;
