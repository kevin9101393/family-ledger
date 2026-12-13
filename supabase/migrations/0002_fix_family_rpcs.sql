-- Fix create_family_group & join_family_by_invite_code RPCs:
-- 1. Use built-in gen_random_uuid() instead of extensions.gen_random_bytes() (which fails when search_path = public)
-- 2. Self-heal missing public.profiles rows so FK constraints never fail
-- 3. Grant execute explicitly to authenticated users

create or replace function public.create_family_group(family_name text)
returns public.families
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_family public.families;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select email into v_email from auth.users where id = auth.uid();

  insert into public.profiles (id, display_name)
  values (auth.uid(), split_part(coalesce(v_email, 'Member'), '@', 1))
  on conflict (id) do nothing;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.families (name, invite_code, created_by)
  values (coalesce(nullif(trim(family_name), ''), 'Our Family'), v_code, auth.uid())
  returning * into v_family;

  insert into public.family_members (family_id, user_id, role)
  values (v_family.id, auth.uid(), 'owner')
  on conflict (family_id, user_id) do nothing;

  return v_family;
end;
$$;

create or replace function public.join_family_by_invite_code(code text)
returns public.families
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family public.families;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select email into v_email from auth.users where id = auth.uid();

  insert into public.profiles (id, display_name)
  values (auth.uid(), split_part(coalesce(v_email, 'Member'), '@', 1))
  on conflict (id) do nothing;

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

grant execute on function public.create_family_group(text) to authenticated;
grant execute on function public.join_family_by_invite_code(text) to authenticated;
