-- 0013: Custom user/family categories + 6 additional built-in household categories
-- Adds owner_id / family_id to public.categories so custom categories work across ALL ledgers
-- and automatically sync within your Family Group.

alter table public.categories
  add column if not exists owner_id uuid references public.profiles (id) on delete cascade,
  add column if not exists family_id uuid references public.families (id) on delete set null;

create index if not exists idx_categories_owner_id on public.categories (owner_id);
create index if not exists idx_categories_family_id on public.categories (family_id);

-- Add 6 popular built-in household categories (Total: 23 system categories)
insert into public.categories (slug, name_zh, name_en, icon, color, sort_order, is_system)
values
  ('auto',      '汽車保養', 'Auto & Car', '🚗', '#0ea5e9', 17, true),
  ('pets',      '寵物',     'Pets',       '🐾', '#f59e0b', 18, true),
  ('kids',      '親子育兒', 'Kids',       '👶', '#fb7185', 19, true),
  ('fitness',   '運動健身', 'Fitness',    '🏋️', '#22c55e', 20, true),
  ('education', '學習進修', 'Education',  '📚', '#6366f1', 21, true),
  ('beauty',    '美妝保養', 'Beauty',     '💄', '#ec4899', 22, true)
on conflict (slug) do update set
  name_zh = excluded.name_zh,
  name_en = excluded.name_en,
  icon = excluded.icon,
  color = excluded.color,
  sort_order = excluded.sort_order;

-- Keep "other" neatly at the end of built-in categories
update public.categories set sort_order = 23 where slug = 'other' and is_system = true;

-- Replace ledger-only RLS policies with owner + family-shared policies
drop policy if exists "categories_select_system_or_ledger" on public.categories;
drop policy if exists "categories_insert_ledger" on public.categories;
drop policy if exists "categories_update_ledger" on public.categories;
drop policy if exists "categories_delete_ledger" on public.categories;

drop policy if exists "categories_select_accessible" on public.categories;
create policy "categories_select_accessible"
  on public.categories for select
  using (
    is_system = true
    or owner_id = auth.uid()
    or (family_id is not null and public.is_family_member(family_id))
    or (ledger_id is not null and public.can_access_ledger(ledger_id))
  );

drop policy if exists "categories_insert_own" on public.categories;
create policy "categories_insert_own"
  on public.categories for insert
  with check (
    is_system = false
    and owner_id = auth.uid()
    and (family_id is null or public.is_family_member(family_id))
  );

drop policy if exists "categories_update_accessible" on public.categories;
create policy "categories_update_accessible"
  on public.categories for update
  using (
    is_system = false
    and (
      owner_id = auth.uid()
      or (family_id is not null and public.is_family_member(family_id))
    )
  )
  with check (
    is_system = false
    and (
      owner_id = auth.uid()
      or (family_id is not null and public.is_family_member(family_id))
    )
  );

drop policy if exists "categories_delete_accessible" on public.categories;
create policy "categories_delete_accessible"
  on public.categories for delete
  using (
    is_system = false
    and (
      owner_id = auth.uid()
      or (family_id is not null and public.is_family_member(family_id))
    )
  );

-- Enable Realtime for categories so family members see new/edited categories immediately
do $$
begin
  alter publication supabase_realtime add table public.categories;
exception
  when duplicate_object then null;
end $$;
