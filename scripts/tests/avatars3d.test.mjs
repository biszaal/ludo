// 0105: new avatars on sale, three off it. Off sale must mean "owners keep it",
// never "free for whoever asks".
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { asClient, fullSchema } from './helpers/fullSchema.mjs';

let db;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [OWNER, OTHER] = [1, 2].map(uid);
const RETIRED = ['onyx-ii', 'laurel', 'sylva'];
const one = async (text, args) => (await db.query(text, args)).rows[0];
const wear = async (user, id) => {
  await asClient(db, user, 'update profiles set avatar_id = $1 where user_id = $2', [id, user]);
  return (await one('select avatar_id from profiles where user_id = $1', [user])).avatar_id;
};

before(async () => { db = await fullSchema(); });
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate auth.users cascade');
  for (const [n, id] of [OWNER, OTHER].entries()) {
    await db.query('insert into auth.users(id) values ($1)', [id]);
    await db.query("insert into profiles(user_id, display_name, avatar_id) values ($1, $2, 'zara') on conflict (user_id) do update set avatar_id = 'zara'", [id, `player${n}`]);
  }
  for (const id of RETIRED) await db.query('insert into entitlements(user_id, sku, source) values ($1, $2, $3)', [OWNER, `avatar.${id}`, 'coins']);
});

test('the three are off sale and keep their price', async () => {
  const { rows } = await db.query("select sku from catalog where kind = 'avatar' and not active order by sku");
  assert.deepEqual(rows.map((r) => r.sku), RETIRED.map((id) => `avatar.${id}`).sort());
  const { n } = await one("select count(*)::int n from catalog where kind = 'avatar' and not active and price > 0");
  assert.equal(n, 3);
});

test('an owner can still put a retired avatar on, and nobody else can', async () => {
  for (const id of RETIRED) {
    assert.equal(await wear(OWNER, id), id);
    assert.equal(await wear(OTHER, id), 'zara');
  }
});

test('the frog is free for everyone, the lion king is not', async () => {
  assert.equal(await wear(OTHER, 'ribbit'), 'ribbit');
  assert.equal(await wear(OTHER, 'raja'), 'ribbit');
  await db.query("insert into entitlements(user_id, sku, source) values ($1, 'avatar.raja', 'coins')", [OTHER]);
  assert.equal(await wear(OTHER, 'raja'), 'raja');
});

test('an id the database has never heard of still passes', async () => {
  assert.equal(await wear(OTHER, 'from-the-future'), 'from-the-future');
});
