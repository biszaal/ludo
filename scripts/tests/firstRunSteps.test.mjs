// 0102: the anonymous first_run_steps table, and the funnel query that reads it.
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

let db, funnel;
const q = async s => (await db.query(s)).rows;
const run = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const add = async (n, steps, { launch = 1, embedded = true, version = '1.3.7' } = {}) => {
  let at = 0;
  for (const s of steps) {
    at += 1000;
    await db.exec(`insert into first_run_steps(run_id, launch, step, at_ms, embedded, platform, app_version)
      values ('${run(n)}', ${launch}, '${s}', ${at}, ${embedded}, 'android', '${version}')`);
  }
};

before(async () => {
  db = await PGlite.create();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(await readFile(new URL('../../supabase/migrations/0102_first_run_steps.sql', import.meta.url), 'utf8'));
  funnel = await readFile(new URL('../operations/first-run-funnel.sql', import.meta.url), 'utf8');
});
after(async () => await db?.close());
beforeEach(async () => await db.exec('truncate first_run_steps'));

test('the server can write a step, and a repeat of it is refused by the key', async () => {
  await db.exec('set role service_role');
  await add(1, ['opened']);
  await assert.rejects(add(1, ['opened']), /duplicate key/);
  await db.exec('reset role');
  assert.equal((await q('select count(*)::int n from first_run_steps'))[0].n, 1);
});

test('unknown steps, launches and platforms are refused', async () => {
  await assert.rejects(add(1, ['bought_a_yacht']), /check constraint/);
  await assert.rejects(add(1, ['opened'], { launch: 6 }), /check constraint/);
  await assert.rejects(q(`insert into first_run_steps(run_id, launch, step, at_ms, embedded, platform) values ('${run(1)}', 1, 'opened', 1, true, 'web')`), /check constraint/);
});

test('nothing in the table can name a player', async () => {
  const cols = (await q(`select column_name c from information_schema.columns where table_name='first_run_steps' order by 1`)).map(r => r.c);
  assert.deepEqual(cols, ['app_version', 'at_ms', 'created_at', 'embedded', 'id', 'launch', 'platform', 'run_id', 'step']);
});

test('players and the public cannot read or write it', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const action of ['select', 'insert', 'update', 'delete']) {
      assert.equal((await q(`select has_table_privilege('${role}', 'first_run_steps', '${action}') ok`))[0].ok, false, `${role} ${action}`);
    }
  }
});

test('the funnel says where each new player stopped, and counts intro restarts', async () => {
  await add(1, ['opened']);
  await add(2, ['opened', 'intro_shown']);
  await add(3, ['opened', 'intro_shown', 'intro_card_2', 'intro_choices', 'pick_computer', 'offline_started']);
  await add(4, ['opened', 'not_new']);
  // Restarted mid-intro, then picked an online game.
  await add(5, ['opened', 'intro_shown']);
  await add(5, ['opened', 'intro_shown', 'intro_card_2', 'intro_choices', 'pick_online_2', 'online_joined'], { launch: 2, embedded: false });
  // First seen after an update had already replaced the store code: not a first launch we saw from the start.
  await add(6, ['opened', 'intro_shown'], { embedded: false });
  const results = await db.exec(funnel);
  const [where, restarts] = results.map(r => r.rows);
  assert.deepEqual(
    where.map(r => [r.last_step, Number(r.players)]),
    [['opened', 1], ['intro_shown', 1], ['offline_started', 1], ['online_joined', 1]],
  );
  assert.deepEqual(restarts.map(r => [Number(r.new_players), Number(r.restarted_mid_intro)]), [[4, 1]]);
});
