/** Paid packs (0107) under real concurrent sessions, in a disposable, socket-only
 * PostgreSQL cluster. Never accepts a database URL and cannot target production.
 * Requires PostgreSQL binaries on PATH, or PG_BIN pointing at them.
 *
 * "Once per player" has to hold when two payments arrive at the same moment, and
 * "once per payment" when the store repeats one while it is being delivered. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { economySchema } from './tests/helpers/economySchema.mjs';
const exec = promisify(execFile);
const binary = name => process.env.PG_BIN ? join(process.env.PG_BIN, name) : name;
const migration = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
const dir = await mkdtemp(join(tmpdir(), 'ludo-pg-'));
const data = join(dir, 'data'); const socket = join(dir, 'socket');
await mkdir(socket, { mode: 0o700 });
const PORT = '55441';
const args = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', socket, '-p', PORT, '-U', 'ludo_test', '-d', 'postgres'];
const sql = async text => (await exec(binary('psql'), [...args, '-c', text], { maxBuffer: 4 * 1024 * 1024 })).stdout.trim();
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const buy = (n, txn) => sql(`select fulfill_pack('${uid(n)}', 'pack.starter', 'appstore', '${txn}')`).then(JSON.parse);
const wallet = n => sql(`select balance || '/' || gems from wallets where user_id = '${uid(n)}'`);
const WHOLE = 5000; // a new wallet starts with 500 coins on top

let started = false;
try {
  await exec(binary('initdb'), ['-D', data, '-A', 'trust', '-U', 'ludo_test', '--no-locale']);
  await exec(binary('pg_ctl'), ['-D', data, '-l', join(dir, 'server.log'), '-o', `-k ${socket} -h '' -p ${PORT}`, '-w', 'start']);
  started = true;
  await sql(await economySchema());
  await sql(`create table app_config(key text primary key, value jsonb not null);
    alter table catalog add column currency text not null default 'coins';
    alter table catalog drop constraint catalog_kind_check;`);
  const gems = await migration('0018_gems.sql');
  await sql(gems.slice(gems.indexOf('-- 1. Gems balance'), gems.indexOf('-- 3.')));
  await sql(gems.slice(gems.indexOf('create table if not exists public.iap_purchases'), gems.indexOf('-- 5.')));
  await sql(await migration('0063_remove_ads_iap.sql'));
  await sql(await migration('0078_purchase_fulfillment.sql'));
  await sql(await migration('0107_paid_packs.sql'));
  await sql(`insert into catalog(sku, kind, price, currency) values ('dice.prism', 'dice', 150, 'gems'), ('avatar.pixie', 'avatar', 150, 'gems')
    on conflict (sku) do update set price = excluded.price, currency = excluded.currency`);

  for (let round = 0; round < 10; round++) {
    await sql(`truncate auth.users, wallet_txns, iap_review_events cascade; insert into auth.users(id) values ('${uid(1)}'), ('${uid(2)}')`);

    // Four payments by one player at once: one pack, three times what the money buys.
    const paid = await Promise.all([1, 2, 3, 4].map(n => buy(1, `a${n}`)));
    assert.equal(paid.filter(r => r.coins === WHOLE).length, 1, `round ${round}: ${paid.filter(r => r.coins === WHOLE).length} whole packs`);
    assert.equal(await wallet(1), '5500/280');
    assert.equal(await sql("select count(*) from iap_review_events where event_type = 'PACK_PAID_TWICE'"), '3');

    // One payment told to us six times at once: delivered once, same answer each time.
    const told = await Promise.all(Array.from({ length: 6 }, () => buy(2, 'b1')));
    assert.ok(told.every(r => r.delivered && r.coins === WHOLE && r.gems === 100));
    assert.equal(await wallet(2), '5500/100');
  }
  console.log('PASS: 20 real concurrent paid pack scenarios (several payments at once, one payment repeated).');
} finally {
  if (started) await exec(binary('pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop']);
  await rm(dir, { recursive: true, force: true });
}
