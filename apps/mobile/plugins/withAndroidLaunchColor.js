/**
 * Android draws the launch screen from the launch theme, before any of our code
 * runs. Expo's template points that theme at a placeholder picture: Android 11
 * and older stretched its grey grid over the screen, and Android 12 and newer
 * fell back to white behind the icon.
 *
 * Both now get `android.backgroundColor` from app.json, which expo-system-ui
 * writes as `activityBackground` and also gives the empty window behind the app.
 * It is the iPhone's launch colour (see withIosLaunchColor.js), and like that one
 * fingerprint.config.js leaves it out of the runtime version.
 */

const { withAndroidStyles, AndroidConfig } = require("expo/config-plugins");

const { assignStylesValue, getStyleParent } = AndroidConfig.Styles;

const LAUNCH_THEME = { name: "Theme.App.SplashScreen", parent: "AppTheme" };
const COLOR = "@color/activityBackground";

function paintLaunchTheme(styles) {
  if (!getStyleParent(styles, LAUNCH_THEME)) throw new Error("withAndroidLaunchColor: the styles have no launch theme to change");
  const set = (xml, item) => assignStylesValue(xml, { add: true, parent: LAUNCH_THEME, value: COLOR, ...item });
  return set(set(styles, { name: "android:windowBackground" }), {
    name: "android:windowSplashScreenBackground",
    targetApi: "31",
  });
}

const withAndroidLaunchColor = (config) =>
  withAndroidStyles(config, (cfg) => {
    cfg.modResults = paintLaunchTheme(cfg.modResults);
    return cfg;
  });

module.exports = withAndroidLaunchColor;
module.exports.paintLaunchTheme = paintLaunchTheme;
