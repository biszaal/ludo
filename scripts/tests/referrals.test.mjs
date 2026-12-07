import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { economySchema } from './helpers/economySchema.mjs';

// Contract tests for the referral programme (0082): who can be referred, when a
// referral pays, that it pays once, and the inviter caps. Times that matter to
// the Nepal-day and 8-hour rules are passed explicitly as p_now so the tests do
// not depend on the hour they run at.
let db;
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const one = async (text, args = []) => (await query(text, args))[0];

const A = uid(1); // inviter
const B = uid(2); // invitee
const C = uid(3);

const user = (id, createdAt = 'now()') =>
  query(`insert into auth.users(id, created_at) values ($1, ${createdAt})`, [id]);
const games = (id, n) =>
  query('insert into player_stats(user_id, games_played) values ($1, $2) on conflict (user_id) do update set games_played = excluded.games_played', [id, n]);
const enable = (over = {}) =>
  query("insert into app_config(key, value) values ('default', $1) on conflict (key) do update set value = excluded.value",
    [JSON.stringify({ economy: { referral: { enabled: true, ...over } } })]);
const attach = async (invitee, inviter, source = 'code') =>
  (await one('select referral_attach($1, $2, $3) r', [invitee, inviter, source])).r;
const settle = async (invitee, now = null) =>
  (await one(now ? 'select referral_settle($1, $2::timestamptz) r' : 'select referral_settle($1) r', now ? [invitee, now] : [invitee])).r;
const list = async (id) => (await one('select referral_list($1) r', [id])).r;
const rows = () => query('select inviter_user_id, invitee_user_id, source, status from referrals order by created_at');
const credits = () => query("select user_id, delta, reason, ext_id from wallet_txns where reason like 'referral-%' order by reason");

before(async () => {
  db = await PGlite.create();
  await db.exec(await economySchema());
  await db.exec(`
    alter table auth.users add column created_at timestamptz not null default now();
    create table bot_identities(user_id uuid primary key);
    create table app_config(key text primary key, value jsonb not null);
    create table profiles(user_id uuid primary key, display_name text, avatar_id text);
    create table friend_codes(user_id uuid primary key, code text unique);
  `);
  await db.exec(await migration('0082_referrals.sql'));
  // 0084 replaces referral_settle (device rule); every test here runs against it.
  await db.exec(await migration('0084_install_and_device.sql'));
  // 0092 replaces both again (promo branch); the normal programme must behave as before.
  await db.exec(await migration('0092_referral_promo.sql'));
});
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate user_devices, install_sources, friend_codes, referrals, wallets, wallet_txns, player_stats, bot_identities, app_config, profiles, auth.users cascade;');
  await user(A, "now() - interval '30 days'");
});

test('attach records a code referral for a new player', async () => {
  await enable();
  await user(B);
  assert.deepEqual(await attach(B, A), { attached: true, inviteeCoins: 100, gamesRequired: 2 });
  assert.deepEqual(await rows(), [{ inviter_user_id: A, invitee_user_id: B, source: 'code', status: 'pending' }]);
});

test('attach refuses when the programme is off', async () => {
  await user(B);
  assert.deepEqual(await attach(B, A), { attached: false });
  assert.deepEqual(await rows(), []);
});

test('attach refuses a player older than the window', async () => {
  await enable();
  await user(B, "now() - interval '25 hours'");
  assert.deepEqual(await attach(B, A), { attached: false });
  assert.deepEqual(await rows(), []);
});

test('attach refuses self, and bots on either side', async () => {
  await enable();
  await user(B);
  assert.deepEqual(await attach(B, B), { attached: false });
  await query('insert into bot_identities values ($1)', [A]);
  assert.deepEqual(await attach(B, A), { attached: false });
  await query('truncate bot_identities');
  await query('insert into bot_identities values ($1)', [B]);
  assert.deepEqual(await attach(B, A), { attached: false });
  assert.deepEqual(await rows(), []);
});

test('the first referral wins', async () => {
  await enable();
  await user(B);
  await user(C, "now() - interval '30 days'");
  assert.equal((await attach(B, A)).attached, true);
  assert.deepEqual(await attach(B, C, 'room'), { attached: false });
  assert.deepEqual(await rows(), [{ inviter_user_id: A, invitee_user_id: B, source: 'code', status: 'pending' }]);
});

test('attach refuses the reverse of an existing referral', async () => {
  await enable();
  await query('update auth.users set created_at = now() where id = $1', [A]);
  await user(B);
  assert.equal((await attach(B, A)).attached, true);
  assert.deepEqual(await attach(A, B), { attached: false });
  assert.equal((await rows()).length, 1);
});

test('settle waits for enough games', async () => {
  await enable();
  await user(B, "now() - interval '30 hours'");
  await query("insert into referrals(inviter_user_id, invitee_user_id, source) values ($1, $2, 'code')", [A, B]);
  await games(B, 1);
  assert.deepEqual(await settle(B), { paid: false });
  assert.equal((await rows())[0].status, 'pending');
});

test('settle waits for a later Nepal day', async () => {
  await enable();
  await user(B, "'2026-11-20 09:00+05:45'");
  await query("insert into referrals(inviter_user_id, invitee_user_id, source) values ($1, $2, 'code')", [A, B]);
  await games(B, 2);
  // Eleven hours later, still 20 Nov in Nepal.
  assert.deepEqual(await settle(B, '2026-11-20 20:00+05:45'), { paid: false });
});

test('settle pays both sides once', async () => {
  await enable();
  await user(B, "now() - interval '30 hours'");
  await query("insert into referrals(inviter_user_id, invitee_user_id, source) values ($1, $2, 'code')", [A, B]);
  await games(B, 2);
  const paid = await settle(B);
  const id = (await one('select id from referrals')).id;
  assert.deepEqual(paid, {
    paid: true, referralId: id, inviterUserId: A, inviteeUserId: B,
    inviterPaid: true, inviterCoins: 200, inviteeCoins: 100, promo: false,
  });
  assert.deepEqual(await credits(), [
    { user_id: B, delta: 100, reason: 'referral-invitee', ext_id: `referral:${id}:invitee` },
    { user_id: A, delta: 200, reason: 'referral-inviter', ext_id: `referral:${id}:inviter` },
  ]);
  assert.equal((await rows())[0].status, 'rewarded');
  const balances = await query('select user_id, balance from wallets order by user_id');
  assert.deepEqual(await settle(B), { paid: false });
  assert.deepEqual(await query('select user_id, balance from wallets order by user_id'), balances);
  assert.equal((await credits()).length, 2);
});

test('a sign-up just before Nepal midnight waits 8 hours', async () => {
  await enable();
  await user(B, "'2026-11-19 23:55+05:45'");
  await query("insert into referrals(inviter_user_id, invitee_user_id, source) values ($1, $2, 'code')", [A, B]);
  await games(B, 2);
  // Ten minutes later it is already 20 Nov in Nepal, but only 10 minutes have passed.
  assert.deepEqual(await settle(B, '2026-11-20 00:05+05:45'), { paid: false });
  // 8 hours 5 minutes after sign-up, on a later Nepal day.
  assert.equal((await settle(B, '2026-11-20 08:00+05:45')).paid, true);
});

test('an inviter at the weekly cap is not paid, the invitee still is', async () => {
  await enable();
  for (let n = 100; n < 110; n++) {
    await user(uid(n), "now() - interval '3 days'");
    await query("insert into referrals(inviter_user_id, invitee_user_id, source, status, qualified_at) values ($1, $2, 'code', 'rewarded', now() - interval '1 day')", [A, uid(n)]);
  }
  await user(B, "now() - interval '30 hours'");
  await query("insert into referrals(inviter_user_id, invitee_user_id, source) values ($1, $2, 'code')", [A, B]);
  await games(B, 2);
  const paid = await settle(B);
  assert.equal(paid.paid, true);
  assert.equal(paid.inviterPaid, false);
  assert.deepEqual((await credits()).map(c => [c.user_id, c.delta]), [[B, 100]]);
  assert.equal((await one('select status from referrals where invitee_user_id = $1', [B])).status, 'inviter_capped');
});

test('the lifetime cap applies the same way', async () => {
  await enable();
  for (let n = 100; n < 125; n++) {
    await user(uid(n), "now() - interval '60 days'");
    await query("insert into referrals(inviter_user_id, invitee_user_id, source, status, qualified_at) values ($1, $2, 'code', 'rewarded', now() - interval '30 days')", [A, uid(n)]);
  }
  await user(B, "now() - interval '30 hours'");
  await query("insert into referrals(inviter_user_id, invitee_user_id, source) values ($1, $2, 'code')", [A, B]);
  await games(B, 2);
  const paid = await settle(B);
  assert.equal(paid.inviterPaid, false);
  assert.deepEqual((await credits()).map(c => [c.user_id, c.delta]), [[B, 100]]);
});

test('deleting the invitee removes the referral', async () => {
  await enable();
  await user(B);
  await attach(B, A);
  await query('delete from auth.users where id = $1', [B]);
  assert.deepEqual(await rows(), []);
});

test('list shows invited friends with their state', async () => {
  await enable();
  const D = uid(4);
  await user(B, "'2026-11-20 09:00+05:45'"); // today, 1 game
  await user(C, "'2026-11-20 08:00+05:45'"); // today, 3 games: enough, but no return day yet
  await user(D, "'2026-11-18 09:00+05:45'"); // rewarded
  await query("insert into referrals(inviter_user_id, invitee_user_id, source, created_at) values ($1, $2, 'code', '2026-11-20 09:01+05:45'), ($1, $3, 'room', '2026-11-20 08:01+05:45')", [A, B, C]);
  await query("insert into referrals(inviter_user_id, invitee_user_id, source, status, qualified_at, created_at) values ($1, $2, 'code', 'rewarded', '2026-11-19 10:00+05:45', '2026-11-18 09:01+05:45')", [A, D]);
  await games(B, 1);
  await games(C, 3);
  await games(D, 2);
  await query("insert into profiles values ($1, 'Asha', 'cap')", [C]);

  const mine = await list(A);
  assert.deepEqual(mine.config, { enabled: true, inviterCoins: 200, inviteeCoins: 100, gamesRequired: 2 });
  assert.deepEqual(mine.invited.map(f => [f.name, f.gamesPlayed, f.state]), [
    [null, 1, 'playing'],
    ['Asha', 2, 'nextDay'],
    [null, 2, 'rewarded'],
  ]);
  assert.equal(mine.invitedBy, null);

  const theirs = await list(D);
  assert.deepEqual(theirs.invited, []);
  assert.equal(theirs.invitedBy.id !== undefined, true);
  assert.equal(theirs.invitedBy.state, 'rewarded');
});

// 0092: the limited-time promo (1,000 / 2,000 for 14 days), with its guards.
const NOW = '2026-12-10T12:00:00Z';
const promo = (over = {}) => enable({ promo: {
  enabled: true, startUtc: '2026-12-01T00:00:00Z', endUtc: '2026-12-15T00:00:00Z',
  inviteeCoins: 1000, inviterCoins: 2000, gamesRequired: 3, minPlayDays: 2, inviterDailyCap: 3, budgetCoins: 30000, ...over } });
const device = (id, n) => query('insert into user_devices(user_id, device_hash) values ($1, $2)', [id, String(n).repeat(64).slice(0, 64)]);
const finished = (id, day) => query(
  `insert into games(room_code, host_user_id, status, state, updated_at) values ($1, $2, 'finished', $3::jsonb, $4::timestamptz)`,
  [`R${Math.random().toString(36).slice(2, 7)}`, id, JSON.stringify({ players: [{ id: 'p1', userId: id, color: 'red' }] }), `${day}T10:00:00Z`]);
const pending = async (inviter, invitee) => {
  await user(invitee, "'2026-12-05T00:00:00Z'");
  await query("insert into referrals(inviter_user_id, invitee_user_id, source) values ($1, $2, 'code')", [inviter, invitee]);
};

test('promo: an invitee with a phone on record waits for 3 games on 2 days, then both get the promo amounts', async () => {
  await promo();
  await pending(A, B);
  await device(B, 'b');
  await games(B, 2);
  assert.deepEqual(await settle(B, NOW), { paid: false }, 'the normal 2 games are not enough in the promo');
  await games(B, 3);
  await finished(B, '2026-12-06'); await finished(B, '2026-12-06'); await finished(B, '2026-12-06');
  assert.deepEqual(await settle(B, NOW), { paid: false }, 'three games on ONE day are not enough');
  await finished(B, '2026-12-07');
  const r = await settle(B, NOW);
  assert.equal(r.paid, true);
  assert.deepEqual([r.inviteeCoins, r.inviterCoins, r.promo], [1000, 2000, true]);
  assert.deepEqual((await credits()).map((c) => [c.delta, c.reason]), [[1000, 'referral-invitee-promo'], [2000, 'referral-inviter-promo']]);
});

test('promo: an invitee with no phone on record gets the normal programme', async () => {
  await promo();
  await pending(A, B);
  await games(B, 2);
  const r = await settle(B, NOW);
  assert.deepEqual([r.paid, r.inviteeCoins, r.inviterCoins, r.promo], [true, 100, 200, false]);
});

test('promo: off, outside its window, or over budget is the normal programme', async () => {
  for (const over of [{ enabled: false }, { startUtc: '2026-12-11T00:00:00Z' }, { budgetCoins: 0 }]) {
    await db.exec('truncate referrals, wallets, wallet_txns, player_stats, user_devices, games cascade;');
    await db.exec(`delete from auth.users where id <> '${A}';`);
    await promo(over);
    await pending(A, B);
    await device(B, 'b');
    await games(B, 2);
    const r = await settle(B, NOW);
    assert.deepEqual([r.paid, r.inviteeCoins, r.promo], [true, 100, false], JSON.stringify(over));
  }
});

test('promo: an inviter past the daily cap is not paid, the invitee still is', async () => {
  await promo({ inviterDailyCap: 1 });
  for (const [who, n] of [[B, 'b'], [C, 'c']]) {
    await pending(A, who);
    await device(who, n);
    await games(who, 3);
    await finished(who, '2026-12-06'); await finished(who, '2026-12-07');
  }
  assert.equal((await settle(B, NOW)).inviterPaid, true);
  const second = await settle(C, NOW);
  assert.deepEqual([second.paid, second.inviterPaid, second.inviteeCoins], [true, false, 1000]);
});

test('promo: the invite card quotes the promo and says when it ends, and items carry what was paid', async () => {
  await promo();
  const offer = (await list(A)).config;
  // referral_list reads the clock itself; outside the test window it quotes the normal offer.
  const live = Date.now() >= Date.parse('2026-12-01') && Date.now() < Date.parse('2026-12-15');
  assert.deepEqual([offer.inviteeCoins, offer.inviterCoins], live ? [1000, 2000] : [100, 200]);
  await pending(A, B);
  await games(B, 2);
  await settle(B, NOW);
  const item = (await list(A)).invited[0];
  assert.deepEqual([item.paidInviter, item.paidInvitee], [200, 100]);
});
