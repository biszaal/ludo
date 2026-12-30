import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { economySchema } from './helpers/economySchema.mjs';

// Reward spin (0086): what a player is owed (daily, first game, match spins),
// and the claim that checks, picks, pays and logs in one transaction. Times are
// passed explicitly as p_now so nothing depends on the hour the suite runs at.
let db;
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const one = async (text, args = []) => (await query(text, args))[0];

const A = uid(1);
const B = uid(2);
const C = uid(3);
const D = uid(4);
const BOT = uid(99);
const NOW = '2026-11-22T12:00:00Z';
const TODAY = '2026-11-22';

const user = (id) => query('insert into auth.users(id) values ($1) on conflict do nothing', [id]);
// The spin block as the migration ships it, with test overrides merged on top.
const setSpin = (over = {}, gemsOn = true) =>
  query(
    `insert into app_config(key, value)
     values ('default', jsonb_build_object('spin', spin_default_config() || $1::jsonb, 'gems', $2::jsonb))
     on conflict (key) do update set value = excluded.value`,
    [JSON.stringify(over), JSON.stringify({ enabled: gemsOn, exchangeRate: 10 })],
  );
const enable = (over = {}, gemsOn = true) => setSpin({ enabled: true, ...over }, gemsOn);
const played = (id, n) =>
  query(
    `insert into player_stats(user_id, games_played) values ($1, $2)
     on conflict (user_id) do update set games_played = excluded.games_played`,
    [id, n],
  );
const bonus = (id, lastOn, streak) =>
  query(
    `insert into wallets(user_id, last_bonus_on, streak_day) values ($1, $2::date, $3)
     on conflict (user_id) do update set last_bonus_on = excluded.last_bonus_on, streak_day = excluded.streak_day`,
    [id, lastOn, streak],
  );
let room = 0;
// A finished online game with the player in it (and a bot opponent).
const finishGame = (id, { hasLeft = false, day = TODAY } = {}) =>
  query(
    `insert into games(room_code, host_user_id, status, state, updated_at)
     values ($1, $2, 'finished', $3::jsonb, $4::timestamptz)`,
    [
      `R${++room}`,
      id,
      JSON.stringify({
        status: 'finished',
        players: [
          { id: 'p1', userId: id, color: 'red', isConnected: true, hasLeft },
          { id: 'p2', userId: BOT, color: 'yellow', isConnected: true },
        ],
      }),
      `${day}T10:00:00Z`,
    ],
  );
const status = async (id, now = NOW) => (await one('select spin_status($1, $2::timestamptz) s', [id, now])).s;

before(async () => {
  db = await PGlite.create();
  await db.exec(await economySchema());
  await db.exec('alter table wallets add column if not exists gems int not null default 0;');
  const gems = await migration('0018_gems.sql');
  await db.exec(gems.slice(gems.indexOf('create table if not exists public.gem_txns'), gems.indexOf('-- 3.')));
  await db.exec('create table app_config(key text primary key, value jsonb not null);');
  await db.exec(await migration('0086_reward_spin.sql'));
  await db.exec(await migration('0087_spin_ext_id_per_user.sql'));
  await db.exec(await migration('0089_spin_status_preview.sql'));
  await db.exec(await migration('0093_spin_jackpots.sql'));
  // 0106 gives shop items: the catalog as 0014 and 0018 left it.
  await db.exec(`
    alter table catalog drop constraint catalog_kind_check;
    alter table catalog add constraint catalog_kind_check check (kind in ('theme', 'avatar', 'entitlement', 'dice'));
    alter table catalog add column currency text not null default 'coins';`);
  await db.exec(await migration('0106_spin_item_prizes.sql'));
});
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate spin_log, games, wallets, wallet_txns, gem_txns, player_stats, app_config, catalog, entitlements, auth.users cascade;');
  for (const id of [A, B, C, D]) await user(id);
});

test('the migration seeds the spin block once and never overwrites it', async () => {
  await query(`insert into app_config(key, value) values ('default', '{"gems": {"enabled": true}}')`);
  await db.exec(await migration('0086_reward_spin.sql'));
  await db.exec(await migration('0087_spin_ext_id_per_user.sql'));
  await db.exec(await migration('0089_spin_status_preview.sql'));
  await db.exec(await migration('0093_spin_jackpots.sql'));
  const seeded = (await one(`select value->'spin' s from app_config where key = 'default'`)).s;
  assert.equal(seeded.enabled, false);
  assert.equal(seeded.tableVersion, 2, '0086 seeds version 1; 0093 moves it to version 2 with jackpots');
  await query(`update app_config set value = jsonb_set(value, '{spin,enabled}', 'true') where key = 'default'`);
  await db.exec(await migration('0086_reward_spin.sql'));
  await db.exec(await migration('0087_spin_ext_id_per_user.sql'));
  await db.exec(await migration('0089_spin_status_preview.sql'));
  await db.exec(await migration('0093_spin_jackpots.sql'));
  assert.equal((await one(`select value->'spin'->'enabled' e from app_config where key = 'default'`)).e, true);
});

test('status is disabled by default and for users off the allowlist', async () => {
  assert.deepEqual(await status(A), { enabled: false });
  await setSpin();
  assert.deepEqual(await status(A), { enabled: false });
  await setSpin({ allowlistUserIds: [A] });
  assert.equal((await status(A)).enabled, true);
  assert.deepEqual(await status(B), { enabled: false });
});

test('a new player owes daily, first is locked, no match spins', async () => {
  await enable();
  const s = await status(A);
  assert.deepEqual(s.owed, { first: 'locked', daily: true, match: 0 });
  assert.equal(s.matchMax, 3);
  assert.equal(s.tableVersion, 1);
  assert.equal(s.tier, 'bronze');
  assert.equal(s.next.source, 'daily');
  assert.equal(s.next.wheel, 'bronze');
  assert.deepEqual(s.next.segments[0], { coins: 25, w: 280 });
  assert.equal(s.next.segments.length, 9);
});

test('first-game spin is owed after one played game and comes first', async () => {
  await enable();
  await played(A, 1);
  const s = await status(A);
  assert.equal(s.owed.first, 'owed');
  assert.equal(s.next.source, 'first');
  assert.equal(s.next.wheel, 'firstGame');
  assert.deepEqual(s.next.segments.map((g) => g.w), [400, 300, 200, 80, 20]);
});

test('tier follows the streak as it stands today', async () => {
  await enable();
  await bonus(A, TODAY, 3);
  await bonus(B, '2026-11-21', 6);
  await bonus(C, '2026-11-19', 7);
  assert.equal((await status(A)).tier, 'silver');
  assert.equal((await status(B)).tier, 'gold');
  assert.equal((await status(C)).tier, 'bronze');
  assert.equal((await status(B)).next.wheel, 'gold');
});

test('match spins count finished games still seated, capped at 3', async () => {
  await enable();
  await finishGame(A);
  await finishGame(A);
  await finishGame(B);
  await finishGame(B, { hasLeft: true });
  for (let i = 0; i < 5; i++) await finishGame(C);
  await finishGame(D, { day: '2026-11-21' });
  assert.equal((await status(A)).owed.match, 2);
  assert.equal((await status(B)).owed.match, 1);
  assert.equal((await status(C)).owed.match, 3);
  assert.equal((await status(D)).owed.match, 0);
});

test('gem segments become coins when gems are off', async () => {
  await enable({}, false);
  const segments = (await status(A)).next.segments;
  assert.ok(segments.every((g) => !('gems' in g)));
  assert.deepEqual(segments[5], { coins: 20, w: 50 });
  await enable({}, true);
  assert.deepEqual((await status(A)).next.segments[5], { gems: 2, w: 50 });
});

test('resetsAt is the next 00:00 UTC', async () => {
  await enable();
  assert.equal((await status(A, '2026-11-22T23:30:00Z')).resetsAt, '2026-11-23T00:00:00Z');
  assert.equal((await status(A, '2026-11-23T00:00:00Z')).resetsAt, '2026-11-24T00:00:00Z');
});

// --- spin_claim -------------------------------------------------------------
const rid = (n) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
const claim = async (id, source, reqId, { now = NOW, roll = null } = {}) =>
  (await one('select spin_claim($1, $2, $3::uuid, $4::timestamptz, $5::int) r', [id, source, reqId, now, roll])).r;
const wallet = async (id) => {
  await query('insert into wallets(user_id) values ($1) on conflict do nothing', [id]);
  return one('select balance, gems from wallets where user_id = $1', [id]);
};
const logRows = (id) => query('select source, wheel, segment, coins, gems, table_version from spin_log where user_id = $1 order by id', [id]);

test('claim pays the rolled segment and logs it', async () => {
  await enable();
  const before = await wallet(A);
  const r = await claim(A, 'daily', rid(1), { roll: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.segment, 0);
  assert.deepEqual(r.prize, { coins: 25 });
  assert.equal(r.balance, before.balance + 25);
  assert.deepEqual(
    await query("select delta, reason, bucket, ext_id from wallet_txns where user_id = $1 and reason like 'spin-%'", [A]),
    [{ delta: 25, reason: 'spin-daily', bucket: 'earned', ext_id: `spin:${A}:${rid(1)}` }],
  );
  assert.deepEqual(await logRows(A), [{ source: 'daily', wheel: 'bronze', segment: 0, coins: 25, gems: 0, table_version: 1 }]);
});

test('a gem segment pays gems', async () => {
  await enable();
  const before = await wallet(A);
  const r = await claim(A, 'daily', rid(1), { roll: 930 });
  assert.equal(r.segment, 5);
  assert.deepEqual(r.prize, { gems: 2 });
  assert.equal(r.gems, before.gems + 2);
  assert.equal(r.balance, before.balance);
  assert.deepEqual(
    await query("select delta, reason, ext_id from gem_txns where user_id = $1", [A]),
    [{ delta: 2, reason: 'spin-daily', ext_id: `spin:${A}:${rid(1)}` }],
  );
});

test('the same request id never pays twice', async () => {
  await enable();
  const before = await wallet(A);
  const first = await claim(A, 'daily', rid(1), { roll: 0 });
  const again = await claim(A, 'daily', rid(1), { roll: 999 });
  assert.equal(again.ok, true);
  assert.equal(again.segment, first.segment);
  assert.deepEqual(again.prize, first.prize);
  assert.equal(again.balance, before.balance + 25);
  assert.equal((await logRows(A)).length, 1);
  assert.equal((await query("select 1 from wallet_txns where user_id = $1 and reason like 'spin-%'", [A])).length, 1);
});

test('daily and first cannot be claimed twice', async () => {
  await enable();
  await played(A, 1);
  assert.equal((await claim(A, 'first', rid(1), { roll: 0 })).ok, true);
  assert.deepEqual(await claim(A, 'first', rid(2), { roll: 0 }), { ok: false, reason: 'not_owed' });
  assert.equal((await claim(A, 'daily', rid(3), { roll: 0 })).ok, true);
  assert.deepEqual(await claim(A, 'daily', rid(4), { roll: 0 }), { ok: false, reason: 'not_owed' });
});

test('match spins stop at the owed count', async () => {
  await enable();
  await finishGame(A);
  await finishGame(A);
  assert.equal((await claim(A, 'match', rid(1), { roll: 0 })).ok, true);
  assert.equal((await claim(A, 'match', rid(2), { roll: 0 })).ok, true);
  assert.deepEqual(await claim(A, 'match', rid(3), { roll: 0 }), { ok: false, reason: 'not_owed' });
  assert.deepEqual((await logRows(A)).map((r) => r.wheel), ['bronze', 'bronze']);
});

test('refuses when disabled, unknown source, or not owed', async () => {
  await setSpin();
  assert.deepEqual(await claim(A, 'daily', rid(1)), { ok: false, reason: 'disabled' });
  await enable();
  assert.deepEqual(await claim(A, 'weekly', rid(2)), { ok: false, reason: 'bad_source' });
  assert.deepEqual(await claim(A, 'first', rid(3)), { ok: false, reason: 'not_owed' });
  assert.deepEqual(await claim(A, 'match', rid(4)), { ok: false, reason: 'not_owed' });
  assert.deepEqual(await logRows(A), []);
});

test('the daily coin cap swaps in the largest prize that fits', async () => {
  await enable();
  await query(
    `insert into spin_log(user_id, day, source, wheel, table_version, segment, coins, request_id)
     values ($1, $2, 'match', 'bronze', 1, 0, 1450, $3)`,
    [A, TODAY, rid(900)],
  );
  const r = await claim(A, 'daily', rid(1), { roll: 740 });
  assert.equal(r.segment, 1);
  assert.deepEqual(r.prize, { coins: 50 });
});

test('status after a claim reflects it', async () => {
  await enable();
  const r = await claim(A, 'daily', rid(1), { roll: 0 });
  assert.equal(r.status.owed.daily, false);
  assert.equal(r.status.next, null);
});

test('a retry of a paid spin still answers after the switch is turned off', async () => {
  await enable();
  const first = await claim(A, 'daily', rid(1), { roll: 0 });
  await setSpin();
  const again = await claim(A, 'daily', rid(1));
  assert.equal(again.ok, true);
  assert.equal(again.segment, first.segment);
  assert.equal(again.status.enabled, false);
});

// Review fixes (Task 2 review, 22 Nov).
test('a claim refuses when the status reads as off mid-call', async () => {
  await enable();
  const real = (await one(`select pg_get_functiondef('spin_status(uuid,timestamptz)'::regprocedure) d`)).d;
  // The kill switch flipping between spin_enabled() and spin_status(): status says off.
  await db.exec(`create or replace function spin_status(p_user uuid, p_now timestamptz default now())
    returns jsonb language sql as $$ select '{"enabled": false}'::jsonb $$;`);
  try {
    assert.deepEqual(await claim(A, 'match', rid(1), { roll: 0 }), { ok: false, reason: 'disabled' });
    assert.deepEqual(await logRows(A), []);
  } finally {
    await db.exec(real);
  }
});

test('a claim says which wheel it drew from, and so does its replay', async () => {
  await enable();
  await bonus(A, '2026-11-21', 6); // 7 today: gold
  const r = await claim(A, 'daily', rid(1), { roll: 0 });
  assert.equal(r.wheel, 'gold');
  assert.equal(r.segments.length, 7);
  assert.deepEqual(r.segments[r.segment], { coins: 100, w: 300 });
  const again = await claim(A, 'daily', rid(1));
  assert.equal(again.wheel, 'gold');
  assert.deepEqual(again.segments, r.segments);
});

// Final review fix: the payout key is per player, so one player's request id
// can never make another player's spin look paid while crediting nothing.
test('two players can never collide on a request id', async () => {
  await enable();
  const b = await wallet(B);
  await claim(A, 'daily', rid(1), { roll: 0 });
  const r = await claim(B, 'daily', rid(1), { roll: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.balance, b.balance + 25);
  assert.equal((await query("select 1 from wallet_txns where reason = 'spin-daily'")).length, 2);
});

// The spin allowlist (test accounts' ids) lives in app_config. No app has ever
// read that table directly (they use the config op), so signed-in clients lose
// SELECT on it; server functions read it as its owner.
test('signed-in apps cannot read app_config directly', async () => {
  await db.exec('grant select on app_config to anon, authenticated;');
  await db.exec(await migration('0088_app_config_server_only.sql'));
  const r = await one(
    `select has_table_privilege('authenticated', 'app_config', 'select') a,
            has_table_privilege('anon', 'app_config', 'select') b`);
  assert.deepEqual(r, { a: false, b: false });
});

// 0089: with nothing owed, status previews the daily wheel the next spin uses,
// so the sheet can show a wheel instead of only a countdown.
test('status previews the daily wheel only when nothing is owed', async () => {
  await enable();
  await played(A, 1);
  await bonus(A, '2026-11-21', 2); // 3 today: silver
  const owed = await status(A);
  assert.notEqual(owed.next, null);
  assert.equal(owed.preview, null);

  await claim(A, 'first', rid(1), { roll: 0 });
  await claim(A, 'daily', rid(2), { roll: 0 });
  const idle = await status(A);
  assert.equal(idle.next, null);
  assert.equal(idle.tier, 'silver');
  assert.equal(idle.preview.wheel, 'silver');
  assert.deepEqual(idle.preview.segments, (await one(`select spin_table('silver') t`)).t);
});

// 0093: rare jackpots, exempt from the daily cap, inside a budget.
const JACKPOT_BRONZE = [{ coins: 50, w: 10 }, { coins: 500, w: 5 }, { coins: 10000, w: 1, jackpot: true }];

test('the migration moves a version-1 table to version 2 with jackpots, once, keeping the switch', async () => {
  await query(`insert into app_config(key, value) values ('default', jsonb_build_object('spin', spin_default_config() || '{"enabled": true}'))`);
  await db.exec(await migration('0093_spin_jackpots.sql'));
  const spin = (await one(`select value->'spin' s from app_config where key = 'default'`)).s;
  assert.equal(spin.enabled, true);
  assert.equal(spin.tableVersion, 2);
  assert.equal(spin.jackpotsEnabled, false, 'ships off');
  assert.deepEqual(spin.jackpotBudget, { coins: 50000, gems: 500 });
  // Off, the wheels players see have no jackpot segments.
  for (const wheel of ['bronze', 'silver', 'gold']) {
    const segs = (await one(`select spin_table($1) t`, [wheel])).t;
    assert.equal(segs.some((x) => x.jackpot), false, wheel);
  }
  assert.deepEqual(spin.tables.silver.filter((x) => x.jackpot), [{ coins: 10000, w: 5, jackpot: true }, { gems: 100, w: 5, jackpot: true }]);
  // Every normal prize keeps its odds: weights x10, totals 10,000 before the jackpots.
  assert.equal(spin.tables.gold.filter((x) => !x.jackpot).reduce((t, x) => t + x.w, 0), 10000);
  assert.deepEqual(spin.tables.firstGame, spin_default_firstGame());
  const before = JSON.stringify(spin);
  await db.exec(await migration('0093_spin_jackpots.sql'));
  assert.equal(JSON.stringify((await one(`select value->'spin' s from app_config where key = 'default'`)).s), before);
});
function spin_default_firstGame() {
  return [{ coins: 100, w: 400 }, { coins: 150, w: 300 }, { coins: 200, w: 200 }, { gems: 5, w: 80 }, { coins: 500, w: 20 }];
}

test('a jackpot pays in full past the daily coin cap', async () => {
  await enable({ tables: { ...(await one('select spin_default_config()->\'tables\' t')).t, bronze: JACKPOT_BRONZE }, jackpotBudget: { coins: 50000, gems: 500 }, dailyCoinCap: 100, jackpotsEnabled: true });
  const r = await claim(A, 'daily', rid(1), { roll: 15 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.prize, { coins: 10000 });
  assert.equal(r.segment, 2);
});

test('once the jackpot budget is spent, a drawn jackpot pays the largest normal prize', async () => {
  await enable({ tables: { ...(await one('select spin_default_config()->\'tables\' t')).t, bronze: JACKPOT_BRONZE }, jackpotBudget: { coins: 5000, gems: 0 }, jackpotsEnabled: true });
  const r = await claim(A, 'daily', rid(1), { roll: 15 });
  assert.deepEqual([r.prize, r.segment], [{ coins: 500 }, 1]);
});

test('the daily cap never swaps a jackpot in', async () => {
  await enable({ tables: { ...(await one('select spin_default_config()->\'tables\' t')).t, bronze: [{ coins: 400, w: 10 }, { coins: 10000, w: 1, jackpot: true }] }, jackpotBudget: { coins: 50000, gems: 500 }, dailyCoinCap: 100, jackpotsEnabled: true });
  const r = await claim(A, 'daily', rid(1), { roll: 0 });
  assert.deepEqual(r.prize, { coins: 400 }, 'nothing normal fits under the cap: the smallest normal prize, never the jackpot');
});

test('with jackpots off, a jackpot segment is never on the wheel or drawn', async () => {
  await enable({ tables: { ...(await one('select spin_default_config()->\'tables\' t')).t, bronze: JACKPOT_BRONZE }, jackpotBudget: { coins: 50000, gems: 500 } });
  const segs = (await one(`select spin_table('bronze') t`)).t;
  assert.deepEqual(segs, [{ coins: 50, w: 10 }, { coins: 500, w: 5 }]);
  for (let roll = 0; roll < 16; roll++) {
    const r = await claim(A, 'daily', rid(100 + roll), { roll });
    if (r.ok) assert.notEqual(r.prize.coins, 10000);
    await db.exec('truncate spin_log, wallet_txns, gem_txns;');
  }
});

// 0106: a mystery box, an avatar, a dice design. For apps that can draw them.
const itemStatus = async (id, now = NOW) => (await one('select spin_status_items($1, $2::timestamptz) s', [id, now])).s;
const itemClaim = async (id, source, reqId, { now = NOW, roll = null } = {}) =>
  (await one('select spin_claim_items($1, $2, $3::uuid, $4::timestamptz, $5::int) r', [id, source, reqId, now, roll])).r;
const BOX = [{ coins: 40, w: 10 }, { gems: 3, w: 10 }, { coins: 400, w: 10 }];
const WHEEL = [{ coins: 25, w: 10 }, { item: 'box', w: 10 }, { item: 'avatar', w: 10 }, { item: 'dice', w: 10 }, { coins: 1000, w: 10 }];
const items = (over = {}, gemsOn = true) =>
  enable({ itemsEnabled: true, itemMaxPrice: 2500, boxes: { bronze: BOX }, itemTables: { bronze: WHEEL }, ...over }, gemsOn);
const stock = () =>
  query(`insert into catalog(sku, kind, price, currency, active) values
    ('avatar.free', 'avatar', 0, 'coins', true), ('avatar.cheap', 'avatar', 300, 'coins', true),
    ('avatar.dear', 'avatar', 9000, 'coins', true), ('avatar.gems', 'avatar', 50, 'gems', true),
    ('avatar.retired', 'avatar', 300, 'coins', false),
    ('dice.one', 'dice', 400, 'coins', true), ('dice.two', 'dice', 2500, 'coins', true),
    ('theme.cheap', 'theme', 300, 'coins', true)`);
const owned = async (id) => (await query('select sku, source from entitlements where user_id = $1 order by sku', [id]));

test('0106 seeds the new wheels switched off, once, and leaves today\'s wheels alone', async () => {
  await query(`insert into app_config(key, value) values ('default', jsonb_build_object('spin', spin_default_config() || '{"enabled": true}', 'gems', '{"enabled": true, "exchangeRate": 10}'::jsonb))`);
  await db.exec(await migration('0093_spin_jackpots.sql'));
  const before = await status(A);
  await db.exec(await migration('0106_spin_item_prizes.sql'));
  const spin = (await one(`select value->'spin' s from app_config where key = 'default'`)).s;
  assert.equal(spin.enabled, true);
  assert.equal(spin.itemsEnabled, false, 'ships off');
  assert.deepEqual(await status(A), before);
  assert.deepEqual(await itemStatus(A), before, 'off, a new app sees today\'s wheel too');
  for (const [wheel, coins] of [['bronze', 65], ['silver', 102.5], ['gold', 163.5]]) {
    const table = spin.itemTables[wheel];
    assert.ok(table.length <= 12, 'twelve wedges is the most the app draws');
    const normal = table.filter((x) => !x.jackpot);
    assert.equal(normal.reduce((t, x) => t + x.w, 0), 10000, wheel);
    for (const item of ['box', 'avatar', 'dice']) assert.equal(table.filter((x) => x.item === item).length, 1);
    const avg = (segs) => segs.reduce((t, x) => t + (x.coins ?? 0) * x.w, 0) / segs.reduce((t, x) => t + x.w, 0);
    const paid = avg(normal) + (normal.find((x) => x.item === 'box').w / 10000) * avg(spin.boxes[wheel]);
    assert.ok(Math.abs(paid / coins - 1) < 0.03, `${wheel} pays ${paid}, was ${coins}`);
  }
  await query(`update app_config set value = jsonb_set(value, '{spin,itemsEnabled}', 'true')`);
  await db.exec(await migration('0106_spin_item_prizes.sql'));
  assert.equal((await one(`select value->'spin'->'itemsEnabled' e from app_config`)).e, true);
  assert.deepEqual((await itemStatus(A)).next.segments, spin.itemTables.bronze.filter((x) => !x.jackpot));
});

test('an app that cannot draw the new prizes never sees or wins one', async () => {
  await items();
  await stock();
  assert.ok((await itemStatus(A)).next.segments.some((x) => x.item));
  assert.ok(!(await status(A)).next.segments.some((x) => x.item));
  // Both kinds of call inside one transaction: the flag does not leak.
  const both = await one('select spin_status_items($1, $2::timestamptz) n, spin_status($1, $2::timestamptz) o', [A, NOW]);
  assert.ok(both.n.next.segments.some((x) => x.item) && !both.o.next.segments.some((x) => x.item));
  for (let roll = 0; roll < 1000; roll += 37) {
    const r = await claim(A, 'daily', rid(100 + roll), { roll });
    assert.ok(!r.segments.some((x) => x.item) && !r.prize.item && !r.prize.box);
    await db.exec('truncate spin_log, wallet_txns, gem_txns;');
  }
  assert.deepEqual(await owned(A), []);
});

test('a box pays what is inside, once, and says it was a box', async () => {
  await items();
  const before = await wallet(A);
  const r = await itemClaim(A, 'daily', rid(1), { roll: 11 }); // wedge 1, then 11 % 30: the gems
  assert.deepEqual([r.segment, r.prize], [1, { gems: 3, box: true }]);
  assert.deepEqual([r.gems, r.balance], [before.gems + 3, before.balance]);
  assert.deepEqual(r.segments, WHEEL);
  const again = await itemClaim(A, 'daily', rid(1), { roll: 45 });
  assert.deepEqual([again.segment, again.prize, again.gems], [1, { gems: 3, box: true }, before.gems + 3]);
  assert.equal(r.status.next, null);
  const c = await itemClaim(B, 'daily', rid(1), { roll: 10 }); // 10 % 30 is the gems too
  assert.equal(c.prize.box, true);
});

test('a box stays inside the daily coin cap', async () => {
  const spent = (id, coins, n) => query(
    `insert into spin_log(user_id, day, source, wheel, table_version, segment, coins, request_id)
     values ($1, $2, 'match', 'bronze', 1, 0, $3, $4)`, [id, TODAY, coins, rid(n)]);
  const seen = async (id) => {
    const got = new Set();
    for (let roll = 10; roll < 20; roll++) {
      const r = await itemClaim(id, 'daily', rid(200 + roll), { roll });
      got.add(JSON.stringify(r.prize));
      await query(`delete from spin_log where user_id = $1 and source = 'daily'`, [id]);
    }
    return [...got].sort();
  };
  // One entry each, so any roll shows what is left to draw from.
  await items({ dailyCoinCap: 500, boxes: { bronze: [{ coins: 400, w: 1 }, { coins: 40, w: 1 }] } });
  await spent(A, 200, 900);
  assert.deepEqual(await seen(A), ['{"box":true,"coins":40}'], 'the 400 no longer fits');
  await spent(B, 500, 901);
  assert.deepEqual(await seen(B), ['{"box":true,"coins":40}'], 'nothing fits: the smallest');
  await items({ dailyCoinCap: 500, boxes: { bronze: [{ coins: 40, w: 1 }, { gems: 3, w: 1 }] } });
  assert.deepEqual(await seen(B), ['{"box":true,"gems":3}'], 'gems are not coins');
});

test('a box is never empty and never pays gems while gems are off', async () => {
  for (const boxes of [undefined, {}, { bronze: [] }, { bronze: 'x' }, { bronze: [{ coins: 9, w: 0 }] }]) {
    await items({ boxes });
    assert.deepEqual((await one(`select spin_box('bronze') b`)).b, [{ coins: 50, w: 1 }], JSON.stringify(boxes));
  }
  await items({}, false);
  assert.deepEqual((await one(`select spin_box('bronze') b`)).b, [{ coins: 40, w: 10 }, { coins: 30, w: 10 }, { coins: 400, w: 10 }]);
});

test('an avatar or dice win is a cheap coin item the player did not have, theirs to keep', async () => {
  await items();
  await stock();
  const before = await wallet(A);
  const r = await itemClaim(A, 'daily', rid(1), { roll: 25 });
  assert.deepEqual([r.segment, r.prize], [2, { item: 'avatar.cheap' }]);
  assert.deepEqual([r.balance, r.gems], [before.balance, before.gems]);
  assert.deepEqual(await owned(A), [{ sku: 'avatar.cheap', source: 'grant' }]);
  assert.deepEqual((await itemClaim(A, 'daily', rid(1))).prize, { item: 'avatar.cheap' }, 'a retry names the same one');
  assert.equal((await owned(A)).length, 1);

  await query(`insert into entitlements(user_id, sku) values ($1, 'dice.one')`, [B]);
  const d = await itemClaim(B, 'daily', rid(1), { roll: 35 });
  assert.deepEqual([d.segment, d.prize], [3, { item: 'dice.two' }], 'never one already owned');
});

test('somebody who has them all gets the mystery box', async () => {
  await items();
  await stock();
  await query(`insert into entitlements(user_id, sku) select $1, sku from catalog where kind = 'dice'`, [A]);
  const r = await itemClaim(A, 'daily', rid(1), { roll: 35 }); // the dice wedge; 35 % 30: the 40 coins
  assert.deepEqual([r.segment, r.prize], [1, { coins: 40, box: true }]);
  await items({ itemTables: { bronze: WHEEL.filter((x) => x.item !== 'box') } });
  await query(`insert into entitlements(user_id, sku) select $1, sku from catalog where kind = 'dice'`, [B]);
  const none = await itemClaim(B, 'daily', rid(1), { roll: 25 });
  assert.deepEqual([none.segment, none.prize], [3, { coins: 1000 }], 'no box on the wheel: its largest coins');
});

test('the first-game wheel has no new prizes, and only the server may call any of this', async () => {
  await items();
  await played(A, 1);
  assert.deepEqual((await itemStatus(A)).next.segments, spin_default_firstGame());
  const open = await query(
    `select p.proname from pg_proc p where p.proname like 'spin\\_%'
       and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
  assert.deepEqual(open, []);
});

test('real draws over the shipped wheels always pay exactly one thing', async () => {
  await enable();
  await db.exec(await migration('0106_spin_item_prizes.sql'));
  await query(`update app_config set value = jsonb_set(value, '{spin,itemsEnabled}', 'true')`);
  await stock();
  const kinds = {};
  for (let i = 0; i < 400; i++) {
    await bonus(A, '2026-11-21', [0, 2, 6][i % 3]);
    const r = await itemClaim(A, 'daily', rid(1000 + i));
    const seg = r.segments[r.segment];
    if (r.prize.box) assert.equal(seg.item, 'box');
    else if (r.prize.item) assert.ok(r.prize.item.startsWith(`${seg.item}.`));
    else assert.deepEqual(r.prize, 'gems' in seg ? { gems: seg.gems } : { coins: seg.coins });
    const kind = r.prize.box ? 'box' : r.prize.item ? seg.item : 'plain';
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    const row = await one('select coins, gems, item from spin_log where user_id = $1', [A]);
    assert.equal([row.coins > 0, row.gems > 0, row.item != null].filter(Boolean).length, 1);
    await db.exec('truncate spin_log, wallet_txns, gem_txns, entitlements;');
  }
  assert.ok(kinds.plain > kinds.box && kinds.box > 10, JSON.stringify(kinds));
});
