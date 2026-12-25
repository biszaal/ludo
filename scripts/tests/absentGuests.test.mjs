// 0101: a guest who closes the app in a waiting friend room gives the seat up
// after a short grace. Runs on the full schema: the rule depends on the app's
// own presence writes going through the grants and triggers of 0099 and 0100.
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { asClient, fullSchema } from './helpers/fullSchema.mjs';

let db;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [HOST, GUEST, OTHER] = [1, 2, 3].map(uid);
const GAME = '10000000-0000-4000-8000-000000000001';
const rows = async (text, args) => (await db.query(text, args)).rows;
const as = (user, text) => asClient(db, user, text);
const seated = async () => (await rows('select user_id from players order by seat')).map((r) => r.user_id);
const sweep = async () => (await rows('select free_absent_guest_seats() n'))[0].n;

/** What the app sends when it leaves the screen, and when it comes back. */
const goAway = async (user) => {
  await as(user, `update players set is_connected = false where game_id = '${GAME}' and user_id = '${user}'`);
  await as(user, `insert into user_presence(user_id, last_seen_at, status) values ('${user}', now(), 'offline')
    on conflict (user_id) do update set last_seen_at = excluded.last_seen_at, status = excluded.status`);
};
const comeBack = async (user) => {
  await as(user, `update players set is_connected = true, missed_turns = 0 where game_id = '${GAME}' and user_id = '${user}'`);
  await beat(user);
};
const beat = (user) => as(user, `insert into user_presence(user_id, last_seen_at, status) values ('${user}', now(), 'online')
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at, status = excluded.status`);
/** Let `seconds` pass for every seat and presence row. */
const later = async (seconds) => {
  await db.query(`update players set away_since = away_since - make_interval(secs => $1)`, [seconds]);
  await db.query(`update user_presence set last_seen_at = last_seen_at - make_interval(secs => $1)`, [seconds]);
};

before(async () => { db = await fullSchema(); });
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate auth.users, games cascade');
  for (const [i, id] of [HOST, GUEST, OTHER].entries()) {
    await db.query('insert into auth.users(id) values ($1)', [id]);
    await db.query("insert into profiles(user_id, display_name, avatar_id) values ($1, $2, 'cap')", [id, `Player${i}`]);
  }
  await db.query("insert into games(id, room_code, status, host_user_id, is_quick) values ($1, 'ABCD', 'waiting', $2, false)", [GAME, HOST]);
  for (const [seat, id] of [HOST, GUEST, OTHER].entries()) {
    await db.query('insert into players(game_id, user_id, seat, color, is_host) values ($1, $2, $3, $4, $5)',
      [GAME, id, seat, ['red', 'green', 'yellow'][seat], seat === 0]);
    await beat(id);
  }
});

test('a guest who closed the app loses the seat after the grace, and only that guest', async () => {
  await goAway(GUEST);
  await later(130);
  await beat(HOST); await beat(OTHER);
  assert.equal(await sweep(), 1);
  assert.deepEqual(await seated(), [HOST, OTHER]);
  assert.equal(await sweep(), 0);
});

test('a short trip to another app keeps the seat', async () => {
  await goAway(GUEST);
  await later(100);
  assert.equal(await sweep(), 0);
  assert.deepEqual(await seated(), [HOST, GUEST, OTHER]);
});

test('coming back restarts the clock', async () => {
  await goAway(GUEST);
  await later(100);
  await comeBack(GUEST);
  assert.equal((await rows('select away_since from players where user_id = $1', [GUEST]))[0].away_since, null);
  await later(300);
  assert.equal(await sweep(), 0);
  await goAway(GUEST);
  await later(100);
  assert.equal(await sweep(), 0);
});

test('the second "away" an iPhone sends does not push the clock back', async () => {
  await goAway(GUEST);
  await later(100);
  await goAway(GUEST);
  await later(30);
  assert.equal(await sweep(), 1);
});

test('the host keeps the room', async () => {
  await goAway(HOST);
  await later(600);
  assert.equal(await sweep(), 0);
  assert.deepEqual(await seated(), [HOST, GUEST, OTHER]);
});

test('a seat marked away by a late message is kept while its app is still checking in', async () => {
  // Leaving and returning quickly sends two requests, and they can land in the
  // wrong order. The app is open, so its once-a-minute check-in goes on.
  await goAway(GUEST);
  await later(130);
  await beat(GUEST);
  assert.equal(await sweep(), 0);
  await later(100);
  assert.equal(await sweep(), 1);
});

test('games in progress, finished games and quick match are left alone', async () => {
  await goAway(GUEST);
  await later(600);
  for (const change of ["status = 'active'", "status = 'finished'", "status = 'waiting', is_quick = true"]) {
    await db.exec(`update games set ${change}`);
    assert.equal(await sweep(), 0, change);
  }
  assert.equal((await seated()).length, 3);
});

test('players can neither run the cleanup nor write the clock', async () => {
  await assert.rejects(as(GUEST, 'select free_absent_guest_seats()'), /permission denied/);
  await assert.rejects(as(null, 'select free_absent_guest_seats()'), /permission denied/);
  await assert.rejects(as(GUEST, `update players set away_since = null where user_id = '${GUEST}'`), /permission denied/);
});

test('it runs once a minute', async () => {
  const jobs = await rows("select schedule, command from cron.job where jobname = 'free-absent-guest-seats'");
  assert.deepEqual(jobs, [{ schedule: '* * * * *', command: 'select public.free_absent_guest_seats()' }]);
});
