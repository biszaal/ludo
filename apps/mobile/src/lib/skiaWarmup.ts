/**
 * Warm iOS's Metal shader cache before Home draws (B5).
 *
 * The hang: Skia draws Home on the main thread at launch, and the first time a
 * shape needs a GPU shader that is not in iOS's shader cache yet (after an
 * install, an update, or an iOS update), Apple's Metal compiler runs right
 * there. Usually that is quick. On a busy or low-power phone it has taken from
 * 2 s to 46 s, and twice iOS killed the app for it (Sentry, Nov to Dec 2026,
 * GrCompileMtlShaderLibrary under SkiaUIView drawRect).
 *
 * This Skia build cannot store compiled Metal binaries, so the compile cannot
 * be skipped, only moved. iOS caches compiled shaders by their source, for the
 * app as a whole. So while the loading screen is up, this draws one of each
 * shape Home uses (rectangles, rounded rectangles, circles, paths, strokes,
 * dashes, linear and radial gradients, layers with opacity, clips, text) into
 * a small offscreen surface on the JS thread. The compiles happen here, the
 * main thread stays free, and Home's first draw finds them in the cache.
 *
 * Best effort by design: capped at WARMUP_BUDGET_MS and checked between
 * batches, iOS only, and any failure just ends it. When the cache is already
 * warm it costs a few milliseconds.
 */

import { Platform } from "react-native";
import { ClipOp, PaintStyle, Skia, TileMode, type SkCanvas, type SkPaint, type SkSurface } from "@shopify/react-native-skia";
import { runBudgeted } from "./budgetedSteps";

/** Longest the launch will wait for the warm-up. */
export const WARMUP_BUDGET_MS = 2_000;

const PAWN = "M20 4 C28 4 32 10 30 17 C29 21 26 23 26 26 L32 40 C33 43 31 45 28 45 L12 45 C9 45 7 43 8 40 L14 26 C14 23 11 21 10 17 C8 10 12 4 20 4 Z";
const GLYPH = "M4 12 L12 4 L20 12 L12 20 Z M9 12 L12 9 L15 12 L12 15 Z";

function paint(color: string, style: PaintStyle = PaintStyle.Fill, width = 0): SkPaint {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  p.setStyle(style);
  if (width > 0) p.setStrokeWidth(width);
  return p;
}

function batches(surface: SkSurface): Array<() => void> {
  const c: SkCanvas = surface.getCanvas();
  const flush = () => surface.flush();
  const rect = Skia.XYWHRect(8, 8, 96, 56);
  const pawn = Skia.Path.MakeFromSVGString(PAWN);
  const glyph = Skia.Path.MakeFromSVGString(GLYPH);
  return [
    // Solid fills: the shapes nearly every tile and chip is made of.
    () => {
      c.drawRect(rect, paint("#2b3140"));
      c.drawRRect(Skia.RRectXY(rect, 12, 12), paint("#d94848"));
      c.drawRRect(Skia.RRectXY(Skia.XYWHRect(120, 8, 40, 40), 20, 8), paint("#3f8f5a"));
      c.drawCircle(60, 120, 22, paint("#f2c230"));
      c.drawOval(Skia.XYWHRect(110, 100, 60, 30), paint("#3b6fd9"));
      if (pawn) c.drawPath(pawn, paint("#e9e4da"));
      if (glyph) c.drawPath(glyph, paint("#ffffff"));
      flush();
    },
    // Strokes and dashes.
    () => {
      c.drawCircle(60, 120, 26, paint("#ffffff", PaintStyle.Stroke, 1.5));
      c.drawRRect(Skia.RRectXY(rect, 12, 12), paint("#ffffff", PaintStyle.Stroke, 2));
      if (glyph) c.drawPath(glyph, paint("#ffffff", PaintStyle.Stroke, 2));
      c.drawLine(8, 200, 200, 200, paint("#ffffff", PaintStyle.Stroke, 2));
      const dashed = paint("#ffffff", PaintStyle.Stroke, 2);
      dashed.setPathEffect(Skia.PathEffect.MakeDash([6, 4], 0));
      c.drawLine(8, 210, 200, 210, dashed);
      flush();
    },
    // Gradients: two stops and several, linear and radial.
    () => {
      const two = paint("#000000");
      two.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: 0, y: 64 }, [Skia.Color("#ffffff"), Skia.Color("#000000")], null, TileMode.Clamp));
      c.drawRRect(Skia.RRectXY(rect, 12, 12), two);
      const many = paint("#000000");
      many.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: 96, y: 0 }, [Skia.Color("#d94848"), Skia.Color("#f2c230"), Skia.Color("#3f8f5a"), Skia.Color("#3b6fd9")], [0, 0.3, 0.7, 1], TileMode.Clamp));
      if (pawn) c.drawPath(pawn, many);
      const radial = paint("#000000");
      radial.setShader(Skia.Shader.MakeRadialGradient({ x: 60, y: 120 }, 30, [Skia.Color("#ffffffcc"), Skia.Color("#00000000")], null, TileMode.Clamp));
      c.drawCircle(60, 120, 30, radial);
      const radial3 = paint("#000000");
      radial3.setShader(Skia.Shader.MakeRadialGradient({ x: 140, y: 115 }, 30, [Skia.Color("#ffffff"), Skia.Color("#888888"), Skia.Color("#222222")], [0, 0.6, 1], TileMode.Clamp));
      c.drawOval(Skia.XYWHRect(110, 100, 60, 30), radial3);
      flush();
    },
    // Layers, clips and transforms: Group opacity, Group clip, rotated pieces.
    () => {
      const layer = Skia.Paint();
      layer.setAlphaf(0.6);
      c.saveLayer(layer);
      c.drawRRect(Skia.RRectXY(rect, 12, 12), paint("#d94848"));
      c.restore();
      c.save();
      c.clipRRect(Skia.RRectXY(Skia.XYWHRect(20, 20, 80, 80), 16, 16), ClipOp.Intersect, true);
      c.drawCircle(60, 60, 50, paint("#3f8f5a"));
      c.restore();
      c.save();
      c.rotate(17, 60, 60);
      c.drawRRect(Skia.RRectXY(rect, 10, 10), paint("#f2c230"));
      if (pawn) c.drawPath(pawn, paint("#3b6fd9"));
      c.restore();
      flush();
    },
    // Text.
    () => {
      c.drawText("Ludo 123", 10, 240, paint("#ffffff"), Skia.Font(undefined, 18));
      flush();
    },
  ];
}

/** Resolves when warmed, or when the budget is spent. Never rejects. */
export async function warmSkiaShaders(): Promise<void> {
  if (Platform.OS !== "ios") return;
  let surface: SkSurface | null = null;
  try {
    surface = Skia.Surface.MakeOffscreen(256, 256);
  } catch {
    surface = null;
  }
  if (!surface) return;
  const started = Date.now();
  const result = await runBudgeted(batches(surface), WARMUP_BUDGET_MS);
  if (__DEV__) console.log(`[skia warmup] ${result.ran} batches, complete=${result.completed}, ${Date.now() - started} ms`);
}
