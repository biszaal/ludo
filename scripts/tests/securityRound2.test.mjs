// 0100: what a signed-in player can do with their own token and a hand-written
// request. Runs on the full schema, because the holes were in how policies,
// grants and defaults combine. To see the holes this closes, run it against the
// state before:  SCHEMA_THROUGH=0099 node --test scripts/tests/securityRound2.test.mjs
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { asClient, fullSchema } from './helpers/fullSchema.mjs';

let db;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ATTACKER, VICTIM, ALT, HOST] = [1, 2, 3, 4].map(uid);
const GAME = '10000000-0000-4000-8000-000000000001';
const rows = async (text, args) => (await db.query(text, args)).rows;
const one = async (text, args) => (await rows(text, args))[0];
const as = (user, text, args) => asClient(db, user, text, args);
/** The request is refused, or it goes through and changes no row. */
const denied = (p) => assert.rejects(p, /permission denied|row-level security/);

before(async () => { db = await fullSchema({ through: process.env.SCHEMA_THROUGH }); });
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate auth.users, games cascade');
  for (const [i, id] of [ATTACKER, VICTIM, ALT, HOST].entries()) {
    await db.query('insert into auth.users(id) values ($1)', [id]);
    await db.query("insert into profiles(user_id, display_name, avatar_id) values ($1, $2, 'cap')", [id, `Player${i}`]);
  }
  await db.query("insert into user_presence(user_id, last_seen_at, status) values ($1, now(), 'online')", [VICTIM]);
});

// --- Friendships -------------------------------------------------------------

test('nobody can write themselves into a friendship', async () => {
  await denied(as(ATTACKER, `insert into friendships(requester_user_id, addressee_user_id, status)
    values ('${ATTACKER}', '${VICTIM}', 'accepted')`));
  await denied(as(ATTACKER, `insert into friendships(requester_user_id, addressee_user_id)
    values ('${ATTACKER}', '${VICTIM}')`));
  assert.equal((await as(ATTACKER, `select * from user_presence where user_id = '${VICTIM}'`)).rows.length, 0);
});

test('an addressee cannot repoint a request at somebody else', async () => {
  await db.query('insert into friendships(requester_user_id, addressee_user_id) values ($1, $2)', [ALT, ATTACKER]);
  await denied(as(ATTACKER, `update friendships set requester_user_id = '${VICTIM}', status = 'accepted'
    where addressee_user_id = '${ATTACKER}'`));
  assert.equal((await as(ATTACKER, `select * from user_presence where user_id = '${VICTIM}'`)).rows.length, 0);
});

test('the friends screen still works: list, accept, remove', async () => {
  await db.query('insert into friendships(requester_user_id, addressee_user_id) values ($1, $2)', [ALT, VICTIM]);
  const listed = (await as(VICTIM, 'select id, requester_user_id, addressee_user_id, status, created_at from friendships')).rows;
  assert.equal(listed.length, 1);
  // The requester cannot accept for the other side.
  await as(ALT, `update friendships set status = 'accepted' where id = '${listed[0].id}'`);
  assert.equal((await one('select status from friendships')).status, 'pending');
  await as(VICTIM, `update friendships set status = 'accepted' where id = '${listed[0].id}'`);
  assert.equal((await one('select status from friendships')).status, 'accepted');
  assert.equal((await as(ALT, `select * from user_presence where user_id = '${VICTIM}'`)).rows.length, 1);
  await as(ALT, `delete from friendships where id = '${listed[0].id}'`);
  assert.equal((await rows('select 1 from friendships')).length, 0);
});

test('blocking works and still ends the friendship; block lists stay private', async () => {
  await db.query("insert into friendships(requester_user_id, addressee_user_id, status) values ($1, $2, 'accepted')", [ATTACKER, VICTIM]);
  await as(VICTIM, `insert into blocks(blocker_user_id, blocked_user_id) values ('${VICTIM}', '${ATTACKER}')`);
  assert.equal((await rows('select 1 from friendships')).length, 0);
  await denied(as(ATTACKER, `select is_blocked('${VICTIM}', '${ATTACKER}')`));
  await denied(as(ALT, `select is_blocked('${VICTIM}', '${ATTACKER}')`));
  // The game function still can.
  await db.exec('set role service_role');
  assert.equal((await one(`select is_blocked('${ATTACKER}', '${VICTIM}') b`)).b, true);
  await db.exec('reset role');
});

test('room invites go through the op: a friend cannot insert them directly', async () => {
  await db.query("insert into friendships(requester_user_id, addressee_user_id, status) values ($1, $2, 'accepted')", [ATTACKER, VICTIM]);
  await denied(as(ATTACKER, `insert into room_invites(from_user_id, to_user_id, room_code) values ('${ATTACKER}', '${VICTIM}', 'spam me')`));
  await db.query("insert into room_invites(from_user_id, to_user_id, room_code) values ($1, $2, 'ABCD')", [ATTACKER, VICTIM]);
  assert.equal((await as(VICTIM, `select id from room_invites where to_user_id = '${VICTIM}'`)).rows.length, 1);
  await as(VICTIM, 'delete from room_invites');
  assert.equal((await rows('select 1 from room_invites')).length, 0);
});

// --- Profile -----------------------------------------------------------------

const nameOf = async (id) => one('select display_name, name_changed_at from profiles where user_id = $1', [id]);
const rename = (id, name) => as(id, `update profiles set display_name = '${name}' where user_id = '${id}'`);

test('the one name change stays spent', async () => {
  await rename(ATTACKER, 'Second');
  const spent = await nameOf(ATTACKER);
  assert.equal(spent.display_name, 'Second');
  assert.ok(spent.name_changed_at);

  await as(ATTACKER, `update profiles set name_changed_at = null where user_id = '${ATTACKER}'`);
  await rename(ATTACKER, 'Third');
  const after = await nameOf(ATTACKER);
  assert.equal(after.display_name, 'Second');
  assert.equal(after.name_changed_at?.getTime(), spent.name_changed_at.getTime());
});

test('renaming to a guest-shaped name does not earn another pick', async () => {
  await rename(ATTACKER, 'guest123456');
  await rename(ATTACKER, 'Third');
  assert.equal((await nameOf(ATTACKER)).display_name, 'guest123456');
});

test("a guest's first real name is still free, and the profile upsert still lands", async () => {
  await db.query("update profiles set display_name = 'guest000001' where user_id = $1", [ALT]);
  await rename(ALT, 'Asha');
  assert.deepEqual(await nameOf(ALT), { display_name: 'Asha', name_changed_at: null });
  await rename(ALT, 'Asha2');
  assert.ok((await nameOf(ALT)).name_changed_at);
  await as(ALT, `insert into profiles(user_id, display_name, avatar_id) values ('${ALT}', 'Asha2', 'crown')
    on conflict (user_id) do update set display_name = excluded.display_name, avatar_id = excluded.avatar_id`);
  assert.equal((await nameOf(ALT)).display_name, 'Asha2');
});

// --- Presence at the table -----------------------------------------------------

test('a seat can clear its missed turns and do nothing else to them', async () => {
  await db.query("insert into games(id, room_code, host_user_id, status) values ($1, 'ABCD', $2, 'waiting')", [GAME, HOST]);
  await db.query("insert into players(game_id, user_id, color, seat, missed_turns) values ($1, $2, 'red', 0, 1)", [GAME, ATTACKER]);
  const missed = async () => (await one('select missed_turns from players')).missed_turns;
  for (const n of [-1000000, 2147483647]) {
    await as(ATTACKER, `update players set missed_turns = ${n} where user_id = '${ATTACKER}'`);
    assert.equal(await missed(), 0, `${n} must not stick`);
  }
  await db.exec('set role service_role; update players set missed_turns = 2, is_connected = false; reset role;');
  assert.equal(await missed(), 2, "the server's own count is untouched");
  await as(ATTACKER, `update players set is_connected = true, missed_turns = 0 where user_id = '${ATTACKER}'`);
  assert.equal(await missed(), 0);
  await denied(as(ATTACKER, `update players set seat = 3 where user_id = '${ATTACKER}'`));
});

test("the app's other direct writes still land", async () => {
  const NEW = uid(5);
  await db.query('insert into auth.users(id) values ($1)', [NEW]);
  // First launch (api.upsertMyProfile), then the presence heartbeat, twice.
  const profile = `insert into profiles(user_id, display_name, avatar_id) values ('${NEW}', 'guest000005', 'cap')
    on conflict (user_id) do update set display_name = excluded.display_name, avatar_id = excluded.avatar_id returning display_name`;
  assert.equal((await as(NEW, profile)).rows[0].display_name, 'guest000005');
  for (const status of ['online', 'offline']) {
    await as(NEW, `insert into user_presence(user_id, last_seen_at, status) values ('${NEW}', now(), '${status}')
      on conflict (user_id) do update set last_seen_at = excluded.last_seen_at, status = excluded.status`);
    assert.equal((await one('select status from user_presence where user_id = $1', [NEW])).status, status);
  }
  // Every table the app reads answers a signed-in player.
  for (const table of Object.keys(ALLOWED)) await as(NEW, `select * from ${table} limit 1`);
  // And nobody else's row can be written.
  await denied(as(NEW, `insert into user_presence(user_id, status) values ('${ATTACKER}', 'online')`));
  await as(NEW, `update profiles set avatar_id = 'crown' where user_id = '${VICTIM}'`);
  assert.equal((await one('select avatar_id from profiles where user_id = $1', [VICTIM])).avatar_id, 'cap');
});

// --- Grants --------------------------------------------------------------------

const ALLOWED = {
  ad_rewards: 'SELECT', blocks: 'DELETE,INSERT,SELECT', catalog: 'SELECT', entitlements: 'SELECT', friend_codes: 'SELECT',
  friendships: 'DELETE,SELECT', games: 'SELECT', gem_txns: 'SELECT', gift_notes: 'SELECT', iap_purchases: 'SELECT', moves: 'SELECT',
  player_stats: 'SELECT', players: 'SELECT', profiles: 'INSERT,SELECT,UPDATE', room_invites: 'DELETE,SELECT',
  spin_log: 'SELECT', user_presence: 'INSERT,SELECT,UPDATE', wallet_txns: 'SELECT', wallets: 'SELECT',
};
const VERBS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'];
const grantsFor = async (role) => Object.fromEntries((await rows(`
  select c.relname, string_agg(v, ',' order by v) verbs from pg_class c, unnest($2::text[]) v
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') and has_table_privilege($1, c.oid, v)
   group by 1 order by 1`, [role, VERBS])).map((r) => [r.relname, r.verbs]));

test('table access is exactly the list the app uses', async () => {
  assert.deepEqual(await grantsFor('authenticated'), ALLOWED);
  assert.deepEqual(await grantsFor('anon'), {});
  const columns = await rows(`select table_name || '.' || column_name c from information_schema.column_privileges p
    where grantee in ('anon', 'authenticated') and privilege_type = 'UPDATE' and table_schema = 'public'
      and table_name in ('players', 'friendships') order by 1`);
  assert.deepEqual(columns.map((r) => r.c), ['friendships.status', 'players.is_connected', 'players.missed_turns']);
});

test('every table has row-level security on', async () => {
  assert.deepEqual(await rows(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`), []);
});

test('a client-readable table always has a policy scoping it, and a policy always has its grant', async () => {
  const policied = await rows(`select distinct tablename t from pg_policies where schemaname = 'public' and tablename <> 'app_config' order by 1`);
  assert.deepEqual(policied.map((r) => r.t), Object.keys(ALLOWED).sort());
});

test('privileged functions clients can call are a known, short list', async () => {
  const callable = (role) => rows(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.prosecdef and has_function_privilege($1, p.oid, 'execute') order by 1`, [role]);
  assert.deepEqual((await callable('anon')).map((r) => r.proname), []);
  assert.deepEqual((await callable('authenticated')).map((r) => r.proname),
    ['gift_note_seen', 'is_game_participant', 'my_packs', 'pack_event', 'record_product_event', 'set_product_analytics_consent']);
});

test('a table or function added by a later migration starts closed to clients', async () => {
  await db.exec(`create table later_table(id int); create function later_fn() returns int language sql as 'select 1';`);
  try {
    for (const role of ['anon', 'authenticated']) {
      assert.equal((await one(`select has_table_privilege('${role}', 'later_table', 'select') p`)).p, false);
      assert.equal((await one(`select has_function_privilege('${role}', 'later_fn()', 'execute') p`)).p, false);
    }
    assert.equal((await one(`select has_table_privilege('service_role', 'later_table', 'insert') p`)).p, true);
    assert.equal((await one(`select has_function_privilege('service_role', 'later_fn()', 'execute') p`)).p, true);
  } finally {
    await db.exec('drop table later_table; drop function later_fn();');
  }
});

// --- Rewarded ads ----------------------------------------------------------------

const mint = async (o = {}) => (await one(`insert into ad_rewards(user_id, placement, coins, currency, game_id, daily_cap, expires_at)
  values ($1, $2, $3, $4, $5, $6, now() + $7::interval) returning id`,
  [o.user ?? ATTACKER, o.placement ?? 'coins', o.coins ?? 50, o.currency ?? 'coins', o.game ?? null, o.cap ?? null, o.expires ?? '10 minutes'])).id;
const settle = async (id, txn, user = null) => (await one('select ad_reward_settle($1, $2, $3) r', [id, txn, user])).r;
const wallet = async (id = ATTACKER) => (await one('select balance, gems from wallets where user_id = $1', [id])) ?? { balance: null, gems: null };

test('minting many intents first does not beat the daily cap', async () => {
  await db.query('insert into wallets(user_id, balance) values ($1, 0)', [ATTACKER]);
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await mint({ cap: 2 }));
  const results = [];
  for (const [i, id] of ids.entries()) results.push(await settle(id, `t${i}`));
  assert.deepEqual(results, ['ok', 'ok', ...Array(4).fill('over daily cap')]);
  assert.equal((await wallet()).balance, 100);
  // Yesterday's grants do not count against today, and another placement has its own cap.
  await db.exec(`update ad_rewards set created_at = now() - interval '25 hours'`);
  assert.equal(await settle(await mint({ cap: 2 }), 'next-day'), 'ok');
  assert.equal(await settle(await mint({ cap: 1, placement: 'free-entry' }), 'other'), 'ok');
});

test('one won game pays its double-pot once', async () => {
  await db.query("insert into games(id, room_code, host_user_id, status) values ($1, 'ABCD', $2, 'waiting')", [GAME, HOST]);
  await db.query('insert into wallets(user_id, balance) values ($1, 0)', [ATTACKER]);
  const a = await mint({ placement: 'double-pot', coins: 20000, game: GAME, cap: 3 });
  const b = await mint({ placement: 'double-pot', coins: 20000, game: GAME, cap: 3 });
  assert.equal(await settle(a, 'a'), 'ok');
  assert.equal(await settle(b, 'b'), 'game already doubled');
  assert.equal((await wallet()).balance, 20000);
  // Even a direct status write cannot make a second one.
  const c = await mint({ placement: 'double-pot', coins: 20000, game: GAME });
  await assert.rejects(db.query("update ad_rewards set status = 'granted' where id = $1", [c]), /ad_rewards_one_double_pot_per_game/);
});

test('a reward pays once, to its owner, in its own currency, and in time', async () => {
  await db.query('insert into wallets(user_id, balance, gems) values ($1, 0, 0)', [ATTACKER]);
  const id = await mint({ coins: 2, currency: 'gems', placement: 'gems', cap: 5 });
  assert.equal(await settle(id, 'g', VICTIM), 'user mismatch');
  assert.equal(await settle(id, 'g', ATTACKER), 'ok');
  assert.equal(await settle(id, 'g', ATTACKER), 'already granted');
  assert.deepEqual(await wallet(), { balance: 0, gems: 2 });
  assert.equal(await settle(await mint({ expires: '-1 minute' }), 'late'), 'expired');
  assert.equal(await settle(uid(99), 'x'), 'unknown reward');
  assert.deepEqual(await wallet(), { balance: 0, gems: 2 });
});

test('rows minted before daily_cap existed still pay', async () => {
  await db.query('insert into wallets(user_id, balance) values ($1, 0)', [ATTACKER]);
  assert.equal(await settle(await mint({ cap: null }), 'old'), 'ok');
  assert.equal((await wallet()).balance, 50);
});

test('clients cannot settle a reward themselves', async () => {
  const id = await mint();
  await denied(as(ATTACKER, `select ad_reward_settle('${id}', 'mine', null)`));
});
