/**
 * Draws the reward wheel's special prizes (migration 0106): our own 3D models
 * (shader.glsl), path-traced in headless Chrome like the emojis.
 *
 *   node scripts/prize3d/render.mjs        (Node 22; a few seconds)
 *
 * Out, in assets/images/wheel:
 *   prize-box, prize-avatar, prize-dice    what a wedge shows (render/wheelLabels)
 *   box-base, box-lid                      the box that opens (components/PrizeReveal):
 *                                          one frame, so one laid on the other is shut
 * Needs Google Chrome, ffmpeg and cwebp.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { trace } from "../emoji3d/trace.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "assets", "images", "wheel");
const S = 640;
/** name: the model's number in the shader, the side in pixels, and how much of the
 *  traced picture to keep: a square about the middle, moved by `up`. */
const PICTURES = {
  "prize-box": { n: 0, side: 224, keep: 0.9, up: -0.015 },
  "prize-avatar": { n: 3, side: 224, keep: 0.95, up: 0.015 },
  "prize-dice": { n: 4, side: 224, keep: 0.9, up: -0.02 },
  "box-base": { n: 1, side: 480, keep: 1, up: 0 },
  "box-lid": { n: 2, side: 480, keep: 1, up: 0 },
};

const tmp = mkdtempSync(join(tmpdir(), "prize3d-"));
try {
  const ids = Object.values(PICTURES).map((p) => p.n).join(",");
  await trace({ ids, n: 1, s: S, spp: 640, out: "p" }, { shader: readFileSync(join(HERE, "shader.glsl"), "utf8"), out: tmp });
  for (const [name, { n, side, keep, up }] of Object.entries(PICTURES)) {
    const from = join(tmp, "p", `${String(n).padStart(2, "0")}_000.png`);
    const cut = join(tmp, `${name}.png`);
    const box = Math.round(S * keep);
    const x = Math.round((S - box) / 2);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", from, "-vf", `crop=${box}:${box}:${x}:${Math.max(0, Math.round(x - up * S))},scale=${side}:${side}:flags=lanczos`, cut]);
    execFileSync("cwebp", ["-quiet", "-q", "86", "-alpha_q", "90", "-m", "6", cut, "-o", join(OUT, `${name}.webp`)]);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
