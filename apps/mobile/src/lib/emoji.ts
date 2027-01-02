/**
 * The reaction-emoji registry: our own 3D set (drawn by
 * scripts/emoji3d/render.mjs) plus the per-emoji arrival sound. The chat wire
 * carries the emoji ID in `value` (kind: "reaction"); anything unknown —
 * including raw unicode from older builds — falls back via the legacy map,
 * and failing that renders as plain text so no client version ever breaks. A
 * build older than an emoji shows its ID, so an ID has to read as a word.
 */

import type { StringKey } from "../i18n";
import type { SoundName } from "./sound";

export interface EmojiSpec {
  id: string;
  /** The emoji at rest (require() module id): the strip, and reduced motion. */
  still: number;
  /** Its 30 frames of movement on one picture. See lib/emojiFrames. */
  sheet: number;
  /** Arrival sound played on the receiving devices. */
  sound: SoundName;
  /** What a screen reader says. */
  label: StringKey;
}

// In the strip's order. The first eight are where players already look for them,
// so new ones go at the end.
export const EMOJIS: EmojiSpec[] = [
  { id: "laugh", still: require("../../assets/images/emoji/laugh.webp"), sheet: require("../../assets/images/emoji/laugh-move.webp"), sound: "laugh", label: "react.laughing" },
  { id: "cry", still: require("../../assets/images/emoji/cry.webp"), sheet: require("../../assets/images/emoji/cry-move.webp"), sound: "crying", label: "react.crying" },
  { id: "tease", still: require("../../assets/images/emoji/tease.webp"), sheet: require("../../assets/images/emoji/tease-move.webp"), sound: "tease", label: "react.teasing" },
  { id: "angry", still: require("../../assets/images/emoji/angry.webp"), sheet: require("../../assets/images/emoji/angry-move.webp"), sound: "angry", label: "react.angry" },
  { id: "shock", still: require("../../assets/images/emoji/shock.webp"), sheet: require("../../assets/images/emoji/shock-move.webp"), sound: "shock", label: "react.shocked" },
  { id: "cheer", still: require("../../assets/images/emoji/cheer.webp"), sheet: require("../../assets/images/emoji/cheer-move.webp"), sound: "cheer", label: "react.celebrating" },
  { id: "thumbs", still: require("../../assets/images/emoji/thumbs.webp"), sheet: require("../../assets/images/emoji/thumbs-move.webp"), sound: "thumbs", label: "react.thumbsUp" },
  { id: "gg", still: require("../../assets/images/emoji/gg.webp"), sheet: require("../../assets/images/emoji/gg-move.webp"), sound: "gg", label: "results.goodGame" },
  { id: "worried", still: require("../../assets/images/emoji/worried.webp"), sheet: require("../../assets/images/emoji/worried-move.webp"), sound: "worried", label: "react.worried" },
  { id: "please", still: require("../../assets/images/emoji/please.webp"), sheet: require("../../assets/images/emoji/please-move.webp"), sound: "please", label: "react.please" },
  { id: "six", still: require("../../assets/images/emoji/six.webp"), sheet: require("../../assets/images/emoji/six-move.webp"), sound: "luckySix", label: "react.luckySix" },
  { id: "fire", still: require("../../assets/images/emoji/fire.webp"), sheet: require("../../assets/images/emoji/fire-move.webp"), sound: "fire", label: "react.onFire" },
  { id: "cool", still: require("../../assets/images/emoji/cool.webp"), sheet: require("../../assets/images/emoji/cool-move.webp"), sound: "cool", label: "react.cool" },
  { id: "sneaky", still: require("../../assets/images/emoji/sneaky.webp"), sheet: require("../../assets/images/emoji/sneaky-move.webp"), sound: "sneaky", label: "react.sneaky" },
  { id: "eyeroll", still: require("../../assets/images/emoji/eyeroll.webp"), sheet: require("../../assets/images/emoji/eyeroll-move.webp"), sound: "eyeroll", label: "react.ohComeOn" },
  { id: "dizzy", still: require("../../assets/images/emoji/dizzy.webp"), sheet: require("../../assets/images/emoji/dizzy-move.webp"), sound: "dizzy", label: "react.dizzy" },
  { id: "sleepy", still: require("../../assets/images/emoji/sleepy.webp"), sheet: require("../../assets/images/emoji/sleepy-move.webp"), sound: "sleepy", label: "react.sleepy" },
  { id: "love", still: require("../../assets/images/emoji/love.webp"), sheet: require("../../assets/images/emoji/love-move.webp"), sound: "love", label: "react.loveIt" },
];

// Maps, not objects: both are looked up with a value another player sent, and an
// object also answers to "__proto__" and "constructor".
const EMOJI_BY_ID = new Map(EMOJIS.map((e) => [e.id, e]));

/** Reactions sent by builds that predate the sprite set (raw unicode). */
const LEGACY = new Map([
  ["😂", "laugh"],
  ["😭", "cry"],
  ["👍", "thumbs"],
  ["🔥", "fire"],
  ["😡", "angry"],
  ["🎉", "cheer"],
]);

/** Sprite for a wire value, or null when it should render as plain text. */
export function resolveEmoji(value: string): EmojiSpec | null {
  return EMOJI_BY_ID.get(value) ?? EMOJI_BY_ID.get(LEGACY.get(value) ?? "") ?? null;
}
