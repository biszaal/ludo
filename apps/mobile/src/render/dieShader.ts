/**
 * The die itself: a solid, rounded, lit cube in any position, wearing a skin.
 *
 * One program draws every frame of it, thrown, landing or lying still, so the
 * die that rolls and the die that lands are the same thing. They used to be two
 * drawings, flat sides in the air and a lit picture on the table, and players
 * saw one turn into the other.
 *
 * For each pixel it finds where a straight line into the screen meets the cube,
 * looks up what the skin has there (render/dieFaces.ts), and lights it by the
 * way that spot faces. The light belongs to the table and not to the die, so it
 * slides over the sides as they turn.
 *
 * Free of Skia, so that a test can compile it: a program that does not compile
 * is a game with no die. One unit is half an edge; y runs down the screen and z
 * into it.
 */

import { faceValues, rotateVec, type Vec3 } from "./dieMath";
import { FACE_ROUND, restPose } from "./dieRoll";

/** Tiles in one row of the skin's sheet: numbers 1 to 6, then the swirl. */
export const SHEET_COLUMNS = 4;
export const SHEET_ROWS = 2;
const SWIRL_TILE = 6;

/** The furthest the die gets from its middle, in half edges. */
export const DIE_REACH = 1.75;

const num = (v: number) => v.toFixed(5);
/** The rolled face as it lies at rest: what the light is measured against. */
const TOP = restPose({ x: 0, y: 0, z: -1 });
const KEY = (() => {
  const l = Math.hypot(0.42, 0.72, 0.72);
  return { x: -0.42 / l, y: -0.72 / l, z: -0.72 / l };
})();
const vec = (v: Vec3) => `float3(${num(v.x)}, ${num(v.y)}, ${num(v.z)})`;
const lightOn = (n: Vec3) =>
  0.4 + 0.2 * (0.5 - 0.5 * n.y) + 0.12 * Math.max(0, -n.z) + 0.56 * Math.max(0, n.x * KEY.x + n.y * KEY.y + n.z * KEY.z);

/** Every material starts with this: the skin's sheet, where the die is, and how
 *  to find the spot on it a pixel looks at. */
const SHAPE = `
uniform shader sheet;    // the skin's six sides and the swirl
uniform float3 right;    // the screen's directions, as the cube sees them
uniform float3 down;
uniform float3 into;
uniform float2 rim[6];   // corners of the outline, before rounding
uniform float3 plus;     // which tile each side wears: +x +y +z
uniform float3 minus;    // -x -y -z
uniform float halfEdge;  // in points
uniform float grain;     // one screen pixel, in half edges
uniform float tile;      // width of a tile, in its pixels
uniform float polish;    // strength of the glint

const float ROUND = ${num(FACE_ROUND)};
const float FLAT = ${num(1 - FACE_ROUND)};
const float3 KEY = ${vec(KEY)};

// How far p is outside one side of the outline (x), and how far from it (y).
float2 side(float2 p, float2 a, float2 b) {
  float2 e = b - a;
  float2 w = p - a;
  float len = length(e);
  float away = length(w - e * clamp(dot(w, e) / max(dot(e, e), 0.000001), 0.0, 1.0));
  if (len < 0.001) return float2(-9.0, away);
  float middle = e.y * a.x - e.x * a.y;
  return float2((e.y * w.x - e.x * w.y) * sign(middle) / len, away);
}

float2 worse(float2 a, float2 b) { return float2(max(a.x, b.x), min(a.y, b.y)); }

// Distance from the die's outline, negative inside it.
float outline(float2 p) {
  float2 d = side(p, rim[5], rim[0]);
  d = worse(d, side(p, rim[0], rim[1]));
  d = worse(d, side(p, rim[1], rim[2]));
  d = worse(d, side(p, rim[2], rim[3]));
  d = worse(d, side(p, rim[3], rim[4]));
  d = worse(d, side(p, rim[4], rim[5]));
  return (d.x > 0.0 ? d.y : d.x) - ROUND;
}

// Where the line from ro along rd meets the rounded cube, or -1.
// After "Rounded box - intersection" by Inigo Quilez (MIT licence).
float meet(float3 ro, float3 rd) {
  float3 m = 1.0 / rd;
  float3 k = abs(m);
  float3 t1 = -m * ro - k;
  float3 t2 = -m * ro + k;
  float near = max(max(t1.x, t1.y), t1.z);
  float far = min(min(t2.x, t2.y), t2.z);
  if (near > far) return -1.0;
  float3 at = ro + near * rd;
  float3 s = sign(at);
  ro *= s;
  rd *= s;
  at = at * s - FLAT;
  at = max(at.xyz, at.yzx);
  if (min(min(at.x, at.y), at.z) < 0.0) return near;

  float3 oc = ro - FLAT;
  float3 dd = rd * rd;
  float3 oo = oc * oc;
  float3 od = oc * rd;
  float r2 = ROUND * ROUND;
  float t = 99.0;
  float b = od.x + od.y + od.z;
  float h = b * b - (oo.x + oo.y + oo.z - r2);
  if (h > 0.0) t = -b - sqrt(h);

  b = od.y + od.z;
  h = b * b - (dd.y + dd.z) * (oo.y + oo.z - r2);
  if (h > 0.0) {
    h = (-b - sqrt(h)) / (dd.y + dd.z);
    if (h > 0.0 && h < t && abs(ro.x + rd.x * h) < FLAT) t = h;
  }
  b = od.z + od.x;
  h = b * b - (dd.z + dd.x) * (oo.z + oo.x - r2);
  if (h > 0.0) {
    h = (-b - sqrt(h)) / (dd.z + dd.x);
    if (h > 0.0 && h < t && abs(ro.y + rd.y * h) < FLAT) t = h;
  }
  b = od.x + od.y;
  h = b * b - (dd.x + dd.y) * (oo.x + oo.y - r2);
  if (h > 0.0) {
    h = (-b - sqrt(h)) / (dd.x + dd.y);
    if (h > 0.0 && h < t && abs(ro.z + rd.z * h) < FLAT) t = h;
  }
  return t > 98.0 ? -1.0 : t;
}

float4 ink(float3 at, float3 axis) {
  float2 uv;
  float which;
  if (axis.x > 0.5) {
    uv = float2(at.x > 0.0 ? at.z : -at.z, at.y);
    which = at.x > 0.0 ? plus.x : minus.x;
  } else if (axis.y > 0.5) {
    uv = float2(at.x, at.y > 0.0 ? at.z : -at.z);
    which = at.y > 0.0 ? plus.y : minus.y;
  } else {
    uv = float2(at.z > 0.0 ? -at.x : at.x, at.y);
    which = at.z > 0.0 ? plus.z : minus.z;
  }
  float row = floor(which / ${num(SHEET_COLUMNS)});
  float2 corner = float2(which - row * ${num(SHEET_COLUMNS)}, row) * tile;
  return float4(sheet.eval(corner + clamp((uv * 0.5 + 0.5) * tile, 0.5, tile - 0.5)));
}

`;

/** The spot this pixel shows (at), the way it faces (n) and the skin there. */
const LOOK = `half4 main(float2 xy) {
  float2 p = xy / halfEdge;
  float d = outline(p);
  float cover = clamp(0.5 - d / grain, 0.0, 1.0);
  if (cover <= 0.0) return half4(0.0);
  // A pixel on the edge shows what is just inside it.
  p -= normalize(p + 0.00001) * max(0.0, d + 0.75 * grain) * 1.3;

  float3 ray = mix(into, float3(0.0001), step(abs(into), float3(0.0001)));
  float3 from = right * p.x + down * p.y - 3.0 * ray;
  float t = meet(from, ray);
  float3 at = from + ray * (t < 0.0 ? 3.0 : t);
  float3 bend = (at - clamp(at, -FLAT, FLAT)) / ROUND;
  float3 n = float3(dot(bend, right), dot(bend, down), dot(bend, into));
  n = t < 0.0 ? float3(normalize(p + 0.00001), 0.0) : normalize(n);

  // The skin, at four spots inside the pixel: a side seen edge-on squeezes its
  // marks, and one spot would make them crawl.
  float3 a = abs(at);
  float3 axis = a.x > a.y && a.x > a.z ? float3(1.0, 0.0, 0.0) : a.y > a.z ? float3(0.0, 1.0, 0.0) : float3(0.0, 0.0, 1.0);
  float lean = dot(ray, axis);
  float3 slide = ray / (lean < 0.0 ? min(lean, -0.2) : max(lean, 0.2));
  float3 dx = (right - slide * dot(right, axis)) * grain * 0.25;
  float3 dy = (down - slide * dot(down, axis)) * grain * 0.25;
  float4 skin = 0.25 * (ink(at + dx + dy, axis) + ink(at + dx - dy, axis) + ink(at - dx + dy, axis) + ink(at - dx - dy, axis));
`;

export const DIE_SKSL = `${SHAPE}${LOOK}
  // The light: from above on the left, and none of it comes from below.
  float facing = max(0.0, -n.z);
  float low = smoothstep(0.55, 1.25, p.y * 0.5 + 0.5) * (1.0 - facing) * 1.4;
  float lit = (0.4 + 0.2 * (0.5 - 0.5 * n.y) + 0.12 * facing + 0.56 * max(0.0, dot(n, KEY)) - 0.12 * low) / ${num(lightOn(TOP))};
  float dark = 1.0 - min(1.0, lit);
  float3 shade = 1.0 - dark * float3(1.0, 0.98, 0.92);  // cool, not grey
  float3 b = abs(bend);
  float edge = 1.0 - 0.8 * pow(max(max(b.x, b.y), b.z), 40.0);  // no glare on a number
  float spot = 0.85 * edge * pow(max(0.0, dot(float3(-2.0 * n.z * n.xy, 1.0 - 2.0 * n.z * n.z), KEY)), 26.0);
  float glint = min(1.0, max(0.0, lit - 1.0) * 1.3 + spot + 0.1 * pow(1.0 - facing, 3.0)) * polish;

  return half4((skin * float4(shade, 1.0) * (1.0 - glint) + glint) * cover);
}`;

/**
 * Frosted glass. The body is not a colour laid over the table: it is light the
 * die picks up, a little more of it the further the eye looks through, and what
 * is on the far sides comes through soft. Nothing in here darkens towards black,
 * which on a dark table is what turns clear glass into a grey block.
 */
export const GLASS_SKSL = `${SHAPE}
uniform float3 deep;     // the glass where it is thick
uniform float3 pale;     // and where it catches the light
float between(float3 v) { return max(min(v.x, v.y), min(max(v.x, v.y), v.z)); }

${LOOK}
  float facing = max(0.0, -n.z);
  float lit = clamp((0.45 + 0.25 * (0.5 - 0.5 * n.y) + 0.5 * max(0.0, dot(n, KEY))) / 1.05, 0.0, 1.0);

  // Through the body: bent on the way in, and out at the far side.
  float3 go = refract(ray, normalize(bend + 0.00001), 0.78);
  go = mix(go, float3(0.0001), step(abs(go), float3(0.0001)));
  float3 wall = (sign(go) - at) / go;
  float deepness = clamp(min(min(wall.x, wall.y), wall.z), 0.0, 3.0);
  float3 back = at + go * deepness;
  float3 b = abs(back);
  float3 far = b.x > b.y && b.x > b.z ? float3(1.0, 0.0, 0.0) : b.y > b.z ? float3(0.0, 1.0, 0.0) : float3(0.0, 0.0, 1.0);
  // What is drawn there, blurred.
  float seen = 0.0;
  for (int i = 0; i < 20; i++) {
    float turn = float(i) * 2.399963;                  // the golden angle: no rings
    float2 off = 0.30 * sqrt((float(i) + 0.5) / 20.0) * float2(cos(turn), sin(turn));
    seen += ink(clamp(back + far.yzx * off.x + far.zxy * off.y, -1.0, 1.0), far).a;
  }
  seen /= 20.0;
  float seam = 1.0 - between(b);                       // the edges at the back
  float behind = exp(-seam * seam * 70.0);
  float2 out2 = float2(dot(back, right), dot(back, down));
  float2 pool = out2 - float2(0.42, 0.62);             // light gathers low on the right
  float caught = exp(-dot(pool, pool) * 1.5);

  float3 glass = mix(deep, pale, clamp(0.10 + 0.28 * lit * facing + 0.45 * caught + 0.40 * behind + 0.40 * seen, 0.0, 1.0));
  float body = clamp(0.30 + 0.12 * deepness + 0.06 * lit + 0.14 * caught + 0.26 * behind + 0.24 * seen, 0.0, 0.92);
  float4 c = float4(glass * body, body);

  // The mark on this side, cut in white: in the shade it goes icy, not grey.
  float4 mark = float4(skin.rgb * mix(mix(pale, float3(1.0), 0.6), float3(1.0), lit), skin.a);
  c = mark + c * (1.0 - mark.a);

  // Light along the near edges, and the glint.
  float round = smoothstep(0.05, 0.62, between(abs(bend)));
  float spot = pow(max(0.0, dot(float3(-2.0 * n.z * n.xy, 1.0 - 2.0 * n.z * n.z), KEY)), 26.0);
  float shine = clamp(round * (0.20 + 0.55 * lit) + 0.8 * spot + 0.35 * pow(1.0 - facing, 3.0), 0.0, 1.0) * polish;
  c = float4(mix(pale, float3(1.0), 0.35 + 0.65 * spot) * shine, shine) + c * (1.0 - shine);
  return half4(c * cover);
}`;

/**
 * Gold: the same die in the same light, but its shade is warm and its shine is
 * gold. Yellow shaded towards black goes olive and white glare on it goes grey,
 * and gold does neither. The shine is a soft gleam that lies across each side,
 * as it does on a very slightly domed one, and slides over it in a roll.
 */
export const METAL_SKSL = `${SHAPE}${LOOK}
  float3 b = abs(bend);
  float edge = smoothstep(0.05, 0.62, max(min(b.x, b.y), min(max(b.x, b.y), b.z)));
  float facing = max(0.0, -n.z);
  float low = smoothstep(0.55, 1.25, p.y * 0.5 + 0.5) * (1.0 - facing) * 1.4;
  float lit = (0.46 + 0.2 * (0.5 - 0.5 * n.y) + 0.12 * facing + 0.56 * max(0.0, dot(n, KEY)) - 0.10 * low) / ${num(lightOn(TOP))};
  float dark = 1.0 - min(1.0, lit);
  float3 c = skin.rgb * (1.0 - dark * float3(0.36, 0.52, 0.90));

  float3 dome = normalize(bend + 0.00001) + 0.30 * at * (1.0 - axis) * (1.0 - edge);
  float3 m = normalize(float3(dot(dome, right), dot(dome, down), dot(dome, into)));
  float3 r = float3(-2.0 * m.z * m.xy, 1.0 - 2.0 * m.z * m.z);
  float across = dot(r, float3(0.8173, -0.5763, 0.0)) - 0.16;
  float along = dot(r, float3(-0.4002, -0.5803, -0.7093));
  float gleam = exp(-across * across * 30.0) * smoothstep(0.20, 0.85, along);
  float bare = smoothstep(0.35, 0.80, skin.r);          // not on the cut marks
  float shine = 0.85 * gleam * mix(0.10, 1.0, bare) + edge * (0.12 + 0.75 * smoothstep(0.75, 1.15, lit)) + 0.10 * pow(1.0 - facing, 3.0);
  return half4(half3(mix(c, float3(1.0, 0.95, 0.60), clamp(shine, 0.0, 1.0) * polish)), 1.0) * cover;
}`;

/** What each kind of die is drawn with. */
export const DIE_PROGRAMS = { solid: DIE_SKSL, glass: GLASS_SKSL, metal: METAL_SKSL } as const;
export type DieMaterial = keyof typeof DIE_PROGRAMS;

/** Which tile each side wears, in the program's order, for the number on top and
 *  the way round it lies (dieMath.sidesTurn). Null is a die nobody has rolled: a
 *  swirl on every side, never a number. */
export function sideTiles(top: number | null, turn = 0): number[] {
  if (top === null) return [SWIRL_TILE, SWIRL_TILE, SWIRL_TILE, SWIRL_TILE, SWIRL_TILE, SWIRL_TILE];
  const f = faceValues(top, turn);
  return [f.right, f.bottom, f.back, f.left, f.top, f.front].map((v) => v - 1);
}

/** What the program needs to draw the die, given where its three axes point.
 *  Above dieUniforms, which uses it: a worklet cannot use one written below it. */
export function axesUniforms(
  x: Vec3,
  y: Vec3,
  z: Vec3,
  tiles: number[],
  halfEdge: number,
  pixel: number,
  tile: number,
  polish: number,
  own: number[] = [],
): number[] {
  "worklet";
  // The outline is what is left of the eight corners without the nearest and
  // the furthest, so each arm is pointed at the eye first.
  const r = 1 - FACE_ROUND;
  const sx = x.z > 0 ? -r : r;
  const sy = y.z > 0 ? -r : r;
  const sz = z.z > 0 ? -r : r;
  const a = { x: x.x * sx, y: x.y * sx };
  const b = { x: y.x * sy, y: y.y * sy };
  const c = { x: z.x * sz, y: z.y * sz };
  return [
    x.x, y.x, z.x,
    x.y, y.y, z.y,
    x.z, y.z, z.z,
    a.x - b.x - c.x, a.y - b.y - c.y,
    a.x + b.x - c.x, a.y + b.y - c.y,
    -a.x + b.x - c.x, -a.y + b.y - c.y,
    -a.x + b.x + c.x, -a.y + b.y + c.y,
    -a.x - b.x + c.x, -a.y - b.y + c.y,
    a.x - b.x + c.x, a.y - b.y + c.y,
    tiles[0]!, tiles[1]!, tiles[2]!,
    tiles[3]!, tiles[4]!, tiles[5]!,
    halfEdge,
    pixel / halfEdge,
    tile,
    polish,
    ...own,
  ];
}

/** The same for the die turned by (ax, ay, az) from rest. */
export function dieUniforms(
  ax: number,
  ay: number,
  az: number,
  tiles: number[],
  halfEdge: number,
  pixel: number,
  tile: number,
  polish: number,
  /** What only this material has: GLASS_SKSL's two colours. */
  own: number[] = [],
): number[] {
  "worklet";
  return axesUniforms(
    restPose(rotateVec({ x: 1, y: 0, z: 0 }, ax, ay, az)),
    restPose(rotateVec({ x: 0, y: 1, z: 0 }, ax, ay, az)),
    restPose(rotateVec({ x: 0, y: 0, z: 1 }, ax, ay, az)),
    tiles,
    halfEdge,
    pixel,
    tile,
    polish,
    own,
  );
}
