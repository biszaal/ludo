/**
 * iOS shows the launch storyboard until the app has a window. Expo's template
 * leaves it white, so opening Ludo flashed white before the dark blue intro.
 * This paints it with `ios.backgroundColor` from app.json, the same colour
 * expo-system-ui gives the empty window behind the app while the code loads.
 *
 * A launch storyboard cannot draw the felt's gradient, so app.json has the
 * colour that gradient passes through at mid-screen (`palette.tableBlueDeep`).
 *
 * The colour changes nothing an update could depend on: fingerprint.config.js
 * leaves it out of the runtime version.
 */

const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

const BACKGROUND = /<color key="backgroundColor"[^>]*\/>/;

function paintStoryboard(xml, hex) {
  if (!BACKGROUND.test(xml)) throw new Error("withIosLaunchColor: the launch storyboard has no background colour to change");
  const [red, green, blue] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4));
  return xml.replace(
    BACKGROUND,
    `<color key="backgroundColor" red="${red}" green="${green}" blue="${blue}" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>`,
  );
}

const withIosLaunchColor = (config) =>
  withDangerousMod(config, [
    "ios",
    (cfg) => {
      const { platformProjectRoot, projectName } = cfg.modRequest;
      const file = join(platformProjectRoot, projectName, "SplashScreen.storyboard");
      writeFileSync(file, paintStoryboard(readFileSync(file, "utf8"), cfg.ios.backgroundColor));
      return cfg;
    },
  ]);

module.exports = withIosLaunchColor;
module.exports.paintStoryboard = paintStoryboard;
