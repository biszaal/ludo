/**
 * First-game six: a person's first roll in their first online game, at a quick
 * match where every other seat is a bot, comes out a six.
 *
 * Built on the dry-turn rescue rather than beside it. The deal seeds that
 * seat's dry-turn count to the rescue's certainty level, so every derivation of
 * the die (roll, move, timeout, tick, autopilot, peek) agrees, and the roll that
 * produces the six resets the count. See
 * docs/superpowers/specs/2026-12-26-first-game-six-design.md.
 *
 *   npm run test:edge
 */

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("DICE_SECRET", "test-secret-do-not-use-in-production");
const { deriveDie, dryBoost, nextDryTurns } = await import("./lib.ts");
const { FIRST_GAME_SIX_SEED, firstGameSixSeeds } = await import("./firstSix.ts");

const NEW = "11111111-1111-1111-1111-111111111111";
const FRIEND = "33333333-3333-3333-3333-333333333333";
const BOT1 = "b0000000-0000-0000-0000-000000000001";
const BOT2 = "b0000000-0000-0000-0000-000000000002";
const BOT3 = "b0000000-0000-0000-0000-000000000003";
const BOTS = new Set([BOT1, BOT2, BOT3]);

const fourSeats = [
  { id: "p0", userId: NEW },
  { id: "p1", userId: BOT1 },
  { id: "p2", userId: BOT2 },
  { id: "p3", userId: BOT3 },
];

// --- the seed -------------------------------------------------------------------

Deno.test("the seed is the first count at which the rescue is certain", () => {
  assertEquals(dryBoost(FIRST_GAME_SIX_SEED), 1);
  assert(dryBoost(FIRST_GAME_SIX_SEED - 1) < 1);
});

Deno.test("a seeded seat's first roll is a six, whatever the game and version", async () => {
  for (let v = 0; v < 200; v++) {
    assertEquals(await deriveDie(`game-${v % 7}`, v, "p0", FIRST_GAME_SIX_SEED), 6);
  }
});

Deno.test("the six that is rolled clears the seed, and only this seat's count", () => {
  // A six is never a dry turn (dryTurnsPatch: face !== 6 && no move).
  const after = nextDryTurns({ p0: FIRST_GAME_SIX_SEED, p1: 2 }, "p0", false);
  assertEquals(after, { p1: 2 });
});

// --- who qualifies --------------------------------------------------------------

Deno.test("a new player alone with bots at a quick match is seeded", () => {
  const seeds = firstGameSixSeeds({
    isQuick: true,
    seats: fourSeats,
    botUserIds: BOTS,
    gamesPlayed: new Map([[NEW, 0]]),
  });
  assertEquals(seeds, { p0: FIRST_GAME_SIX_SEED });
});

Deno.test("no stats row yet counts as a first game", () => {
  const seeds = firstGameSixSeeds({ isQuick: true, seats: fourSeats, botUserIds: BOTS, gamesPlayed: new Map() });
  assertEquals(seeds, { p0: FIRST_GAME_SIX_SEED });
});

Deno.test("a player with an online game behind them is not seeded", () => {
  const seeds = firstGameSixSeeds({
    isQuick: true,
    seats: fourSeats,
    botUserIds: BOTS,
    gamesPlayed: new Map([[NEW, 1]]),
  });
  assertEquals(seeds, {});
});

Deno.test("another person at the table means nobody is seeded", () => {
  // Fairness: the six only ever lands where no other human can lose by it.
  const seeds = firstGameSixSeeds({
    isQuick: true,
    seats: [
      { id: "p0", userId: NEW },
      { id: "p1", userId: FRIEND },
      { id: "p2", userId: BOT1 },
    ],
    botUserIds: BOTS,
    gamesPlayed: new Map([[NEW, 0], [FRIEND, 0]]),
  });
  assertEquals(seeds, {});
});

Deno.test("a friend room is never seeded", () => {
  const seeds = firstGameSixSeeds({
    isQuick: false,
    seats: fourSeats,
    botUserIds: BOTS,
    gamesPlayed: new Map([[NEW, 0]]),
  });
  assertEquals(seeds, {});
});

Deno.test("an unreadable record seeds nobody", () => {
  const seeds = firstGameSixSeeds({ isQuick: true, seats: fourSeats, botUserIds: BOTS, gamesPlayed: null });
  assertEquals(seeds, {});
});

Deno.test("a table of only bots seeds nobody", () => {
  const seeds = firstGameSixSeeds({
    isQuick: true,
    seats: fourSeats.slice(1),
    botUserIds: BOTS,
    gamesPlayed: new Map(),
  });
  assertEquals(seeds, {});
});

// --- seeding at the deal ----------------------------------------------------------

const { startGameNow } = await import("./deal.ts");

const GAME = "22222222-2222-2222-2222-222222222222";

interface DealFakeOptions {
  atomic: boolean;
  seats: Array<{ id: string; user_id: string }>;
  bots: string[];
  stats?: Array<{ user_id: string; games_played: number }>;
  statsError?: boolean;
  /** dry_turns already on the waiting row, e.g. left by a refused deal. */
  dryTurns?: Record<string, number>;
  /** The pre-deal dry_turns write fails. */
  seedError?: boolean;
}

interface DealFake {
  // deno-lint-ignore no-explicit-any
  admin: any;
  /** Every write and read that matters, in order. */
  log: Array<{ kind: string; table?: string; patch?: Record<string, unknown>; eqs?: Array<[string, unknown]>; name?: string }>;
}

function dealFake(o: DealFakeOptions): DealFake {
  const self: DealFake = { admin: null, log: [] };
  const game = {
    // has_bots stays false so the deal schedules no bot drive (a timer that
    // would outlive the test). Who is a bot comes from game_bots regardless.
    id: GAME, status: "waiting", has_bots: false, state: null, state_version: 0,
    is_quick: true, stake: 100, mode: "classic", atomic_quick: o.atomic,
    dry_turns: o.dryTurns ?? {},
  };
  // deno-lint-ignore no-explicit-any
  const chain = (settle: () => { data?: unknown; error?: unknown }, eqs: Array<[string, unknown]> = []): any => {
    // deno-lint-ignore no-explicit-any
    const node: any = {
      eq: (k: string, v: unknown) => { eqs.push([k, v]); return node; },
      in: () => node,
      order: () => node,
      select: () => node,
      limit: () => node,
      maybeSingle: () => Promise.resolve(settle()),
      single: () => Promise.resolve(settle()),
      // deno-lint-ignore no-explicit-any
      then: (res: any, rej: any) => Promise.resolve(settle()).then(res, rej),
    };
    return node;
  };
  self.admin = {
    from: (table: string) => ({
      select: () => {
        if (table === "games") return chain(() => ({ data: game, error: null }));
        if (table === "players") {
          return chain(() => ({ data: o.seats.map((s, i) => ({ ...s, color: "red", seat: i, app_version: "1.3.5" })), error: null }));
        }
        if (table === "game_bots") return chain(() => ({ data: o.bots.map((user_id) => ({ user_id })), error: null }));
        if (table === "player_stats") {
          self.log.push({ kind: "read", table });
          return chain(() => (o.statsError ? { data: null, error: { message: "boom" } } : { data: o.stats ?? [], error: null }));
        }
        return chain(() => ({ data: [], error: null }));
      },
      update: (patch: Record<string, unknown>) => {
        const eqs: Array<[string, unknown]> = [];
        self.log.push({ kind: "update", table, patch, eqs });
        const fails = o.seedError && table === "games" && !("status" in patch);
        return chain(() => (fails ? { data: null, error: { message: "boom" } } : { data: { id: GAME }, error: null }), eqs);
      },
    }),
    rpc: (name: string, args: Record<string, unknown>) => {
      self.log.push({ kind: "rpc", name });
      if (name === "deal_quick_room") return Promise.resolve({ data: { started: true, state: args.p_state, v: 1 }, error: null });
      return Promise.resolve({ data: null, error: null });
    },
  };
  return self;
}

const soloSeats = [
  { id: "p0", user_id: NEW },
  { id: "p1", user_id: BOT1 },
];

Deno.test("an atomic quick deal writes the seed first, and only while the room is waiting", async () => {
  const f = dealFake({ atomic: true, seats: soloSeats, bots: [BOT1] });
  await startGameNow(f.admin, GAME);

  const seedAt = f.log.findIndex((e) => e.kind === "update" && e.table === "games" && "dry_turns" in (e.patch ?? {}));
  const dealAt = f.log.findIndex((e) => e.kind === "rpc" && e.name === "deal_quick_room");
  assert(seedAt >= 0, "seed written");
  assert(dealAt > seedAt, "seed written before the deal");
  assertEquals(f.log[seedAt]!.patch, { dry_turns: { p0: FIRST_GAME_SIX_SEED } });
  assertEquals(f.log[seedAt]!.eqs, [["id", GAME], ["status", "waiting"], ["state_version", 0]]);
});

Deno.test("a plain quick deal carries the seed in the deal itself", async () => {
  const f = dealFake({ atomic: false, seats: soloSeats, bots: [BOT1] });
  await startGameNow(f.admin, GAME);

  const updates = f.log.filter((e) => e.kind === "update" && e.table === "games");
  assertEquals(updates.length, 1);
  assertEquals(updates[0]!.patch!.dry_turns, { p0: FIRST_GAME_SIX_SEED });
  assertEquals(updates[0]!.patch!.status, "active");
});

Deno.test("a quick room of people only reads no stats and writes no seed", async () => {
  const f = dealFake({ atomic: false, seats: [{ id: "p0", user_id: NEW }, { id: "p1", user_id: FRIEND }], bots: [] });
  await startGameNow(f.admin, GAME);

  assertEquals(f.log.filter((e) => e.kind === "read").length, 0);
  const updates = f.log.filter((e) => e.kind === "update" && e.table === "games");
  assertEquals("dry_turns" in updates[0]!.patch!, false);
});

Deno.test("a returning player at a bot table gets no seed", async () => {
  const f = dealFake({ atomic: true, seats: soloSeats, bots: [BOT1], stats: [{ user_id: NEW, games_played: 3 }] });
  await startGameNow(f.admin, GAME);

  assertEquals(f.log.some((e) => e.kind === "update" && "dry_turns" in (e.patch ?? {})), false);
});

Deno.test("a failed stats read writes no seed, and the deal still goes ahead", async () => {
  const f = dealFake({ atomic: true, seats: soloSeats, bots: [BOT1], statsError: true });
  await startGameNow(f.admin, GAME);

  assertEquals(f.log.some((e) => e.kind === "update" && "dry_turns" in (e.patch ?? {})), false);
  assert(f.log.some((e) => e.kind === "rpc" && e.name === "deal_quick_room"));
});

Deno.test("a seed left by a refused deal is cleared when the table no longer qualifies", async () => {
  // deal_quick_room refused ("The seats changed"), and the retry finds a
  // second person at the table: the old seed must not survive into the game.
  const f = dealFake({
    atomic: true,
    seats: [{ id: "p0", user_id: NEW }, { id: "p1", user_id: FRIEND }, { id: "p2", user_id: BOT1 }],
    bots: [BOT1],
    dryTurns: { p0: FIRST_GAME_SIX_SEED },
  });
  await startGameNow(f.admin, GAME);

  const clearAt = f.log.findIndex((e) => e.kind === "update" && e.table === "games" && "dry_turns" in (e.patch ?? {}));
  const dealAt = f.log.findIndex((e) => e.kind === "rpc" && e.name === "deal_quick_room");
  assert(clearAt >= 0 && dealAt > clearAt, "cleared before the deal");
  assertEquals(f.log[clearAt]!.patch, { dry_turns: {} });
  assertEquals(f.log[clearAt]!.eqs, [["id", GAME], ["status", "waiting"], ["state_version", 0]]);
});

Deno.test("a leftover seed that cannot be cleared stops the deal", async () => {
  const f = dealFake({
    atomic: true,
    seats: soloSeats,
    bots: [BOT1],
    stats: [{ user_id: NEW, games_played: 2 }],
    dryTurns: { p0: FIRST_GAME_SIX_SEED },
    seedError: true,
  });
  const result = await startGameNow(f.admin, GAME);

  assert("error" in result, "deal refused");
  assertEquals(f.log.some((e) => e.kind === "rpc"), false);
});

Deno.test("a fresh seed that fails to write costs only the six", async () => {
  const f = dealFake({ atomic: true, seats: soloSeats, bots: [BOT1], seedError: true });
  const result = await startGameNow(f.admin, GAME);

  assert(!("error" in result), "deal went ahead");
  assert(f.log.some((e) => e.kind === "rpc" && e.name === "deal_quick_room"));
});

Deno.test("a plain deal clears a leftover seed", async () => {
  const f = dealFake({
    atomic: false,
    seats: soloSeats,
    bots: [BOT1],
    stats: [{ user_id: NEW, games_played: 2 }],
    dryTurns: { p0: FIRST_GAME_SIX_SEED },
  });
  await startGameNow(f.admin, GAME);

  const updates = f.log.filter((e) => e.kind === "update" && e.table === "games");
  assertEquals(updates.length, 1);
  assertEquals(updates[0]!.patch!.dry_turns, {});
});
