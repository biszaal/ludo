/**
 * The iPhone launch colour: painted into Expo's launch storyboard, and kept out
 * of the runtime version so one update still reaches the builds without it.
 */

import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import appJson from "../app.json";
import { palette } from "../src/theme";

const require = createRequire(import.meta.url);
const { paintStoryboard } = require("../plugins/withIosLaunchColor");
const { fileHookTransform } = require("../fingerprint.config");

const expoConfig = { type: "contents", id: "expoConfig" };
const hashed = (config: unknown) => fileHookTransform(expoConfig, JSON.stringify(config), true, "utf8");

describe("iPhone launch colour", () => {
  it("is the felt's own mid-screen blue", () => {
    expect(appJson.expo.ios.backgroundColor).toBe(palette.tableBlueDeep);
  });

  it("replaces the template's white, and can run twice", () => {
    const white = '<view><color key="backgroundColor" systemColor="systemBackgroundColor"/></view>';
    const blue = paintStoryboard(white, "#1B2748");
    expect(blue).toContain('red="0.1059" green="0.1529" blue="0.2824"');
    expect(blue).not.toContain("systemBackgroundColor");
    expect(paintStoryboard(blue, "#1B2748")).toBe(blue);
  });

  it("stops the build when Expo's template no longer has the colour", () => {
    expect(() => paintStoryboard("<view/>", "#1B2748")).toThrow(/no background colour/);
  });
});

describe("the runtime version", () => {
  const { backgroundColor: _colour, ...ios } = appJson.expo.ios;
  const before = { ...appJson.expo, ios, plugins: appJson.expo.plugins.filter((p) => p !== "./plugins/withIosLaunchColor") };

  it("does not see the launch colour", () => {
    expect(before.plugins).toHaveLength(appJson.expo.plugins.length - 1);
    expect(hashed(appJson.expo)).toBe(JSON.stringify(before));
  });

  it("still sees every other change", () => {
    expect(hashed({ ...appJson.expo, scheme: ["other"] })).not.toBe(JSON.stringify(before));
    expect(fileHookTransform({ type: "file", filePath: "app.json" }, "as it is", true, "utf8")).toBe("as it is");
  });
});
