create extension if not exists pgcrypto with schema extensions;

create table if not exists public.custom_accounts (
  id uuid primary key default gen_random_uuid(),
  username text collate "C" not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.custom_sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.custom_accounts(id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.custom_app_state (
  account_id uuid primary key references public.custom_accounts(id) on delete cascade,
  points integer not null default 0,
  tasks jsonb not null default '[]'::jsonb,
  rewards jsonb not null default '[]'::jsonb,
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.custom_accounts enable row level security;
alter table public.custom_sessions enable row level security;
alter table public.custom_app_state enable row level security;

create or replace function public.custom_account_from_token(p_token text)
returns uuid
language sql
security definer
stable
set search_path = public, extensions, pg_temp
as $$
  select s.account_id
  from public.custom_sessions s
  where s.token_hash = encode(digest(p_token, 'sha256'), 'hex')
    and s.expires_at > now()
  order by s.created_at desc
  limit 1
$$;

create or replace function public.custom_register(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_username text := lower(btrim(p_username));
  v_account_id uuid;
  v_token text;
begin
  if length(v_username) < 3 or v_username !~ '^[a-z0-9_-]+$' then
    return jsonb_build_object('error', 'Nieprawidłowa nazwa użytkownika.');
  end if;
  if length(p_password) < 6 then
    return jsonb_build_object('error', 'Hasło musi mieć co najmniej 6 znaków.');
  end if;
  if exists (select 1 from public.custom_accounts where username = v_username) then
    return jsonb_build_object('error', 'Ta nazwa użytkownika jest już zajęta.');
  end if;

  insert into public.custom_accounts(username, password_hash)
  values (v_username, crypt(p_password, gen_salt('bf', 12)))
  returning id into v_account_id;

  insert into public.custom_app_state(account_id) values (v_account_id);
  v_token := replace(replace(rtrim(encode(gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_');
  insert into public.custom_sessions(account_id, token_hash, expires_at)
  values (v_account_id, encode(digest(v_token, 'sha256'), 'hex'), now() + interval '365 days');
  return jsonb_build_object('token', v_token, 'username', v_username);
end;
$$;

create or replace function public.custom_login(p_username text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_username text := lower(btrim(p_username));
  v_account public.custom_accounts;
  v_token text;
begin
  select * into v_account from public.custom_accounts where username = v_username;
  if not found or v_account.password_hash <> crypt(p_password, v_account.password_hash) then
    return jsonb_build_object('error', 'Nieprawidłowa nazwa użytkownika lub hasło.');
  end if;

  v_token := replace(replace(rtrim(encode(gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_');
  insert into public.custom_sessions(account_id, token_hash, expires_at)
  values (v_account.id, encode(digest(v_token, 'sha256'), 'hex'), now() + interval '365 days');
  return jsonb_build_object('token', v_token, 'username', v_username);
end;
$$;

create or replace function public.custom_load_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_account_id uuid := public.custom_account_from_token(p_token);
  v_state public.custom_app_state;
  v_username text;
begin
  if v_account_id is null then return jsonb_build_object('error', 'Sesja wygasła.'); end if;
  select * into v_state from public.custom_app_state where account_id = v_account_id;
  select username into v_username from public.custom_accounts where id = v_account_id;
  return jsonb_build_object('username', v_username, 'points', coalesce(v_state.points, 0),
    'tasks', coalesce(v_state.tasks, '[]'::jsonb), 'rewards', coalesce(v_state.rewards, '[]'::jsonb),
    'history', coalesce(v_state.history, '[]'::jsonb));
end;
$$;

create or replace function public.custom_save_state(p_token text, p_points integer, p_tasks jsonb, p_rewards jsonb, p_history jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_account_id uuid := public.custom_account_from_token(p_token);
begin
  if v_account_id is null then return jsonb_build_object('error', 'Sesja wygasła.'); end if;
  insert into public.custom_app_state(account_id, points, tasks, rewards, history, updated_at)
  values (v_account_id, greatest(p_points, 0), coalesce(p_tasks, '[]'::jsonb),
    coalesce(p_rewards, '[]'::jsonb), coalesce(p_history, '[]'::jsonb), now())
  on conflict (account_id) do update set points = excluded.points, tasks = excluded.tasks,
    rewards = excluded.rewards, history = excluded.history, updated_at = excluded.updated_at;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on public.custom_accounts, public.custom_sessions, public.custom_app_state from anon, authenticated;
revoke all on function public.custom_account_from_token(text) from public, anon, authenticated;
grant execute on function public.custom_register(text, text) to anon, authenticated;
grant execute on function public.custom_login(text, text) to anon, authenticated;
grant execute on function public.custom_load_state(text) to anon, authenticated;
grant execute on function public.custom_save_state(text, integer, jsonb, jsonb, jsonb) to anon, authenticated;
