/**
 * Currency display maths. The truncation rule is load-bearing: a pill that
 * rounds 9,999 up to "10K" overstates what the player can spend.
 */

import { describe, expect, it } from "vitest";
import { formatCompact, formatExact, NAME_MAX, shortDate, shortName } from "../src/lib/format";

describe("formatCompact", () => {
  it("shows small balances exactly", () => {
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(1)).toBe("1");
    expect(formatCompact(999)).toBe("999");
  });

  it("compacts thousands with one truncated decimal", () => {
    expect(formatCompact(1000)).toBe("1K");
    expect(formatCompact(1049)).toBe("1K");
    expect(formatCompact(1050)).toBe("1K"); // 1.05 truncates to 1.0 → "1K"
    expect(formatCompact(1100)).toBe("1.1K");
    expect(formatCompact(1234)).toBe("1.2K");
    expect(formatCompact(347750)).toBe("347.7K");
  });

  it("never rounds up past what the player has", () => {
    expect(formatCompact(9999)).toBe("9.9K");
    expect(formatCompact(999999)).toBe("999.9K");
    expect(formatCompact(1999999)).toBe("1.9M");
  });

  it("compacts millions and billions", () => {
    expect(formatCompact(1_000_000)).toBe("1M");
    expect(formatCompact(3_500_000)).toBe("3.5M");
    expect(formatCompact(1_234_567)).toBe("1.2M");
    expect(formatCompact(2_000_000_000)).toBe("2B");
  });

  it("drops trailing .0", () => {
    expect(formatCompact(2000)).toBe("2K");
    expect(formatCompact(5_000_000)).toBe("5M");
  });

  it("is defensive about null and negatives", () => {
    expect(formatCompact(null)).toBe("0");
    expect(formatCompact(undefined)).toBe("0");
    expect(formatCompact(Number.NaN)).toBe("0");
    expect(formatCompact(-1234)).toBe("-1.2K");
  });
});

describe("formatExact", () => {
  it("adds thousands separators", () => {
    expect(formatExact(0)).toBe("0");
    expect(formatExact(999)).toBe("999");
    expect(formatExact(1000)).toBe("1,000");
    expect(formatExact(347750)).toBe("347,750");
    expect(formatExact(1234567)).toBe("1,234,567");
  });

  it("is defensive about null and negatives", () => {
    expect(formatExact(null)).toBe("0");
    expect(formatExact(-1234)).toBe("-1,234");
  });
});

describe("shortName", () => {
  it("leaves names that fit alone", () => {
    expect(shortName("Bishal")).toBe("Bishal");
    expect(shortName("a".repeat(NAME_MAX))).toBe("a".repeat(NAME_MAX));
  });

  it("cuts long names to the limit, ellipsis included", () => {
    expect(shortName("guest575794")).toBe("guest5757…");
    expect(Array.from(shortName("x".repeat(40)))).toHaveLength(NAME_MAX);
  });

  it("never splits an emoji, and trims stray spaces", () => {
    expect(shortName("😀😀😀😀😀😀😀😀😀😀😀")).toBe("😀😀😀😀😀😀😀😀😀…");
    expect(shortName("  Sam  ")).toBe("Sam");
  });
});

describe("shortDate", () => {
  const day = Date.UTC(2026, 11, 14, 12);

  it("says the month in the player's language", () => {
    expect(shortDate(day, "en", "UTC")).toBe("Dec 14");
    expect(shortDate(day, "es", "UTC")).toBe("14 dic");
  });

  it("keeps the digits 0 to 9 where the language has its own", () => {
    for (const locale of ["ne", "bn", "hi", "ur"]) expect(shortDate(day, locale, "UTC"), locale).toContain("14");
    // Every digit, in the two that bring their own.
    for (const locale of ["ne", "bn"]) for (let d = 1; d <= 31; d++) expect(shortDate(Date.UTC(2026, 11, d), locale, "UTC").match(/[0-9]+/)?.[0], `${locale} ${d}`).toBe(String(d));
  });
});
