/**
 * How the 3D reward wheel is looked at: one camera for the ready-made pictures
 * (scripts/wheel3d), the live face (wheelShader.ts) and anything laid over it.
 *
 * The wheel lies in the plane z = 0 with radius 1, y up, z towards the player.
 * The camera leans, so the wheel's near edge is the bottom of the picture.
 *
 * Free of React Native and Skia, so tests can check it.
 */

/** How far the camera leans, in radians. */
export const TILT = 0.46;
/** Camera distance, in wheel radii. */
export const DISTANCE = 5.2;
/** The wheel is looked at a touch below its face, so the drum is in frame. */
export const LOOK_Z = -0.02;
/** Half the stage's width, in wheel radii: the wheel plus its glow. */
export const HALF = 1.17;

/** Where the coloured face ends, the hub's ring, and the pegs. */
export const FACE_R = 0.8;
export const HUB_R = 0.205;
export const PEG_R = 0.752;
/** Bulbs: how many, how far out, how high. */
export const BULBS = 20;
export const BULB_R = 0.905;
export const BULB_Z = 0.115;
/** The pointer's hinge. */
export const PIVOT = { x: 0, y: 0.985, z: 0.225 } as const;

const C = Math.cos(TILT);
const S = Math.sin(TILT);

export interface Spot {
  /** In stage widths from the stage's top left corner. */
  x: number;
  y: number;
  /** How much closer than the wheel's middle: 1 at the middle. */
  scale: number;
}

/** Where a point of the wheel lands on the stage. */
export function project(x: number, y: number, z: number): Spot {
  "worklet";
  const h = z - LOOK_Z;
  // Right, up and towards the camera.
  const up = y * C + h * S;
  const near = -y * S + h * C;
  const k = DISTANCE / (DISTANCE - near);
  return { x: 0.5 + (x * k) / (2 * HALF), y: 0.5 - (up * k) / (2 * HALF), scale: k };
}

/** The same for a spot given by how far out it is and its angle, in degrees
 *  clockwise from the top. */
export function projectPolar(r: number, deg: number, z: number): Spot {
  "worklet";
  const a = (deg * Math.PI) / 180;
  return project(r * Math.sin(a), r * Math.cos(a), z);
}

/** The part of the stage the live face needs, in stage widths. */
export const FACE_BOX = (() => {
  const top = project(0, FACE_R, 0.1).y;
  const bottom = project(0, -FACE_R, 0).y;
  const right = project(FACE_R, -0.12, 0.03).x;
  const pad = 0.006;
  return { x: 1 - right - pad, y: top - pad, width: 2 * right - 1 + 2 * pad, height: bottom - top + 2 * pad } as const;
})();

/**
 * The ready-made pictures' places, in stage widths.
 *
 * LIGHTS: one square per lit bulb, `size` wide, centred on its bulb; in the file
 * they sit in rows of `across`, bulb 0 (the top one) first, clockwise.
 * POINTER_BOX: the pointer with its shadow. BEHIND: how many stages wide the
 * glow and the beams are, centred on the wheel's middle.
 */
export const LIGHTS = { size: 0.19, across: 5 } as const;
export const POINTER_BOX = { x: 0.36, y: 0.01, width: 0.32, height: 0.32 } as const;
export const BEHIND = 1.32;
