/**
 * Network layer for online play.
 *
 * WRITES (create/join/start/roll/move/pass) go through the server-authoritative
 * `game` Edge Function — the server generates the dice and validates every move,
 * so a client can't cheat. READS (lobby, full game fetch, realtime, own presence)
 * stay direct, gated by RLS.
 */

import type { OnlineMode } from "../lib/standings";
import type { Color, GameState } from "@ludo/engine";
import { FunctionRegion, type RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "../lib/supabase";
import { getIdentity } from "../lib/identityClient";
import { APP_VERSION } from "../lib/appVersion";
import { serverText } from "../lib/serverText";
import { t } from "../i18n";
import type { SearchPhase } from "../lib/quickSearch";
import { GameReleasedError, OnlineAccount } from "../lib/onlineAccount";
import type { ReferralsResponse } from "../lib/referrals";
import type { Prize, Segment, SpinSource, SpinState } from "../lib/spin";

export interface GameRow {
  id: string;
  room_code: string;
  host_user_id: string;
  status: "waiting" | "active" | "finished";
  state: GameState | null;
  current_turn_player_id: string | null;
  /** Monotonic write counter — dedup/ordering key for every authoritative
   *  state. Null only on rows written before the column existed. */
  state_version: number | null;
  /** Coins each seat put in (0 = friendly game). Winner takes stake × seats. */
  stake?: number | null;
  /** When the current turn's clock runs out, server-side. Usually TURN_SECONDS
   *  out, but short for a seat the server already knows is away — clients read
   *  it rather than assuming, so a shortened clock is honoured everywhere. */
  turn_deadline?: string | null;
}

/** An authoritative state plus its version, as returned by every turn op. */
export interface TurnResult {
  state: GameState;
  v: number | null;
  /**
   * The server had already applied this action id — this is a retry catching up
   * with its own earlier attempt.
   *
   * The state here is authoritative but may be a beat STALE: a retry can
   * overlap the attempt it is replacing, so the row read to answer it can
   * predate the winner's write by milliseconds. Callers must not apply it over
   * a prediction; the real state is already on its way over realtime.
   */
  duplicate?: boolean;
  /**
   * This action left the same player owing another roll (a six, a capture or a
   * finish bonus), and here is the die that roll will produce.
   *
   * Carried on the response so a chained roll needs no prefetch of its own —
   * it is the one roll with no gap in front of it to prefetch during. Absent
   * from older servers and whenever the turn changed hands.
   */
  nextRoll?: PreparedRoll;
  /**
   * This roll was answered in the folded protocol: the die was derived, not
   * written, so `v` is the version the roll was SENT at rather than a new one.
   *
   * The flag is what separates it from a write whose realtime echo got home
   * first — both arrive at the applied version, and one must be taken while
   * the other must be dropped. Absent on unfolded tables and on older servers,
   * which is the safe reading: treat the answer as an ordinary write.
   */
  folded?: boolean;
}

/**
 * A die the server has committed to, for a roll that has not happened yet.
 *
 * `v` is the `state_version` the roll must be made at. It is the whole safety
 * check: the number is only this roll's number while the board is still exactly
 * where it was when the server derived it, so a holder that no longer matches
 * the applied version has to be thrown away, not rolled.
 */
export interface PreparedRoll {
  v: number;
  dice: number;
}

export interface LobbyPlayer {
  id: string;
  user_id: string;
  color: Color;
  seat: number;
  is_host: boolean;
  is_connected: boolean;
  /** A bot the host asked for when filling a friend room (0035). Always false
   *  for quick match — those fill-ins are deliberately indistinguishable. */
  is_bot: boolean;
  /** This seat's answer to the standing rematch proposal (0043); null until
   *  they answer. The earliest `rematch_voted_at` in the room is the proposal
   *  itself — see lib/rematch.ts. */
  rematch_vote?: "yes" | "no" | null;
  rematch_voted_at?: string | null;
}

export interface Membership {
  gameId: string;
  roomCode: string;
  userId: string;
  myPlayerId: string;
  /** Coins each seat pays when the game starts (0 = friendly). */
  stake?: number;
  /** Absent on old servers: classic. */
  mode?: OnlineMode;
}

/**
 * The user id, signing in if needed. Single-flight and keychain-backed — see
 * lib/identity.ts for why both of those are load-bearing.
 */
export async function ensureSignedIn(): Promise<string> {
  return await getIdentity().ensureSignedIn();
}

/**
 * Give up WAITING on a stalled call. Note what this does not do: the request
 * itself is not aborted and keeps travelling, so a timeout means "outcome
 * unknown", never "it didn't happen". Callers must not treat it as a failure
 * and undo optimistic work — a write that lands late still arrives over
 * realtime and dedupes on its version. See TimeoutError below.
 *
 * Congested mobile networks routinely push a round trip past 8s, which is what
 * this used to allow; the old budget turned ordinary lag into a phantom
 * failure several times a match.
 */
const CALL_TIMEOUT_MS = 20000;

/** Thrown when a call ended without the server ever answering: the wait elapsed
 *  with the request in flight, OR the transport failed outright. Both mean the
 *  same thing to a caller — the action may well have been applied, so reconcile
 *  against the server, never roll back. */
export class TimeoutError extends Error {
  constructor(message = t("error.stillWaiting")) {
    super(message);
    this.name = "TimeoutError";
  }
}

export const isTimeout = (e: unknown): boolean => e instanceof TimeoutError;

/**
 * What this module is allowed to know about the link.
 *
 * Kept as an injected interface rather than an import of connectionStore so
 * this file stays free of app state and testable on its own — and so that with
 * nothing installed, every call behaves exactly as it did before any of this
 * existed. `lib/connection.ts` installs the real one at launch.
 */
export interface LinkMonitor {
  /** A finished call: its round trip, or null if it was never answered. */
  observe(rttMs: number | null): void;
  isOffline(): boolean;
  /** Resolve true when the link is usable again, false when `budgetMs` runs out. */
  waitForOnline(budgetMs: number): Promise<boolean>;
}

let linkMonitor: LinkMonitor | null = null;
export function setLinkMonitor(m: LinkMonitor | null): void {
  linkMonitor = m;
}

/**
 * Did the request fail before the server answered?
 *
 * functions-js reports three kinds of failure and only one of them is a verdict:
 *
 *   FunctionsHttpError  — a non-2xx response. See below: NOT always an answer.
 *   FunctionsFetchError — the request never completed. No answer.
 *   FunctionsRelayError — the gateway failed to relay it. No answer.
 *
 * The last two were being thrown as plain Errors, so isTimeout said false and
 * every caller treated "I could not ask" as "the server said no". That is what
 * snapped an optimistic move back on a congested network: the write may have
 * landed perfectly well, and the client discarded its prediction anyway. The
 * 20s timeout was never the only way to fail to get an answer — it was just
 * the only one being modelled.
 *
 * FunctionsHttpError was the third of those mistakes and the last one found.
 * The router answers every op it actually handles with a 200 carrying either a
 * payload or `{ error }` — so a non-2xx never comes from the game logic, only
 * from the platform in front of it, and the status says which kind:
 *
 *   4xx — the platform refused the request itself (bad JWT, malformed body,
 *         payload too large). Asking again cannot change it. A verdict.
 *   5xx — the edge runtime could not RUN the function. 502 in particular is
 *         "no worker could be created": refused in single-digit milliseconds,
 *         nothing booted, no code ran. The project's logs show these in bursts,
 *         clustered in the quiet hours where no worker is warm — one player's
 *         first tap of the evening is exactly when it lands.
 *   429 — rate limited. Also transient, and also nothing the caller did wrong.
 *
 * Reading a 502 as a verdict is what put "Edge Function returned a non-2xx
 * status code" in front of a player pressing PLAY: not retried because a
 * verdict is not worth asking twice, and not translated because the body is
 * the gateway's HTML, so the `ctx.json()` below throws and supabase-js's own
 * string is what survives.
 */
function unanswered(error: { name?: string; context?: { status?: number } }): boolean {
  if (error.name === "FunctionsFetchError" || error.name === "FunctionsRelayError") return true;
  if (error.name !== "FunctionsHttpError") return false;
  const status = error.context?.status;
  // A status we cannot read is treated as a verdict — the conservative reading,
  // since retrying is only safe for calls that are prepared for it.
  return typeof status === "number" && (status >= 500 || status === 429);
}

/**
 * Was it the SERVER that could not answer, rather than the link that could not
 * carry the question?
 *
 * Both end up as a TimeoutError, because to a caller they mean the same thing —
 * no answer, so reconcile rather than roll back. But they must not say the same
 * thing to the player. TimeoutError's default asks them to check their
 * connection, which for a 502 sends someone to toggle aeroplane mode over a
 * fault three hundred miles away on somebody else's machine.
 */
function serverSideFailure(error: { name?: string }): boolean {
  // Only ever consulted for an error `unanswered` already accepted, and the
  // only HttpError it accepts is a 5xx/429 — so the name alone settles it.
  return error.name === "FunctionsHttpError";
}

/** Invoke the `game` Edge Function and surface its `{ error }` payload as a throw. */
async function callGame<T>(
  op: string,
  payload: Record<string, unknown> = {},
  timeoutMs = CALL_TIMEOUT_MS,
): Promise<T> {
  // After the signed-in user changes, a retry still holds the previous game id.
  // Refusing it here is what stops that call leaving the device at all.
  const namedGame = payload.gameId;
  if (typeof namedGame === "string" && !OnlineAccount.allows(namedGame)) {
    throw new GameReleasedError();
  }
  const supabase = getSupabase();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const startedAt = Date.now();
  // An unanswered call is not a round trip, so it is reported as `null` rather
  // than as a very slow one — see LinkMonitor.observe. Feeding the timeout in
  // as a measurement would leave the app reading "slow" long after recovery.
  const observe = (rttMs: number | null) => linkMonitor?.observe(rttMs);
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      observe(null);
      reject(new TimeoutError());
    }, timeoutMs);
  });
  const { data, error } = await Promise.race([
    // appVersion goes on LAST so a payload cannot overwrite it: the server
    // decides what protocol this client can be spoken to in, and a caller must
    // not be able to misreport the build it is running.
    supabase.functions.invoke("game", {
      body: { op, ...payload, appVersion: APP_VERSION },
      // Run next to the database. Unpinned, a call runs at the edge region
      // nearest the player: Mumbai for South Asia and the Gulf, while the
      // database is in Frankfurt, so every query inside the call crossed that
      // distance (measured 10 Dec: p50 1.1-2.1 s from ap-south-1 against
      // 0.12 s in eu-central-1). Pinned, the player's request makes that trip
      // once and the queries stay local.
      region: FunctionRegion.EuCentral1,
    }),
    timeout,
  ]).finally(() => clearTimeout(timer));
  if (error) {
    // No answer ever arrived — same contract as the timeout above.
    if (unanswered(error)) {
      observe(null);
      throw new TimeoutError(serverSideFailure(error) ? t("error.serverBusy") : undefined);
    }
    observe(Date.now() - startedAt);
    let message = error.message;
    const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
    if (ctx?.json) {
      try {
        const parsed = await ctx.json();
        if (parsed?.error) message = parsed.error;
      } catch {
        // keep default message
      }
    }
    throw new Error(serverText(message));
  }
  observe(Date.now() - startedAt);
  if (data && (data as { error?: string }).error) throw new Error(serverText((data as { error: string }).error));
  return data as T;
}

/** Open a private room. `stake` is the per-seat pot (0 = friendly); the server
 *  validates it against its tier list and collects it at start, not now. */
export async function createGame(stake = 0, mode: OnlineMode = "classic"): Promise<Membership> {
  const userId = await ensureSignedIn();
  const res = await callGame<RoomResult>("create", mode === "classic" ? { stake } : { stake, mode });
  return { gameId: res.gameId, roomCode: res.roomCode, userId, myPlayerId: res.playerId, stake: res.stake ?? 0, mode: res.mode };
}

export async function joinGame(rawCode: string): Promise<Membership> {
  const userId = await ensureSignedIn();
  // `features` is how the server knows this build can sit at a Blitz table. A
  // capability rather than a version, because JS can ship over the air.
  const res = await callGame<RoomResult>("join", { code: rawCode, features: ["blitz"] });
  return { gameId: res.gameId, roomCode: res.roomCode, userId, myPlayerId: res.playerId, stake: res.stake ?? 0, mode: res.mode };
}

interface RoomResult {
  gameId: string;
  roomCode: string;
  playerId: string;
  /** Per-seat entry. Absent on old servers; treat as a friendly game. */
  stake?: number;
  /** Absent on old servers: classic. */
  mode?: OnlineMode;
}

/**
 * Budget for ONE attempt at a turn op, and how many attempts a tap gets.
 *
 * Shorter than CALL_TIMEOUT_MS on purpose. A single 20s wait was the only thing
 * a dropped roll could do — 20 seconds of a 30-second turn spent on a request
 * that was never going to be answered, and then a resync that snapped the board
 * back and asked the player to roll again. Re-firing at 6s recovers a dropped
 * packet in seconds instead of never, and four attempts still land inside the
 * turn clock with room to spare.
 *
 * Re-firing is only safe because the server dedupes on the action id: a slow
 * link that answers at 8s gets its first attempt abandoned and its second one
 * deduped to the same result, never to a second roll.
 *
 * Do not shorten the first attempt to "recover a dropped packet sooner". That
 * was tried, at 2s, and it is the mistake CALL_TIMEOUT_MS above already
 * describes: a congested link routinely takes longer than that to answer, so
 * every op became a phantom failure and re-fired up to four times — through
 * enqueueSend, which serialises them. The link that most needed help got a
 * retry storm on top of the congestion. Slow-link recovery has to come from
 * somewhere other than a tighter deadline.
 */
const TURN_TIMEOUT_MS = 6000;
const TURN_TRIES = 4;
const TURN_RETRY_PAUSE_MS = 300;

/**
 * Wall clock for the whole ladder, retries and pauses included.
 *
 * The four attempts above already fit inside TURN_SECONDS by construction. This
 * is the belt for the case they cannot cover: an attempt parked on
 * `waitForOnline` is waiting on a radio, not on a budget of its own, and
 * without an outer limit a long outage would hold the call open well past the
 * point where the turn is gone and the stall bot has played the seat. Once the
 * turn is lost, further attempts only delay the resync that would show the
 * player the truth.
 */
const TURN_LADDER_BUDGET_MS = 25_000;

/** Distinct enough to be unique inside one game, short enough for the server's
 *  64-char cap and the unique index behind it. */
let actionCounter = 0;
export function newActionId(): string {
  const rand = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${(actionCounter++).toString(36)}-${rand}`;
}

/**
 * Send a turn op, re-firing it until the server actually answers.
 *
 * Only an UNANSWERED attempt is retried. A verdict — "Not your turn", "Illegal
 * move" — is the server speaking, and asking again cannot change its mind, so
 * it throws on the first attempt exactly as it always did.
 *
 * Every attempt carries the same `actionId`, which is what makes this safe:
 * an attempt that was travelling all along still lands, and the server applies
 * whichever arrives first and answers the rest with `duplicate`.
 *
 * With no signal, the pause between attempts is replaced by a wait on the link
 * itself. Re-firing every 300ms into an outage cannot succeed and floods the
 * connection the moment it returns; parking on the radio instead means the
 * retry goes out the instant there is something to send it down — which on the
 * flaky links this exists for (a tunnel, a lift, a crowded room) is the whole
 * difference between losing the turn and keeping it.
 */
async function turnCall(
  op: string,
  payload: Record<string, unknown>,
  actionId?: string,
): Promise<TurnResult> {
  const body = actionId ? { ...payload, actionId } : payload;
  const timeoutMs = actionId ? TURN_TIMEOUT_MS : CALL_TIMEOUT_MS;
  const tries = actionId ? TURN_TRIES : 1;
  const ladderEndsAt = Date.now() + TURN_LADDER_BUDGET_MS;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await callGame<{
        state: GameState;
        v?: number | null;
        duplicate?: boolean;
        nextRoll?: PreparedRoll;
        folded?: boolean;
      }>(op, body, timeoutMs);
      return {
        state: res.state,
        v: res.v ?? null,
        duplicate: res.duplicate === true,
        ...(res.nextRoll ? { nextRoll: res.nextRoll } : {}),
        ...(res.folded === true ? { folded: true } : {}),
      };
    } catch (e) {
      if (attempt >= tries || !isTimeout(e)) throw e;
      const budgetLeft = ladderEndsAt - Date.now();
      if (budgetLeft <= 0) throw e;
      if (linkMonitor?.isOffline()) {
        // Park on the radio, not on a cadence. False means the outage outlived
        // the ladder, so stop here rather than firing one more doomed attempt.
        if (!(await linkMonitor.waitForOnline(budgetLeft))) throw e;
      } else {
        await new Promise((resolve) => setTimeout(resolve, TURN_RETRY_PAUSE_MS));
      }
    }
  }
}

export interface QuickMatchResult {
  gameId: string;
  userId: string;
  myPlayerId: string;
  /** True: still seats to fill — wait for a match (or the fill). */
  waiting?: boolean;
  /** Set when the claim filled the room instantly: the game is already dealt. */
  state?: GameState;
  v?: number | null;
  /** Entry coins debited for this match. */
  stake?: number;
  /** The mode of the room this actually seated you in. Absent on old servers. */
  mode?: OnlineMode;
  /** The room's table size (2 = 1v1, 4 = free-for-all). */
  size?: number;
}

/**
 * How an idempotent non-turn call rides out a gateway that is not answering.
 *
 * Deliberately unlike the turn ladder above, because it is waiting on a
 * different thing. A turn op re-fires at 300ms to catch a dropped packet on a
 * flaky radio. This one is waiting for the edge runtime to produce a WORKER,
 * and re-asking a runtime that just said "no worker" in 8ms gets the same
 * answer just as fast — the log bursts run several seconds before a boot
 * finally succeeds. So the pauses grow, and three attempts spread over ~1.3s
 * cover the observed bursts without turning one tap into a flood.
 */
const PLATFORM_TRIES = 3;
const PLATFORM_BACKOFF_MS = [400, 900];

/**
 * Re-fire a call that the platform never delivered to the function.
 *
 * ONLY safe for ops that can be asked twice with no second effect — the retry
 * fires precisely when we cannot know whether the first attempt ran, so an op
 * that would act twice must not use this. `quickMatch` qualifies because the
 * payload carries a persistent request key. Retrying after cancellation
 * cannot open a second room or charge again.
 *
 * A verdict still throws on the first attempt, exactly as before.
 */
async function idempotentCall<T>(
  op: string,
  payload: Record<string, unknown>,
  timeoutMs = CALL_TIMEOUT_MS,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await callGame<T>(op, payload, timeoutMs);
    } catch (e) {
      if (attempt >= PLATFORM_TRIES || !isTimeout(e)) throw e;
      const pause = PLATFORM_BACKOFF_MS[attempt - 1] ?? PLATFORM_BACKOFF_MS[PLATFORM_BACKOFF_MS.length - 1]!;
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
}

/** Pair into the oldest open quick game of this size AND stake tier, or open
 *  one and wait. The server validates the stake against its tier list.
 *
 *  Laddered: a cold edge worker turns the first tap of a quiet evening into a
 *  502, and pressing PLAY is the worst possible moment to hand someone a dead
 *  end. Safe to re-ask — the server hands back the room already claimed. */
export async function quickMatch(size: 2 | 4, stake?: number, mode: OnlineMode = "classic"): Promise<QuickMatchResult> {
  const userId = await ensureSignedIn();
  const res = await idempotentCall<{
    gameId: string;
    playerId: string;
    waiting?: boolean;
    state?: GameState;
    v?: number | null;
    stake?: number;
    size?: number;
    mode?: OnlineMode;
  }>("quickMatch", { size, requestId: newActionId(), ...(stake == null ? {} : { stake }), ...(mode === "classic" ? {} : { mode }) });
  return {
    gameId: res.gameId,
    userId,
    myPlayerId: res.playerId,
    waiting: res.waiting,
    state: res.state,
    v: res.v ?? null,
    stake: res.stake,
    size: res.size,
    mode: res.mode,
  };
}

/** Nobody joined in time — ask the server to seat an opponent and start. */
export async function quickBotFill(gameId: string): Promise<TurnResult> {
  return turnCall("quickBotFill", { gameId });
}

/** Best-effort region hint from the device locale ("en-NP" -> "NP"). Only a
 *  fallback: the server prefers its own geo header, since this is spoofable. */
function deviceRegion(): string | undefined {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    return /-([A-Z]{2})\b/.exec(locale)?.[1];
  } catch {
    return undefined;
  }
}

/** Ad pacing + economy config for this region. Pacing and presentation only —
 *  every coin amount is re-decided server-side at grant time. */
export async function getConfig(): Promise<{ config: unknown; region: string | null }> {
  await ensureSignedIn();
  const res = await callGame<{ config: unknown; region: string | null }>("config", { region: deviceRegion() });
  return { config: res.config, region: res.region ?? null };
}

/** Own coin balance (server-authoritative; creates the wallet on first read). */
export async function getWallet(): Promise<number> {
  await ensureSignedIn();
  const res = await callGame<{ balance: number }>("walletGet");
  return res.balance;
}

export interface WalletState {
  balance: number;
  /** The money-backed subset of `balance` (0 until coin packs ship). */
  purchasedBalance: number;
  /** Premium currency. Old servers omit it; treat missing as 0. */
  gems?: number;
  streakDay: number;
  bonusClaimable: boolean;
  /** A once-a-day grant is available because the balance is at zero. */
  pityAvailable: boolean;
  /** Double Daily Bonus weekend (0091). Absent on older servers or when the
   *  read failed: treat as no event. */
  doubleDaily?: DoubleDailyStatus;
  /** Weekend streak (0098). Sent only while its window is open. */
  weekendStreak?: WeekendStreakStatus;
  /** Friends Weekend (0098). Sent only while its window is open. */
  friendsWeekend?: FriendsWeekendStatus;
}

/** Weekend streak (0098): claim the daily bonus on every day of the window. */
export interface WeekendStreakStatus {
  inWindow: boolean;
  /** The budget can still pay one more bonus. */
  active: boolean;
  /** This player has had the bonus. */
  paid: boolean;
  /** Claimed on every earlier day of the window (true on the first day). */
  onTrack: boolean;
  /** Today is the window's last day. */
  lastDay: boolean;
  /** The bonus, in coins. */
  coins: number;
}

/** Friends Weekend (0098): a finished private game with a friend, once a day. */
export interface FriendsWeekendStatus {
  inWindow: boolean;
  /** The budget and this player's cap can still pay today's bonus. */
  active: boolean;
  /** This player has had today's bonus. */
  paidToday: boolean;
  /** Today is the window's last day. */
  lastDay: boolean;
  /** The bonus per day, in coins. */
  coins: number;
}

export interface DoubleDailyStatus {
  /** Enabled and inside the event's window, by the server's clock. */
  inWindow: boolean;
  /** In the window and the extra-coin budget isn't spent. */
  active: boolean;
  /** This player's claim today was doubled. */
  doubledToday: boolean;
  /** Today is the event's last claim day. */
  lastDay: boolean;
}

/** Balance, streak and what's claimable — one round trip for the wallet UI. */
export async function getWalletState(): Promise<WalletState> {
  await ensureSignedIn();
  return await callGame<WalletState>("walletState");
}

/** Claim today's bonus. Server-side idempotent by UTC date; `claimed` is 0 if
 *  it was already taken. */
export interface DailyBonusResult {
  balance: number;
  /** Gem total after the claim. Old servers omit it; treat missing as unknown. */
  gems?: number;
  streakDay: number;
  claimed: number;
  /** Gems paid by the streak finale; 0 on every other day. */
  gemsClaimed?: number;
  /** Extra coins from the Double Daily Bonus weekend (0091), already in `balance`. */
  doubled?: number;
  /** The weekend streak bonus (0098), paid by this claim; already in `balance`. */
  weekendBonus?: number;
}

export async function claimDailyBonus(): Promise<DailyBonusResult> {
  await ensureSignedIn();
  return await callGame<DailyBonusResult>("dailyBonus");
}

/** Reward spin (0086): what this player is owed, and the wheel the next spin uses.
 *  `items` tells the server this app can draw the prizes of 0106. */
export async function getSpinState(): Promise<SpinState> {
  await ensureSignedIn();
  return await callGame<SpinState>("spinState", { items: true });
}

export type SpinClaim =
  | {
      ok: true;
      /** The wheel the server actually drew from: animate on these, not the pre-tap wheel. */
      wheel: string;
      segments: Segment[];
      segment: number;
      prize: Prize;
      balance: number;
      gems: number;
      status: SpinState;
    }
  | { ok: false; reason: "disabled" | "not_owed" | "bad_source" };

/** Take a spin. The server picks and pays; a retry with the same id never pays twice. */
export async function claimSpin(source: SpinSource, requestId: string): Promise<SpinClaim> {
  await ensureSignedIn();
  return await callGame<SpinClaim>("spinClaim", { source, requestId, items: true });
}

/** Last-resort grant for a player sitting at zero, once a day. */
export async function topupWallet(): Promise<number> {
  await ensureSignedIn();
  const res = await callGame<{ balance: number; granted: number }>("walletTopup");
  return res.balance;
}

export type RewardPlacement = "coins" | "free-entry" | "double-pot" | "gems";

/** Which ledger a placement pays into. Absent on old servers = coins. */
export type RewardCurrency = "coins" | "gems";

/** Reserve a rewarded grant BEFORE showing the ad. Returns the SSV nonce to
 *  pass as customData; grants nothing on its own — only AdMob's signed
 *  callback credits coins. */
export async function adRewardIntent(
  placement: RewardPlacement,
  gameId?: string,
): Promise<{ nonce: string; coins: number; currency?: RewardCurrency }> {
  await ensureSignedIn();
  return await callGame<{ nonce: string; coins: number; currency?: RewardCurrency }>("adRewardIntent", {
    placement,
    gameId,
  });
}

/** Poll after the ad reports EARNED_REWARD, until the SSV callback lands. */
export async function adRewardStatus(
  nonce: string,
): Promise<AdRewardStatus> {
  await ensureSignedIn();
  return await callGame<AdRewardStatus>("adRewardStatus", { nonce });
}

/**
 * Claim this device's push token for the signed-in account, or drop it.
 *
 * Both used to be direct PostgREST writes. They key on the token — a handset
 * pushes to one account — but push_tokens' policies keyed on the row's owner,
 * so neither could touch a registration a PREVIOUS identity on this install had
 * left behind: turning notifications off silently failed, and signing in as
 * somebody else left the old account subscribed to this phone. 0055 closed the
 * table to clients and moved both writes to the server, which can do the
 * token-keyed write the device actually means.
 *
 * The call site does not surface either failure (see lib/push.ts): push is an
 * enhancement over a delivery path that already works. registerForPush reports
 * a thrown failure to Sentry; pushDisable stays quiet, because a missing row
 * is the success case.
 */
export async function pushRegister(token: string, platform: "ios" | "android"): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true }>("pushRegister", { token, platform });
}

export async function pushDisable(token: string): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true }>("pushDisable", { token });
}

/**
 * Report a player and block them in one call.
 *
 * The server does both (functions/game/chat.ts): the block is what the reporter
 * feels immediately, the report is what a human reads later. The caller mutes
 * locally before this resolves — see onlineStore.reportPlayer — so a failure
 * here costs the record, never the silence.
 */
export async function reportPlayer(
  targetUserId: string,
  gameId: string | null,
  message?: string,
): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true; blocked: string }>("reportPlayer", {
    userId: targetUserId,
    gameId,
    message,
    reason: "chat",
  });
}

/** Everyone this player has blocked. Read once at sign-in to seed the mute list. */
export async function blockedList(): Promise<string[]> {
  await ensureSignedIn();
  const res = await callGame<{ userIds: string[] }>("blockedList", {});
  return res.userIds ?? [];
}

/** How much of a placement's daily allowance is left.
 *
 *  The sheet greys its ad row out on this, so it comes from the SERVER rather
 *  than being counted locally: a local tally would reset with the app and
 *  disagree with the endpoint that actually refuses the grant. Old servers
 *  don't have the op — callers treat a throw as "unknown", not as "empty",
 *  since greying the row out on a network hiccup would hide a working reward.
 */
export async function adRewardQuota(placement: RewardPlacement): Promise<AdRewardQuota> {
  await ensureSignedIn();
  return await callGame<AdRewardQuota>("adRewardQuota", { placement });
}

export interface AdRewardQuota {
  /** Amount one view pays, denominated in `currency`. */
  amount: number;
  /** Views a single account can bank per day. */
  cap: number;
  used: number;
  remaining: number;
  currency?: RewardCurrency;
  /** False when the tier itself is switched off, which is not the same as a
   *  spent allowance — the row hides rather than greying. */
  enabled?: boolean;
}

export interface AdRewardStatus {
  status: "pending" | "granted" | "expired";
  /** Amount granted, denominated in `currency`. */
  coins: number;
  currency?: RewardCurrency;
  balance: number;
  gems?: number;
}

export interface CatalogItem {
  sku: string;
  kind: "theme" | "avatar" | "entitlement" | "dice";
  price: number;
  /** Old servers omit it; treat missing as "coins". */
  currency?: "coins" | "gems";
  active: boolean;
}

/** Owned cosmetic SKUs plus the live catalog. */
export async function getEntitlements(): Promise<{ skus: string[]; catalog: CatalogItem[] }> {
  await ensureSignedIn();
  return await callGame<{ skus: string[]; catalog: CatalogItem[] }>("entitlementsGet");
}

/** Buy a cosmetic. Price AND currency are decided server-side. */
export async function shopBuy(sku: string): Promise<{ sku: string; balance: number; gems?: number }> {
  await ensureSignedIn();
  return await callGame<{ sku: string; balance: number; gems?: number }>("shopBuy", { sku });
}

/** Permanently delete the caller's account and all data keyed to it (cascade).
 *  The server derives the user from the JWT, so this only ever deletes yourself. */
/**
 * Send a player's own words about something that went wrong.
 *
 * `device` is the platform/model pair from lib/deviceInfo — the two facts that
 * make a bug report actionable and identify nobody. The email is optional and
 * is the only way to reply, so it is passed through as typed and validated
 * server-side rather than silently dropped when it looks wrong.
 *
 * The build is NOT passed here: callGame appends `appVersion` last on every
 * request precisely so a payload cannot misreport it, so anything set here
 * would be silently overwritten. The server reads it from there.
 */
export async function sendFeedback(
  message: string,
  email: string,
  device: { platform: string; model: string | null },
): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true; id: string }>("sendFeedback", {
    message,
    email,
    platform: device.platform,
    device: device.model,
  });
}

/** One finished day of offline-game counts (migration 0096). No user data in
 *  the payload; the session is only what the call is authorised with. */
export async function reportOfflinePlay(report: {
  reportId: string;
  day: string;
  platform: "ios" | "android";
  rows: ReadonlyArray<{ kind: string; variant: string; players: number; started: number; finished: number }>;
}): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true }>("offlinePlay", { ...report });
}

/** Steps of a new player's first launch (migration 0102). No user data in the
 *  payload; the session is only what the call is authorised with. */
export async function reportFirstRun(report: {
  runId: string;
  platform: "ios" | "android";
  steps: ReadonlyArray<{ launch: number; step: string; atMs: number; embedded: boolean }>;
}): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true }>("firstRun", { ...report });
}

export async function deleteAccount(): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: boolean }>("deleteAccount");
}

/** Buy a gem pack (stub provider until real billing ships — server-gated). */
export async function gemsBuy(productId: string): Promise<{ gems: number; purchaseId: string }> {
  await ensureSignedIn();
  return await callGame<{ gems: number; purchaseId: string }>("gemsBuy", { productId });
}

/** Exchange gems for coins, one-way, at the server's rate. `key` makes a
 *  retry idempotent. */
export async function gemsExchange(gems: number, key?: string): Promise<{ gems: number; balance: number }> {
  await ensureSignedIn();
  return await callGame<{ gems: number; balance: number }>("gemsExchange", key ? { gems, key } : { gems });
}

/** Host-only. `fill` seats bots in the empty chairs first — labelled as bots,
 *  unlike quick match's hidden fill-ins. */
export async function startGame(gameId: string, fill = false): Promise<TurnResult> {
  return turnCall("start", { gameId, fill });
}

// The three player-driven turn ops. Each takes the caller's `actionId` for the
// tap behind it — mint one per tap, never per attempt (see turnCall).

export async function rollAction(gameId: string, actionId?: string): Promise<TurnResult> {
  return turnCall("roll", { gameId }, actionId);
}

export async function moveAction(gameId: string, tokenId: string, actionId?: string): Promise<TurnResult> {
  return turnCall("move", { gameId, tokenId }, actionId);
}

/**
 * Budget for the dice prefetch. Short, and tried exactly once.
 *
 * Nothing waits on this call: it runs during the previous player's animation to
 * make the NEXT tap instant, and if it doesn't arrive in time the tap simply
 * takes the path it always took. So a slow answer is worth less than no answer
 * — retrying it would only queue work behind a link that is already struggling,
 * on behalf of an optimisation.
 */
const PREPARE_TIMEOUT_MS = 4000;

/**
 * Wake the `game` function up, so the first op of a match doesn't have to.
 *
 * Every op — rolls included — is one Deno function whose module scope imports
 * supabase-js, jose, and the built engine and bot. A cold isolate pays that
 * whole import graph before it answers anything, and the FIRST thing a dealt
 * match asks for is `prepareRoll`: the read whose entire purpose is to have the
 * die's number in hand before the player taps. Miss it and the roll falls back
 * to tumbling on a null value until the round trip lands — which is a die
 * visibly rolling over and over.
 *
 * The gap that bites is the wait in a lobby. Creating the room warms the
 * function, but a friend room can then sit for minutes before anyone starts,
 * and by the time the board is dealt the isolate is long gone.
 *
 * `config` is the cheapest op there is (one app_config read, no writes, no
 * game state), so it is what we knock with. Fire-and-forget and swallowing
 * everything: a warm-up that can fail loudly is worse than no warm-up.
 */
export function warmUp(): void {
  void callGame("config", {}, PREPARE_TIMEOUT_MS).catch(() => {});
}

/**
 * Ask for the die our next roll will produce, so the tumble has something to
 * land on the moment it starts.
 *
 * Deliberately NOT a turnCall: no action id, no retries, and it must never join
 * the store's send chain — that chain waits on the previous turn op's
 * settlement, which can be four attempts and 25 seconds, and putting a
 * best-effort read in front of a real roll would make the die slower, not
 * faster.
 *
 * Every failure is null, including a server too old to know the op. The caller
 * treats null and "not available" identically: roll the slow way.
 */
export async function prepareRoll(gameId: string): Promise<PreparedRoll | null> {
  try {
    const res = await callGame<{ available?: boolean; v?: number; dice?: number }>(
      "prepareRoll",
      { gameId },
      PREPARE_TIMEOUT_MS,
    );
    if (!res?.available || typeof res.v !== "number" || typeof res.dice !== "number") return null;
    return { v: res.v, dice: res.dice };
  } catch {
    return null;
  }
}

export async function passAction(gameId: string, actionId?: string): Promise<TurnResult> {
  return turnCall("pass", { gameId }, actionId);
}

/** Skip the current turn once its server deadline has passed (any participant). */
export async function timeoutAction(gameId: string): Promise<TurnResult> {
  return turnCall("timeout", { gameId });
}

/** Host-only: reset a finished game to a fresh one with the same players. */
/**
 * Answer the standing rematch proposal, opening one if there isn't any.
 *
 * The reply carries a state only when this vote was the one that settled it —
 * otherwise it echoes the finished game at its current version, which
 * applyTurnResult discards as an echo. The vote's visible effect arrives the
 * other way: it is a players-row write, so every device in the room (this one
 * included) sees it through the lobby subscription.
 */
export async function rematchVote(gameId: string, vote: "yes" | "no"): Promise<TurnResult> {
  return turnCall("rematch", { gameId, vote });
}

/** Ask the server to settle a proposal whose clock has run out. Any participant
 *  may call it; the server re-checks the deadline against its own clock. */
export async function rematchClose(gameId: string): Promise<TurnResult> {
  return turnCall("rematchClose", { gameId });
}

/** Quit the room for good: active game → tokens removed and turns skipped;
 *  waiting lobby → the seat is freed. Fire-and-forget on the way out. */
export async function leaveAction(
  gameId: string,
  waitingOnly = false,
  cancel?: { searchMs: number; phase: SearchPhase },
): Promise<{ ok?: boolean; cancelled?: boolean; state?: GameState; v?: number } | void> {
  return waitingOnly
    ? await idempotentCall("leave", { gameId, waitingOnly: true, ...(cancel ?? {}) })
    : await callGame("leave", { gameId });
}

export interface Profile {
  user_id: string;
  display_name: string;
  avatar_id: string;
  /** Equipped dice skin id, or null for classic (inherits the viewer's board theme). */
  dice_skin: string | null;
  /** ISO country for the flag beside the name (0083); null or absent = no flag. */
  country?: string | null;
}

const PROFILE_COLUMNS = "user_id, display_name, avatar_id, dice_skin";

/** Fetch profiles for a set of users; missing rows simply aren't returned. */
export async function getProfiles(userIds: string[]): Promise<Profile[]> {
  if (userIds.length === 0) return [];
  const supabase = getSupabase();
  // The flag column arrives with migration 0083. Against a server that doesn't
  // have it yet, the wider select errors as a whole, and names and avatars would
  // vanish from every table with it. So one retry with the old columns.
  const withCountry = await supabase
    .from("profiles")
    .select(`${PROFILE_COLUMNS}, country`)
    .in("user_id", userIds);
  if (!withCountry.error) return (withCountry.data ?? []) as Profile[];
  const { data, error } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("user_id", userIds);
  if (error) return []; // profiles are cosmetic — never block on them
  return (data ?? []) as Profile[];
}

export interface MyProfile {
  /** The name the SERVER has registered — not the local draft. */
  displayName: string;
  /** When the one allowed username change was spent; null = still available. */
  nameChangedAt: string | null;
  /** Whether my flag is shown to other players (0083); null = unknown (old server). */
  countryShown?: boolean | null;
  /** The country other players see beside my name; null = none, or hidden. */
  country?: string | null;
}

/**
 * The caller's own registered identity. Distinct from the local profile store,
 * which tracks the text field as you type — this is what other players actually
 * see, and the only safe thing to compare a draft against when deciding whether
 * a name is "changed" at all.
 *
 * Null when there is no row yet, or when offline/sign-in failed; callers treat
 * that as "unknown" — never as "no name" — and stay permissive rather than
 * locking the field on a failed read.
 */
export async function getMyProfile(): Promise<MyProfile | null> {
  const supabase = getSupabase();
  // Wait for the session instead of reading whatever getSession() holds this
  // instant: at launch the restore is still in flight, so an immediate read
  // returns null — which callers read as "the server has no name for you", not
  // as "ask again later". That is what made an untouched name field look like
  // an edit on the Account screen.
  let userId: string;
  try {
    userId = await ensureSignedIn();
  } catch {
    return null;
  }
  const wide = await supabase
    .from("profiles")
    .select("display_name, name_changed_at, country_hidden, country")
    .eq("user_id", userId)
    .maybeSingle();
  // An older server has no country_hidden column (0083): read what it has.
  const { data, error } = wide.error
    ? await supabase.from("profiles").select("display_name, name_changed_at").eq("user_id", userId).maybeSingle()
    : wide;
  if (error || !data) return null;
  const hidden = (data as { country_hidden?: unknown }).country_hidden;
  return {
    displayName: (data.display_name as string) ?? "",
    nameChangedAt: (data.name_changed_at as string | null) ?? null,
    countryShown: typeof hidden === "boolean" ? !hidden : null,
    country: (data as { country?: string | null }).country ?? null,
  };
}

/**
 * Show or hide my flag (0083), on my own row (RLS: self-update). Hiding also
 * clears the stored country, so nothing about where I play is left readable;
 * showing it again lets the server fill it from my next request.
 */
export async function setCountryShown(shown: boolean): Promise<boolean> {
  const supabase = getSupabase();
  let userId: string;
  try {
    userId = await ensureSignedIn();
  } catch {
    return false;
  }
  const patch = shown ? { country_hidden: false } : { country_hidden: true, country: null };
  const { error } = await supabase.from("profiles").update(patch).eq("user_id", userId);
  return !error;
}

/**
 * Upsert the caller's own profile row (RLS: self-write only). Best-effort — a
 * display name already registered to another user is rejected by the DB's
 * unique index, and the previous server-side name simply stays. A priced dice
 * skin the caller doesn't own is silently stripped server-side (see the
 * profiles_enforce_dice_skin trigger) rather than rejecting the whole write.
 * A second username change is reverted the same silent way (0030's
 * profiles_enforce_name_change_once) — one change per account, ever.
 *
 * Returns what the server ACTUALLY stored, so the caller can reconcile. Without
 * this readback the strip is invisible: the owner keeps seeing their skin while
 * every opponent sees classic, and nothing anywhere reports a problem.
 */
/**
 * What the server did with the write.
 *
 * `conflict` is its own answer rather than another null, because null already
 * means "offline, try again later" and the two want opposite handling. A
 * conflict is the unique index (0006) refusing a name another account holds —
 * retrying it changes nothing, and `profiles.display_name` is NOT NULL, so
 * when no row exists yet the refusal takes the whole INSERT with it and the
 * account is left with no profile at all. Read as "offline", that is invisible
 * and permanent; see lib/profileCarry.
 */
export type ProfileUpsert =
  | { diceSkin: string | null; displayName: string; nameChangedAt: string | null }
  | { conflict: true };

/** Postgres unique_violation — the display-name index said no. */
const UNIQUE_VIOLATION = "23505";

export async function upsertMyProfile(
  displayName: string,
  avatarId: string,
  diceSkinId: string,
): Promise<ProfileUpsert | null> {
  const supabase = getSupabase();
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return null; // not signed in yet — create/join will sync it
  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      {
        user_id: userId,
        display_name: displayName.slice(0, 20),
        avatar_id: avatarId,
        dice_skin: diceSkinId === "classic" ? null : diceSkinId,
      },
      { onConflict: "user_id" },
    )
    .select("dice_skin, display_name, name_changed_at")
    .maybeSingle();
  if (error?.code === UNIQUE_VIOLATION) return { conflict: true };
  if (error || !data) return null;
  return {
    diceSkin: (data.dice_skin as string | null) ?? null,
    displayName: (data.display_name as string) ?? displayName,
    nameChangedAt: (data.name_changed_at as string | null) ?? null,
  };
}

/** Is this display name already registered to ANOTHER user? Best-effort: false
 *  on any failure or when signed out (the unique index still has final say). */
export async function isNameTaken(name: string): Promise<boolean> {
  const supabase = getSupabase();
  const { data: sessionData } = await supabase.auth.getSession();
  const me = sessionData.session?.user.id;
  if (!me) return false;
  // ilike with wildcards escaped = case-insensitive equality, matching the index.
  const escaped = name.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data, error } = await supabase
    .from("profiles")
    .select("user_id")
    .ilike("display_name", escaped)
    .neq("user_id", me)
    .limit(1);
  if (error) return false;
  return (data ?? []).length > 0;
}

export interface PublicStats {
  games_played: number;
  games_won: number;
}

/** The caller's own shareable friend code, minted on first call. */
export async function getMyFriendCode(): Promise<string | null> {
  await ensureSignedIn();
  try {
    const { code } = await callGame<{ code: string }>("friendCode");
    return code ?? null;
  } catch {
    // Cosmetic, and there is no loader to retry against: loadMyCode only ever
    // stores a code it got, so a failure here leaves myCode null for the life
    // of the session. The "Add a friend" window then shows the player's name
    // instead, which friends can search for too.
    return null;
  }
}

/** Resolve a friend code to a player card. Throws with a user-facing message
 *  (not found, rate limited) — the caller surfaces it inline. */
/** Set on a code lookup that recorded a referral (0082): the new player is told
 *  what they get for playing. Absent on every other lookup, and from old servers. */
export interface LookupReferral {
  attached: true;
  inviteeCoins: number;
  gamesRequired: number;
}

export async function lookupFriendCode(
  code: string,
): Promise<{ user: Profile; stats: PublicStats; referral?: LookupReferral }> {
  await ensureSignedIn();
  return await callGame<{ user: Profile; stats: PublicStats; referral?: LookupReferral }>("friendLookup", { code });
}

/** The invite card: who this player brought, who brought them, and the offer. */
export async function getReferrals(): Promise<ReferralsResponse> {
  await ensureSignedIn();
  return await callGame<ReferralsResponse>("referrals");
}

/** The Play install referrer, sent once per install (lib/installSource). A friend
 *  code in it records a referral server-side; `referral.attached` says so. */
export async function reportInstallSource(
  platform: string,
  referrer: string,
): Promise<{ recorded: boolean; referral?: { attached: boolean } }> {
  await ensureSignedIn();
  return await callGame("installSource", { platform, referrer });
}

/** This phone's ID, sent once per account (lib/deviceId). Hashed server-side. */
export async function reportDevice(deviceId: string): Promise<void> {
  await ensureSignedIn();
  await callGame("deviceSeen", { deviceId });
}

export interface FirstGameReward {
  granted: boolean;
  coins: number;
  gems: number;
}

/** The first-game reward (0094). The server decides; a refusal is `granted: false`. */
export async function claimFirstGameReward(deviceId: string): Promise<FirstGameReward> {
  await ensureSignedIn();
  return await callGame<FirstGameReward>("firstGameReward", { deviceId });
}

/** Resolve an EXACT username (case-insensitive) to a player card. Shares the
 *  code-lookup throttle server-side, and returns the same opaque "not found"
 *  for an absent, blocked, bot or self match. */
export async function searchPlayerByName(name: string): Promise<{ user: Profile; stats: PublicStats }> {
  await ensureSignedIn();
  return await callGame<{ user: Profile; stats: PublicStats }>("friendSearch", { name });
}

/** Invite a friend to a room. Server-side so it can also PUSH the invite —
 *  see functions/game/social.ts opRoomInvite. */
export async function inviteToRoomOp(toUserId: string, roomCode: string, stake = 0): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true }>("roomInvite", { toUserId, roomCode, stake });
}

/**
 * Mark this session online, and let the server decide whether any friend
 * should be told about it.
 *
 * Only the FIRST heartbeat of a session goes through here — the rest are the
 * plain table upsert in net/friends.ts. The server has to see the presence row
 * as it was BEFORE this session freshened it to know whether the player was
 * genuinely away, and it owns the notification budgets, which is not somewhere
 * a client can be trusted to enforce them.
 */
export async function announceOnlineOp(): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true }>("presenceOnline");
}

/** Send a friend request through the edge function, which enforces blocks and
 *  rate limits with readable errors and handles the hidden-bot case. */
export async function requestFriend(toUserId: string): Promise<void> {
  await ensureSignedIn();
  await callGame<{ ok: true }>("friendRequest", { toUserId });
}

/** Opponents from recent games who aren't already friends. Server-side because
 *  hidden bots must be filtered out and only the service role can see them. */
export async function getRecentPlayers(): Promise<Profile[]> {
  await ensureSignedIn();
  try {
    const { players } = await callGame<{ players: Profile[] }>("friendsRecent");
    return players ?? [];
  } catch {
    return []; // discovery is best-effort; never block the screen
  }
}

/** Public match record for a set of users. Best-effort: a missing row is a
 *  player who hasn't finished an online game yet. */
export async function getPlayerStats(userIds: string[]): Promise<Record<string, PublicStats>> {
  if (userIds.length === 0) return {};
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("player_stats")
    .select("user_id, games_played, games_won")
    .in("user_id", userIds);
  if (error) return {};
  const out: Record<string, PublicStats> = {};
  for (const r of data ?? []) {
    out[r.user_id as string] = { games_played: r.games_played as number, games_won: r.games_won as number };
  }
  return out;
}

/** How many online games this account has finished: 0 when it has no row yet,
 *  null when the read failed. Unlike getPlayerStats, a failure is not read as
 *  "never played" — the welcome intro must not open over a regular's Home
 *  because the network blinked. */
export async function getOnlineGamesPlayed(userId: string): Promise<number | null> {
  const { data, error } = await getSupabase()
    .from("player_stats")
    .select("games_played")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  return (data?.games_played as number | undefined) ?? 0;
}

/**
 * The row asked for is not there FOR THIS USER — deleted, or hidden because
 * they are not a participant (games/players are row-scoped by RLS, 0019).
 *
 * Separate from an ordinary failure because it is a settled answer, not a
 * missed packet: no amount of retrying turns "you are not in this game" into a
 * row. Callers should give up and get the player out, not back off and ask
 * again.
 */
export class RowGoneError extends Error {
  constructor() {
    super(t("error.gameGone"));
    this.name = "RowGoneError";
  }
}

/** What a player reads when a table read fails; the database's own words ride along. */
function readFailed(cause: unknown): Error {
  return Object.assign(new Error(t("common.signInFailed")), { cause });
}

/** Retry an idempotent read a couple of times with backoff — flaky mobile
 *  networks drop individual requests far more often than they go fully dark.
 *  Reads only; turn ops retry through turnCall, which carries an action id so
 *  the server can tell a replay from a second roll.
 *
 *  A {@link RowGoneError} is rethrown immediately: it is an answer, and asking
 *  again three times only multiplies the requests behind a decision that has
 *  already been made. */
async function withRetry<T>(fn: () => Promise<T>, tries = 3, delayMs = 400): Promise<T> {
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof RowGoneError || e instanceof GameReleasedError) throw e;
      if (--tries <= 0) throw e;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      delayMs *= 2;
    }
  }
}

export async function getLobby(gameId: string): Promise<LobbyPlayer[]> {
  return withRetry(async () => {
    if (!OnlineAccount.allows(gameId)) throw new GameReleasedError();
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("players")
      .select("id, user_id, color, seat, is_host, is_connected, is_bot, rematch_vote, rematch_voted_at")
      .eq("game_id", gameId)
      .order("seat", { ascending: true });
    if (error) throw readFailed(error);
    return (data ?? []) as LobbyPlayer[];
  });
}

/**
 * The game row, or {@link RowGoneError} if it is not visible to this user.
 *
 * Deliberately NOT `.single()`. That sends PostgREST's object Accept header,
 * which answers "not exactly one row" with HTTP 406 — an error indistinguishable
 * from a transport failure, so a game the caller had been reaped out of (or was
 * never seated in) surfaced as something worth retrying. Between withRetry's 3
 * attempts and runResync's endless backoff that produced ~100 requests for one
 * dead game id, all of them 406, none of which could ever have succeeded.
 *
 * Selecting a list instead makes "no row for you" an ordinary empty 200, and the
 * distinction between "gone" and "the network dropped it" explicit here rather
 * than encoded in a status code.
 */
export async function fetchGame(gameId: string): Promise<GameRow> {
  return withRetry(async () => {
    if (!OnlineAccount.allows(gameId)) throw new GameReleasedError();
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("games")
      .select("id, room_code, host_user_id, status, state, current_turn_player_id, state_version, stake, turn_deadline")
      .eq("id", gameId)
      .limit(1);
    if (error) throw readFailed(error);
    const row = (data ?? [])[0];
    if (!row) throw new RowGoneError();
    return row as GameRow;
  });
}

export async function setConnected(gameId: string, userId: string, connected: boolean): Promise<void> {
  if (!OnlineAccount.allows(gameId)) return;
  const supabase = getSupabase();
  // Coming back also clears the idle-strike counter — proof this was a
  // minimized app, not a closed one (the server auto-leaves at 3 strikes).
  const patch = connected ? { is_connected: true, missed_turns: 0 } : { is_connected: false };
  await supabase.from("players").update(patch).eq("game_id", gameId).eq("user_id", userId);
}

/** Ephemeral in-room chatter carried on the realtime channel (never stored). */
export interface ChatPayload {
  kind: "reaction" | "text";
  value: string;
  fromUserId: string;
}

/**
 * What a players-table event says happened to a seat.
 *
 * The row travels WITH the event rather than being fetched after it. `players`
 * keeps REPLICA IDENTITY FULL (0020), so every event — insert, update, delete —
 * carries the whole row already; going back to ask for it turned one seat write
 * into a REST round trip and a store write on every client in the room, which
 * on a four-handed table is where an opponent's presence blip cost everybody a
 * dropped frame mid-hop.
 *
 * `unknown` means the payload didn't parse (a column set we don't model, a
 * partial row): the subscriber falls back to a full refetch, which is what it
 * used to do unconditionally.
 */
export type LobbyEvent =
  | { type: "seat"; row: LobbyPlayer }
  | { type: "gone"; id: string }
  | { type: "unknown" };

/**
 * A die the server rolled, delivered on its own rather than inside a state
 * write. Folding tables stop writing the roll (the die is re-derivable from
 * the unchanged version), so this is how everyone else at the table learns
 * what was rolled, at the moment it was rolled.
 */
export interface RollPayload {
  die: number;
  /** The seat that rolled — a handle, matching state.currentTurnPlayerId. */
  playerId: string;
  /** The state_version the roll was made at, still unwritten. */
  v: number;
}

/** Somebody in the room is typing. */
export interface TypingPayload {
  fromUserId: string;
}

export interface GameSubscription {
  onGame: (row: GameRow) => void;
  onLobby: (event: LobbyEvent) => void;
  onChat?: (payload: ChatPayload) => void;
  onTyping?: (payload: TypingPayload) => void;
  /** A die rolled on a folding table. Absent on unfolded tables. */
  onRoll?: (payload: RollPayload) => void;
  /** The socket dropped and rejoined: row updates in the gap were lost, not
   *  queued — the subscriber must refetch to catch up. */
  onReconnect?: () => void;
}

/** Subscribe to a game's row changes (state sync), its players (lobby), and chat.
 *
 *  Private channel: joining and sending are both gated by RLS on
 *  realtime.messages (0037), which asks is_game_participant — the same check
 *  behind the games/players read policies. Without it the topic is open to
 *  anyone holding the publishable key who knows the game id, and the id is not
 *  a secret. supabase-js keeps the socket's JWT current on auth state change,
 *  so nothing here has to call realtime.setAuth by hand. */
export function subscribeGame(gameId: string, handlers: GameSubscription): RealtimeChannel {
  if (!OnlineAccount.allows(gameId)) throw new GameReleasedError();
  const supabase = getSupabase();
  let everSubscribed = false;
  return supabase
    .channel(`game:${gameId}`, { config: { private: true } })
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "games", filter: `id=eq.${gameId}` },
      (payload) => handlers.onGame(payload.new as GameRow),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "players", filter: `game_id=eq.${gameId}` },
      (payload) => handlers.onLobby(lobbyEvent(payload)),
    )
    .on("broadcast", { event: "chat" }, (msg) => handlers.onChat?.(msg.payload as ChatPayload))
    .on("broadcast", { event: "typing" }, (msg) => handlers.onTyping?.(msg.payload as TypingPayload))
    .on("broadcast", { event: "roll" }, (msg) => handlers.onRoll?.(msg.payload as RollPayload))
    .subscribe((status) => {
      // Fires SUBSCRIBED again on every automatic rejoin after a drop.
      if (status !== "SUBSCRIBED") return;
      if (everSubscribed) handlers.onReconnect?.();
      everSubscribed = true;
    });
}

/**
 * Send a reaction/message to the room, via the server.
 *
 * Deliberately NOT a channel.send: clients have no insert on realtime.messages
 * (0037), so the only sender on this topic is the `chat` op, which stamps
 * fromUserId from the verified JWT. That is what makes the sender on an
 * incoming payload mean anything — a client that broadcast its own identity
 * could claim to be any player at the table.
 *
 * Rejects when the server didn't take it. The caller has already echoed the
 * message locally, so it marks that copy as not sent; a failed send is not worth
 * an error dialog mid-game. Senders don't receive their own message back.
 */
export async function sendChat(gameId: string, kind: ChatPayload["kind"], value: string): Promise<void> {
  await callGame("chat", { gameId, kind, value });
}

/** Tell the room that this player is typing. Who it is comes from the server, as with sendChat. */
export async function sendTyping(gameId: string): Promise<void> {
  await callGame("typing", { gameId });
}

/** Read a players-table realtime payload as a lobby event. */
function lobbyEvent(payload: {
  eventType: string;
  new?: Record<string, unknown>;
  old?: Record<string, unknown>;
}): LobbyEvent {
  if (payload.eventType === "DELETE") {
    const id = payload.old?.id;
    return typeof id === "string" ? { type: "gone", id } : { type: "unknown" };
  }
  const row = toLobbyPlayer(payload.new);
  return row ? { type: "seat", row } : { type: "unknown" };
}

/** Pick a LobbyPlayer out of a raw row, or null if it isn't one. Deliberately
 *  field-by-field: a realtime payload carries every column of the table, and
 *  the extras must not leak into a value that gets compared for equality. */
function toLobbyPlayer(raw: unknown): LobbyPlayer | null {
  const r = raw as Record<string, unknown> | undefined;
  if (!r || typeof r.id !== "string" || typeof r.user_id !== "string" || typeof r.seat !== "number") {
    return null;
  }
  if (typeof r.color !== "string") return null;
  return {
    id: r.id,
    user_id: r.user_id,
    color: r.color as Color,
    seat: r.seat,
    is_host: !!r.is_host,
    is_connected: !!r.is_connected,
    is_bot: !!r.is_bot,
    rematch_vote: (r.rematch_vote as LobbyPlayer["rematch_vote"]) ?? null,
    rematch_voted_at: (r.rematch_voted_at as string | null) ?? null,
  };
}

/** Do these two seat lists say the same thing? Used to drop a lobby write that
 *  changes nothing — a presence heartbeat re-upserting the same row used to
 *  hand React a fresh array and re-render the whole game screen for it. */
export function lobbyEqual(a: LobbyPlayer[], b: LobbyPlayer[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((x, i) => {
    const y = b[i]!;
    return (
      x.id === y.id &&
      x.user_id === y.user_id &&
      x.color === y.color &&
      x.seat === y.seat &&
      x.is_host === y.is_host &&
      x.is_connected === y.is_connected &&
      x.is_bot === y.is_bot &&
      (x.rematch_vote ?? null) === (y.rematch_vote ?? null) &&
      (x.rematch_voted_at ?? null) === (y.rematch_voted_at ?? null)
    );
  });
}

export function unsubscribe(channel: RealtimeChannel): void {
  getSupabase().removeChannel(channel);
}


/** A receipt is proof of this transaction, independent of spending or other credits. */
export async function getGemPurchaseDelivery(receipt: import("../lib/purchases").GemReceipt): Promise<number | null> {
  if (await ensureSignedIn() !== receipt.userId) return null;
  const { data, error } = await getSupabase().from("iap_purchases")
    .select("gems")
    .eq("user_id", receipt.userId)
    .eq("product_id", receipt.productId)
    .eq("provider_txn_id", receipt.transactionId)
    .eq("status", "credited")
    .eq("fulfillment_verified", true)
    .maybeSingle();
  if (error) throw error;
  // Recheck after I/O: an auth transition must not adopt another user's receipt.
  if (await ensureSignedIn() !== receipt.userId) return null;
  return typeof data?.gems === "number" ? data.gems : null;
}


export async function setProductAnalyticsConsent(enabled: boolean): Promise<void> {
  await ensureSignedIn();
  const { error } = await getSupabase().rpc("set_product_analytics_consent", { p_enabled: enabled });
  if (error) throw error;
}
export async function recordProductEvent(name: import("../lib/analytics").ProductEvent, key: string): Promise<void> {
  // Do not create accounts merely to collect analytics.
  const { data } = await getSupabase().auth.getSession();
  if (!data.session) return;
  const { error } = await getSupabase().rpc("record_product_event", { p_name: name, p_key: key });
  if (error) throw error;
}

/** Gifts this player has not read yet, oldest first (0104). Reads the table
 *  directly: row-level security limits it to the player's own. Null when this
 *  phone has no account yet: there is nobody to ask for, and asking must not
 *  create one. */
export async function getGiftNotes(): Promise<import("../lib/gifts").GiftNote[] | null> {
  const { data: auth } = await getSupabase().auth.getSession();
  if (!auth.session) return null;
  const { data, error } = await getSupabase()
    .from("gift_notes")
    .select("id, title, message, signature, coins, gems")
    .eq("user_id", auth.session.user.id)
    .is("seen_at", null)
    .order("created_at", { ascending: true })
    .limit(5);
  if (error) throw error;
  return data ?? [];
}

export async function markGiftSeen(id: string): Promise<void> {
  const { error } = await getSupabase().rpc("gift_note_seen", { p_id: id });
  if (error) throw error;
}
