// The ad units ads-ssv pays for must be the ones the app shows. A unit changed
// in the app and forgotten on the server would stop every reward silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('ads-ssv accepts exactly the rewarded units the app shows', async () => {
  const app = [...(await read('apps/mobile/src/lib/ads/units.ts')).matchAll(/rewarded:\s*"ca-app-pub-5089744184168259\/(\d+)"/g)].map((m) => m[1]);
  const block = (await read('supabase/functions/ads-ssv/callback.ts')).match(/REWARDED_UNITS[^[]*\[([^\]]*)\]/)[1];
  const server = [...block.matchAll(/"(\d+)"/g)].map((m) => m[1]);
  assert.equal(app.length, 2, 'one per platform');
  assert.deepEqual(server.sort(), app.sort());
});
