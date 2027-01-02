/**
 * The launch colour: painted into Expo's iPhone storyboard and Android launch
 * theme, and kept out of the runtime version so one update still reaches the
 * builds without it.
 */

import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import appJson from "../app.json";
import { palette } from "../src/theme";

const require = createRequire(import.meta.url);
const { paintStoryboard } = require("../plugins/withIosLaunchColor");
const { paintLaunchTheme } = require("../plugins/withAndroidLaunchColor");
const { fileHookTransform, ignorePaths } = require("../fingerprint.config");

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

describe("Android launch colour", () => {
  const SPLASH = "Theme.App.SplashScreen";
  // Expo's template: the picture is a grey placeholder grid.
  const template = () => ({
    resources: {
      style: [
        { $: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" }, item: [] },
        { $: { name: SPLASH, parent: "AppTheme" }, item: [{ $: { name: "android:windowBackground" }, _: "@drawable/splashscreen_logo" }] },
      ],
    },
  });
  const launchItems = (xml: ReturnType<typeof template>) => xml.resources.style.find((group) => group.$.name === SPLASH)!.item;

  it("is the same blue as the iPhone's", () => {
    expect(appJson.expo.android.backgroundColor).toBe(appJson.expo.ios.backgroundColor);
  });

  it("replaces the placeholder grid, and sets the colour Android 12 and newer read", () => {
    expect(launchItems(paintLaunchTheme(template()))).toEqual([
      { $: { name: "android:windowBackground" }, _: "@color/activityBackground" },
      { $: { name: "android:windowSplashScreenBackground", "tools:targetApi": "31" }, _: "@color/activityBackground" },
    ]);
  });

  it("can run twice", () => {
    const once = paintLaunchTheme(template());
    expect(paintLaunchTheme(structuredClone(once))).toEqual(once);
  });

  it("stops the build when Expo's template no longer has the launch theme", () => {
    const renamed = template();
    renamed.resources.style.pop();
    expect(() => paintLaunchTheme(renamed)).toThrow(/no launch theme/);
  });
});

describe("the runtime version", () => {
  const LAUNCH_PLUGINS = ["./plugins/withIosLaunchColor", "./plugins/withAndroidLaunchColor"];
  const { backgroundColor: _ios, ...ios } = appJson.expo.ios;
  const { backgroundColor: _android, ...android } = appJson.expo.android;
  const before = { ...appJson.expo, ios, android, plugins: appJson.expo.plugins.filter((p) => !LAUNCH_PLUGINS.includes(p as string)) };

  it("does not see the launch colour", () => {
    expect(before.plugins).toHaveLength(appJson.expo.plugins.length - LAUNCH_PLUGINS.length);
    expect(hashed(appJson.expo)).toBe(JSON.stringify(before));
    expect(ignorePaths).toEqual(LAUNCH_PLUGINS.map((plugin) => `${plugin.slice(2)}.js`));
  });

  it("still sees every other change", () => {
    expect(hashed({ ...appJson.expo, scheme: ["other"] })).not.toBe(JSON.stringify(before));
    expect(fileHookTransform({ type: "file", filePath: "app.json" }, "as it is", true, "utf8")).toBe("as it is");
  });
});
