-- 0019: Allow any Unicode emoji in comment reactions (removes 4-emoji whitelist)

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
