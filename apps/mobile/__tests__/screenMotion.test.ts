/** The windows that start a game leave in step with the screen under them. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(__dirname, "..", "src", "components");
const read = (name: string) => readFileSync(join(DIR, name), "utf8");

describe("a window that opens the next screen", () => {
  it("leaves with the movement the screens use", () => {
    expect(read("ScreenStack.tsx")).toContain("exiting={focusOut}");
    expect(read("RaisedWindow.tsx")).toContain("exiting={fades ? focusOut : ZoomOut.duration(140)}");
  });

  it("is a start-a-game window, and no other", () => {
    const fading = readdirSync(DIR).filter((name) => name.endsWith(".tsx") && /<RaisedWindow\b[^>]*\bfades\b/.test(read(name)));
    expect(fading).toEqual(["SetupSheet.tsx"]);
  });
});
