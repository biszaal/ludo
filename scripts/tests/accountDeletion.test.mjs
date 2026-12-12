import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { economySchema } from './helpers/economySchema.mjs';

// Account deletion (0097): the coin ledger, spin log and quick-match rows go
// with the account; feedback keeps the report but not the sender's address; the
// first-game reward keeps the phone marked but drops the account. Rows left by
// accounts deleted before the migration are cleared when it runs.
let db;
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const one = async (text, args = []) => (await query(text, args))[0];
const count = async (table, where = 'true', args = []) =>
  Number((await one(`select count(*)::int n from ${table} where ${where}`, args)).n);

const A = uid(1);
const B = uid(2);
const GONE = uid(3); // deleted before 0097 ran
const HASH = 'a'.repeat(64);
const HASH_GONE = 'b'.repeat(64);

// Rows for one player in every table 0097 touches.
const seed = async (id, n) => {
  const game = uid(100 + n);
  const player = uid(200 + n);
  await query(
    `insert into wallet_txns(user_id, delta, reason, bucket) values ($1, 100, 'daily-bonus', 'earned')`,
    [id],
  );
  await query(
    `insert into spin_log(user_id, day, source, wheel, table_version, segment, coins, gems, request_id)
     values ($1, current_date, 'daily', 'bronze', 1, 0, 50, 0, gen_random_uuid())`,
    [id],
  );
  await query(
    `insert into quick_entries(player_id, game_id, user_id, amount, purchased_spent, refunded)
     values ($1, $2, $3, 100, 0, false)`,
    [player, game, id],
  );
  await query(
    `insert into quick_match_requests(user_id, request_key, game_id, player_id) values ($1, $2, $3, $4)`,
    [id, `request-key-${n}`, game, player],
  );
  await query(
    `insert into feedback(user_id, message, contact_email) values ($1, 'dice froze', $2)`,
    [id, `player${n}@example.com`],
  );
};

before(async () => {
  db = await PGlite.create();
  await db.exec(await economySchema());
  await db.exec('alter table wallets add column if not exists gems int not null default 0;');
  const gems = await migration('0018_gems.sql');
  await db.exec(gems.slice(gems.indexOf('create table if not exists public.gem_txns'), gems.indexOf('-- 3.')));
  await db.exec('create table app_config(key text primary key, value jsonb not null);');
  await db.exec(await migration('0086_reward_spin.sql'));
  await db.exec(await migration('0060_feedback.sql'));
  // 0094's device table, as it stands before 0097: no link to the account.
  const reward = await migration('0094_first_game_reward.sql');
  const start = reward.indexOf('create table if not exists public.first_game_reward_devices');
  await db.exec(reward.slice(start, reward.indexOf(');', start) + 2));

  // State before 0097: A and B exist; GONE was deleted and left rows behind.
  for (const id of [A, B, GONE]) await query('insert into auth.users(id) values ($1)', [id]);
  await seed(A, 1);
  await seed(B, 2);
  await seed(GONE, 3);
  await query('insert into first_game_reward_devices(device_hash, user_id) values ($1, $2), ($3, $4)', [
    HASH, A, HASH_GONE, GONE,
  ]);
  await query('delete from auth.users where id = $1', [GONE]);
  // 0060's own SET NULL already ran for GONE's feedback, leaving the address.
  assert.equal(await count('feedback', 'user_id is null and contact_email is not null'), 1);

  await db.exec(await migration('0097_account_deletion_cleanup.sql'));
});
after(async () => { await db?.close(); });

test('clears what accounts deleted before the migration left behind', async () => {
  for (const table of ['wallet_txns', 'spin_log', 'quick_entries', 'quick_match_requests']) {
    assert.equal(await count(table, 'user_id = $1', [GONE]), 0, table);
    assert.equal(await count(table, 'user_id = $1', [A]), 1, `${table} keeps live accounts`);
  }
  // The old report stays, without its address.
  const old = await one(`select user_id, contact_email, message from feedback where message = 'dice froze' and user_id is null`);
  assert.deepEqual(old, { user_id: null, contact_email: null, message: 'dice froze' });
  // The deleted account's phone stays marked, with no account.
  assert.deepEqual(await one('select user_id from first_game_reward_devices where device_hash = $1', [HASH_GONE]), {
    user_id: null,
  });
});

test('deleting an account takes its ledger, spins and quick-match rows with it', async () => {
  await query('delete from auth.users where id = $1', [A]);
  for (const table of ['wallet_txns', 'spin_log', 'quick_entries', 'quick_match_requests']) {
    assert.equal(await count(table, 'user_id = $1', [A]), 0, table);
    assert.equal(await count(table, 'user_id = $1', [B]), 1, `${table} leaves other players alone`);
  }
});

test('feedback keeps the report but forgets the sender', async () => {
  await query('delete from auth.users where id = $1', [B]);
  assert.equal(await count('feedback', 'user_id is not null'), 0);
  assert.equal(await count('feedback', 'contact_email is not null'), 0);
  assert.equal(await count('feedback', "message = 'dice froze'"), 3);
});

test('a live player can still change their own feedback address', async () => {
  const C = uid(4);
  await query('insert into auth.users(id) values ($1)', [C]);
  await query(`insert into feedback(user_id, message, contact_email) values ($1, 'hello', 'c@example.com')`, [C]);
  await query(`update feedback set contact_email = 'new@example.com' where user_id = $1`, [C]);
  assert.equal((await one('select contact_email from feedback where user_id = $1', [C])).contact_email, 'new@example.com');
});

test('the first-game reward still remembers a phone after its account is deleted', async () => {
  assert.deepEqual(await one('select user_id from first_game_reward_devices where device_hash = $1', [HASH]), {
    user_id: null,
  });
  assert.equal(await count('first_game_reward_devices'), 2);
});

test('new ledger rows must belong to an existing account', async () => {
  await assert.rejects(
    query(`insert into wallet_txns(user_id, delta, reason, bucket) values ($1, 1, 'x', 'earned')`, [uid(9)]),
    /foreign key/,
  );
});
