/**
 * Draws the avatars: our own 3D characters (avatar3d/shader.glsl, one block
 * each), path-traced in headless Chrome by the same tracer as the reaction
 * emojis, then set on a flat round chip.
 *
 *   node scripts/gen-avatars.mjs             everyone (a few minutes on an M-series Mac)
 *   node scripts/gen-avatars.mjs leo rani    just these
 *
 * Out: assets/images/avatars/<id>.webp, 400px: the largest an avatar is drawn is
 * the shop preview, 132pt on a 3x screen.
 *
 * The app only knows the ids and the files; src/render/avatars.ts holds the id
 * list and src/render/avatarImages.ts the require() map. Nothing regenerates at
 * build time: if you change a character, run this and commit the picture.
 *
 * Needs Google Chrome and cwebp.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { trace } from "./emoji3d/trace.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const OUT_DIR = join(HERE, "..", "assets", "images", "avatars");
export const OUT_SIZE = 400;

/**
 * The chip is one flat colour and nothing else: the seat's own colour is drawn
 * around it (PlayerChip), so a chip has to read as tinted paper next to it. Only
 * true greys and violets, because the seats own red, green, yellow and blue.
 */
export const CHIP_TONES = {
  pearl: "#EDEDED",
  slate: "#D2D2D2",
  lilac: "#E4D8EC",
  violet: "#EBD9EC",
};

/**
 * Every character. The id is the model's name in the shader (LEO, ONYX_II) and
 * the file name. How expensive one looks follows its price in the catalog table:
 * the free ones wear plain things (Leo's crown has no stones), gold and stones
 * start with the ones players save up for.
 */
export const AVATARS = [
  { id: "leo", name: "Leo", tone: "pearl" },
  { id: "ribbit", name: "Ribbit", tone: "pearl" },
  { id: "zara", name: "Zara", tone: "lilac" },
  { id: "sunny", name: "Sunny", tone: "pearl" },
  { id: "coco", name: "Coco", tone: "violet" },
  { id: "bao", name: "Bao", tone: "lilac" },
  { id: "chiku", name: "Chiku", tone: "violet" },
  { id: "mochi", name: "Mochi", tone: "slate" },
  { id: "rex", name: "Rex", tone: "slate" },
  { id: "nina", name: "Nina", tone: "lilac" },
  { id: "milo", name: "Milo", tone: "violet" },
  { id: "ivy", name: "Ivy", tone: "pearl" },
  { id: "pip", name: "Pip", tone: "pearl" },
  { id: "rusty", name: "Rusty", tone: "lilac" },
  { id: "gaju", name: "Gaju", tone: "violet" },
  { id: "ace", name: "Ace", tone: "lilac" },
  { id: "ruby", name: "Ruby", tone: "violet" },
  { id: "bruno", name: "Bruno", tone: "pearl" },
  { id: "kito", name: "Kito", tone: "slate" },
  { id: "sheru", name: "Sheru", tone: "slate" },
  { id: "hoot", name: "Hoot", tone: "pearl" },
  { id: "momo", name: "Momo", tone: "slate" },
  { id: "tashi", name: "Tashi", tone: "violet" },
  { id: "yakku", name: "Yakku", tone: "violet" },
  { id: "bolt", name: "Bolt", tone: "pearl" },
  { id: "rana", name: "Rana", tone: "pearl" },
  { id: "laurel", name: "Laurel", tone: "pearl" },
  { id: "mira", name: "Mira", tone: "violet" },
  { id: "sylva", name: "Sylva", tone: "lilac" },
  { id: "saga", name: "Saga", tone: "lilac" },
  { id: "prince-ribbit", name: "Prince Ribbit", tone: "violet" },
  { id: "draco", name: "Draco", tone: "lilac" },
  { id: "diya", name: "Diya", tone: "violet" },
  { id: "shadow", name: "Shadow", tone: "slate" },
  { id: "pharo", name: "Pharo", tone: "slate" },
  { id: "maharaja", name: "Maharaja", tone: "pearl" },
  { id: "regis", name: "Regis", tone: "violet" },
  { id: "rani", name: "Rani", tone: "violet" },
  { id: "raja", name: "Raja", tone: "violet" },
  { id: "lotl", name: "Lotl", tone: "lilac" },
  { id: "nova", name: "Nova", tone: "lilac" },
  { id: "onyx", name: "Onyx", tone: "slate" },
  // Onyx again in darker skin and a cap: 0071 sold him beside the original.
  { id: "onyx-ii", name: "Onyx II", tone: "slate" },
  { id: "pixie", name: "Pixie", tone: "slate" },
  { id: "frost", name: "Frost", tone: "slate" },
  { id: "astra", name: "Astra", tone: "pearl" },
  { id: "vega", name: "Vega", tone: "slate" },
  { id: "selene", name: "Selene", tone: "slate" },
  { id: "mayur", name: "Mayur", tone: "lilac" },
  { id: "solis", name: "Solis", tone: "lilac" },
  { id: "ember", name: "Ember", tone: "pearl" },
  { id: "himal", name: "Himal", tone: "slate" },
];

/** A character's name in the shader. */
export const modelName = (id) => id.toUpperCase().replaceAll("-", "_");

export function shaderSource() {
  const names = AVATARS.map(({ id }, n) => `#define ${modelName(id)} ${n}\n`).join("");
  return names + readFileSync(join(HERE, "avatar3d", "shader.glsl"), "utf8");
}

async function main(ids) {
  const picked = ids.length ? ids : AVATARS.map((a) => a.id);
  for (const id of picked) if (!AVATARS.some((a) => a.id === id)) throw new Error(`no avatar called "${id}"`);
  mkdirSync(OUT_DIR, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "avatar3d-"));
  try {
    for (const id of picked) {
      const n = AVATARS.findIndex((a) => a.id === id);
      const chip = CHIP_TONES[AVATARS[n].tone].slice(1);
      await trace({ ids: n, s: 640, spp: 400, half: 1.6, chip, out: "a" }, { shader: shaderSource(), out: tmp });
      const file = join(OUT_DIR, `${id}.webp`);
      const png = join(tmp, "a", `${String(n).padStart(2, "0")}_000.png`);
      execFileSync("cwebp", ["-quiet", "-q", "86", "-alpha_q", "90", "-m", "6", "-resize", `${OUT_SIZE}`, `${OUT_SIZE}`, png, "-o", file]);
      console.log(`${id}.webp (${statSync(file).size} bytes)`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// Importable by tests without drawing anything.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
