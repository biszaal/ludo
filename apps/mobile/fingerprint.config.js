/**
 * The launch colour is paint: no update can need it or break on it. Left in the
 * fingerprint it would give 1.3.7 a runtime version of its own, and every update
 * would have to be published once for 1.3.5 and again for 1.3.7.
 *
 * Only that colour and the plugins that apply it are left out. Anything else in
 * app.json still changes the fingerprint.
 */

const LAUNCH_COLOR_PLUGINS = ["./plugins/withIosLaunchColor", "./plugins/withAndroidLaunchColor"];

module.exports = {
  ignorePaths: LAUNCH_COLOR_PLUGINS.map((plugin) => `${plugin.slice(2)}.js`),
  fileHookTransform(source, chunk) {
    if (source.type !== "contents" || source.id !== "expoConfig" || !chunk) return chunk;
    const config = JSON.parse(chunk.toString());
    delete config.ios?.backgroundColor;
    delete config.android?.backgroundColor;
    config.plugins = config.plugins?.filter((plugin) => !LAUNCH_COLOR_PLUGINS.includes(plugin));
    return JSON.stringify(config);
  },
};
