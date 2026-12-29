/**
 * Draws Home's ready-made pieces: the chest, the mode tiles' pictures, the bottom
 * bar, the coin, the gem and the gear. Our own models (shader.glsl, one block
 * each), path-traced in headless Chrome like the reaction emojis.
 *
 *   node scripts/home3d/render.mjs             all of them (under a minute on an M-series Mac)
 *   node scripts/home3d/render.mjs coin gem    just these
 *
 * Out: assets/images/home/<name>.webp, cropped to the drawing. `width` is the
 * width of the file: three pixels to a point at the largest size it is shown.
 *
 * Nothing regenerates at build time: change a model, run this, commit the picture.
 * src/render/homeImages.ts holds the require() map. Needs Google Chrome and cwebp.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { trace } from "../emoji3d/trace.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "assets", "images", "home");

/** Where each is seen from: degrees, then how far off, how much is in frame, and what the eye is on. */
const view = { pitch: 20, yaw: 0, dist: 11, half: 1.55, tgt: [0, 0.95, 0], size: 420, spp: 500, shadow: true };
/** Seen without a table under them. */
const loose = { shadow: false, size: 240 };
const PIECES = {
  chestShut: { width: 240, yaw: 24, pitch: 24, half: 1.62, tgt: [0, 0.78, 0] },
  chestOpen: { width: 240, yaw: 24, pitch: 28, half: 1.75, tgt: [0, 1.05, -0.1], spp: 600 },
  vs: { width: 250, tgt: [0, 1, 0] },
  pass: { width: 250, half: 1.5, tgt: [0, 1.12, 0] },
  room: { width: 250, half: 1.7, tgt: [0.05, 1.2, 0] },
  home: { width: 150, yaw: 26, half: 1.45, tgt: [0, 0.92, 0] },
  shop: { width: 150, yaw: -22, half: 1.35, tgt: [0, 0.98, 0] },
  friends: { width: 150, half: 1.25, tgt: [0.05, 0.9, 0] },
  you: { width: 150, half: 1.25, tgt: [0, 1, 0] },
  coin: { width: 140, yaw: -24, pitch: 12, half: 1.15, tgt: [0, 1, 0], ...loose },
  gem: { width: 120, yaw: 12, pitch: 24, half: 1.25, tgt: [0, 1, 0], ...loose },
  gear: { width: 100, yaw: -22, pitch: 14, half: 1.2, tgt: [0, 1, 0], ...loose },
};

const all = Object.keys(PIECES);
const picked = process.argv.length > 2 ? process.argv.slice(2) : all;
for (const name of picked) if (!PIECES[name]) throw new Error(`no piece called "${name}"`);

/** chestShut is CHEST_SHUT in the shader. */
const modelName = (name) => name.replace(/[A-Z]/g, "_$&").toUpperCase();
const models = all.map((name, n) => `#define ${modelName(name)} ${n}`).join("\n");
const jobs = picked.map((name) => ({ name, defines: `${models}\n#define ID ${modelName(name)}`, ...view, ...PIECES[name] }));

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "home3d-"));
try {
  await trace({ jobs: JSON.stringify(jobs) }, { shader: readFileSync(join(HERE, "shader.glsl"), "utf8"), out: tmp, page: join(HERE, "render.html") });
  for (const name of picked) {
    const file = join(OUT, `${name}.webp`);
    execFileSync("cwebp", ["-quiet", "-q", "88", "-alpha_q", "90", "-m", "6", "-resize", `${PIECES[name].width}`, "0", join(tmp, "home", `${name}.png`), "-o", file]);
    console.log(`${name}.webp (${statSync(file).size} bytes)`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
