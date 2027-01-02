/**
 * The arithmetic behind the in-game chat: how long a bubble stays, how tall the
 * sheet may be, how messages group, and what the turn clock in the sheet's
 * header reads.
 *
 * Pure (no react-native), so the Node suite can pin the numbers.
 */

import type { ChatEvent } from "./chat";
import { LOW_CLOCK } from "./clockSteps";

// --- Bubbles ------------------------------------------------------------------

/** An emoji reads at a glance; the time does not depend on which one. */
export const BUBBLE_REACTION_MS = 2600;
const BUBBLE_MIN_MS = 3000;
const BUBBLE_MAX_MS = 7000;
const BUBBLE_OWN_MIN_MS = 2200;

/**
 * How long a bubble stays fully visible. Text is held for as long as it takes to
 * notice and read, inside limits; the player's own clears sooner, since they
 * know what it says and it is covering their side of the board.
 */
export function bubbleHoldMs(kind: ChatEvent["kind"], text: string, own: boolean): number {
  if (kind === "reaction") return BUBBLE_REACTION_MS;
  const read = Math.min(BUBBLE_MAX_MS, Math.max(BUBBLE_MIN_MS, 2200 + 60 * text.length));
  return own ? Math.max(BUBBLE_OWN_MIN_MS, Math.round(read * 0.6)) : read;
}

/** What is left of that time. None, once it has been up long enough: a new screen does not say it again. */
export function bubbleLeftMs({ kind, text, own, at, now }: { kind: ChatEvent["kind"]; text: string; own: boolean; at: number; now: number }): number {
  return Math.max(0, bubbleHoldMs(kind, text, own) - Math.max(0, now - at));
}

// --- The sheet ----------------------------------------------------------------

/** Heights of the rows that never scroll away. ChatSheet draws them at these. */
export const CHAT_HEADER = 46;
export const CHAT_COMPOSER = 52;
export const CHAT_QUICK_ROW = 47;
/** How long chat takes to get out of the way. What the player asked for on the way out (a
 *  roll, a quick text) waits for it, so they see it happen. */
export const CHAT_CLOSE_MS = 260;
/** The list never gets less than about two messages, if the screen has it. */
const CHAT_LIST_MIN = 84;

/** Share of the room above the keyboard the sheet takes; the game keeps the rest. */
const SHARE_OF_FREE = 0.6;
/** In a waiting room, where a whole table has to stay in sight above it. */
export const ROOM_SHARE = 0.5;
/** Cap on the share of the whole window, which is what decides it keyboard down. */
const SHARE_OF_WINDOW = 0.52;

interface SheetRoom {
  windowHeight: number;
  insetTop: number;
  insetBottom: number;
  /** 0 when the keyboard is down. */
  keyboardHeight: number;
  /** Of the room above the keyboard. */
  share?: number;
}

/**
 * The sheet's height above the keyboard, or above the bottom of the window when
 * the keyboard is down (there it includes the home-bar inset). It never reaches
 * into the status bar.
 *
 * One formula for every keyboard position rather than one per state, so the
 * sheet can follow the keyboard frame by frame and never jump between two sizes.
 */
export function chatSheetHeight({ windowHeight, insetTop, insetBottom, keyboardHeight, share }: SheetRoom): number {
  "worklet";
  const free = Math.max(0, windowHeight - insetTop - keyboardHeight);
  const wanted = Math.min(free * (share ?? SHARE_OF_FREE), windowHeight * SHARE_OF_WINDOW);
  const inset = Math.max(0, insetBottom - keyboardHeight);
  const least = CHAT_HEADER + CHAT_COMPOSER + CHAT_QUICK_ROW + CHAT_LIST_MIN + inset;
  return Math.round(Math.min(free, Math.max(wanted, least)));
}

// --- The message list -----------------------------------------------------------

/** How far off the newest message still counts as reading it, in points. */
export const NEWEST_SLOP = 24;

export interface TranscriptRow {
  event: ChatEvent;
  /** First of a run from the same sender: this row carries the name. */
  first: boolean;
}

/** The texts, in order. Emoji only ever show as bubbles. */
export function transcript(events: readonly ChatEvent[]): TranscriptRow[] {
  const rows: TranscriptRow[] = [];
  for (const event of events) {
    if (event.kind !== "text") continue;
    rows.push({ event, first: rows[rows.length - 1]?.event.fromUserId !== event.fromUserId });
  }
  return rows;
}

/** What the message bar shows: the newest text from somebody else, while unread. */
export function latestUnread(events: readonly ChatEvent[], myUserId: string | null, unread: number): ChatEvent | null {
  if (unread <= 0) return null;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.kind === "text" && e.fromUserId !== myUserId) return e;
  }
  return null;
}

// --- The turn clock in the header -------------------------------------------------

/** Time left on a turn that started at `startedAt` (ms) and lasts `seconds`. */
export function turnLeft({ startedAt, seconds, now }: { startedAt: number; seconds: number; now: number }): {
  seconds: number;
  fraction: number;
} {
  const left = Math.min(seconds, Math.max(0, seconds - (now - startedAt) / 1000));
  return { seconds: Math.ceil(left), fraction: seconds > 0 ? left / seconds : 0 };
}

export function isLowOnTime(fraction: number): boolean {
  "worklet";
  return fraction <= LOW_CLOCK;
}
