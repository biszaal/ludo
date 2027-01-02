/**
 * Number display shared by every currency surface. Pills show the compact
 * form; the sheet a pill opens shows the exact form — tapping is how the
 * player asks "how much exactly?".
 */

/**
 * Compact wallet form: exact below 1000, then 1.2K / 3.5M / 1B. One decimal,
 * TRUNCATED never rounded up — a wallet pill must never overstate spendable
 * balance (9,999 → "9.9K", not "10K"). Trailing ".0" is dropped (2K, not 2.0K).
 */
export function formatCompact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "0";
  if (n < 0) return `-${formatCompact(-n)}`;
  if (n < 1000) return String(Math.floor(n));
  const units: [number, string][] = [
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "K"],
  ];
  for (const [div, suffix] of units) {
    if (n >= div) {
      const scaled = Math.floor((n / div) * 10) / 10; // one decimal, truncated
      const text = scaled % 1 === 0 ? String(scaled) : scaled.toFixed(1);
      return `${text}${suffix}`;
    }
  }
  return String(Math.floor(n));
}

/**
 * Exact form with thousands separators (347,750) for sheet balance lines.
 *
 * Grouping is `toLocaleString`'s job — Hermes ships Intl on both platforms at
 * this RN version. Pinned to en-US so a phone set to a comma-decimal locale
 * still renders the separator the rest of the UI is laid out for.
 */
export function formatExact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "0";
  return Math.trunc(n).toLocaleString("en-US");
}

/**
 * A day, short, in the player's language ("14 Dec"). The digits are always 0 to 9, as in
 * every text of the app: left alone, Nepali and Bengali dates bring their own. Swapped
 * here because iOS ignores `numberingSystem` for Nepali.
 */
export function shortDate(at: number, locale: string, timeZone?: string): string {
  const day = new Date(at).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone });
  return day.replace(/[\u0966-\u096F\u09E6-\u09EF]/g, (digit) => String((digit.charCodeAt(0) - 6) % 16));
}

/** Longest player name shown in game chrome before it is cut. */
export const NAME_MAX = 10;

/**
 * One cut for a player's name everywhere in a match. The seat chip clipped at
 * its own width ("guest5757…") while the status line clipped at a wider one
 * ("Waiting for guest575794…"), so the same player wore two names a few
 * centimetres apart. Both now cut here, at NAME_MAX characters counted by code
 * point (an emoji is never split in half), with the ellipsis inside the limit.
 */
export function shortName(name: string, max = NAME_MAX): string {
  const chars = Array.from(name.trim());
  return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("")}…`;
}
