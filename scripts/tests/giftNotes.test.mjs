// 0104: a gift with a note. gift_send pays once and leaves the note; the player
// can read and close their own notes and do nothing else with them.
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { asClient, fullSchema } from './helpers/fullSchema.mjs';

let db;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [A, B] = [1, 2].map(uid);
const rows = async (text, args) => (await db.query(text, args)).rows;
const one = async (text, args) => (await rows(text, args))[0];
const as = (user, text, args) => asClient(db, user, text, args);
const denied = (p) => assert.rejects(p, /permission denied|row-level security/);
const send = async (o = {}) => (await one('select gift_send($1, $2, $3, $4, $5, $6, $7) r',
  [o.user ?? A, o.key ?? 'test_gift', o.title ?? 'For you', o.message ?? 'Thanks for playing', 'signature' in o ? o.signature : 'Bishal', o.coins ?? 500, o.gems ?? 20])).r;
const wallet = async (id = A) => (await one('select balance, gems from wallets where user_id = $1', [id])) ?? null;

before(async () => { db = await fullSchema(); });
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate auth.users cascade');
  for (const id of [A, B]) {
    await db.query('insert into auth.users(id) values ($1)', [id]);
    await db.query('insert into wallets(user_id, balance, gems) values ($1, 100, 1) on conflict (user_id) do update set balance = 100, gems = 1', [id]);
  }
});

test('a gift pays through both ledgers and leaves its note', async () => {
  assert.deepEqual(await send(), { sent: true, coins: 600, gems: 21 });
  assert.deepEqual(await wallet(), { balance: 600, gems: 21 });
  assert.deepEqual(await rows('select delta, reason, bucket from wallet_txns where user_id = $1', [A]), [{ delta: 500, reason: 'dev_gift', bucket: 'earned' }]);
  assert.deepEqual(await rows('select delta, reason from gem_txns where user_id = $1', [A]), [{ delta: 20, reason: 'dev_gift' }]);
  assert.deepEqual(await rows('select title, message, signature, coins, gems, seen_at from gift_notes'),
    [{ title: 'For you', message: 'Thanks for playing', signature: 'Bishal', coins: 500, gems: 20, seen_at: null }]);
});

test('sending the same gift twice pays once, whatever the second call says', async () => {
  await send();
  assert.deepEqual(await send({ message: 'Different words', coins: 900 }), { sent: false, coins: 600, gems: 21 });
  assert.deepEqual(await wallet(), { balance: 600, gems: 21 });
  assert.equal((await rows('select 1 from gift_notes')).length, 1);
});

test('the same key reaches another player, and a new key is a new gift', async () => {
  await send();
  assert.equal((await send({ user: B })).sent, true);
  assert.equal((await send({ key: 'second_gift', message: 'Other words' })).sent, true);
  assert.deepEqual(await wallet(), { balance: 1100, gems: 41 });
  assert.deepEqual(await wallet(B), { balance: 600, gems: 21 });
});

test('coins alone or gems alone is fine, and no signature is fine', async () => {
  await send({ key: 'only_coins', gems: 0, signature: null });
  await send({ key: 'only_gems', coins: 0, signature: '  ' });
  assert.deepEqual(await wallet(), { balance: 600, gems: 21 });
  assert.deepEqual((await rows('select signature from gift_notes')).map((r) => r.signature), [null, null]);
});

test('a slip is refused whole: nothing paid, no note', async () => {
  for (const [bad, why] of [
    [{ coins: 0, gems: 0 }, /check constraint/], [{ coins: -5 }, /check constraint/], [{ gems: -5 }, /check constraint/],
    [{ coins: 100001 }, /check constraint/], [{ gems: 10001 }, /check constraint/],
    [{ title: ' ' }, /check constraint/], [{ message: '' }, /check constraint/], [{ message: 'x'.repeat(201) }, /check constraint/],
    [{ key: 'Not A Key' }, /check constraint/], [{ user: uid(99) }, /foreign key/],
  ]) await assert.rejects(send(bad), why, JSON.stringify(bad));
  assert.deepEqual(await wallet(), { balance: 100, gems: 1 });
  assert.equal((await rows('select 1 from gift_notes')).length, 0);
});

test('a player reads only their own notes', async () => {
  await send();
  await send({ user: B, message: 'For B' });
  assert.deepEqual((await as(A, 'select message from gift_notes')).rows, [{ message: 'Thanks for playing' }]);
  await denied(as(null, 'select * from gift_notes'));
});

test('a player closes their own note once, and nobody else\'s', async () => {
  await send();
  const { id } = await one('select id from gift_notes');
  const seen = async () => (await one('select seen_at from gift_notes where id = $1', [id])).seen_at;
  await as(B, 'select gift_note_seen($1)', [id]);
  assert.equal(await seen(), null);
  await as(A, 'select gift_note_seen($1)', [id]);
  const first = await seen();
  assert.ok(first);
  await as(A, 'select gift_note_seen($1)', [id]);
  assert.deepEqual(await seen(), first);
  await denied(as(null, 'select gift_note_seen($1)', [id]));
});

test('a player cannot send, write or reopen gifts', async () => {
  await send();
  await denied(as(A, `select gift_send('${A}', 'mine', 'Hi', 'Hi', null, 100000, 10000)`));
  await denied(as(A, `insert into gift_notes(user_id, gift_key, title, message, coins) values ('${A}', 'mine', 'Hi', 'Hi', 1)`));
  await denied(as(A, 'update gift_notes set seen_at = null'));
  await denied(as(A, 'delete from gift_notes'));
});

test('deleting an account takes its notes with it', async () => {
  await send();
  await db.query('delete from auth.users where id = $1', [A]);
  assert.equal((await rows('select 1 from gift_notes')).length, 0);
});
