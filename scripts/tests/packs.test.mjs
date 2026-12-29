// 0107: packs bought with money. One purchase gives everything in the pack or
// nothing, once; a player sees only the packs that are for them.
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { asClient, fullSchema } from './helpers/fullSchema.mjs';

let db;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [A, B] = [1, 2].map(uid);
const rows = async (text, args) => (await db.query(text, args)).rows;
const one = async (text, args) => (await rows(text, args))[0];
const as = (user, text, args) => asClient(db, user, text, args);
const buy = async ({ user = A, product = 'pack.starter', store = 'appstore', txn = 'tx-1' } = {}) =>
  (await one('select fulfill_pack($1, $2, $3, $4) r', [user, product, store, txn])).r;
const packs = async (user = A) => (await as(user, 'select my_packs() r')).rows[0].r;
const wallet = (id = A) => one('select balance, gems, purchased_balance from wallets where user_id = $1', [id]);
const owned = async (id = A) => (await rows('select sku, source from entitlements where user_id = $1 order by sku', [id]));
const give = (sku, id = A) => db.query("insert into entitlements(user_id, sku, source) values ($1, $2, 'gems')", [id, sku]);
const turnOn = () => db.exec("update iap_packs set active = true where product_id = 'pack.starter'");

before(async () => { db = await fullSchema(); });
after(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec("truncate auth.users cascade; truncate iap_review_events; delete from iap_packs where product_id <> 'pack.starter'; update iap_packs set active = false, test_users = '{}'");
  for (const id of [A, B]) {
    await db.query('insert into auth.users(id) values ($1)', [id]);
    await db.query('insert into wallets(user_id, balance, gems) values ($1, 100, 1) on conflict (user_id) do update set balance = 100, gems = 1', [id]);
  }
});

test('the Starter Pack ships switched off, with what was agreed in it', async () => {
  assert.deepEqual(await one("select gems, coins, skus, once, repeat_gems, active, test_users from iap_packs where product_id = 'pack.starter'"),
    { gems: 100, coins: 5000, skus: ['dice.prism', 'avatar.pixie'], once: true, repeat_gems: 60, active: false, test_users: [] });
  assert.deepEqual(await packs(), []);
});

test('buying it gives the die, the avatar, the gems and the coins', async () => {
  assert.deepEqual(await buy(), { delivered: true, gems: 100, coins: 5000 });
  assert.deepEqual(await wallet(), { balance: 5100, gems: 101, purchased_balance: 5000 });
  assert.deepEqual(await owned(), [{ sku: 'avatar.pixie', source: 'iap' }, { sku: 'dice.prism', source: 'iap' }]);
  assert.deepEqual(await rows('select product_id, gems, provider, provider_txn_id, status, fulfillment_verified from iap_purchases'),
    [{ product_id: 'pack.starter', gems: 100, provider: 'appstore', provider_txn_id: 'tx-1', status: 'credited', fulfillment_verified: true }]);
});

test('the store telling us twice pays once', async () => {
  await buy();
  assert.deepEqual(await buy(), { delivered: true, gems: 100, coins: 5000 });
  assert.deepEqual(await wallet(), { balance: 5100, gems: 101, purchased_balance: 5000 });
  assert.equal((await rows('select 1 from iap_purchases')).length, 1);
  assert.equal((await rows('select 1 from iap_review_events')).length, 0);
});

test('a purchase is delivered even after the pack is switched off', async () => {
  assert.equal((await buy()).delivered, true);
});

test('an item the player already has comes back as its shop price', async () => {
  await give('dice.prism');
  assert.deepEqual(await buy(), { delivered: true, gems: 250, coins: 5000 });
  assert.deepEqual(await wallet(), { balance: 5100, gems: 251, purchased_balance: 5000 });
  assert.deepEqual(await owned(), [{ sku: 'avatar.pixie', source: 'iap' }, { sku: 'dice.prism', source: 'gems' }]);
  assert.deepEqual(await rows('select event_type, payload from iap_review_events'),
    [{ event_type: 'PACK_ITEM_ALREADY_OWNED', payload: { user: A, product: 'pack.starter', skus: ['dice.prism'] } }]);
});

test('an owned item priced in coins comes back in coins', async () => {
  await db.exec("insert into iap_packs(product_id, skus, once) values ('pack.test', '{avatar.maharaja}', false)");
  await give('avatar.maharaja');
  assert.deepEqual(await buy({ product: 'pack.test' }), { delivered: true, gems: 0, coins: 60000 });
});

test('a second payment for a one-time pack gives what the money buys, not another pack', async () => {
  await buy();
  for (const txn of ['tx-2', 'tx-3']) assert.deepEqual(await buy({ txn }), { delivered: true, gems: 60, coins: 0 });
  // The store repeating itself changes nothing here either.
  assert.deepEqual(await buy({ txn: 'tx-2' }), { delivered: true, gems: 60, coins: 0 });
  assert.deepEqual(await wallet(), { balance: 5100, gems: 221, purchased_balance: 5000 });
  assert.deepEqual(await rows('select event_id, event_type, payload from iap_review_events order by 1'), ['tx-2', 'tx-3'].map((txn) => (
    { event_id: `pack:appstore:${txn}`, event_type: 'PACK_PAID_TWICE', payload: { user: A, product: 'pack.starter', skus: [] } })));
});

test('losing the designs does not make a one-time pack new again', async () => {
  await buy();
  await db.query('delete from entitlements where user_id = $1', [A]);
  assert.deepEqual(await buy({ txn: 'tx-2' }), { delivered: true, gems: 60, coins: 0 });
  assert.deepEqual(await owned(), []);
});

test('somebody else buying it, or a test payment, does not use up a player\'s own pack', async () => {
  await buy({ user: B, txn: 'tx-b' });
  await db.query("insert into iap_purchases(user_id, product_id, gems, provider, provider_txn_id, status) values ($1, 'pack.starter', 100, 'appstore', 'tx-0', 'sandbox')", [A]);
  assert.deepEqual(await buy(), { delivered: true, gems: 100, coins: 5000 });
});

test('a pack that is not one-time gives the same every time', async () => {
  await db.exec("insert into iap_packs(product_id, coins, once) values ('coins.test', 5000, false)");
  await buy({ product: 'coins.test' });
  assert.deepEqual(await buy({ product: 'coins.test', txn: 'tx-2' }), { delivered: true, gems: 0, coins: 5000 });
  assert.equal((await rows('select 1 from iap_review_events')).length, 0);
});

test('a one-time pack must say what a second payment gives', async () => {
  await assert.rejects(db.exec("insert into iap_packs(product_id, coins) values ('pack.x', 10)"), /check constraint/);
});

test('if any part fails, nothing is given', async () => {
  await db.exec(`create function reject_receipt() returns trigger language plpgsql as $$begin raise exception 'injected'; end$$;
    create trigger fail_receipt before insert on iap_purchases for each row execute function reject_receipt();`);
  try { await assert.rejects(buy(), /injected/); }
  finally { await db.exec('drop trigger fail_receipt on iap_purchases; drop function reject_receipt();'); }
  assert.deepEqual(await wallet(), { balance: 100, gems: 1, purchased_balance: 0 });
  assert.deepEqual(await owned(), []);
  assert.equal((await buy()).delivered, true);
});

test('a payment cannot move to another player or product, or reuse a gem payment', async () => {
  await buy();
  await assert.rejects(buy({ user: B }), /ownership conflict/);
  await db.exec("insert into iap_packs(product_id, coins, once) values ('coins.test', 10, false)");
  await assert.rejects(buy({ product: 'coins.test' }), /ownership conflict/);
  await db.query("select fulfill_iap($1, 'gems.small', 'play', 'tx-9', 60, false)", [A]);
  await assert.rejects(buy({ store: 'appstore', txn: 'tx-9' }), /ledger conflict/);
  assert.deepEqual(await wallet(B), { balance: 100, gems: 1, purchased_balance: 0 });
});

test('bad input is refused', async () => {
  for (const [bad, why] of [[{ product: 'pack.nope' }, /Unknown pack/], [{ store: 'stub' }, /Invalid purchase/], [{ txn: '' }, /Invalid purchase/], [{ user: null }, /Invalid purchase/]])
    await assert.rejects(buy(bad), why, JSON.stringify(bad));
});

test('a purchase first seen as a test one is paid when it is delivered', async () => {
  await db.query("insert into iap_purchases(user_id, product_id, gems, provider, provider_txn_id, status) values ($1, 'pack.starter', 100, 'appstore', 'tx-1', 'sandbox')", [A]);
  await buy();
  assert.deepEqual(await rows('select status, fulfillment_verified from iap_purchases'), [{ status: 'credited', fulfillment_verified: true }]);
  assert.equal((await wallet()).gems, 101);
});

test('the offer says what is inside and what it is worth in the shop', async () => {
  await turnOn();
  assert.deepEqual(await packs(), [{ productId: 'pack.starter', gems: 100, coins: 5000, worth: 900, shown: 0, lastShownAt: null,
    items: [{ sku: 'dice.prism', price: 150, currency: 'gems' }, { sku: 'avatar.pixie', price: 150, currency: 'gems' }] }]);
});

test('the worth follows the shop', async () => {
  await turnOn();
  await db.exec("begin; update catalog set price = 100 where sku = 'dice.prism'; update catalog set price = 995, currency = 'coins' where sku = 'avatar.pixie'");
  try {
    // Rounded down: never claim more than the shop asks.
    assert.equal((await one("select pack_worth(p) w from iap_packs p where product_id = 'pack.starter'")).w, 100 + 500 + 100 + 99);
  } finally { await db.exec('rollback'); }
});

test('no offer for somebody who bought it or has one of its items', async () => {
  await turnOn();
  await give('avatar.pixie', B);
  assert.deepEqual(await packs(B), []);
  await buy();
  await db.query('delete from entitlements where user_id = $1', [A]);
  assert.deepEqual(await packs(A), []);
});

test('no offer when one of its items left the shop', async () => {
  await turnOn();
  await db.exec("begin; update catalog set active = false where sku = 'dice.prism'");
  try { assert.equal((await one("select pack_worth(p) w from iap_packs p where product_id = 'pack.starter'")).w, null); }
  finally { await db.exec('rollback'); }
});

test('a pack that is not one-time stays on offer after buying it', async () => {
  await db.exec("insert into iap_packs(product_id, coins, once, active) values ('coins.test', 5000, false, true)");
  await buy({ product: 'coins.test' });
  assert.deepEqual((await packs()).map((p) => p.productId), ['coins.test']);
});

test('a tester sees a pack before it is on, and nobody else does', async () => {
  await db.query("update iap_packs set test_users = array[$1]::uuid[] where product_id = 'pack.starter'", [A]);
  assert.equal((await packs(A)).length, 1);
  assert.deepEqual(await packs(B), []);
});

test('showing and tapping are counted per player', async () => {
  await turnOn();
  await as(A, "select pack_event('pack.starter', 'shown')");
  await as(A, "select pack_event('pack.starter', 'shown')");
  await as(A, "select pack_event('pack.starter', 'tapped')");
  assert.deepEqual(await rows('select user_id, shown, tapped from pack_offers'), [{ user_id: A, shown: 2, tapped: 1 }]);
  const [offer] = await packs();
  assert.equal(offer.shown, 2);
  assert.ok(Date.now() - Date.parse(offer.lastShownAt) < 60_000);
  assert.equal((await packs(B))[0].shown, 0);
});

test('a tap alone does not count as a showing', async () => {
  await turnOn();
  await as(A, "select pack_event('pack.starter', 'tapped')");
  assert.deepEqual([(await packs())[0].shown, (await packs())[0].lastShownAt], [0, null]);
});

test('unknown packs and events leave nothing behind', async () => {
  await as(A, "select pack_event('pack.nope', 'shown')");
  await as(A, "select pack_event('pack.starter', 'bought')");
  assert.equal((await rows('select 1 from pack_offers')).length, 0);
});

test('players cannot give themselves a pack or read the lists', async () => {
  const denied = (p) => assert.rejects(p, /permission denied/);
  for (const user of [A, null]) {
    await denied(as(user, `select fulfill_pack('${A}', 'pack.starter', 'appstore', 'tx-1')`));
    await denied(as(user, 'select * from iap_packs'));
    await denied(as(user, 'select * from pack_offers'));
  }
  await denied(as(null, 'select my_packs()'));
  await denied(as(null, "select pack_event('pack.starter', 'shown')"));
});

test('a pack cannot be empty', async () => {
  await assert.rejects(db.exec("insert into iap_packs(product_id, once) values ('pack.empty', false)"), /check constraint/);
});
