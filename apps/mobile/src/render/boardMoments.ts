/**
 * The moments a board celebrates: a capture, a pawn leaving the yard, a pawn
 * getting home, and your turn coming round. Which ones just happened, where,
 * and how long to wait so each plays as the pawn lands.
 *
 * Pure (no react-native, no Skia) so the timing is testable in Node.
 * BoardMoments.tsx draws them.
 */

import type { Color, GameState, TokenPosition } from "@ludo/engine";
import type { EffectsTier } from "../lib/motionTier";
import { mulberry32 } from "./pipShapes";
import { originsFromLastAction, positionKey, touchdownMs } from "./waypoints";

export type MomentKind = "capture" | "exit" | "home" | "turn";

export interface BoardMoment {
  kind: MomentKind;
  /** Whose colour it is drawn in: the captured pawn's, or the pawn's / seat's own. */
  color: Color;
  /** The cell it happens on. Unused by "home" (the centre) and "turn" (the yard). */
  position: TokenPosition;
  /** From the state landing to the pawn touching down. */
  delayMs: number;
  /** This phone's player took part (always true on a shared phone). */
  mine: boolean;
}

/** How long each one lasts once it starts. */
export const MOMENT_MS: Record<MomentKind, number> = { capture: 480, exit: 380, home: 620, turn: 700 };

/** The last move's pawn, where it came from and when it lands; null if the
 *  last action was not a move. The same reading Board animates from. */
function lastMove(state: GameState) {
  const origins = originsFromLastAction(state);
  if (origins.size === 0) return null;
  const { tokenId, to, captures = [] } = state.lastAction!.payload as {
    tokenId: string;
    to: TokenPosition;
    captures?: string[];
  };
  const token = state.tokens.find((t) => t.id === tokenId);
  const from = origins.get(tokenId);
  if (!token || from === undefined) return null;
  return { token, from, to, captures, landsMs: touchdownMs(token.color, from, to) };
}

/**
 * What `prev -> next` has to celebrate. `me` is this phone's colour, undefined
 * when players share it.
 */
export function momentsBetween(prev: GameState | null, next: GameState, me: Color | undefined): BoardMoment[] {
  if (!prev || prev === next || prev.gameId !== next.gameId || prev.status !== "active") return [];
  const out: BoardMoment[] = [];
  const isMe = (color: Color) => me === undefined || me === color;

  // A reconnect can deliver a state whose last action already played, so the
  // pawn has to have moved between these two states as well.
  const last = lastMove(next);
  const before = last && prev.tokens.find((t) => t.id === last.token.id);
  const moved = last && before && positionKey(before.position) !== positionKey(last.to) ? last : null;
  if (moved) {
    const { token, from, to, captures, landsMs } = moved;
    const hit = next.tokens.find((t) => captures.includes(t.id));
    if (from === "home" && to !== "finished") {
      out.push({ kind: "exit", color: token.color, position: to, delayMs: landsMs, mine: isMe(token.color) });
    }
    // One per cell, however many pawns were standing on it.
    if (hit) {
      out.push({ kind: "capture", color: hit.color, position: to, delayMs: landsMs, mine: isMe(token.color) || isMe(hit.color) });
    }
    if (to === "finished") {
      out.push({ kind: "home", color: token.color, position: to, delayMs: landsMs, mine: isMe(token.color) });
    }
  }

  // Every seat moves at once in Frenzy: only your own, and there is no turn.
  if (next.frenzy) return out.filter((m) => m.mine);

  if (next.status === "active" && next.currentTurnPlayerId !== prev.currentTurnPlayerId) {
    const seat = next.players.find((p) => p.id === next.currentTurnPlayerId);
    if (seat && isMe(seat.color)) {
      out.push({ kind: "turn", color: seat.color, position: "home", delayMs: moved?.landsMs ?? 0, mine: true });
    }
  }
  return out;
}

/** A moment on the board, from the state that brought it until it has played. */
export interface LiveMoment extends BoardMoment {
  id: number;
  endsAt: number;
}

/** What the board is showing, and the state it last looked at. */
export interface MomentTrail {
  state: GameState;
  live: readonly LiveMoment[];
  /** The ones this very state brought. */
  fresh: readonly LiveMoment[];
  nextId: number;
}

const NO_MOMENTS: readonly LiveMoment[] = [];

/** A board that has just appeared: nothing to celebrate, whatever its state says. */
export function startTrail(state: GameState): MomentTrail {
  return { state, live: NO_MOMENTS, fresh: NO_MOMENTS, nextId: 1 };
}

/**
 * Fold a new state in. Effects still playing stay, because the next roll often
 * lands in the middle of one; finished ones go. `live` keeps its identity when
 * nothing changed, so the layers drawing it do not re-render.
 */
export function advanceTrail(trail: MomentTrail, state: GameState, me: Color | undefined, now: number): MomentTrail {
  const kept = trail.state.gameId === state.gameId ? trail.live.filter((m) => m.endsAt > now) : NO_MOMENTS;
  const found = momentsBetween(trail.state, state, me);
  const fresh = found.length
    ? found.map((m, i) => ({ ...m, id: trail.nextId + i, endsAt: now + m.delayMs + MOMENT_MS[m.kind] }))
    : NO_MOMENTS;
  const same = fresh.length === 0 && kept.length === trail.live.length;
  return { state, live: same ? trail.live : [...kept, ...fresh], fresh, nextId: trail.nextId + fresh.length };
}

/** The seat whose pawn is walking home in this state and when it gets there, so
 *  the seat's counter can change as the pawn lands instead of before it. */
export function homeArrival(state: GameState): { color: Color; ms: number } | null {
  const last = lastMove(state);
  return last && last.to === "finished" ? { color: last.token.color, ms: last.landsMs } : null;
}

/** When to nudge the board, or null for no nudge. Strong phones only, and only
 *  for a capture this player made or suffered. */
export function nudgeDelay(moments: readonly BoardMoment[], tier: EffectsTier): number | null {
  if (tier !== "full") return null;
  return moments.find((m) => m.kind === "capture" && m.mine)?.delayMs ?? null;
}

/** One spark's resting place and size, as shares of the effect's reach. */
export interface MomentSpark {
  x: number;
  y: number;
  r: number;
}

function plan(count: number, seed: number): readonly MomentSpark[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: count }, (_u, i) => {
    const angle = (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
    const reach = 0.6 + rnd() * 0.4;
    return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, r: 0.045 + rnd() * 0.035 };
  });
}

// Laid out once, at load: an effect that plays in the middle of a hop must not
// also be doing arithmetic for its sparks.
const NO_SPARKS: readonly MomentSpark[] = [];
const SPARKS: Record<EffectsTier, Partial<Record<MomentKind, readonly MomentSpark[]>>> = {
  full: { capture: plan(14, 11), home: plan(12, 23) },
  light: { capture: plan(6, 11) },
  still: {},
};

export function sparksFor(kind: MomentKind, tier: EffectsTier): readonly MomentSpark[] {
  return SPARKS[tier][kind] ?? NO_SPARKS;
}
