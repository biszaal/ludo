import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { economySchema } from './helpers/economySchema.mjs';

// 0103: Friends Weekend again, for 2-3 Jan 2027. It only moves the event's
// window and leaves it switched off; the rules are 0098's (weekendEvents.test).
let db;
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const NEW_YEAR = '0103_new_year_friends_weekend.sql';
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const one = async (text, args = []) => (await query(text, args))[0];
const A = uid(1), B = uid(2);
const BEFORE = '2027-01-01T23:59:59Z', SAT = '2027-01-02T00:00:00Z', SUN = '2027-01-03T23:59:59Z', AFTER = '2027-01-04T00:00:00Z';
// app_config.event as production holds it after Christmas: both events still
// enabled, silent only because their window has closed.
const LIVE = {
  doubleDaily: { enabled: false, startUtc: '2026-12-05T00:00:00Z', endUtc: '2026-12-07T00:00:00Z', multiplier: 2, extraCoinCap: 5000 },
  weekendStreak: { enabled: true, startUtc: '2026-12-26T00:00:00Z', endUtc: '2026-12-28T00:00:00Z', coins: 50, coinCap: 500 },
  friendsWeekend: { enabled: true, startUtc: '2026-12-26T00:00:00Z', endUtc: '2026-12-28T00:00:00Z', coinsPerDay: 50, perPlayerCap: 100, coinCap: 2000 },
  firstGameReward: { enabled: true, coins: 200, gems: 1, maxAccountAgeHours: 72 },
};
const events = async () => (await one(`select value->'event' e from app_config where key = 'default'`)).e;
const switchOn = () => query(`update app_config set value = jsonb_set(value, '{event,friendsWeekend,enabled}', 'true') where key = 'default'`);
const settle = async (game, now) => (await one('select event_friends_weekend_settle($1, $2::timestamptz) g', [game, now])).g;
const status = async (id, now) => (await one('select event_friends_weekend_status($1, $2::timestamptz) s', [id, now])).s;

let rooms = 0;
/** A private room A and B played to the end. */
async function game() {
  rooms += 1;
  const players = [A, B].map((u, i) => ({ id: `p${i}`, userId: u, color: ['red', 'yellow'][i], isConnected: true }));
  const state = { status: 'finished', players, finishedOrder: ['p0', 'p1'], lastAction: { type: 'move', payload: null, timestamp: 0 } };
  const g = (await one(`insert into games(room_code, host_user_id, status, is_quick, has_bots) values ($1, $2, 'waiting', false, false) returning id`,
    [`R${rooms}`, A])).id;
  for (const [i, u] of [A, B].entries()) {
    await query('insert into players(game_id, user_id, color, seat, is_bot) values ($1, $2, $3, $4, false)', [g, u, players[i].color, i]);
  }
  await query(`update games set status = 'finished', state = $2::jsonb where id = $1`, [g, JSON.stringify(state)]);
  return g;
}

before(async () => {
  db = await PGlite.create();
  await db.exec(await economySchema());
  await db.exec(`
    create table app_config(key text primary key, value jsonb not null);
    alter table games add has_bots boolean not null default false;
    create table bot_identities(user_id uuid primary key);
    create table friendships(
      id uuid primary key default gen_random_uuid(),
      requester_user_id uuid not null, addressee_user_id uuid not null,
      status text not null default 'pending', created_at timestamptz not null default now());`);
  await db.exec(await migration('0098_christmas_weekend_events.sql'));
});
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate wallet_txns, wallets, app_config, friendships, bot_identities, game_bots, players, games cascade;');
  for (const id of [A, B]) await query('insert into auth.users(id) values ($1) on conflict do nothing', [id]);
  await query(`insert into friendships(requester_user_id, addressee_user_id, status) values ($1, $2, 'accepted')`, [A, B]);
  await query(`insert into app_config(key, value) values ('default', $1::jsonb)`, [JSON.stringify({ economy: { startingCoins: 500 }, event: LIVE })]);
  await db.exec(await migration(NEW_YEAR));
});

test('moves Friends Weekend to 2-3 Jan, switched off, and touches nothing else', async () => {
  const { friendsWeekend, ...others } = await events();
  assert.deepEqual(friendsWeekend, {
    enabled: false, startUtc: '2027-01-02T00:00:00Z', endUtc: '2027-01-04T00:00:00Z', coinsPerDay: 50, perPlayerCap: 100, coinCap: 2000,
  });
  const { friendsWeekend: _christmas, ...before } = LIVE;
  assert.deepEqual(others, before);
  assert.deepEqual((await one(`select value->'economy' e from app_config where key = 'default'`)).e, { startingCoins: 500 });
});

test('switched off, it pays nothing and shows nothing during the weekend', async () => {
  assert.equal(await settle(await game(), SAT), 0);
  assert.equal((await status(A, SAT)).inWindow, false);
});

test('running it again does not switch a live event off', async () => {
  await switchOn();
  await db.exec(await migration(NEW_YEAR));
  assert.equal((await events()).friendsWeekend.enabled, true);
});

test('switched on, it pays from 2 Jan 00:00 UTC up to 4 Jan 00:00 UTC, once a day', async () => {
  await switchOn();
  assert.equal(await settle(await game(), BEFORE), 0);
  assert.equal(await settle(await game(), SAT), 100);
  assert.equal(await settle(await game(), SAT), 0, 'once a day');
  assert.equal(await settle(await game(), SUN), 100);
  assert.equal(await settle(await game(), AFTER), 0);
  assert.equal((await status(A, AFTER)).inWindow, false);
});

test('coins paid at Christmas do not count against the New Year caps', async () => {
  await switchOn();
  for (const [id, day, coins] of [[A, '2026-12-26', 50], [A, '2026-12-27', 50], [B, '2026-12-26', 1900]]) {
    await query(`insert into wallet_txns(user_id, delta, reason, ext_id) values ($1, $2, 'event-friends-weekend', $3)`,
      [id, coins, `event-friends-weekend:${id}:${day}`]);
  }
  assert.equal((await status(A, SAT)).active, true);
  assert.equal(await settle(await game(), SAT), 100);
});
