/**
 * The pawn: a turned board-game piece, coloured on the phone.
 *
 * render/pieceLight.ts holds the light on one pawn. This multiplies it by a
 * team colour, once per colour and size, and keeps the result, so a pawn on the
 * board is two plain images, itself and its shadow, however many are moving.
 * It is drawn into ordinary memory rather than on the graphics chip, so the
 * pictures outlive the app being put away and brought back.
 */

import {
  BlurStyle,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkImage,
  type SkRuntimeEffect,
  type SkShader,
} from "@shopify/react-native-skia";
import { pawnBox, shadowBox, type PawnBox } from "./pawnBox";
import { PAWN_SAMPLES, PAWN_SKSL, linearRGB } from "./pawnShader";
import { PAWN_LIGHT } from "./pieceLight";

/** One picture, and where it goes in points from the pawn's spot on the board. */
export interface Sprite extends PawnBox {
  image: SkImage;
}

let effect: SkRuntimeEffect | null = null;
let light: SkShader | null = null;

/** Newest last. A board needs a handful; trying on boards in the shop makes
 *  more, and the oldest go. */
const made = new Map<string, Sprite | null>();
const KEEP = 60;

function once(key: string, make: () => Sprite | null): Sprite | null {
  const had = made.get(key);
  if (had !== undefined) return had;
  const sprite = make();
  made.set(key, sprite);
  if (made.size > KEEP) made.delete(made.keys().next().value!);
  return sprite;
}

/** A pawn of `color` for a board spot of radius `r` points, on a screen with
 *  `dpr` pixels to the point. Null only if the phone has no memory for it. */
export function pawnSprite(color: string, r: number, dpr: number): Sprite | null {
  return once(`${color}|${r.toFixed(2)}|${dpr}`, () => {
    effect ??= Skia.RuntimeEffect.Make(PAWN_SKSL);
    light ??=
      Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(PAWN_LIGHT.png))?.makeShaderOptions(
        TileMode.Decal,
        TileMode.Decal,
        FilterMode.Linear,
        MipmapMode.None,
      ) ?? null;
    const box = pawnBox(r, dpr);
    const surface = Skia.Surface.Make(box.pxWidth, box.pxHeight);
    if (!effect || !light || !surface) return null;
    const samples = Math.min(PAWN_SAMPLES, Math.max(1, Math.ceil(box.ratio)));
    const paint = Skia.Paint();
    paint.setShader(effect.makeShaderWithChildren([...linearRGB(color), PAWN_LIGHT.w, box.ratio, samples], [light]));
    surface.getCanvas().drawPaint(paint);
    surface.flush();
    return { ...box, image: surface.makeImageSnapshot() };
  });
}

/** The shadow a standing pawn throws: a soft one off to the right, and a tight
 *  dark one where it touches the board. The same for every colour. */
export function pawnShadow(r: number, dpr: number): Sprite | null {
  return once(`shadow|${r.toFixed(2)}|${dpr}`, () => {
    const box = shadowBox(r, dpr);
    const surface = Skia.Surface.Make(box.pxWidth, box.pxHeight);
    if (!surface) return null;
    const canvas = surface.getCanvas();
    canvas.scale(dpr, dpr);
    canvas.translate(-box.x, -box.y);
    const { unit, foot } = box;
    const pool = (x: number, y: number, rx: number, ry: number, alpha: number, blur: number) => {
      const p = Skia.Paint();
      p.setAntiAlias(true);
      p.setColor(Skia.Color(`rgba(10,14,24,${alpha})`));
      p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur * unit, true));
      canvas.drawOval(Skia.XYWHRect((x - rx) * unit, foot + (y - ry) * unit, rx * 2 * unit, ry * 2 * unit), p);
    };
    pool(0.17, 0.02, 0.46, 0.2, 0.3, 0.09);
    pool(0.02, 0.05, 0.42, 0.235, 0.42, 0.035);
    surface.flush();
    return { ...box, image: surface.makeImageSnapshot() };
  });
}
