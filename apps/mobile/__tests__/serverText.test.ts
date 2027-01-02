/**
 * Every message the game server can answer with is known to the app.
 *
 * The server only speaks English (see lib/serverText). This reads its code and the
 * database functions, so a message added there without a translation fails here instead of
 * reaching a player who can't read it.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LOCALES, translate, useLocale } from "../src/i18n";
import { isKnownServerText, serverText } from "../src/lib/serverText";

const ROOT = join(__dirname, "../../..");
const FUNCTIONS = join(ROOT, "supabase/functions/game");
const MIGRATIONS = join(ROOT, "supabase/migrations");

/** Answers to calls whose failure the app never shows, and to requests it never makes. */
const NOT_FOR_PLAYERS = new Set([
  "Unknown op.",
  "Bad request.",
  "Bad report.",
  "Could not save report.",
  "Unknown platform.",
  "Referrer too long.",
  "Could not record install.",
  "Bad device.",
  "Could not record device.",
  "That isn't a valid device token.",
  "That isn't a valid platform.",
  "Couldn't turn notifications on. Try again.",
  "Couldn't turn notifications off. Try again.",
  "Unknown placement.",
  "Unknown reward.",
  "Missing game.",
  "You can't report yourself.",
  "Sweep aborted.",
  "This room does not require stake collection.",
  // A notification, not an answer.
  "They're free for a game right now.",
]);

function serverMessages(): string[] {
  const found = new Set<string>();
  for (const file of readdirSync(FUNCTIONS).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
    const code = readFileSync(join(FUNCTIONS, file), "utf8");
    // After `error:`, `reject(`, the end of `safeError(`, either side of a `? :`, or a constant. A sentence, so ids don't match.
    for (const m of code.matchAll(/(?:error: |reject\(|safeError\([^,\n]+, [^,\n]+, |\? |: |= )("(?:[^"\\\n]|\\.)*[.]")/g)) {
      const text = JSON.parse(m[1]!) as string;
      if (/^[A-Z][a-z']* /.test(text)) found.add(text);
    }
    for (const m of code.matchAll(/error: `([^`]*)`/g)) found.add(m[1]!.replace(/\$\{[^}]*\}/g, "5"));
  }
  for (const file of readdirSync(MIGRATIONS)) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8");
    for (const m of sql.matchAll(/jsonb_build_object\(\s*'error',\s*'((?:[^']|'')*)'/g)) found.add(m[1]!.replace(/''/g, "'"));
  }
  return [...found].sort();
}

afterEach(() => useLocale.setState({ locale: "en" }));

describe("server messages", () => {
  const messages = serverMessages();

  it("finds the server's messages", () => {
    expect(messages.length).toBeGreaterThan(60);
    expect(messages).toContain("That code isn't open. Check it and try again.");
    expect(messages).toContain("Not your turn.");
    expect(messages).toContain("The seats changed. Try again.");
    expect(messages).toContain("Couldn't save that move — reconnecting.");
    expect(messages).toContain("Exchange at least 5 gems.");
    expect(messages).toContain("Could not join.");
  });

  it("has a translation for each one a player can see", () => {
    expect(messages.filter((m) => !isKnownServerText(m) && !NOT_FOR_PLAYERS.has(m))).toEqual([]);
  });

  it("lists nothing the server no longer says", () => {
    expect([...NOT_FOR_PLAYERS].filter((m) => !messages.includes(m))).toEqual([]);
  });

  it.each(LOCALES.filter((l) => l !== "en"))("%s shows its own words, with the number kept", (locale) => {
    useLocale.setState({ locale });
    for (const m of messages) {
      if (isKnownServerText(m)) expect(serverText(m), m).not.toBe(m);
    }
    expect(serverText("No player with that code.")).toBe(translate(locale, "server.noPlayerCode"));
    expect(serverText("Exchange at least 25 gems.")).toContain("25");
  });

  it("leaves English, and anything it doesn't know, as the server wrote it", () => {
    expect(serverText("That entry isn't available.")).toBe("That entry isn't available.");
    useLocale.setState({ locale: "ne" });
    expect(serverText("Something new.")).toBe("Something new.");
    expect(serverText("constructor")).toBe("constructor");
  });
});
