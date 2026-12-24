import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const DIR = new URL('../../../supabase/migrations/', import.meta.url);

// What a Supabase project has before the first migration runs, as far as our
// migrations touch it. The default privileges matter most: every table and
// function a migration creates is handed to anon and authenticated by them.
const PLATFORM = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create role supabase_auth_admin; create role supabase_admin;
  create schema auth; create schema extensions; create schema realtime;
  create schema net; create schema cron; create schema supabase_migrations;
  grant usage on schema public, auth, realtime to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create table supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
  create table auth.users(id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text,
    email text, phone text, email_change text, phone_change text, encrypted_password text, email_confirmed_at timestamptz,
    phone_confirmed_at timestamptz, invited_at timestamptz, is_sso_user boolean default false,
    created_at timestamptz default now(), updated_at timestamptz, last_sign_in_at timestamptz,
    raw_app_meta_data jsonb, raw_user_meta_data jsonb, is_anonymous boolean default false,
    deleted_at timestamptz, banned_until timestamptz);
  create table auth.identities(id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade, provider text, provider_id text, identity_data jsonb);
  create table auth.sessions(id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete cascade, created_at timestamptz, updated_at timestamptz,
    refreshed_at timestamp, not_after timestamptz);
  create function auth.jwt() returns jsonb language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
  create publication supabase_realtime;
  create table realtime.messages(id uuid default gen_random_uuid(), topic text, extension text, payload jsonb,
    event text, private boolean, inserted_at timestamptz default now());
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
    returns void language sql as $$ select $$;
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
    headers jsonb default '{}', timeout_milliseconds int default 1000) returns bigint language sql as $$ select 1::bigint $$;
  create table cron.job(jobid bigserial primary key, jobname text, schedule text, command text, active boolean default true);
  create function cron.schedule(n text, s text, c text) returns bigint language sql as
    $$ insert into cron.job(jobname, schedule, command) values (n, s, c) returning jobid $$;
  create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
  create function cron.unschedule(n bigint) returns boolean language sql as $$ delete from cron.job where jobid = n returning true $$;
`;

/**
 * A database with every migration applied in order, the way production got it.
 * Slower to build than the focused fixtures (a few seconds), so share one per
 * file. `through` stops after that migration number, to look at an older state.
 */
export async function fullSchema({ through = '9999' } = {}) {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(PLATFORM);
  const files = (await readdir(DIR)).filter((f) => /^\d{4}_.*\.sql$/.test(f) && f.slice(0, 4) <= through).sort();
  for (const f of files) {
    try {
      await db.exec(await readFile(new URL(f, DIR), 'utf8'));
    } catch (e) {
      throw new Error(`${f}: ${e.message}`);
    }
  }
  return db;
}

/** Run `text` the way PostgREST does for a signed-in player (or anon when
 *  `userId` is null): the role, plus the caller's claims. Always resets. */
export async function asClient(db, userId, text, args) {
  const role = userId ? 'authenticated' : 'anon';
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(userId ? { sub: userId, role } : { role })]);
  await db.exec(`set role ${role}`);
  try {
    return args ? await db.query(text, args) : await db.query(text);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false)`);
  }
}
