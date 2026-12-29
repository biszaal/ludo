// 0105: new avatars on sale, seven off it. Off sale must mean "owners keep it",
// never "free for whoever asks".
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { asClient, fullSchema } from './helpers/fullSchema.mjs';

let db;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [OWNER, OTHER] = [1, 2].map(uid);
const RETIRED = ['onyx-ii', 'laurel', 'sylva', 'ivy', 'bruno', 'milo', 'solis'];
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

test('the retired ones are off sale and keep their price', async () => {
  const { rows } = await db.query("select sku from catalog where kind = 'avatar' and not active order by sku");
  assert.deepEqual(rows.map((r) => r.sku), RETIRED.map((id) => `avatar.${id}`).sort());
  const { n } = await one("select count(*)::int n from catalog where kind = 'avatar' and not active and price > 0");
  assert.equal(n, RETIRED.length);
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

// The database passes an id it does not know, and the shop's first load gives a
// player whatever they are wearing. So an id guessed before its launch day, worn
// and then priced, would have been a free Himal for good.
test('wearing or claiming a new one before launch does not make it free', async () => {
  const sql = await readFile(new URL('../../supabase/migrations/0105_avatars_in_3d.sql', import.meta.url), 'utf8');
  const old = await fullSchema({ through: '0104' });
  try {
    const worn = async () => (await old.query('select avatar_id from profiles order by user_id')).rows.map((r) => r.avatar_id);
    for (const [id, face] of [[OWNER, 'himal'], [OTHER, 'draco']]) {
      await old.query('insert into auth.users(id) values ($1)', [id]);
      await old.query("insert into profiles(user_id, display_name) values ($1, $2) on conflict (user_id) do nothing", [id, `early-${face}`]);
      await old.query('update profiles set avatar_id = $1 where user_id = $2', [face, id]);
      await old.query("insert into entitlements(user_id, sku, source) values ($1, $2, 'grant')", [id, `avatar.${face}`]);
    }
    const paid = [...sql.matchAll(/\('(avatar\.[a-z-]+)',\s*'avatar',\s*[1-9]/g)].map((m) => m[1]);
    assert.equal(paid.length, 17);
    for (const sku of paid) await old.query("insert into entitlements(user_id, sku, source) values ($1, $2, 'grant') on conflict do nothing", [OTHER, sku]);
    await old.exec(sql);
    assert.deepEqual(await worn(), ['leo', 'draco']);
    assert.deepEqual((await old.query('select sku from entitlements')).rows, [{ sku: 'avatar.draco' }]);

    // Run again after someone has really bought one: nothing may be taken away.
    await old.query("insert into entitlements(user_id, sku, source) values ($1, 'avatar.himal', 'coins')", [OWNER]);
    await old.query("update profiles set avatar_id = 'himal' where user_id = $1", [OWNER]);
    await old.exec(sql);
    assert.deepEqual(await worn(), ['himal', 'draco']);
    assert.equal((await old.query('select 1 from entitlements')).rows.length, 2);
  } finally {
    await old.close();
  }
});
