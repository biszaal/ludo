/**
 * The turning part of the 3D reward wheel: wedges, ribs, pegs and hub, lit by
 * a light that stays still while they turn.
 *
 * Everything that does not turn (rim, drum, bulbs, pointer) is a picture made
 * once by scripts/wheel3d; this is the only part drawn live, so it is kept
 * cheap. The surface is a height map: for each pixel, walk down the line of
 * sight until it meets the surface, find what is there, and light it by the way
 * that spot faces. No loop over lights or bulbs, no second bounce.
 *
 * Free of Skia, so that a test can compile and draw it.
 */

import { DISTANCE, FACE_R, HALF, HUB_R, LOOK_Z, PEG_R, TILT } from "./wheelView";

/** The most wedges a wheel can have. */
export const MAX_WEDGES = 12;

/** The light the bulbs throw on the face, held steady while they blink: the
 *  face would otherwise have to be drawn again for every blink. */
const BULB_LIGHT = 0.6;

const num = (v: number) => v.toFixed(5);

export const WHEEL_SKSL = `
uniform shader labels;     // the amounts, on nothing: a square over the face
uniform float side;        // that square's width, in its pixels
uniform float2 middle;     // the stage's middle, in this canvas
uniform float stage;       // the stage's width, in points
uniform float2 turn;       // the turn's cosine and sine, clockwise
uniform float count;       // wedges
uniform float gold;        // the wedge painted gold, or -1
uniform float won;         // the wedge that won, or -1
uniform float lift;        // how far it has risen, 0 to 1
uniform float glow;        // how brightly it shines
uniform float2 nudge;      // where in the pixel to look, from its middle
uniform float share;       // how much of the finished picture this look is
uniform float3 metal;      // ribs, pegs and ring
uniform float3 paint[${MAX_WEDGES}];

const float RF = ${num(FACE_R)};
const float HR = ${num(HUB_R)};
const float PEG = ${num(PEG_R)};
const float D = ${num(DISTANCE)};
const float CT = ${num(Math.cos(TILT))};
const float ST = ${num(Math.sin(TILT))};
const float TAU = 6.28318531;
const float3 L0 = float3(-0.399, 0.718, 0.569);

// From the still wheel to the turning face, and back.
float2 onFace(float2 p) { return float2(turn.x * p.x - turn.y * p.y, turn.y * p.x + turn.x * p.y); }
float2 offFace(float2 p) { return float2(turn.x * p.x + turn.y * p.y, turn.x * p.y - turn.y * p.x); }

float star(float2 p, float r, float rf) {
  const float2 k1 = float2(0.809017, -0.587785); const float2 k2 = float2(-0.809017, -0.587785);
  p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  float2 ba = rf * float2(0.587785, 0.809017) - float2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

// Where p is on the turning face: x across from its wedge's middle line (in
// wedges), y the wedge, z how far in from the wedge's edge.
float3 wedge(float2 q, float r) {
  float st = TAU / count;
  float f = atan(q.x, q.y) / st;
  float k = floor(f + 0.5);
  float a = f - k;
  float w = min(r * sin((0.5 - abs(a)) * st) - 0.012, min(r - HR - 0.02, RF - 0.03 - r));
  return float3(a, mod(k, count), w);
}
float hubTop(float2 q, float r) {
  float x = min(r / 0.2, 1.0);
  return 0.055 + 0.075 * sqrt(max(1.0 - x * x, 0.0)) + 0.02 * smoothstep(0.01, -0.012, star(q, 0.115, 0.46) - 0.006);
}
// Where the nearest rib is: x across it, y along it.
float2 rib(float r, float a) { float b = (0.5 - abs(a)) * TAU / count; return float2(r * sin(b), r * cos(b)); }

// A round bar: its height w away from its middle. Its sides are a touch less
// than upright, so that a line of sight cannot step over it.
float bar(float w, float z, float r) { return w < r ? z + sqrt(r * r - w * w) : z - (w - r) * 4.0; }

// The surface at p, and which piece it belongs to:
// 0 wedge, 1 rib, 2 peg, 3 the hub's ring, 4 hub.
float2 surface(float2 p) {
  float r = length(p);
  float2 q = onFace(p);
  if (r < 0.19) return float2(hubTop(q, r), 4.0);
  float3 k = wedge(q, r);
  float x = clamp(k.z / 0.055, 0.0, 1.0);
  float2 best = float2(0.042 * sqrt(max(1.0 - (1.0 - x) * (1.0 - x), 0.0)), 0.0);
  if (k.y == won) best.x += 0.085 * lift * smoothstep(0.0, 0.016, k.z);
  float2 b = rib(r, k.x);
  float h = bar(b.x, 0.026, 0.0135);
  if (h > best.x) best = float2(h, 1.0);
  h = bar(length(float2(b.x, b.y - PEG)), 0.075, 0.024);
  if (h > best.x) best = float2(h, 2.0);
  h = bar(abs(r - HR), 0.05, 0.026);
  if (h > best.x) best = float2(h, 3.0);
  return best;
}

float box(float3 d, float3 l, float3 u, float3 v, float2 s, float e) {
  float c = dot(d, l);
  if (c <= 0.0) return 0.0;
  float2 q = abs(float2(dot(d, u), dot(d, v)) / c);
  return smoothstep(s.x + e, s.x - e, q.x) * smoothstep(s.y + e, s.y - e, q.y);
}
// The room the wheel reflects: a big window, a strip of light, a warm floor.
float3 room(float3 d) {
  float3 c = mix(float3(0.03, 0.026, 0.06), float3(0.26, 0.28, 0.40), smoothstep(-0.3, 1.0, d.y));
  c += float3(5.2, 5.04, 4.78) * box(d, float3(-0.5217, 0.7424, 0.4214), float3(0.6283, 0.0, 0.7780), float3(0.5776, 0.6706, -0.4664), float2(0.42, 0.26), 0.07);
  c += float3(1.92, 2.11, 2.4) * box(d, float3(0.8602, 0.3401, 0.3801), float3(0.4042, 0.0, -0.9147), float3(-0.3111, 0.9404, -0.1375), float2(0.13, 0.62), 0.06);
  return c + float3(0.41, 0.09, 0.41) * smoothstep(0.15, -0.9, d.y) * 0.75;
}
// Metal of colour f0, facing n, that mirrors \`seen\`.
float3 shine(float3 seen, float3 n, float3 v, float3 f0, float shade) {
  float f = pow(1.0 - max(dot(n, v), 0.0), 5.0);
  float3 c = seen * mix(f0, float3(1.0), f * 0.6);
  return (c + f0 * (0.10 + 0.34 * max(dot(n, L0), 0.0))) * mix(shade, 1.0, 0.25);
}
// The rim and the hub stand between the light and some of the face.
float lit(float3 p) {
  float2 l = L0.xy / L0.z;
  float s = 1.0 - smoothstep(RF - 0.035, RF + 0.025, length(p.xy + l * max(0.095 - p.z, 0.0)));
  float2 a = p.xy; float2 b = l * 0.075; float t = clamp(-dot(a, b) / dot(b, b), 0.0, 1.0);
  return s * smoothstep(HR - 0.01, HR + 0.05, length(a + b * t));
}

float4 look(float2 xy) {
  float2 uv = (xy - middle) / stage * ${num(2 * HALF)};
  uv.y = -uv.y;
  float3 fwd = float3(0.0, ST, -CT);
  float3 ro = -fwd * D + float3(0.0, 0.0, ${num(LOOK_Z)});
  float3 rd = normalize(fwd * D + float3(uv.x, uv.y * CT, uv.y * ST));
  float t = (0.152 - ro.z) / rd.z;
  float3 p = ro + rd * t;
  float2 s = float2(0.0);
  for (int i = 0; i < 18; i++) {
    p = ro + rd * t;
    s = surface(p.xy);
    float gap = p.z - s.x;
    if (gap < 0.0015) break;
    t += gap * 0.7;
  }
  float r = length(p.xy);
  // Soft at the outer edge; the rim's picture covers the rest.
  float edge = clamp((RF + 0.012 - r) * stage / ${num(HALF)}, 0.0, 1.0);
  if (edge <= 0.0) return float4(0.0);

  float3 v = -rd;
  float2 q = onFace(p.xy);
  float3 k = wedge(q, r);
  float2 out2 = p.xy / max(r, 0.001);
  float a = (k.x < 0.0 ? 0.5 : -0.5) * TAU / count + k.x * TAU / count;   // from the nearest rib, radians
  float2 across = float2(out2.y, -out2.x) * cos(a) - out2 * sin(a);        // square to that rib, clockwise
  float3 warm = float3(1.0, 0.686, 0.231) * ${num(BULB_LIGHT)};
  float reach = 1.0 / (1.0 + ((0.905 - r) * (0.905 - r) + 0.006) * 85.0);

  // Which way that spot faces.
  float3 n;
  if (s.y < 0.5) {
    // A lacquered pillow: round at the edges, flat on top.
    float x = clamp(k.z / 0.055, 0.0, 1.0);
    float slope = x < 1.0 && x > 0.0 ? 0.042 / 0.055 * (1.0 - x) / sqrt(max(1.0 - (1.0 - x) * (1.0 - x), 0.02)) : 0.0;
    float side1 = r * sin(abs(a)) - 0.012;
    float2 inward = side1 <= k.z + 0.0005 ? across * (a < 0.0 ? -1.0 : 1.0) : (r - HR < RF - r ? out2 : -out2);
    n = normalize(float3(-inward * slope, 1.0));
  } else if (s.y < 1.5) {
    float x = clamp(r * sin(a) / 0.0135, -1.0, 1.0);
    n = float3(across * x, sqrt(1.0 - x * x));
  } else if (s.y < 2.5) {
    float2 e = float2(r * sin(a), r * cos(a) - PEG) / 0.024;
    float2 along = out2 * cos(a) + float2(out2.y, -out2.x) * sin(a);
    n = float3(across * e.x + along * e.y, 0.0);
    n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.0));
  } else if (s.y < 3.5) {
    float x = clamp((r - HR) / 0.026, -1.0, 1.0);
    n = float3(out2 * x, sqrt(1.0 - x * x));
  } else {
    const float2 e = float2(0.004, 0.0);
    float h = hubTop(q, r);
    float2 g = float2(hubTop(q + e.xy, length(q + e.xy)) - h, hubTop(q + e.yx, length(q + e.yx)) - h) / 0.004;
    n = normalize(float3(-offFace(g), 1.0));
  }

  // What it mirrors, and how much. Asked once here for every piece: the room
  // written out in each of them made the program twice as long to build.
  float3 seen = room(reflect(-v, n));
  float f = pow(1.0 - max(dot(n, v), 0.0), 5.0);
  float dif = max(dot(n, L0), 0.0);
  float3 c;
  if (s.y > 0.5 && s.y < 3.5) {
    c = shine(seen, n, v, metal, 0.85) + warm * reach * metal * 0.9;
  } else if (s.y > 3.5) {
    float3 enamel = float3(0.24, 0.03, 0.55) * (0.35 + 0.9 * dif) + seen * (0.07 + 0.9 * f);
    c = mix(shine(seen, n, v, metal, 1.0), enamel, smoothstep(-0.004, 0.006, star(q, 0.115, 0.46) - 0.006));
  } else {
    float sh = lit(p);
    float3 col = float3(0.0);
    for (int i = 0; i < ${MAX_WEDGES}; i++) if (float(i) == k.y) col = paint[i];
    float win = k.y == won ? glow : 0.0;
    float ray = 0.5 + 0.5 * cos(atan(q.x, q.y) * count * 6.0);
    c = col * mix(0.72, 1.18, smoothstep(0.2, 0.78, r)) * (0.92 + 0.18 * ray * smoothstep(0.2, 0.5, r)) * (0.58 + 0.86 * dif * mix(0.4, 1.0, sh)) + col * col * 0.16;
    if (k.y == gold) {
      float3 m = normalize(n + float3(0.0, 0.0, 1.2));
      c = mix(c * 1.15, shine(room(reflect(-v, m)), m, v, float3(1.0, 0.62, 0.10), 1.0) * (0.6 + 0.4 * sh) * (0.9 + 0.2 * ray), 0.5);
    }
    c *= mix(0.55, 1.0, smoothstep(-0.01, 0.05, k.z));
    c += warm * reach * mix(col, float3(1.0), 0.25) * 1.5;
    c += mix(col, float3(1.0), 0.22) * win * 0.42;
    half4 ink = labels.eval((float2(q.x, -q.y) / (2.0 * RF) + 0.5) * side);
    // None of it runs down the sides of the risen wedge.
    if (k.y == won) ink *= half(mix(1.0, smoothstep(0.012, 0.018, k.z), min(lift * 4.0, 1.0)));
    float3 inkRGB = pow(max(float3(ink.rgb) / max(float(ink.a), 0.001), 0.0), float3(2.2)) * float(ink.a);
    c = c * (1.0 - float(ink.a)) + inkRGB * (0.62 + 0.55 * dif * mix(0.5, 1.0, sh)) * (1.0 + 0.3 * win);
    c += seen * (0.062 + 0.9 * f) * mix(0.35, 1.0, sh);
    if (won >= 0.0 && k.y != won) c *= 1.0 - 0.58 * min(lift, 1.0);
  }
  // The same finish as the pictures: a little more colour, bright ends rolled off.
  c = max(mix(float3(dot(c, float3(0.25, 0.6, 0.15))), c, 1.1), 0.0);
  c = mix(c, 0.62 + 0.38 * (1.0 - exp(-(c - 0.62) / 0.38)), step(float3(0.62), c));
  c = pow(clamp(c, 0.0, 1.0), float3(1.0 / 2.2));
  return float4(c * edge, edge);
}

// One look, and no loop over several: a cheap phone writes such a loop out in
// full, and took more than a second to build the program the first time the wheel
// was opened. A smoother picture is several of these added up (wheelLooks).
half4 main(float2 xy) { return half4(look(xy + nudge) * share); }
`;

export interface WheelLook {
  /** The stage's middle in the canvas, and the stage's width, in points. */
  middle: [number, number];
  stage: number;
  /** Width of the label picture, in its pixels. */
  side: number;
  /** Degrees, clockwise. */
  turn: number;
  count: number;
  gold: number;
  won: number;
  lift: number;
  glow: number;
  /** Which of its looks this is; see wheelLooks. */
  look: Look;
  metal: readonly number[];
  /** Linear colours, three numbers a wedge, for all MAX_WEDGES. */
  paint: readonly number[];
}

/** One look: how far from each pixel's middle, in points, and its share of the
 *  finished picture. */
export interface Look {
  x: number;
  y: number;
  share: number;
}

/**
 * How a frame is drawn: one look while the face moves, and four a quarter pixel
 * apart, added together (BlendMode.Plus), when it rests and its edges can be seen.
 * `density` is pixels to a point.
 */
export function wheelLooks(moving: boolean, density: number): Look[] {
  "worklet";
  if (moving) return [{ x: 0, y: 0, share: 1 }];
  const g = 0.5 / density;
  return [
    { x: -0.25 * g, y: -0.75 * g, share: 0.25 },
    { x: 0.75 * g, y: -0.25 * g, share: 0.25 },
    { x: 0.25 * g, y: 0.75 * g, share: 0.25 },
    { x: -0.75 * g, y: 0.25 * g, share: 0.25 },
  ];
}

/** The program's numbers, in the order it declares them. */
export function wheelUniforms(l: WheelLook): number[] {
  "worklet";
  const turn = ((l.turn % 360) * Math.PI) / 180;
  return [l.side, l.middle[0], l.middle[1], l.stage, Math.cos(turn), Math.sin(turn), l.count, l.gold, l.won, l.lift, l.glow, l.look.x, l.look.y, l.look.share, ...l.metal, ...l.paint];
}
