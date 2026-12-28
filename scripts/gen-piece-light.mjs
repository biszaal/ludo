/**
 * Renders the light on the pawn, and writes it to
 * apps/mobile/src/render/pieceLight.ts as an embedded PNG.
 *
 *   node scripts/gen-piece-light.mjs
 *
 * The pawn is a small 3D model, ray-marched here once so that no phone ever has
 * to. What ships is not a picture of a pawn but the light on one: how bright,
 * how shiny and how covered each pixel is. The app multiplies that by a team
 * colour (render/pawnSprite.ts), so every board gets the same solid piece
 * without shipping a sprite for each. (The die turns, so it is lit on the phone
 * instead: render/dieShader.ts.)
 *
 * Embedded rather than bundled as an image file because a game with no pawns on
 * the first frame, or none at all when an asset fails to load, cannot be played.
 *
 * Deterministic: the same script writes the same bytes. Takes a few seconds.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const OUT = fileURLToPath(new URL("../apps/mobile/src/render/pieceLight.ts", import.meta.url));
/** Samples per pixel, each way. */
const SS = 3;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const unit = (v) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Outward direction of a distance field at a point. */
const slope = (f, [x, y, z], e) =>
  unit([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);

// --- The pawn --------------------------------------------------------------
// A turned piece, so its model is a distance in (radius, height). One unit is
// one board cell before the app's own scale; y = 0 is the foot on the board.

const blend = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** A ring with a rounded edge: `R` wide, `h` half-tall, centred at height `y0`. */
const ring = (r, y, y0, R, h, round) => {
  const dx = r - (R - round);
  const dy = Math.abs(y - y0) - (h - round);
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - round;
};
/** The stem, as a radius at each height, joined smoothly. */
const STEM = [[0.1, 0.34], [0.19, 0.29], [0.33, 0.215], [0.5, 0.165], [0.66, 0.142], [0.8, 0.155]];
function stemRadius(y) {
  let i = 0;
  while (i < STEM.length - 2 && y > STEM[i + 1][0]) i++;
  const p0 = STEM[Math.max(0, i - 1)];
  const p1 = STEM[i];
  const p2 = STEM[i + 1];
  const p3 = STEM[Math.min(STEM.length - 1, i + 2)];
  const w = p2[0] - p1[0];
  const t = Math.min(1, Math.max(0, (y - p1[0]) / w));
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * w;
  const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * w;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}
function stem(r, y) {
  const lo = STEM[0][0];
  const hi = STEM[STEM.length - 1][0];
  const yy = Math.min(hi, Math.max(lo, y));
  const s = (stemRadius(yy + 0.004) - stemRadius(yy - 0.004)) / 0.008;
  return Math.max((r - stemRadius(yy)) / Math.sqrt(1 + s * s), lo - y, y - hi);
}
function pawn(x, y, z) {
  const r = Math.hypot(x, z);
  let d = blend(ring(r, y, 0.075, 0.405, 0.075, 0.05), ring(r, y, 0.17, 0.325, 0.05, 0.045), 0.03);
  d = blend(d, stem(r, y), 0.05);
  d = blend(d, ring(r, y, 0.815, 0.24, 0.047, 0.044), 0.025);
  return Math.min(d, Math.hypot(r, y - 1.08) - 0.278);
}

function pawnLight() {
  const px = 200;
  const box = { x0: -0.6, x1: 0.6, y0: -1.5, y1: 0.36 };
  const w = Math.round((box.x1 - box.x0) * px);
  const h = Math.round((box.y1 - box.y0) * px);
  // The camera looks down at 34 degrees; the board is seen from straight above,
  // and the difference is what makes the piece stand up off it.
  const pitch = (34 * Math.PI) / 180;
  const view = [0, -Math.sin(pitch), -Math.cos(pitch)];
  const up = [0, Math.cos(pitch), -Math.sin(pitch)];
  const key = unit([-0.62, 0.92, 0.62]);
  const back = unit([0.85, 0.35, -0.55]);

  const shadowed = ([x, y, z]) => {
    let lit = 1;
    let t = 0.03;
    for (let i = 0; i < 26 && t < 1.2; i++) {
      const d = pawn(x + key[0] * t, y + key[1] * t, z + key[2] * t);
      if (d < 0.001) return 0;
      lit = Math.min(lit, (7 * d) / t);
      t += Math.max(0.02, d * 0.8);
    }
    return smooth(0, 1, lit);
  };
  /** How open to the room a point is: creases and the foot are not. */
  const openness = ([x, y, z], n) => {
    let shut = 0;
    let weight = 1;
    for (let i = 1; i <= 5; i++) {
      const s = 0.035 * i;
      shut += (s - Math.min(pawn(x + n[0] * s, y + n[1] * s, z + n[2] * s), y + n[1] * s)) * weight;
      weight *= 0.72;
    }
    return Math.min(1, Math.max(0, 1 - 2.6 * shut));
  };
  const shadeAt = (p) => {
    const n = slope(pawn, p, 0.0015);
    const open = openness(p, n);
    const facingKey = Math.max(0, dot(n, key));
    const lit = facingKey > 0 ? shadowed(p) : 0;
    const facing = Math.max(0, -dot(n, view));
    const grazing = Math.pow(1 - facing, 3);
    const sky = 0.5 + 0.5 * n[1];
    const bounce = Math.max(0, -n[1]) * 0.35 + Math.max(0, 0.35 - p[1]) * 0.12;
    const diffuse =
      (0.15 * open + 0.22 * sky * open + 0.2 * facing * open + 1.12 * facingKey * lit + bounce * open * 0.8) *
      (1 - 0.3 * grazing); // edges fall away, so it stands off a cell of its own colour
    const k = 2 * dot(view, n);
    const ref = view.map((v, i) => v - k * n[i]);
    // A soft window up and to the left, and a thin strip of light behind.
    const lx = ref[0] / (Math.abs(ref[1]) + 0.35);
    const lz = ref[2] / (Math.abs(ref[1]) + 0.35);
    const window =
      ref[1] > 0
        ? smooth(-1.18, -1, lx) * (1 - smooth(-0.28, -0.12, lx)) * smooth(-0.12, 0.04, lz) * (1 - smooth(0.62, 0.82, lz))
        : 0;
    const halo = Math.pow(Math.max(0, dot(ref, key)), 18) * 0.3;
    const rim = Math.pow(Math.max(0, dot(ref, back)), 7) * 0.55 * (0.3 + grazing);
    return [diffuse, (window * 0.8 + halo) * (0.25 + 0.75 * Math.max(lit, 0.2)) + rim + grazing * 0.1 * sky];
  };

  const diffuse = new Float64Array(w * h);
  const shine = new Float64Array(w * h);
  const cover = new Float64Array(w * h);
  const outline = new Float64Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const q = j * w + i;
      let hits = 0;
      for (let a = 0; a < SS; a++) {
        for (let b = 0; b < SS; b++) {
          const sx = box.x0 + (i + (a + 0.5) / SS) / px;
          const sy = -(box.y0 + (j + (b + 0.5) / SS) / px);
          const from = [sx, sy * up[1] - view[1] * 3, sy * up[2] - view[2] * 3];
          let t = 1;
          let near = 9;
          let hit = null;
          for (let k = 0; k < 90 && t <= 6; k++) {
            const p = from.map((v, c) => v + view[c] * t);
            const d = pawn(...p);
            near = Math.min(near, d);
            if (d < 0.0012) {
              hit = p;
              break;
            }
            t += d * 0.75;
          }
          if (!hit) {
            outline[q] += 1 - smooth(0.004, 0.03, near);
            continue;
          }
          const [d, s] = shadeAt(hit);
          diffuse[q] += d;
          shine[q] += s;
          hits++;
        }
      }
      if (hits) {
        diffuse[q] /= hits;
        shine[q] /= hits;
      }
      cover[q] = hits / (SS * SS);
      outline[q] /= SS * SS;
    }
  }
  // Carry the light a few pixels past the edge, so shrinking the picture never
  // mixes the piece's rim with the black outside it.
  bleed(diffuse, cover, w, h);
  bleed(shine, cover, w, h);

  // Two tiles side by side, all in plain RGB: [diffuse / 1.8, shine, cover] and
  // [outline]. No alpha channel, because decoding would multiply it in.
  const out = Buffer.alloc(w * 2 * h * 3);
  const byte = (v) => Math.min(255, Math.max(0, Math.round(v * 255)));
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const q = j * w + i;
      const l = (j * w * 2 + i) * 3;
      out[l] = byte(diffuse[q] / 1.8);
      out[l + 1] = byte(shine[q]);
      out[l + 2] = byte(cover[q]);
      out[l + w * 3] = byte(outline[q]);
    }
  }
  return { png: png(w * 2, h, out), w, h, px, ox: Math.round(-box.x0 * px), oy: Math.round(-box.y0 * px) };
}

function bleed(map, cover, w, h) {
  let known = Uint8Array.from(cover, (c) => (c > 0 ? 1 : 0));
  for (let pass = 0; pass < 6; pass++) {
    const next = known.slice();
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        if (known[j * w + i]) continue;
        let sum = 0;
        let n = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = i + dx;
          const y = j + dy;
          if (x < 0 || y < 0 || x >= w || y >= h || !known[y * w + x]) continue;
          sum += map[y * w + x];
          n++;
        }
        if (n) {
          map[j * w + i] = sum / n;
          next[j * w + i] = 1;
        }
      }
    }
    known = next;
  }
}

// --- PNG -------------------------------------------------------------------

function png(w, h, pixels) {
  const stride = w * 3;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 2; // "up" filter: these are smooth maps
    for (let x = 0; x < stride; x++) {
      const above = y ? pixels[(y - 1) * stride + x] : 0;
      raw[y * (stride + 1) + 1 + x] = (pixels[y * stride + x] - above) & 255;
    }
  }
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = 2; // plain RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}

const p = pawnLight();
writeFileSync(
  OUT,
  `/**
 * The light on the pawn. GENERATED by scripts/gen-piece-light.mjs: change that
 * and run it again, not this.
 */

/** Two tiles side by side: [diffuse / 1.8, shine, cover] and [outline]. The
 *  foot stands at (ox, oy) in a tile; \`px\` pixels make one board cell. */
export const PAWN_LIGHT = {
  w: ${p.w},
  h: ${p.h},
  px: ${p.px},
  ox: ${p.ox},
  oy: ${p.oy},
  png: "${p.png}",
};
`,
);
console.log(`pawn ${(p.png.length / 1024).toFixed(0)} KB`);
