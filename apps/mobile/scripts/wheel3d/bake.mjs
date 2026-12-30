/**
 * Draws the reward wheel's ready-made pictures: everything on it that does not
 * turn (rim, bulbs, pointer), the light behind it, and the Home tile's little
 * wheel. The turning face is drawn live on the phone (src/render/wheelShader.ts)
 * and must meet these exactly, so both read the same camera, src/render/wheelView.ts.
 *
 *   node scripts/wheel3d/bake.mjs          (Node 22.18 or later; a few seconds)
 *
 * Out: assets/images/wheel/*.webp. Needs Google Chrome and cwebp.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as view from "../../src/render/wheelView.ts";
import { trace } from "../emoji3d/trace.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "assets", "images", "wheel");
const { HALF, BULBS, LIGHTS, POINTER_BOX, BEHIND } = view;
/** A stage spot as the shader measures it: from the middle, in wheel radii, y up. */
const uv = ({ x, y }) => [(x - 0.5) * 2 * HALF, (0.5 - y) * 2 * HALF];

const FRAME = 1080;
const pointerWidth = Math.round(POINTER_BOX.width * FRAME * 1.25);
const job = {
  view: { half: HALF, tilt: view.TILT, distance: view.DISTANCE, lookZ: view.LOOK_Z, bulbs: BULBS },
  frame: FRAME,
  cell: 128,
  cellHalf: LIGHTS.size * HALF,
  across: LIGHTS.across,
  bulbs: Array.from({ length: BULBS }, (_, i) => uv(view.projectPolar(view.BULB_R, (i * 360) / BULBS, view.BULB_Z))),
  pointer: {
    w: pointerWidth,
    h: Math.round((pointerWidth * POINTER_BOX.height) / POINTER_BOX.width),
    half: POINTER_BOX.width * HALF,
    mid: uv({ x: POINTER_BOX.x + POINTER_BOX.width / 2, y: POINTER_BOX.y + POINTER_BOX.height / 2 }),
  },
  shade: 360,
  mini: 224,
  behind: 640,
  behindHalf: BEHIND * HALF,
  wedges: ["#8A1FE0", "#F0147E", "#5A22D8", "#FF5A1F"],
  bulb: "#FFD884",
  ray: "#C03CFF",
  sheet: "#1C2026",
};
/** Colour and alpha quality for each: soft pictures hide more. */
const QUALITY = { frame: [80, 90], pointer: [86, 90], mini: [88, 90], lights: [70, 100], shade: [60, 70], rays: [50, 90] };

const tmp = mkdtempSync(join(tmpdir(), "wheel3d-"));
try {
  await trace({ job: JSON.stringify(job) }, { shader: readFileSync(join(HERE, "shader.glsl"), "utf8"), out: tmp, page: join(HERE, "bake.html") });
  for (const file of readdirSync(join(tmp, "wheel"))) {
    const name = basename(file, ".png");
    const [q, alpha] = QUALITY[name.split("-")[0]];
    execFileSync("cwebp", ["-quiet", "-q", String(q), "-alpha_q", String(alpha), "-m", "6", join(tmp, "wheel", file), "-o", join(OUT, `${name}.webp`)]);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
