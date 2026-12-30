/**
 * Draws the ready-made pieces of Home and of the windows that start a game: the
 * chest, the mode tiles' pictures, the bottom bar, the coin, the gem, the gear, and
 * the pictures on the choices (mode, entry, who is playing). Our own models (shader.glsl, one block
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
const hoard = { pitch: 26, half: 2.1, tgt: [0, 0.74, 0.1] };
const PIECES = {
  chestShut: { width: 240, yaw: 24, pitch: 24, half: 1.62, tgt: [0, 0.78, 0] },
  chestOpen: { width: 240, yaw: 24, pitch: 28, half: 1.75, tgt: [0, 1.05, -0.1], spp: 600 },
  // These three also stand on top of their windows, at twice Home's size.
  vs: { width: 440, size: 760, tgt: [0, 1, 0] },
  pass: { width: 440, size: 760, half: 1.5, tgt: [0, 1.12, 0] },
  room: { width: 440, size: 760, half: 1.7, tgt: [0.05, 1.2, 0] },
  home: { width: 150, yaw: 26, half: 1.45, tgt: [0, 0.92, 0] },
  shop: { width: 150, yaw: -22, half: 1.35, tgt: [0, 0.98, 0] },
  friends: { width: 150, half: 1.25, tgt: [0.05, 0.9, 0] },
  you: { width: 150, half: 1.25, tgt: [0, 1, 0] },
  coin: { width: 140, yaw: -24, pitch: 12, half: 1.15, tgt: [0, 1, 0], ...loose },
  gem: { width: 120, yaw: 12, pitch: 24, half: 1.25, tgt: [0, 1, 0], ...loose },
  gear: { width: 100, yaw: -22, pitch: 14, half: 1.2, tgt: [0, 1, 0], ...loose },
  classic: { width: 230, pitch: 28, half: 1.75, tgt: [0, 0.8, 0] },
  blitz: { width: 180, half: 1.5, tgt: [0, 1.08, 0] },
  frenzy: { width: 230, pitch: 24, half: 1.78, tgt: [0, 0.98, 0] },
  free: { width: 170, half: 1.45, tgt: [0, 0.95, 0] },
  // One coin is the same size in all three: each width is three quarters of what was drawn.
  coins1: { width: 197, ...hoard },
  coins2: { width: 266, ...hoard },
  coins3: { width: 300, ...hoard },
  people2: { width: 190, half: 1.75, tgt: [0, 0.82, 0] },
  people3: { width: 240, half: 2.1, tgt: [0, 0.82, 0] },
  people4: { width: 290, half: 2.1, tgt: [0, 0.82, 0] },
  bots2: { width: 210, half: 1.75, tgt: [0, 0.98, 0] },
  bots3: { width: 250, half: 2.1, tgt: [0, 0.98, 0] },
  bots4: { width: 300, half: 2.45, tgt: [0, 0.98, 0] },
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
    const png = readFileSync(join(tmp, "home", `${name}.png`));
    console.log(`${name}.webp (${statSync(file).size} bytes, drawn ${png.readUInt32BE(16)} x ${png.readUInt32BE(20)})`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
