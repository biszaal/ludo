/**
 * Nothing in the app may open invisible and stay that way.
 *
 * Android hides a view that has an opening animation until the animation's
 * first step. With the phone's animations turned off there is only that one
 * step, and when a heavy screen is still being put up the step is thrown away:
 * the game screen opened blank and stayed blank. arrive() asks for no animation
 * there, and every `entering` in the app has to go through it.
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ still: false }));
vi.mock("react-native-reanimated", () => ({ useReducedMotion: () => phone.still }));

/** The setting is read once, as the app starts, so each case starts it afresh. */
async function started(still: boolean) {
  phone.still = still;
  vi.resetModules();
  return (await import("../src/lib/arrive")).arrive;
}

afterEach(() => {
  phone.still = false;
});

describe("arrive", () => {
  const fade = { kind: "fade" };

  it("hands the animation through on an ordinary phone", async () => {
    expect((await started(false))(fade)).toBe(fade);
  });

  it("asks for none when the phone has animations turned off", async () => {
    expect((await started(true))(fade)).toBeUndefined();
  });

  it("leaves a view that has no animation as it is", async () => {
    expect((await started(false))(undefined)).toBeUndefined();
  });
});

const ROOT = fileURLToPath(new URL("../src/", import.meta.url));
const files = readdirSync(ROOT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));

describe("every opening animation", () => {
  const uses = files.flatMap((file) =>
    [...readFileSync(ROOT + file, "utf8").matchAll(/\bentering=\{\s*([^\s(]+\(?)/g)].map((m) => ({ file, starts: m[1] })),
  );

  it("is found by this scan", () => {
    expect(uses.length).toBeGreaterThan(30);
  });

  it("goes through arrive()", () => {
    expect(uses.filter((u) => u.starts !== "arrive(")).toEqual([]);
  });
});
