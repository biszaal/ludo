/**
 * Draws the ready-made pieces of Home, of the windows that start a game, of the daily
 * bonus, of the shop, of Settings, of Account and of Friends: the chest, the mode tiles' pictures, the
 * bottom bar, the coin, the gem, the gear, the pictures on the choices (mode, entry, who is
 * playing), the daily coins, the gem packs, the ad screen, the keys of Settings, the
 * doors of Account, the seats of Friends and the waiting room, the winner's crown. Our own models (shader.glsl, one block each), path-traced in headless
 * Chrome like the reaction emojis.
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
const daily = { pitch: 26, half: 1.42, tgt: [0, 0.56, 0.08] };
const key = { half: 1.5, tgt: [0, 1.02, 0] };
const seat = { pitch: 38, half: 1.35, tgt: [0, 0.05, 0], size: 640 };
const PIECES = {
  // The last square of the daily road shows these at twice Home's size.
  chestShut: { width: 330, size: 640, yaw: 24, pitch: 24, half: 1.62, tgt: [0, 0.78, 0] },
  chestOpen: { width: 330, size: 640, yaw: 24, pitch: 28, half: 1.75, tgt: [0, 1.05, -0.1], spp: 600 },
  // These three also stand on top of their windows, at twice Home's size.
  vs: { width: 440, size: 760, tgt: [0, 1, 0] },
  pass: { width: 440, size: 760, half: 1.5, tgt: [0, 1.12, 0] },
  room: { width: 440, size: 760, half: 1.7, tgt: [0.05, 1.2, 0] },
  home: { width: 150, yaw: 26, half: 1.45, tgt: [0, 0.92, 0] },
  shop: { width: 150, yaw: -22, half: 1.35, tgt: [0, 0.98, 0] },
  // Also on top of the window that invites friends.
  friends: { width: 380, size: 640, half: 1.25, tgt: [0.05, 0.9, 0] },
  // The bottom bar's pawn also stands on the window that asks for a name.
  you: { width: 410, size: 760, half: 1.25, tgt: [0, 1, 0] },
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
  // coins3 again, seen from lower down: it stands on top of the Get coins window.
  hoard: { width: 500, size: 760, pitch: 22, half: 1.85, tgt: [0, 0.74, 0.1], spp: 600 },
  people2: { width: 190, half: 1.75, tgt: [0, 0.82, 0] },
  people3: { width: 240, half: 2.1, tgt: [0, 0.82, 0] },
  people4: { width: 290, half: 2.1, tgt: [0, 0.82, 0] },
  bots2: { width: 210, half: 1.75, tgt: [0, 0.98, 0] },
  bots3: { width: 250, half: 2.1, tgt: [0, 0.98, 0] },
  bots4: { width: 300, half: 2.45, tgt: [0, 0.98, 0] },
  // The daily coins, a little more every day. One coin is the same size in all six: each width is half of what was drawn.
  day1: { width: 144, ...daily },
  day2: { width: 156, ...daily },
  day3: { width: 180, ...daily },
  day4: { width: 195, ...daily },
  day5: { width: 200, ...daily },
  day6: { width: 200, ...daily },
  gems1: { width: 270, half: 1.75, tgt: [0, 0.8, 0] },
  gems2: { width: 290, half: 2, tgt: [0, 1.05, 0] },
  gems3: { width: 290, yaw: 24, pitch: 24, half: 2, tgt: [0, 1, 0.1], spp: 700 },
  adScreen: { width: 200, half: 1.5, tgt: [0, 1, 0] },
  // The keys of Settings. The bars also stand on a window, at more than twice the size.
  sound: { width: 234, ...key, tgt: [0.08, 1.02, 0] },
  music: { width: 216, ...key },
  buzz: { width: 192, ...key },
  moves: { width: 188, half: 1.55, tgt: [0.02, 1.1, 0] },
  letter: { width: 198, ...key },
  bell: { width: 170, ...key },
  bars: { width: 456, ...key, size: 760 },
  globe: { width: 166, ...key },
  book: { width: 180, ...key },
  write: { width: 194, half: 1.42, tgt: [0, 1.02, 0] },
  // Account: games won and the account kept safe also stand on their windows; games played.
  cup: { width: 440, half: 1.42, tgt: [0, 1.02, 0], size: 760 },
  safe: { width: 400, ...key, size: 760 },
  clock: { width: 190, half: 1.4, tgt: [0, 1.02, 0] },
  // Friends: the present on the invite card, the pawn with a plus, which also stands on its
  // window, and what each player's face sits on.
  gift: { width: 270, pitch: 24, half: 1.5, tgt: [0, 0.92, 0] },
  add: { width: 400, half: 1.42, tgt: [0.05, 0.98, 0], size: 760 },
  seatRed: { width: 380, ...seat },
  seatGreen: { width: 380, ...seat },
  seatYellow: { width: 380, ...seat },
  seatBlue: { width: 380, ...seat },
  seatFree: { width: 380, ...seat },
  // The waiting room: WhatsApp, the message bar, the link, a computer player, the two pawns on
  // the white key, and a seat that quick match is still looking for somebody for.
  chat: { width: 110, ...key },
  talk: { width: 110, ...key },
  link: { width: 110, ...key },
  bot: { width: 200, half: 1.45, tgt: [0, 1, 0] },
  pair: { width: 120, half: 1.25, tgt: [0.05, 0.9, 0] },
  find: { width: 150, ...key },
  // On the winner's head, when a player wins.
  crown: { width: 320, pitch: 14, half: 1.38, tgt: [0, 0.78, 0], size: 700, shadow: false },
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
