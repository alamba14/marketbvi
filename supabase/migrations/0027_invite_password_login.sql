-- 0027: someone with a valid invite and no Google account creates their own email + password login
-- on the invite page (founder 19/12, after Tony at Sea World had to be set up by hand).
-- One narrow function, in a schema the browser API can't reach: it checks the invite, then creates the
-- login exactly like a Supabase email sign-up with the email already confirmed (the invite is the proof).
-- The app's server (marketbvi_app) may call it and nothing else in the auth schema.
create schema if not exists marketbvi_private;
revoke all on schema marketbvi_private from public;

create or replace function marketbvi_private.create_invited_login(p_code text, p_email text, p_password text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := gen_random_uuid();
  e text := lower(trim(p_email));
begin
  if not exists (
    select 1 from public.invites
     where code = upper(p_code) and not revoked and expires_at > now() and uses < max_uses
  ) then
    raise exception 'invite not valid';
  end if;
  if e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'email not valid'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'password too short'; end if;
  if exists (select 1 from auth.users where lower(email) = e) then raise exception 'email taken'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('name', trim(p_name), 'full_name', trim(p_name)), now(), now(),
    '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
    jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true, 'phone_verified', false),
    'email', now(), now(), now());
  return uid;
end
$$;

revoke all on function marketbvi_private.create_invited_login(text, text, text, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function marketbvi_private.create_invited_login(text, text, text, text) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'marketbvi_app') then
    execute 'grant usage on schema marketbvi_private to marketbvi_app';
    execute 'grant execute on function marketbvi_private.create_invited_login(text, text, text, text) to marketbvi_app';
  end if;
end
$$;
