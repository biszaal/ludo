// 0099: presence marks on the seat, and the anonymous online_exits table.
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

let db;
const game = '10000000-0000-4000-8000-000000000001';
const me = '00000000-0000-4000-8000-000000000001';
const q = async s => (await db.query(s)).rows;
const seat = async () => (await q(`select board_seen_at, first_away_at, away_count from players where user_id='${me}'`))[0];
// The player's own app updates through PostgREST as role authenticated.
const asApp = async s => { await db.exec(`set role authenticated; ${s}; reset role;`); };
const asServer = async s => { await db.exec(`set role service_role; ${s}; reset role;`); };

before(async () => {
  db = await PGlite.create();
  // As on Supabase, the service role bypasses row-level security.
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create table games(id uuid primary key, status text not null);
    create table players(id uuid primary key default gen_random_uuid(), game_id uuid not null references games(id) on delete cascade,
      user_id uuid not null, is_connected boolean not null default true, missed_turns int not null default 0);
    grant select on games to authenticated, service_role;
    grant select, update on players to service_role;
    grant select on players to authenticated;
    grant update (is_connected, missed_turns) on players to authenticated;`);
  await db.exec(await readFile(new URL('../../supabase/migrations/0099_online_exits.sql', import.meta.url), 'utf8'));
});
after(async () => await db?.close());
beforeEach(async () => {
  await db.exec(`truncate players, games cascade; truncate online_exits;
    insert into games values ('${game}', 'active');
    insert into players(game_id, user_id) values ('${game}', '${me}');`);
});

test('the app going away marks the first time and counts every time', async () => {
  await asApp(`update players set is_connected=false where user_id='${me}'`);
  const first = await seat();
  assert.ok(first.first_away_at);
  assert.equal(first.away_count, 1);
  await asApp(`update players set is_connected=true, missed_turns=0 where user_id='${me}'`);
  await asApp(`update players set is_connected=false where user_id='${me}'`);
  const second = await seat();
  assert.equal(second.away_count, 2);
  assert.equal(second.first_away_at.getTime(), first.first_away_at.getTime());
});

test('the board counts as seen only while the game is active, and only once', async () => {
  await db.exec(`update games set status='waiting'`);
  await asApp(`update players set is_connected=true where user_id='${me}'`);
  assert.equal((await seat()).board_seen_at, null);
  await db.exec(`update games set status='active'`);
  await asApp(`update players set is_connected=true where user_id='${me}'`);
  const seen = (await seat()).board_seen_at;
  assert.ok(seen);
  await asApp(`update players set is_connected=true where user_id='${me}'`);
  assert.equal((await seat()).board_seen_at.getTime(), seen.getTime());
});

test('going away during the search is still marked', async () => {
  await db.exec(`update games set status='waiting'`);
  await asApp(`update players set is_connected=false where user_id='${me}'`);
  assert.ok((await seat()).first_away_at);
});

test("the server's own presence writes mark nothing", async () => {
  await asServer(`update players set is_connected=false, missed_turns=1 where user_id='${me}'`);
  await asServer(`update players set is_connected=true where user_id='${me}'`);
  const s = await seat();
  assert.equal(s.first_away_at, null);
  assert.equal(s.board_seen_at, null);
  assert.equal(s.away_count, 0);
});

test('the app cannot write the marks itself', async () => {
  await assert.rejects(asApp(`update players set board_seen_at=now() where user_id='${me}'`), /permission denied/);
  await db.exec('reset role');
  await assert.rejects(asApp(`update players set away_count=0 where user_id='${me}'`), /permission denied/);
  await db.exec('reset role');
});

test('online_exits takes a well-formed row and refuses a bad kind', async () => {
  await asServer(`insert into online_exits(kind, seats, quick, mode, bots_only, game_ms) values ('auto-leave', 2, true, 'classic', true, 360000)`);
  assert.equal((await q('select count(*)::int n from online_exits'))[0].n, 1);
  await assert.rejects(q(`insert into online_exits(kind, seats, quick, mode, bots_only, game_ms) values ('quit', 2, true, 'classic', true, 1)`), /check constraint/);
});

test('players and the public cannot read or write online_exits', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const action of ['select', 'insert', 'update', 'delete']) {
      assert.equal((await q(`select has_table_privilege('${role}', 'online_exits', '${action}') ok`))[0].ok, false, `${role} ${action}`);
    }
  }
});
