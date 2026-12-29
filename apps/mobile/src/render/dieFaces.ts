/**
 * What a die skin has on its six sides, laid out flat: one picture with a tile
 * for each number and one for the swirl that means "not rolled yet".
 *
 * render/dieShader.ts wraps it round the die and lights it, so nothing here is
 * shaded, and every side gets everything the skin has: whichever one ends up on
 * top must look the same as it did on the way there.
 *
 * Made once per skin and size and kept, in ordinary memory rather than on the
 * graphics chip, so it outlives the app being put away and brought back.
 */

import {
  BlurStyle,
  ClipOp,
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  type SkCanvas,
  type SkShader,
} from "@shopify/react-native-skia";
import { shade } from "../theme";
import { rgbHex, type DiceRenderParams } from "./diceSkins";
import { swirlPoints } from "./dieMath";
import { appendNumeral, NUMERAL_FACE_R, NUMERAL_KEYLINE, NUMERAL_STROKE, type Numeral } from "./dieNumerals";
import { DOT_R, FACE_ROUND } from "./dieRoll";
import { SHEET_COLUMNS, SHEET_ROWS } from "./dieShader";
import { appendMotif, motifStyle } from "./faceMotifs";
import { appendPip, overlayArt } from "./pipShapes";

/** Dot centres on a face that spans -1 to 1, per value. */
const FACE_DOTS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-0.48, -0.48], [0.48, 0.48]],
  3: [[-0.48, -0.48], [0, 0], [0.48, 0.48]],
  4: [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]],
  5: [[-0.48, -0.48], [0.48, -0.48], [0, 0], [-0.48, 0.48], [0.48, 0.48]],
  6: [[-0.48, -0.54], [0.48, -0.54], [-0.48, 0], [0.48, 0], [-0.48, 0.54], [0.48, 0.54]],
};
/** Shaped pips are drawn a little bigger than dots: they carry less ink. */
const SHAPE_R = 0.24;

/** Where a prestige skin's frame runs: inside the rounded edge, not over it. */
const FRAME_AT = 0.874;

const side = () => Skia.XYWHRect(-1, -1, 2, 2);

function fill(color?: string) {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  if (color) p.setColor(Skia.Color(color));
  return p;
}

function line(width: number, color: string) {
  const p = fill(color);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setStrokeCap(StrokeCap.Round);
  p.setStrokeJoin(StrokeJoin.Round);
  return p;
}

function linear(from: [number, number], to: [number, number], colors: string[], stops: number[] | null) {
  const p = fill();
  p.setShader(
    Skia.Shader.MakeLinearGradient(
      { x: from[0], y: from[1] },
      { x: to[0], y: to[1] },
      colors.map((c) => Skia.Color(c)),
      stops,
      TileMode.Clamp,
    ),
  );
  return p;
}

/** Texture, ornament, polish and frame. */
function drawFinish(canvas: SkCanvas, sp: DiceRenderParams) {
  const ink = rgbHex(sp.pipRGB);
  if (sp.overlay) {
    const art = overlayArt(sp.overlay, sp.overlaySeed);
    for (const d of art.dots) {
      const p = fill(ink);
      p.setAlphaf(d.a);
      canvas.drawCircle(d.x * 2 - 1, d.y * 2 - 1, d.r * 2, p);
    }
    for (const s of art.strokes) {
      // The lit half of a texture: see OverlayStroke.light.
      const p = line(s.w * 2, s.light ? "#FFFFFF" : ink);
      p.setAlphaf(s.a);
      const path = Skia.PathBuilder.Make();
      s.pts.forEach(([x, y], i) => (i ? path.lineTo(x * 2 - 1, y * 2 - 1) : path.moveTo(x * 2 - 1, y * 2 - 1)));
      canvas.drawPath(path.detach(), p);
    }
  }
  if (sp.motif) {
    const r = sp.motif.scale * 2;
    const style = motifStyle(sp.motif.kind);
    const p = style.style === "stroke" ? line(style.width * r, sp.motif.color) : fill(sp.motif.color);
    p.setAlphaf(sp.motif.alpha);
    const path = Skia.PathBuilder.Make();
    appendMotif(path, sp.motif.kind, 0, 0, r);
    canvas.drawPath(path.detach(), p);
  }
  // Glass gets its light from the program, where it moves, and has no frame.
  if (sp.material === "glass") return;
  if (sp.sheen > 0) {
    const a = sp.sheen;
    canvas.drawRect(
      side(),
      linear([-1, -1], [-0.7, 0.45], [`rgba(255,255,255,${a})`, `rgba(255,255,255,${a * 0.45})`, "rgba(255,255,255,0)"], [0, 0.38, 0.62]),
    );
  }
  if (sp.frame) {
    const box = Skia.XYWHRect(-FRAME_AT, -FRAME_AT, FRAME_AT * 2, FRAME_AT * 2);
    canvas.drawRRect(Skia.RRectXY(box, FACE_ROUND * FRAME_AT, FACE_ROUND * FRAME_AT), line(0.09, sp.frame));
  }
}

/** The number on one side, or the swirl that means "not rolled yet". */
function drawMarks(canvas: SkCanvas, sp: DiceRenderParams, value: number | null) {
  const ink = rgbHex(sp.pipRGB);
  const glow = sp.glow;

  if (value === null) {
    const swirl = Skia.PathBuilder.Make();
    swirlPoints().forEach((p, i) => (i ? swirl.lineTo(p.x, p.y) : swirl.moveTo(p.x, p.y)));
    canvas.drawPath(swirl.detach(), line(0.17, ink));
    return;
  }

  if (sp.pipShape === "numeral") {
    const builder = Skia.PathBuilder.Make();
    appendNumeral(builder, value as Numeral, 0, 0, NUMERAL_FACE_R);
    const numeral = builder.detach();
    const w = NUMERAL_FACE_R * NUMERAL_STROKE;
    // One path, stroked from widest to narrowest, so each pass survives only as
    // a rim around the next.
    const pass = (width: number, color: string, alpha = 1, dy = 0, blur = 0) => {
      const p = line(width, color);
      p.setAlphaf(alpha);
      if (blur) p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true));
      canvas.save();
      canvas.translate(0, dy);
      canvas.drawPath(numeral, p);
      canvas.restore();
    };
    if (glow) pass(w, glow, 1, 0, 0.12);
    // White darkened is grey, and a grey line on glass looks like dirt.
    const line2 = sp.material === "glass" && sp.edgeRGB ? shade(rgbHex(sp.edgeRGB), -0.35) : shade(ink, -0.45);
    pass(w * NUMERAL_KEYLINE, line2, sp.material === "glass" ? 0.7 : 1);
    if (sp.sheen > 0 && sp.material !== "glass") {
      pass(w * 1.22, shade(ink, -0.55), Math.min(1, sp.sheen * 1.3), NUMERAL_FACE_R * 0.055);
      // Cut into gold, the lit side of the cut is gold.
      const lip = sp.material === "metal" ? rgbHex(sp.faceRGB) : shade(ink, 0.6);
      pass(w * 1.22, lip, Math.min(1, sp.sheen * 1.5), -NUMERAL_FACE_R * 0.055);
    }
    pass(w, ink);
    return;
  }

  const dots = FACE_DOTS[value]!;
  const builder = Skia.PathBuilder.Make();
  for (const [x, y] of dots) {
    if (sp.pipShape === "dot") builder.addCircle(x, y, DOT_R);
    else appendPip(builder, sp.pipShape, x, y, SHAPE_R);
  }
  const pips = builder.detach();
  if (glow) {
    const p = fill(glow);
    p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 0.14, true));
    canvas.drawPath(pips, p);
  }
  if (sp.pipShape !== "dot") {
    canvas.drawPath(pips, line(0.07, shade(ink, -0.45)));
    canvas.drawPath(pips, fill(ink));
    return;
  }
  // Dots are drilled: dark under the upper lip, lit along the lower one.
  for (const [x, y] of dots) canvas.drawCircle(x + 0.012, y + 0.028, DOT_R * 1.07, fill("rgba(255,255,255,0.55)"));
  canvas.drawPath(pips, fill(ink));
  for (const [x, y] of dots) {
    canvas.drawCircle(
      x,
      y,
      DOT_R,
      linear(
        [x - DOT_R * 0.4, y - DOT_R],
        [x + DOT_R * 0.4, y + DOT_R],
        ["rgba(0,0,0,0.55)", "rgba(0,0,0,0)", "rgba(255,255,255,0.28)"],
        [0, 0.5, 1],
      ),
    );
  }
}

function drawSheet(sp: DiceRenderParams, tile: number): SkShader | null {
  const surface = Skia.Surface.Make(tile * SHEET_COLUMNS, tile * SHEET_ROWS);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  const body = sp.gradient ? linear([-1, -1], [1, 1], sp.gradient.colors, sp.gradient.stops) : fill(rgbHex(sp.faceRGB));
  body.setAntiAlias(false);
  // Shaped marks and numbers shrink to stay clear of a frame.
  const shrink = sp.frame && sp.material !== "glass" && sp.pipShape !== "dot" ? FRAME_AT - 0.07 : 1;
  [1, 2, 3, 4, 5, 6, null].forEach((value, i) => {
    canvas.save();
    canvas.translate(((i % SHEET_COLUMNS) + 0.5) * tile, (Math.floor(i / SHEET_COLUMNS) + 0.5) * tile);
    canvas.scale(tile / 2, tile / 2);
    canvas.clipRect(side(), ClipOp.Intersect, false);
    // The program makes the body of a glass die; its sheet is only the marks.
    if (sp.material !== "glass") canvas.drawRect(side(), body);
    drawFinish(canvas, sp);
    canvas.scale(shrink, shrink);
    drawMarks(canvas, sp, value);
    canvas.restore();
  });
  surface.flush();
  return surface.makeImageSnapshot().makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);
}

/** Newest last. A table needs one for each player at most. */
const made = new Map<string, SkShader | null>();
const KEEP = 12;

/** The sheet for a skin, `tile` pixels to a side. Null only if the phone has no
 *  memory for it. */
export function dieSheet(sp: DiceRenderParams, tile: number): SkShader | null {
  const key = `${tile}|${JSON.stringify(sp)}`;
  const had = made.get(key);
  if (had !== undefined) return had;
  const sheet = drawSheet(sp, tile);
  made.set(key, sheet);
  if (made.size > KEEP) made.delete(made.keys().next().value!);
  return sheet;
}
