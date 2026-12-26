/**
 * iOS reuses a closed text box for the next one that opens, and React Native
 * leaves the old letter spacing on it unless the new style names one. The room
 * code box is widely spaced, so after joining with a code the chat box read
 * "M e s s a g e …". Every text box therefore says what its spacing is.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");

const inputs = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((f) => f.endsWith(".tsx"))
  .flatMap((file) => {
    const source = readFileSync(join(SRC, file), "utf8");
    return source
      .split("<TextInput\n")
      .slice(1)
      .map((rest) => ({ file, props: rest.slice(0, rest.search(/^\s*\/>/m)) }));
  });

describe("text boxes", () => {
  it("finds the app's text boxes", () => {
    expect(inputs.length).toBeGreaterThanOrEqual(3);
  });

  it.each(inputs)("$file sets its own letter spacing", ({ props }) => {
    expect(props).toMatch(/letterSpacing:/);
  });

  it("the shared field sets it when it is not a room code, too", () => {
    const field = inputs.find((i) => i.file.endsWith("Field.tsx"))!;
    expect(field.props).toMatch(/letterSpacing: mono \? \d+ : 0/);
  });
});
