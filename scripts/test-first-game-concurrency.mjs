/** The first-game reward (0094) under real concurrent sessions, in a disposable,
 * socket-only PostgreSQL cluster. Never accepts a database URL and cannot target
 * production. Requires PostgreSQL binaries on PATH, or PG_BIN pointing at them.
 *
 * "Once per phone" has to hold when two accounts on one phone claim at the same
 * moment, and "once per account" when one account's retries arrive together. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { economySchema } from './tests/helpers/economySchema.mjs';
const exec = promisify(execFile);
const binary = name => process.env.PG_BIN ? join(process.env.PG_BIN, name) : name;
const migration = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
const dir = await mkdtemp(join(tmpdir(), 'ludo-pg-'));
const data = join(dir, 'data'); const socket = join(dir, 'socket');
await mkdir(socket, { mode: 0o700 });
const PORT = '55440';
const args = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', socket, '-p', PORT, '-U', 'ludo_test', '-d', 'postgres'];
const sql = async text => (await exec(binary('psql'), [...args, '-c', text], { maxBuffer: 4 * 1024 * 1024 })).stdout.trim();
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hash = c => c.repeat(64);
const claim = n => sql(`select first_game_reward_claim('${uid(n)}')`).then(JSON.parse);

async function reset(users) {
  await sql('truncate first_game_rewards, first_game_reward_devices, user_devices, wallets, wallet_txns, gem_txns, auth.users cascade');
  for (const [n, h] of users) {
    await sql(`insert into auth.users(id) values ('${uid(n)}') on conflict do nothing; select device_record('${uid(n)}', '${hash(h)}')`);
  }
}

let started = false;
try {
  await exec(binary('initdb'), ['-D', data, '-A', 'trust', '-U', 'ludo_test', '--no-locale']);
  await exec(binary('pg_ctl'), ['-D', data, '-l', join(dir, 'server.log'), '-o', `-k ${socket} -h '' -p ${PORT}`, '-w', 'start']);
  started = true;
  await sql(await economySchema());
  await sql(`
    alter table auth.users add column created_at timestamptz not null default now();
    create table bot_identities(user_id uuid primary key, visible boolean not null default false);
    create table app_config(key text primary key, value jsonb not null);
    create table profiles(user_id uuid primary key, display_name text, avatar_id text);
    create table friend_codes(user_id uuid primary key, code text unique);
    insert into app_config values ('default', '{}');`);
  const gems = await migration('0018_gems.sql');
  await sql(gems.slice(gems.indexOf('-- 1. Gems balance'), gems.indexOf('-- 3.')));
  await sql(await migration('0082_referrals.sql'));
  await sql(await migration('0084_install_and_device.sql'));
  await sql(await migration('0094_first_game_reward.sql'));
  await sql(`update app_config set value = jsonb_set(value, '{event,firstGameReward,enabled}', 'true') where key = 'default'`);

  for (let round = 0; round < 10; round++) {
    // Four accounts, one phone, all claiming at once: exactly one is paid.
    await reset([[1, 'a'], [2, 'a'], [3, 'a'], [4, 'a']]);
    const samePhone = await Promise.all([1, 2, 3, 4].map(claim));
    assert.equal(samePhone.filter(r => r.granted).length, 1, `round ${round}: one phone paid ${samePhone.filter(r => r.granted).length} accounts`);
    assert.ok(samePhone.filter(r => !r.granted).every(r => r.reason === 'device_used'));
    assert.equal(await sql('select count(*) from wallet_txns'), '1');
    assert.equal(await sql('select count(*) from gem_txns'), '1');

    // An account on two phones, and an account on one of them, at once.
    await reset([[1, 'a'], [1, 'b'], [2, 'b']]);
    const overlap = await Promise.all([claim(2), claim(1)]);
    assert.equal(overlap.filter(r => r.granted).length, 1, `round ${round}: overlapping phones paid twice`);

    // One account's retries all in flight together: paid once.
    await reset([[1, 'a']]);
    const retries = await Promise.all(Array.from({ length: 6 }, () => claim(1)));
    assert.equal(retries.filter(r => r.granted).length, 1);
    assert.equal(await sql(`select balance from wallets where user_id = '${uid(1)}'`), '700');
    assert.equal(await sql(`select gems from wallets where user_id = '${uid(1)}'`), '1');

    // Two accounts on two different phones never block each other.
    await reset([[1, 'a'], [2, 'b']]);
    const apart = await Promise.all([claim(1), claim(2)]);
    assert.ok(apart.every(r => r.granted));
  }
  console.log('PASS: 40 real concurrent first-game reward scenarios (one phone, overlapping phones, retries, separate phones).');
} finally {
  if (started) await exec(binary('pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop']);
  await rm(dir, { recursive: true, force: true });
}
