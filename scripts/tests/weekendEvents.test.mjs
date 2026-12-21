import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { economySchema } from './helpers/economySchema.mjs';

// The 26-27 Dec weekend events (0098): a weekend-streak bonus paid on the claim
// that completes both days, and a Friends Weekend bonus for a finished
// bot-free private game with an accepted friend. Each is its own ledger row,
// once per player (per day for Friends Weekend), inside its own budget.
let db;
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const one = async (text, args = []) => (await query(text, args))[0];
const A = uid(1), B = uid(2), C = uid(3), D = uid(4);
const FRI = '2026-12-25T23:59:00Z', SAT = '2026-12-26T09:00:00Z', SUN = '2026-12-27T09:00:00Z', MON = '2026-12-28T00:00:00Z';
const WINDOW = { startUtc: '2026-12-26T00:00:00Z', endUtc: '2026-12-28T00:00:00Z' };

const config = async ({ streak = {}, friends = {} } = {}) => query(
  `insert into app_config(key, value) values ('default', jsonb_build_object('event', jsonb_build_object('weekendStreak', $1::jsonb, 'friendsWeekend', $2::jsonb)))
   on conflict (key) do update set value = excluded.value`,
  [
    JSON.stringify({ enabled: true, ...WINDOW, coins: 50, coinCap: 500, ...streak }),
    JSON.stringify({ enabled: true, ...WINDOW, coinsPerDay: 50, perPlayerCap: 100, coinCap: 2000, ...friends }),
  ]);
// A daily-bonus claim's own ledger row, as daily_bonus_claim writes it (0039).
const claimed = (id, day) => query(
  `insert into wallet_txns(user_id, delta, reason, ext_id) values ($1, 100, 'daily-bonus', $2)`, [id, `daily:${id}:${day}`]);
const streakGrant = async (id, now) => (await one('select event_weekend_streak_grant($1, $2::timestamptz) g', [id, now])).g;
const streakStatus = async (id, now) => (await one('select event_weekend_streak_status($1, $2::timestamptz) s', [id, now])).s;
const friendsSettle = async (game, now) => (await one('select event_friends_weekend_settle($1, $2::timestamptz) g', [game, now])).g;
const friendsStatus = async (id, now) => (await one('select event_friends_weekend_status($1, $2::timestamptz) s', [id, now])).s;
const ledger = (id, reason) => query(`select delta, ext_id, game_id from wallet_txns where user_id = $1 and reason = $2 order by created_at`, [id, reason]);
const befriend = (a, b, status = 'accepted') => query(
  `insert into friendships(requester_user_id, addressee_user_id, status) values ($1, $2, $3)`, [a, b, status]);

let rooms = 0;
/**
 * A private room played to its end. `seats` are user ids; `finished` the user
 * ids in finishing order; `left` those who walked out. Returns the game id.
 */
async function game({ seats, finished = seats, left = [], last = 'move', quick = false, hasBots = false, seatBot = null, listedBot = null }) {
  rooms += 1;
  const players = seats.map((u, i) => ({ id: `p${i}`, userId: u, color: ['red', 'green', 'yellow', 'blue'][i], isConnected: true, ...(left.includes(u) ? { hasLeft: true } : {}) }));
  const idOf = (u) => players.find((p) => p.userId === u).id;
  const state = { status: 'finished', players, finishedOrder: finished.map(idOf), lastAction: { type: last, payload: null, timestamp: 0 } };
  const g = (await one(
    `insert into games(room_code, host_user_id, status, is_quick, has_bots) values ($1, $2, 'waiting', $3, $4) returning id`,
    [`R${rooms}`, seats[0], quick, hasBots])).id;
  for (const [i, u] of seats.entries()) {
    await query('insert into players(game_id, user_id, color, seat, is_bot) values ($1, $2, $3, $4, $5)', [g, u, players[i].color, i, u === seatBot]);
  }
  if (listedBot) await query('insert into game_bots(game_id, user_id) values ($1, $2)', [g, listedBot]);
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
  for (const id of [A, B, C, D]) await query('insert into auth.users(id) values ($1) on conflict do nothing', [id]);
});

test('the migration seeds both events switched off, and never overwrites them', async () => {
  await query(`insert into app_config(key, value) values ('default', '{}')`);
  await db.exec(await migration('0098_christmas_weekend_events.sql'));
  const ev = (await one(`select value->'event' e from app_config where key = 'default'`)).e;
  assert.equal(ev.weekendStreak.enabled, false);
  assert.deepEqual([ev.weekendStreak.coins, ev.weekendStreak.coinCap], [50, 500]);
  assert.equal(ev.friendsWeekend.enabled, false);
  assert.deepEqual([ev.friendsWeekend.coinsPerDay, ev.friendsWeekend.perPlayerCap, ev.friendsWeekend.coinCap], [50, 100, 2000]);
  assert.deepEqual([ev.friendsWeekend.startUtc, ev.friendsWeekend.endUtc], [WINDOW.startUtc, WINDOW.endUtc]);
  await query(`update app_config set value = jsonb_set(value, '{event,weekendStreak,enabled}', 'true')`);
  await db.exec(await migration('0098_christmas_weekend_events.sql'));
  assert.equal((await one(`select value->'event'->'weekendStreak'->'enabled' e from app_config`)).e, true);
});

test('switched off, neither event pays or shows anything', async () => {
  await config({ streak: { enabled: false }, friends: { enabled: false } });
  await claimed(A, '2026-12-26'); await claimed(A, '2026-12-27');
  assert.equal(await streakGrant(A, SUN), 0);
  assert.equal((await streakStatus(A, SUN)).inWindow, false);
  await befriend(A, B);
  assert.equal(await friendsSettle(await game({ seats: [A, B] }), SAT), 0);
  assert.equal((await friendsStatus(A, SAT)).inWindow, false);
});

test('weekend streak: pays once, on the Sunday claim, only after a Saturday claim', async () => {
  await config();
  await claimed(A, '2026-12-26');
  assert.equal(await streakGrant(A, SAT), 0, 'Saturday alone pays nothing');
  let s = await streakStatus(A, SAT);
  assert.deepEqual([s.inWindow, s.active, s.paid, s.onTrack, s.lastDay], [true, true, false, true, false]);
  s = await streakStatus(A, SUN);
  assert.deepEqual([s.onTrack, s.lastDay], [true, true], 'Saturday claimed, so Sunday is on track');
  await claimed(A, '2026-12-27');
  assert.equal(await streakGrant(A, SUN), 50);
  assert.equal(await streakGrant(A, SUN), 0, 'a retried claim pays nothing more');
  assert.deepEqual(await ledger(A, 'event-weekend-streak'), [{ delta: 50, ext_id: `event-weekend-streak:${A}:2026-12-26`, game_id: null }]);
  assert.equal((await streakStatus(A, SUN)).paid, true);
});

test('weekend streak: a missed Saturday is never paid, and Sunday shows off track', async () => {
  await config();
  await claimed(B, '2026-12-27');
  assert.equal(await streakGrant(B, SUN), 0);
  assert.equal((await streakStatus(B, SUN)).onTrack, false);
});

test('weekend streak: nothing outside the window, by the server clock', async () => {
  await config();
  await claimed(A, '2026-12-26'); await claimed(A, '2026-12-27');
  assert.equal(await streakGrant(A, FRI), 0);
  assert.equal(await streakGrant(A, MON), 0, 'the end is exclusive');
  assert.equal((await streakStatus(A, MON)).inWindow, false);
});

test('weekend streak: the budget is never overshot', async () => {
  await config({ streak: { coinCap: 100 } });
  for (const id of [A, B, C]) { await claimed(id, '2026-12-26'); await claimed(id, '2026-12-27'); }
  assert.equal(await streakGrant(A, SUN), 50);
  assert.equal(await streakGrant(B, SUN), 50);
  assert.equal(await streakGrant(C, SUN), 0, 'budget spent');
  const s = await streakStatus(C, SUN);
  assert.deepEqual([s.inWindow, s.active], [true, false]);
});

test('friends weekend: two friends who finish a private game each get the bonus, once a day', async () => {
  await config();
  await befriend(A, B);
  const g = await game({ seats: [A, B] });
  assert.equal(await friendsSettle(g, SAT), 100);
  assert.equal(await friendsSettle(g, SAT), 0, 'settling the same game again pays nothing');
  assert.deepEqual(await ledger(A, 'event-friends-weekend'), [{ delta: 50, ext_id: `event-friends-weekend:${A}:2026-12-26`, game_id: g }]);
  assert.equal(await friendsSettle(await game({ seats: [A, B] }), SAT), 0, 'a second game the same day pays nothing');
  assert.equal((await friendsStatus(B, SAT)).paidToday, true);
  assert.equal(await friendsSettle(await game({ seats: [B, A] }), SUN), 100, 'the next UTC day pays again');
  const s = await friendsStatus(A, SUN);
  assert.deepEqual([s.paidToday, s.active, s.lastDay], [true, false, true], 'the 100-coin player cap is reached');
});

test('friends weekend: friendship works in either direction, and pending does not count', async () => {
  await config();
  await befriend(B, A);
  assert.equal(await friendsSettle(await game({ seats: [A, B] }), SAT), 100);
  await befriend(C, D, 'pending');
  assert.equal(await friendsSettle(await game({ seats: [C, D] }), SAT), 0);
});

test('friends weekend: at a 4-player table only players with a friend at the finish are paid', async () => {
  await config();
  await befriend(A, B);
  assert.equal(await friendsSettle(await game({ seats: [A, B, C, D] }), SAT), 100);
  assert.equal((await ledger(C, 'event-friends-weekend')).length, 0);
});

test('friends weekend: a friend who left does not count, and nor does a game ended by leaving', async () => {
  await config();
  await befriend(A, B);
  assert.equal(await friendsSettle(await game({ seats: [A, B, C], finished: [A, B, C], left: [B] }), SAT), 0);
  assert.equal(await friendsSettle(await game({ seats: [A, B], finished: [A], last: 'leave' }), SAT), 0);
  assert.equal(await friendsSettle(await game({ seats: [A, B], finished: [A] }), SAT), 0, 'B never finished');
  // A finishes, then C walks out and B is placed second without finishing.
  assert.equal(await friendsSettle(await game({ seats: [A, B, C], finished: [A, B], left: [C], last: 'leave' }), SAT), 0,
    'a place handed over by a walk-out is not a finish');
});

test('friends weekend: quick matches and every kind of bot seat are excluded', async () => {
  await config();
  await befriend(A, B);
  assert.equal(await friendsSettle(await game({ seats: [A, B], quick: true }), SAT), 0);
  assert.equal(await friendsSettle(await game({ seats: [A, B, C], hasBots: true }), SAT), 0);
  assert.equal(await friendsSettle(await game({ seats: [A, B, C], seatBot: C }), SAT), 0);
  assert.equal(await friendsSettle(await game({ seats: [A, B, C], listedBot: C }), SAT), 0);
  await query('insert into bot_identities(user_id) values ($1)', [C]);
  assert.equal(await friendsSettle(await game({ seats: [A, B, C] }), SAT), 0);
});

test('friends weekend: unfinished games and the window edges pay nothing', async () => {
  await config();
  await befriend(A, B);
  const g = await game({ seats: [A, B] });
  assert.equal(await friendsSettle(g, FRI), 0);
  assert.equal(await friendsSettle(g, MON), 0);
  await query(`update games set status = 'active' where id = $1`, [g]);
  assert.equal(await friendsSettle(g, SAT), 0);
});

test('friends weekend: the total budget is never overshot', async () => {
  await config({ friends: { coinCap: 150 } });
  await befriend(A, B); await befriend(C, D);
  assert.equal(await friendsSettle(await game({ seats: [A, B] }), SAT), 100);
  assert.equal(await friendsSettle(await game({ seats: [C, D] }), SAT), 50, 'only one more 50 fits');
  assert.equal((await friendsStatus(D, SAT)).active, false);
});
