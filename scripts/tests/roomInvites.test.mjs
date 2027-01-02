// 0108: an invite to a friend room goes away by itself. It used to wait for the
// invited player to tap Join or the cross, so one from September still came up.
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { asClient, fullSchema } from './helpers/fullSchema.mjs';

let db;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [HOST, GUEST, FRIEND] = [1, 2, 3].map(uid);
const GAME = '10000000-0000-4000-8000-000000000001';
const rows = async (text, args) => (await db.query(text, args)).rows;
const sweep = async () => (await rows('select clear_old_room_invites() n'))[0].n;
const invited = async () => (await rows('select room_code from room_invites order by created_at')).map((r) => r.room_code);
const invite = (code, minutesAgo = 0) => db.query(
  'insert into room_invites(from_user_id, to_user_id, room_code, created_at) values ($1, $2, $3, now() - make_interval(mins => $4))',
  [HOST, FRIEND, code, minutesAgo]);

before(async () => { db = await fullSchema(); });
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate auth.users, games, room_invites cascade');
  for (const id of [HOST, GUEST, FRIEND]) await db.query('insert into auth.users(id) values ($1)', [id]);
  await db.query("insert into games(id, room_code, status, host_user_id, is_quick) values ($1, 'ABCD', 'waiting', $2, false)", [GAME, HOST]);
  for (const [seat, id] of [HOST, GUEST].entries()) {
    await db.query('insert into players(game_id, user_id, seat, color, is_host) values ($1, $2, $3, $4, $5)',
      [GAME, id, seat, ['red', 'green'][seat], seat === 0]);
  }
});

test('an invite to a room that is still waiting stays', async () => {
  await invite('ABCD', 29);
  assert.equal(await sweep(), 0);
  assert.deepEqual(await invited(), ['ABCD']);
});

test('an invite goes when the room has started, finished or closed', async () => {
  for (const end of ["update games set status = 'active'", "update games set status = 'finished'", 'delete from games']) {
    await invite('ABCD');
    await db.exec(end);
    assert.equal(await sweep(), 1, end);
    assert.deepEqual(await invited(), []);
  }
});

test('an invite to a code that was never a room goes', async () => {
  await invite('ZZZZ');
  assert.equal(await sweep(), 1);
});

test('half an hour is the longest an invite lasts', async () => {
  await invite('ABCD', 31);
  await invite('ABCD', 5);
  assert.equal(await sweep(), 1);
  assert.deepEqual(await invited(), ['ABCD']);
});

test('the host leaving the app for a moment keeps the invites, ten minutes away drops them', async () => {
  const away = (minutes) => db.query('update players set away_since = now() - make_interval(mins => $1) where user_id = $2', [minutes, HOST]);
  await invite('ABCD');
  await db.query('update players set is_connected = false where user_id = $1', [HOST]);
  await away(9);
  assert.equal(await sweep(), 0);
  await away(11);
  assert.equal(await sweep(), 1);
});

test('a guest who is away does not take the invites with them', async () => {
  await invite('ABCD');
  await db.query('update players set is_connected = false where user_id = $1', [GUEST]);
  await db.query("update players set away_since = now() - interval '1 hour' where user_id = $1", [GUEST]);
  assert.equal(await sweep(), 0);
});

test('it runs every minute, and no player can call it', async () => {
  const jobs = await rows("select schedule, command from cron.job where jobname = 'clear-old-room-invites'");
  assert.deepEqual(jobs, [{ schedule: '* * * * *', command: 'select public.clear_old_room_invites()' }]);
  await assert.rejects(asClient(db, FRIEND, 'select clear_old_room_invites()'), /permission denied/);
});
