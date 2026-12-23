-- 0018: Shared Item Comments & Emoji Reactions (Expenses, Incomes, Loans, Ledgers)

create table if not exists public.item_comments (
  id uuid primary key default gen_random_uuid(),
  target_type text not null
    check (target_type in ('expense', 'income', 'loan', 'ledger')),
  target_id uuid not null,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  reactions jsonb not null default '{}'::jsonb,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_item_comments_target
  on public.item_comments (target_type, target_id, created_at asc);

create index if not exists idx_item_comments_created_at
  on public.item_comments (created_at desc);

create index if not exists idx_item_comments_author_id
  on public.item_comments (author_id);

-- Security helper: checks whether current user can access the commented target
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
          i.owner_id = auth.uid()
          or (i.is_shared = true and i.family_id is not null and public.is_family_member(i.family_id))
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

alter table public.item_comments enable row level security;

drop policy if exists "item_comments_select_accessible" on public.item_comments;
create policy "item_comments_select_accessible"
  on public.item_comments for select
  using (public.can_access_comment_target(target_type, target_id));

drop policy if exists "item_comments_insert_accessible" on public.item_comments;
create policy "item_comments_insert_accessible"
  on public.item_comments for insert
  with check (
    author_id = auth.uid()
    and public.can_access_comment_target(target_type, target_id)
  );

drop policy if exists "item_comments_update_author" on public.item_comments;
create policy "item_comments_update_author"
  on public.item_comments for update
  using (author_id = auth.uid())
  with check (
    author_id = auth.uid()
    and public.can_access_comment_target(target_type, target_id)
  );

drop policy if exists "item_comments_delete_author" on public.item_comments;
create policy "item_comments_delete_author"
  on public.item_comments for delete
  using (author_id = auth.uid());

-- Atomic emoji reaction toggle for any member who can access the target item
create or replace function public.toggle_comment_reaction(
  p_comment_id uuid,
  p_emoji text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v_emoji text := btrim(coalesce(p_emoji, ''));
  v_target_type text;
  v_target_id uuid;
  v_reactions jsonb;
  v_current jsonb;
  v_next jsonb;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if char_length(v_emoji) < 1 or char_length(v_emoji) > 16 then
    raise exception 'Invalid reaction emoji';
  end if;

  select target_type, target_id, coalesce(reactions, '{}'::jsonb)
  into v_target_type, v_target_id, v_reactions
  from public.item_comments
  where id = p_comment_id
  for update;

  if not found then
    raise exception 'Comment not found';
  end if;

  if not public.can_access_comment_target(v_target_type, v_target_id) then
    raise exception 'Access denied';
  end if;

  v_current := coalesce(v_reactions -> v_emoji, '[]'::jsonb);

  if exists (
    select 1
    from jsonb_array_elements_text(v_current) as elem(val)
    where elem.val = v_uid
  ) then
    select coalesce(jsonb_agg(to_jsonb(elem.val)), '[]'::jsonb)
    into v_next
    from jsonb_array_elements_text(v_current) as elem(val)
    where elem.val <> v_uid;
  else
    v_next := v_current || jsonb_build_array(v_uid);
  end if;

  if jsonb_array_length(v_next) = 0 then
    v_reactions := v_reactions - v_emoji;
  else
    v_reactions := jsonb_set(v_reactions, array[v_emoji], v_next, true);
  end if;

  update public.item_comments
  set reactions = v_reactions
  where id = p_comment_id;

  return v_reactions;
end;
$$;

grant execute on function public.toggle_comment_reaction(uuid, text) to authenticated;

-- Clean up orphaned comments when a parent item is permanently deleted
create or replace function public.cleanup_item_comments_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.item_comments
  where target_type = TG_ARGV[0]
    and target_id = OLD.id;
  return OLD;
end;
$$;

drop trigger if exists trg_cleanup_expense_comments on public.expenses;
create trigger trg_cleanup_expense_comments
  after delete on public.expenses
  for each row execute function public.cleanup_item_comments_on_delete('expense');

drop trigger if exists trg_cleanup_income_comments on public.incomes;
create trigger trg_cleanup_income_comments
  after delete on public.incomes
  for each row execute function public.cleanup_item_comments_on_delete('income');

drop trigger if exists trg_cleanup_loan_comments on public.loans;
create trigger trg_cleanup_loan_comments
  after delete on public.loans
  for each row execute function public.cleanup_item_comments_on_delete('loan');

drop trigger if exists trg_cleanup_ledger_comments on public.ledgers;
create trigger trg_cleanup_ledger_comments
  after delete on public.ledgers
  for each row execute function public.cleanup_item_comments_on_delete('ledger');

-- Enable Realtime on item_comments (idempotent)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'item_comments'
  ) then
    alter publication supabase_realtime add table public.item_comments;
  end if;
end $$;
