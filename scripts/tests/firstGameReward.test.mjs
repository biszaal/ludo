import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { economySchema } from './helpers/economySchema.mjs';

// 0094: the first-game reward. Coins and gems for a new player's first game,
// once per account and once per phone, decided entirely in the database.
let db;
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const one = async (text, args = []) => (await query(text, args))[0];
const hash = (c) => c.repeat(64);

const A = uid(1);
const B = uid(2);

const ON = { enabled: true, coins: 200, gems: 1, maxAccountAgeHours: 72 };
const setConfig = (cfg) =>
  query("update app_config set value = jsonb_set(value, '{event,firstGameReward}', $1::jsonb) where key = 'default'", [JSON.stringify(cfg)]);
const user = (id, createdAt = 'now()') => query(`insert into auth.users(id, created_at) values ($1, ${createdAt})`, [id]);
const device = (id, h) => one('select device_record($1, $2) r', [id, h]);
const claim = (id, now = null) =>
  one(now ? 'select first_game_reward_claim($1, $2::timestamptz) r' : 'select first_game_reward_claim($1) r', now ? [id, now] : [id]).then((x) => x.r);
const wallet = (id) => one('select balance, gems from wallets where user_id = $1', [id]);

before(async () => {
  db = await PGlite.create();
  await db.exec(await economySchema());
  await db.exec(`
    alter table auth.users add column created_at timestamptz not null default now();
    create table bot_identities(user_id uuid primary key, visible boolean not null default false);
    create table app_config(key text primary key, value jsonb not null);
    create table profiles(user_id uuid primary key, display_name text, avatar_id text);
    create table friend_codes(user_id uuid primary key, code text unique);
  `);
  const gems = await migration('0018_gems.sql');
  await db.exec(gems.slice(gems.indexOf('-- 1. Gems balance'), gems.indexOf('-- 3.')));
  await db.exec(await migration('0082_referrals.sql'));
  await db.exec(await migration('0084_install_and_device.sql'));
  // The migration seeds the config only into an existing 'default' row.
  await query("insert into app_config values ('default', '{}')");
  await db.exec(await migration('0094_first_game_reward.sql'));
});
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate first_game_rewards, first_game_reward_devices, user_devices, wallets, wallet_txns, gem_txns, bot_identities, auth.users cascade;');
  await setConfig(ON);
});

test('the migration seeds the reward switched off, and off pays nothing', async () => {
  await db.exec("update app_config set value = '{}' where key = 'default'");
  await db.exec(await migration('0094_first_game_reward.sql'));
  const seeded = (await one("select value->'event'->'firstGameReward' c from app_config where key = 'default'")).c;
  assert.deepEqual(seeded, { enabled: false, coins: 200, gems: 1, maxAccountAgeHours: 72 });

  await user(A);
  await device(A, hash('a'));
  assert.deepEqual(await claim(A), { granted: false, coins: 0, gems: 0, reason: 'disabled' });
  assert.equal((await one('select count(*)::int n from wallet_txns')).n, 0);
});

test('re-running the migration never overwrites a config already set', async () => {
  await db.exec(await migration('0094_first_game_reward.sql'));
  const cfg = (await one("select value->'event'->'firstGameReward' c from app_config where key = 'default'")).c;
  assert.equal(cfg.enabled, true);
});

test('a new player with a phone on record is paid coins and gems, once', async () => {
  await user(A);
  await device(A, hash('a'));
  assert.deepEqual(await claim(A), { granted: true, coins: 200, gems: 1 });
  assert.deepEqual(await claim(A), { granted: false, coins: 0, gems: 0, reason: 'already_claimed' });
  assert.deepEqual(await wallet(A), { balance: 500 + 200, gems: 1 }); // a new wallet starts at 500
  assert.deepEqual(await query("select reason, ext_id from wallet_txns where user_id = $1", [A]),
    [{ reason: 'first-game-reward', ext_id: `first-game:${A}` }]);
  assert.deepEqual(await query("select delta, reason, ext_id from gem_txns where user_id = $1", [A]),
    [{ delta: 1, reason: 'first-game-reward', ext_id: `first-game-gems:${A}` }]);
});

test('no phone on record pays nothing and leaves the account eligible', async () => {
  await user(A);
  assert.deepEqual(await claim(A), { granted: false, coins: 0, gems: 0, reason: 'no_device' });
  await device(A, hash('a'));
  assert.equal((await claim(A)).granted, true);
});

test('a second account on the same phone is refused', async () => {
  await user(A);
  await user(B);
  await device(A, hash('a'));
  await device(B, hash('a'));
  assert.equal((await claim(A)).granted, true);
  assert.deepEqual(await claim(B), { granted: false, coins: 0, gems: 0, reason: 'device_used' });
  assert.equal(await wallet(B), undefined);
});

test('deleting a paid account does not free its phone', async () => {
  await user(A);
  await device(A, hash('a'));
  assert.equal((await claim(A)).granted, true);
  await query('delete from auth.users where id = $1', [A]);
  await user(B);
  await device(B, hash('a'));
  assert.equal((await claim(B)).reason, 'device_used');
});

test('an old account, a bot or an unknown user is not new', async () => {
  await user(A, "now() - interval '73 hours'");
  await device(A, hash('a'));
  assert.equal((await claim(A)).reason, 'not_new');

  await user(B);
  await device(B, hash('b'));
  await query('insert into bot_identities(user_id) values ($1)', [B]);
  assert.equal((await claim(B)).reason, 'not_new');

  assert.equal((await claim(uid(9))).reason, 'not_new');
});

test('the account-age window follows maxAccountAgeHours', async () => {
  await setConfig({ ...ON, maxAccountAgeHours: 1 });
  await user(A, "now() - interval '2 hours'");
  await device(A, hash('a'));
  assert.equal((await claim(A)).reason, 'not_new');
  await setConfig({ ...ON, maxAccountAgeHours: 3 });
  assert.equal((await claim(A)).granted, true);
});

test('amounts are clamped to 1,000 coins and 5 gems, and zero of both is off', async () => {
  await setConfig({ ...ON, coins: 50000, gems: 999 });
  await user(A);
  await device(A, hash('a'));
  assert.deepEqual(await claim(A), { granted: true, coins: 1000, gems: 5 });
  assert.deepEqual(await wallet(A), { balance: 500 + 1000, gems: 5 });

  await setConfig({ ...ON, coins: 0, gems: 0 });
  await user(B);
  await device(B, hash('b'));
  assert.equal((await claim(B)).reason, 'disabled');
});

test('gems only, when coins are set to zero', async () => {
  await setConfig({ ...ON, coins: 0, gems: 2 });
  await user(A);
  await device(A, hash('a'));
  assert.deepEqual(await claim(A), { granted: true, coins: 0, gems: 2 });
  assert.equal((await one('select count(*)::int n from wallet_txns')).n, 0);
  assert.equal((await wallet(A)).gems, 2);
});

test('the app roles cannot call the claim or read the config', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const fn of ['first_game_reward_claim(uuid, timestamptz)', 'first_game_reward_config()']) {
      const r = await one(`select has_function_privilege('${role}', 'public.${fn}', 'execute') ok`);
      assert.equal(r.ok, false, `${role} can execute ${fn}`);
    }
  }
  assert.equal((await one("select has_function_privilege('service_role', 'public.first_game_reward_claim(uuid, timestamptz)', 'execute') ok")).ok, true);
});
