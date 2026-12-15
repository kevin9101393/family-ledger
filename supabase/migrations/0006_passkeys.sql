-- 0006: Passkeys / Biometrics quick sign-in credentials table
create table if not exists public.user_passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  device_name text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists idx_user_passkeys_user_id on public.user_passkeys(user_id);

alter table public.user_passkeys enable row level security;

drop policy if exists "user_passkeys_select_own" on public.user_passkeys;
create policy "user_passkeys_select_own"
  on public.user_passkeys for select
  using (auth.uid() = user_id);

drop policy if exists "user_passkeys_delete_own" on public.user_passkeys;
create policy "user_passkeys_delete_own"
  on public.user_passkeys for delete
  using (auth.uid() = user_id);
