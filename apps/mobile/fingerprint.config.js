/**
 * The iPhone launch colour is paint: no update can need it or break on it. Left
 * in the fingerprint it would give 1.3.7 a runtime version of its own, and every
 * update would have to be published once for 1.3.5 and again for 1.3.7.
 *
 * Only that colour and the plugin that applies it are left out. Anything else in
 * app.json still changes the fingerprint.
 */

const LAUNCH_COLOR_PLUGIN = "./plugins/withIosLaunchColor";

module.exports = {
  ignorePaths: ["plugins/withIosLaunchColor.js"],
  fileHookTransform(source, chunk) {
    if (source.type !== "contents" || source.id !== "expoConfig" || !chunk) return chunk;
    const config = JSON.parse(chunk.toString());
    delete config.ios?.backgroundColor;
    config.plugins = config.plugins?.filter((plugin) => plugin !== LAUNCH_COLOR_PLUGIN);
    return JSON.stringify(config);
  },
};
