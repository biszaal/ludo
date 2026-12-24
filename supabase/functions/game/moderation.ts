/**
 * Word filtering for the one place players type free text at each other.
 *
 * Scope, honestly stated: this is a word filter, not a moderation system. It
 * catches the lazy case — someone typing a slur into a 80-character box during
 * a game — and it will not catch a determined author, because no list can.
 * The other two halves of the job live elsewhere and matter more: a report path
 * that a human reads (`player_reports`, 0056) and a block that takes effect
 * immediately for the person who pressed it (opReportPlayer + the client's mute
 * filter). Store policy asks for all three, and so does anyone playing.
 *
 * Masking, not rejecting. A refusal tells the sender exactly which word tripped
 * the filter, which is a free oracle for probing it, and it punishes the
 * innocent collision ("Scunthorpe") with a message that never sends. Masking
 * degrades: the sentence still arrives, the word does not.
 */

/**
 * Terms we mask. Deliberately short and general — slurs plus the strongest
 * profanity, not a list that tries to police tone.
 *
 * Written lowercase, letters only, in their normal spelling. A doubled letter
 * counts: see `isBlockedWord`.
 */
export const BLOCKED_WORDS = [
  "fuck", "fucker", "fucking", "motherfucker", "shit", "bullshit", "bitch",
  "cunt", "whore", "slut", "wanker", "bastard", "asshole", "arsehole",
  "dickhead", "prick", "twat", "pussy",
  // Slurs. The reason this list exists at all.
  "nigger", "nigga", "faggot", "fag", "retard", "retarded", "tranny",
  "chink", "spic", "kike", "paki", "wetback", "coon",
  "rape", "rapist",
];

/** Common character substitutions, so `sh1t` and `fu(k` normalise like the word. */
const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "6": "g", "7": "t",
  "8": "b", "9": "g", "@": "a", "$": "s", "!": "i", "|": "i", "(": "c", "*": "",
};

/** Substitute leet characters, then drop everything that is not a letter (so
 *  `f.u.c.k` and `f u c k`'s glued form collapse). */
function lettersOf(token: string): string {
  return [...token.toLowerCase()].map((c) => LEET[c] ?? c).join("").replace(/[^a-z]/g, "");
}

/** Reduce one token to its squeezed spelling: letters only, and runs of the same
 *  letter cut to one, so `fuuuuck` and `fuck` are the same thing. */
export function normalise(token: string): string {
  return lettersOf(token).replace(/(.)\1+/g, "$1");
}

/** Runs of one letter: "nigga" -> ["n", "i", "gg", "a"]. */
const runs = (letters: string): string[] => letters.match(/(.)\1*/g) ?? [];

/** Squeezed spelling -> how long each run is in the words that squeeze to it. */
const BLOCKED = new Map<string, number[][]>();
for (const word of BLOCKED_WORDS) {
  const key = normalise(word);
  BLOCKED.set(key, [...(BLOCKED.get(key) ?? []), runs(word).map((r) => r.length)]);
}

/**
 * Is this one token a blocked term? Exported for the test, and for the client
 * if it ever wants to grey the send button rather than mask after the fact.
 *
 * Every letter may be stretched, but not shortened: the squeezed spelling finds
 * the word, and each run must then be at least as long as the word's own. That
 * is what tells a slur with a double g from the country with one.
 *
 * Read twice, because "!" and "(" are letters inside a word and punctuation
 * around it: once as typed (`pak!`, `(unt`), once without the punctuation at
 * either end (`fuck!`, `(shit)`).
 */
export function isBlockedWord(token: string): boolean {
  const bare = token.replace(/^[^\p{L}\p{N}@$]+|[^\p{L}\p{N}@$]+$/gu, "");
  return matchesList(token) || matchesList(bare);
}

function matchesList(token: string): boolean {
  const n = normalise(token);
  if (n.length < 3) return false; // too short to be anything but a false positive
  const typed = runs(lettersOf(token));
  return (BLOCKED.get(n) ?? []).some((lengths) => lengths.every((min, i) => typed[i]!.length >= min));
}

/**
 * Mask blocked terms in a message, preserving everything else exactly.
 *
 * Tokenised on runs of non-space so punctuation travels with its word — that is
 * what lets `f.u.c.k` and `fuck!` both be caught. The mask is
 * as long as the token it replaced, so the line does not visibly change shape.
 */
export function maskProfanity(text: string): string {
  return text.replace(/\S+/g, (token) => (isBlockedWord(token) ? "*".repeat(token.length) : token));
}
