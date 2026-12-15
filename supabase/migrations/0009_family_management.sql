-- 0009: Family group & member management RPCs (remove member, leave group, dissolve group)

create or replace function public.remove_family_member(
  p_family_id uuid,
  p_member_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_owner boolean;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if p_member_id = auth.uid() then
    raise exception 'Owner cannot remove themselves; dissolve the group instead';
  end if;

  select exists (
    select 1
    from public.family_members
    where family_id = p_family_id
      and user_id = auth.uid()
      and role = 'owner'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'Only the group owner can remove members';
  end if;

  update public.ledgers
  set is_shared = false,
      family_id = null
  where owner_id = p_member_id
    and family_id = p_family_id;

  delete from public.family_members
  where family_id = p_family_id
    and user_id = p_member_id;
end;
$$;

create or replace function public.leave_family_group(p_family_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_owner boolean;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select exists (
    select 1
    from public.family_members
    where family_id = p_family_id
      and user_id = auth.uid()
      and role = 'owner'
  ) into v_is_owner;

  if v_is_owner then
    raise exception 'Group owner cannot leave; delete the group instead';
  end if;

  update public.ledgers
  set is_shared = false,
      family_id = null
  where owner_id = auth.uid()
    and family_id = p_family_id;

  delete from public.family_members
  where family_id = p_family_id
    and user_id = auth.uid();
end;
$$;

create or replace function public.delete_family_group(p_family_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_owner boolean;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select exists (
    select 1
    from public.family_members
    where family_id = p_family_id
      and user_id = auth.uid()
      and role = 'owner'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'Only the group owner can delete the family group';
  end if;

  update public.ledgers
  set is_shared = false,
      family_id = null
  where family_id = p_family_id;

  delete from public.families
  where id = p_family_id;
end;
$$;

grant execute on function public.remove_family_member(uuid, uuid) to authenticated;
grant execute on function public.leave_family_group(uuid) to authenticated;
grant execute on function public.delete_family_group(uuid) to authenticated;
