import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { economySchema } from './helpers/economySchema.mjs';

// Double Daily Bonus weekend (0091): the extra half of a doubled claim, paid as
// its own ledger row, once per player per UTC day, inside a capped budget.
let db;
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const one = async (text, args = []) => (await query(text, args))[0];
const A = uid(1), B = uid(2), C = uid(3);
const SAT = '2026-12-05T09:00:00Z', SUN = '2026-12-06T09:00:00Z', MON = '2026-12-07T09:00:00Z', FRI = '2026-12-04T23:59:00Z';

const config = (over = {}) => query(
  `insert into app_config(key, value) values ('default', jsonb_build_object('event', jsonb_build_object('doubleDaily', $1::jsonb)))
   on conflict (key) do update set value = excluded.value`,
  [JSON.stringify({ enabled: true, startUtc: '2026-12-05T00:00:00Z', endUtc: '2026-12-07T00:00:00Z', multiplier: 2, extraCoinCap: 5000, ...over })]);
const grant = async (id, base, now) => (await one('select event_double_daily_grant($1, $2, $3::timestamptz) g', [id, base, now])).g;
const status = async (id, now) => (await one('select event_double_daily_status($1, $2::timestamptz) s', [id, now])).s;
const ledger = (id) => query(`select delta, ext_id from wallet_txns where user_id = $1 and reason = 'event-double-daily' order by created_at`, [id]);

before(async () => {
  db = await PGlite.create();
  await db.exec(await economySchema());
  await db.exec('create table app_config(key text primary key, value jsonb not null);');
  await db.exec(await migration('0091_double_daily_event.sql'));
});
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate wallet_txns, wallets, app_config;');
  for (const id of [A, B, C]) await query('insert into auth.users(id) values ($1) on conflict do nothing', [id]);
});

test('the migration seeds the event switched off, and never overwrites it', async () => {
  await query(`insert into app_config(key, value) values ('default', '{}')`);
  await db.exec(await migration('0091_double_daily_event.sql'));
  const seeded = (await one(`select value->'event'->'doubleDaily' d from app_config where key = 'default'`)).d;
  assert.equal(seeded.enabled, false);
  assert.equal(seeded.extraCoinCap, 5000);
  await query(`update app_config set value = jsonb_set(value, '{event,doubleDaily,enabled}', 'true')`);
  await db.exec(await migration('0091_double_daily_event.sql'));
  assert.equal((await one(`select value->'event'->'doubleDaily'->'enabled' e from app_config`)).e, true);
});

test('switched off, it pays nothing and shows nothing', async () => {
  await config({ enabled: false });
  assert.equal(await grant(A, 100, SAT), 0);
  assert.equal((await status(A, SAT)).inWindow, false);
});

test('in the window it pays the claim again, once a day, as its own ledger row', async () => {
  await config();
  assert.equal(await grant(A, 125, SAT), 125);
  assert.equal(await grant(A, 125, SAT), 0, 'a retried claim pays nothing more');
  assert.deepEqual(await ledger(A), [{ delta: 125, ext_id: `event-double-daily:${A}:2026-12-05` }]);
  assert.equal(await grant(A, 150, SUN), 150, 'the next UTC day doubles again');
  const s = await status(A, SUN);
  assert.deepEqual([s.inWindow, s.active, s.doubledToday, s.lastDay], [true, true, true, true]);
  assert.equal((await status(A, SAT)).lastDay, false);
});

test('outside the window it pays nothing, by the server clock', async () => {
  await config();
  assert.equal(await grant(A, 100, FRI), 0);
  assert.equal(await grant(A, 100, MON), 0);
});

test('the budget counts only the extra coins, and stops the event once spent', async () => {
  await config({ extraCoinCap: 250 });
  assert.equal(await grant(A, 200, SAT), 200);
  assert.equal(await grant(B, 200, SAT), 200, 'one claim may overshoot the budget');
  assert.equal(await grant(C, 200, SAT), 0, 'spent: later claims pay the normal 1x');
  assert.equal((await status(C, SAT)).active, false);
  assert.equal((await status(C, SAT)).inWindow, true);
});
