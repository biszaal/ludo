/**
 * What the Account page and its windows know, apart from how they are drawn: whether a name
 * can still be changed, what the account's door says, and how the games add up. Pure, so it
 * is tested in Node (__tests__/accountCard.test.ts).
 */

import type { AuthIdentity } from "./auth";
import type { SkeletonView } from "./loadPhase";
import type { MyProfile } from "../net/api";
import type { MatchMode } from "../store/statsStore";

/** Mirrors makeGuestName() and 0030's trigger: a rename off one of these is the first
 *  pick, not a change, and must not spend the allowance. */
const GUEST_NAME = /^guest[0-9]{6}$/;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface NameInput {
  /** What the text field holds. */
  draft: string;
  /** The player has typed in it. Until then the draft only mirrors the name they hold. */
  edited: boolean;
  /** The server's answer. Null while it loads, and when it can't be reached. */
  mine: Pick<MyProfile, "displayName" | "nameChangedAt"> | null;
  /** The name on this phone. */
  displayName: string;
}

export interface NameState {
  /** The name that is already theirs. */
  current: string;
  guest: boolean;
  /** Their one change has been used. */
  locked: boolean;
  /** The draft is a name they are trying to get. Only then is it asked whether it is free. */
  claiming: boolean;
  /** Saving it uses the one change. */
  spends: boolean;
}

export function nameState({ draft, edited, mine, displayName }: NameInput): NameState {
  // The server decides. After an account is restored the phone still holds a guest name
  // while the server has the real one, so the two differ with nobody having typed. Until
  // it has answered nothing is locked: a failed read must not close the field.
  const current = mine?.displayName || displayName;
  const guest = GUEST_NAME.test(current);
  const locked = !!mine?.nameChangedAt && !guest;
  const claiming = edited && !same(draft, current);
  return { current, guest, locked, claiming, spends: claiming && !guest && !locked };
}

/** What the account's door says. It never offers to save an account that may be saved. */
export type AccountDoor = "wait" | "failed" | "guest" | "saved";

export function accountDoor(identity: AuthIdentity | null, phase: SkeletonView): AccountDoor {
  if (identity) return identity.isGuest ? "guest" : "saved";
  return phase === "stalled" ? "failed" : "wait";
}

/** Pass & play counts as games, but has no "you" who could win one. */
export function gameTotals(totals: Record<MatchMode, { played: number; won: number }>): { games: number; wins: number; rate: number | null } {
  const could = totals.ai.played + totals.online.played;
  const wins = totals.ai.won + totals.online.won;
  return { games: could + totals.pass.played, wins, rate: could > 0 ? Math.round((wins / could) * 100) : null };
}

const MINUTE = 60_000;

export type Ago = { unit: "now" | "min" | "hour" | "day" | "date"; n: number };

/** "date" from a week on. A game from the future was played before the phone's clock was moved. */
export function howLongAgo(at: number, now: number): Ago {
  const mins = Math.floor((now - at) / MINUTE);
  if (mins < 1) return { unit: "now", n: 0 };
  if (mins < 60) return { unit: "min", n: mins };
  const hours = Math.floor(mins / 60);
  if (hours < 24) return { unit: "hour", n: hours };
  const days = Math.floor(hours / 24);
  return days < 7 ? { unit: "day", n: days } : { unit: "date", n: 0 };
}
