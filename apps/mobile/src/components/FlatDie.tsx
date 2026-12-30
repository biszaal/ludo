/**
 * The game's 2D die, for a player who picks it in Settings: a cube that tumbles
 * through the air and turns into one flat, square face on the table.
 *
 * It was the only die until the 3D one (Dice.tsx) and is drawn as it was then.
 * When it rolls and when it lands are DieShell's business, shared by the two.
 */

import { useMemo } from "react";
import {
  BlurStyle,
  ClipOp,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
} from "@shopify/react-native-skia";
import {
  cancelAnimation,
  Easing,
  runOnJS,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useFullMotion } from "../lib/useMotion";
import { diceSettle } from "../lib/haptics";
import { DICE_SETTLE_MS, DICE_TURNS_X, DICE_TURNS_Y, FLAT_SPIN_REV_PER_MS } from "../lib/moveTiming";
import { diceRenderParams, hexRGB, type DiceRenderParams } from "../render/diceSkins";
import {
  cubeFaces,
  faceMatrix,
  lambert,
  rotateScaleAbout,
  rotateVec,
  sidesTurn,
  swirlPoints,
  tumbleFaceValue,
  type DieFace,
} from "../render/dieMath";
import { appendMotif, motifStyle } from "../render/faceMotifs";
import { appendPip, overlayArt } from "../render/pipShapes";
import { appendNumeral, NUMERAL_FACE_R, NUMERAL_KEYLINE, NUMERAL_STROKE, type Numeral } from "../render/dieNumerals";
import { DieBox, useDieRoll, type DiceProps, type DieMotion } from "./DieShell";

/** Pip centers on a unit face (x, y in 0..1), per die value. */
const PIP_XY: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.26, 0.26], [0.74, 0.74]],
  3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]],
  4: [[0.26, 0.26], [0.74, 0.26], [0.26, 0.74], [0.74, 0.74]],
  5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
  6: [[0.26, 0.22], [0.74, 0.22], [0.26, 0.5], [0.74, 0.5], [0.26, 0.78], [0.74, 0.78]],
};

/**
 * Blend a color toward white (`amt > 0`) or black (`amt < 0`).
 *
 * Marked "worklet" because both sides need it: the memoized paint kit builds
 * its constant colors with it on the JS thread, and the picture below still
 * shades each tumbling face with it per frame on the UI thread. A plain
 * closure captured into a worklet cannot be called from one.
 */
function mixColor(rgb: [number, number, number], amt: number) {
  "worklet";
  const target = amt >= 0 ? 255 : 0;
  const p = Math.abs(amt);
  const ch = (v: number) => Math.round((target - v) * p + v);
  return Skia.Color((((255 << 24) | (ch(rgb[0]) << 16) | (ch(rgb[1]) << 8) | ch(rgb[2])) >>> 0));
}

/** What light looks like inside a glass die: between its two lighter colours. */
function iceOf(sp: DiceRenderParams): [number, number, number] {
  const [a, b] = sp.gradient ? sp.gradient.colors.slice(0, 2).map(hexRGB) : [sp.faceRGB, sp.faceRGB];
  return a!.map((v, i) => Math.round((v + b![i]!) / 2)) as [number, number, number];
}

/** How solid a clear body is laid down. A little fuller than its clarity says:
 *  flat, it has no depth to pick up colour in. */
const bodyAlpha = (sp: DiceRenderParams) => Math.min(1, (1 - sp.clarity) * 1.35);

interface Polish {
  colors: string[];
  stops: number[];
}

/**
 * The light on a glass face, corner to corner. Null for every other die, which
 * has the plain white sweep it always had. Glass gets the ice it is made of:
 * white at part strength over a dark table is grey.
 */
function polishOf(sp: DiceRenderParams): Polish | null {
  if (sp.material !== "glass") return null;
  const [r, g, b] = iceOf(sp);
  return { colors: [0.72, 0.26, 0, 0].map((a) => `rgba(${r},${g},${b},${a})`), stops: [0, 0.3, 0.46, 1] };
}

function polishShader(polish: Polish, from: [number, number], to: [number, number]) {
  return Skia.Shader.MakeLinearGradient(
    { x: from[0], y: from[1] },
    { x: to[0], y: to[1] },
    polish.colors.map((cc) => Skia.Color(cc)),
    polish.stops,
    TileMode.Clamp,
  );
}

/** The dark line round a number: its own colour darkened, except on glass,
 *  where white darkened would be grey. */
function keylineOf(sp: DiceRenderParams) {
  return sp.material === "glass" && sp.edgeRGB ? mixColor(sp.edgeRGB, -0.3) : mixColor(sp.pipRGB, -0.45);
}

/** The throw: how long the die takes to leave the table at the start of a roll. */
const RISE_MS = 180;

/** How far the roll wobbles off its two main axes. Rides a sine of the phase so
 *  it is exactly zero at every whole revolution — a wobble that did not vanish
 *  there would tilt the die at rest and undo the whole landing guarantee. */
const WOBBLE = 0.4;

export function FlatDie(dice: DiceProps) {
  const { value, size = 64, spinSeq = 0, idle = false, theme, skin } = dice;
  /**
   * `settle` is 0 while the cube is in the air and animates to 1 through the
   * landing squash — it starts at 1 so remounting at the next player's corner
   * shows a resting die rather than replaying a roll. `lift` is the throw.
   */
  const settle = useSharedValue(1);
  const lift = useSharedValue(0);

  const motion = useMemo<DieMotion>(
    () => ({
      spinRate: FLAT_SPIN_REV_PER_MS,
      hitAt: 1, // it stops turning as it touches down
      leave: () => {
        cancelAnimation(lift);
        settle.value = 0;
      },
      hover: () => {
        lift.value = withTiming(1, { duration: RISE_MS, easing: Easing.out(Easing.quad) });
      },
      land: ({ to, ms, airborne }, spin) => {
        spin.value = withTiming(to, { duration: ms, easing: Easing.out(Easing.cubic) }, (finished) => {
          "worklet";
          if (!finished) return;
          settle.value = withTiming(1, { duration: DICE_SETTLE_MS });
          runOnJS(diceSettle)(); // impact, at the moment the cube stops turning
        });
        cancelAnimation(lift);
        // A die that hovered through a wait only has to come down. One answered
        // at the tap has not left the table yet and throws first.
        lift.value = airborne
          ? withTiming(0, { duration: ms, easing: Easing.in(Easing.quad) })
          : withSequence(
              withTiming(1, { duration: RISE_MS, easing: Easing.out(Easing.quad) }),
              withTiming(0, { duration: Math.max(ms - RISE_MS, 1), easing: Easing.in(Easing.quad) }),
            );
      },
    }),
    [settle, lift],
  );
  const { spin, spinDir, wiggle } = useDieRoll(dice, motion);

  // Single memoized object crossing into the worklet closure below — an inline
  // object here would change identity every render and force a full picture
  // re-record each time (see the file header: that's exactly the flicker this
  // component exists to avoid).
  const fullMotion = useFullMotion();
  const sp = useMemo(() => {
    const base = diceRenderParams(skin, theme);
    if (fullMotion) return base;
    // The skin keeps its colours, gradient and pip shape — a player who paid
    // for obsidian still gets obsidian. What goes is the per-frame texture
    // work: the overlay regenerates a seeded scatter of dots and strokes on
    // every re-record, and each glow costs a blur mask filter. Both are detail
    // nobody reads on a 40px die, and both land during the settle squash.
    return { ...base, overlay: null, glow: null };
  }, [skin, theme, fullMotion]);

  /**
   * Everything the tumble draws with that does not change between frames.
   *
   * The picture below is re-recorded every frame — that is how a `<Picture>`
   * driven by a shared value works, and it is fine. What was NOT fine was
   * rebuilding the tools each time: seven `Skia.Paint()`s, a fresh
   * `MakeLinearGradient` per visible face (twice over, face then sheen), the
   * six cube faces, and a `Skia.Path` per face for numeral/shaped pips —
   * upwards of a hundred JSI objects a frame, at 60-120Hz, on the UI thread,
   * for 700ms a roll and up to nine seconds of it when an online roll is still
   * waiting on its number. On Hermes that is pure GC pressure landing on the
   * animation thread.
   *
   * None of it depends on the frame. It depends on the skin, which is `sp`.
   * So it is built once here and only mutated per frame — `setAlphaf` over a
   * cached shader gives exactly the value the per-frame gradient did, because
   * a paint's alpha modulates its shader's output.
   */
  const kit = useMemo(() => {
    const mix = mixColor;
    const polish = polishOf(sp);

    // Opaque black; the per-frame airborne fade rides on setAlphaf instead of
    // a fresh Skia.Color every frame.
    const shadow = Skia.Paint();
    shadow.setAntiAlias(true);
    shadow.setColor(Skia.Color("rgb(0, 0, 0)"));

    const core = Skia.Paint();
    core.setAntiAlias(true);
    core.setColor(sp.edgeRGB ? mix(sp.edgeRGB, 0) : mix(sp.faceRGB, -0.55));

    const facePaint = Skia.Paint();
    facePaint.setAntiAlias(true);

    const pipPaint = Skia.Paint();
    pipPaint.setAntiAlias(true);
    pipPaint.setColor(mix(sp.pipRGB, 0));

    // Same darker-rim trick as the landed face: a shaped pip is only a couple
    // of local units across here, so the outline — not the fill — is what
    // actually reads as a shape while the cube is spinning.
    const outlinePaint = Skia.Paint();
    outlinePaint.setAntiAlias(true);
    outlinePaint.setStyle(PaintStyle.Stroke);
    outlinePaint.setStrokeWidth(0.05);
    outlinePaint.setStrokeJoin(StrokeJoin.Round);
    outlinePaint.setColor(mix(sp.pipRGB, -0.45));

    const glossPaint = Skia.Paint();
    glossPaint.setAntiAlias(true);

    // Numeral skins ink a stroked centerline instead of a pip cluster; one
    // paint, restroked per pass (keyline then ink) for each visible face.
    const numeralPaint = Skia.Paint();
    numeralPaint.setAntiAlias(true);
    numeralPaint.setStyle(PaintStyle.Stroke);
    numeralPaint.setStrokeCap(StrokeCap.Round);
    numeralPaint.setStrokeJoin(StrokeJoin.Round);

    // Face-local, so the endpoints never move: one shader for every face of
    // every frame, with the per-face lambert term applied as paint alpha.
    const faceShader = sp.gradient
      ? Skia.Shader.MakeLinearGradient(
          { x: -1, y: -1 },
          { x: 1, y: 1 },
          sp.gradient.colors.map((cc) => Skia.Color(cc)),
          sp.gradient.stops,
          TileMode.Clamp,
        )
      : null;
    // Built at full white; the sheen strength and the face's own lambert term
    // multiply in through setAlphaf, which is what the per-frame rebuild did
    // by baking them into the gradient's own colors.
    const glossShader = polish
      ? polishShader(polish, [-1, -1], [1, 1])
      : sp.sheen > 0
        ? Skia.Shader.MakeLinearGradient(
            { x: -1, y: -1 },
            { x: -0.7, y: 0.45 },
            [Skia.Color("rgba(255,255,255,1)"), Skia.Color("rgba(255,255,255,0)")],
            null,
            TileMode.Clamp,
          )
        : null;

    // Tumble-time pip geometry, one path per face value. Face-local units, so
    // a path is identical on every face that shows that value, on every frame.
    const pipPathFor: (ReturnType<typeof Skia.Path.Make> | null)[] = [1, 2, 3, 4, 5, 6].map((v) => {
      if (sp.pipShape === "dot") return null; // drawn as circles, no path
      const path = Skia.PathBuilder.Make();
      if (sp.pipShape === "numeral") {
        appendNumeral(path, v as Numeral, 0, 0, NUMERAL_FACE_R);
      } else {
        for (const [px, py] of PIP_XY[v]!) {
          appendPip(path, sp.pipShape, (px - 0.5) * 1.84, (py - 0.5) * 1.84, 0.19);
        }
      }
      return path.detach();
    });

    // The "no number yet" mark, face-local and built once: a tumbling die that
    // is still waiting on the server wears this instead of a value. Stroked, so
    // it needs its own paint rather than the pip fill.
    const swirlPath = Skia.PathBuilder.Make();
    swirlPoints().forEach((pt, i) => {
      if (i === 0) swirlPath.moveTo(pt.x, pt.y);
      else swirlPath.lineTo(pt.x, pt.y);
    });
    const swirlPaint = Skia.Paint();
    swirlPaint.setAntiAlias(true);
    swirlPaint.setStyle(PaintStyle.Stroke);
    swirlPaint.setStrokeWidth(0.17); // the landed face's 0.085 of the die, in local units
    swirlPaint.setStrokeCap(StrokeCap.Round);
    swirlPaint.setStrokeJoin(StrokeJoin.Round);
    swirlPaint.setColor(mix(sp.pipRGB, 0));

    // A clear body (DiceSkin.clarity): the cores and faces are drawn opaque into
    // one layer, and this lays the whole layer down translucent. Fading each
    // face instead would let the overlapping cores show through as darker seams.
    const bodyLayer = sp.clarity > 0 ? Skia.Paint() : null;
    bodyLayer?.setAlphaf(bodyAlpha(sp));

    return {
      shadow,
      bodyLayer,
      core,
      facePaint,
      pipPaint,
      outlinePaint,
      glossPaint,
      numeralPaint,
      swirlPath: swirlPath.detach(),
      swirlPaint,
      // The two rounded-rects the tumble draws, in face-local units. They are
      // COMPILE-TIME CONSTANTS — the same nine literals on every frame — so
      // building them here rather than in the picture worklet takes ~18 native
      // allocations per frame off the UI thread during a roll. They live here
      // rather than at module scope because Skia has to be up to make them.
      //
      // The warning further down about Reanimated freezing captured objects
      // does not reach these: it is about the PLAIN objects the visible-face
      // loop pushes and mutates. These are host objects, only ever read, and
      // `kit` already carries paints and paths across that same boundary.
      coreRRect: Skia.RRectXY(Skia.XYWHRect(-1.04, -1.04, 2.08, 2.08), 0.5, 0.5),
      faceRRect: Skia.RRectXY(Skia.XYWHRect(-1, -1, 2, 2), 0.48, 0.48),
      faceShader,
      glossShader,
      pipPathFor,
      numeralKeyColor: keylineOf(sp),
      numeralInkColor: mix(sp.pipRGB, 0),
    };
  }, [sp]);


  /**
   * The landed face's frame-independent tools — the `kit` above, for the branch
   * `kit` never covered.
   *
   * The settle squash re-records this picture every frame for the last ~140ms
   * of a roll, and each of those frames was rebuilding the same paints, the
   * same gradient shader, and re-running `overlayArt`'s seeded PRNG scatter
   * from scratch. That is precisely the GC-pressure-on-the-UI-thread problem
   * documented on `kit`, arriving at the one moment the die is being watched.
   *
   * Only the unconditional, frame-independent pieces are hoisted. `ink` and the
   * numeral/motif/sheen paints deliberately stay inline: those are MUTATED down
   * conditional branches (the idle swirl restyles `ink` to a stroke), and a
   * shared paint carrying last frame's style into a branch that does not reset
   * it is a far worse bug than the allocation it would save.
   *
   * Geometry is included in the key because the gradient's endpoints are in
   * pixels; `size` is a prop and stable for the life of a render.
   */
  const landedKit = useMemo(() => {
    const mix = mixColor;
    const pad = Math.round(size * 0.65);
    const c = (size + pad * 2) / 2;
    const x = c - size / 2;
    const y = c - size / 2;
    const faceH = size - 3;

    const edge = Skia.Paint();
    edge.setAntiAlias(true);
    edge.setColor(sp.edgeRGB ? mix(sp.edgeRGB, 0) : mix(sp.faceRGB, -0.25));

    const facePaint = Skia.Paint();
    facePaint.setAntiAlias(true);
    if (sp.gradient) {
      facePaint.setShader(
        Skia.Shader.MakeLinearGradient(
          { x, y },
          { x: x + size, y: y + faceH },
          sp.gradient.colors.map((cc) => Skia.Color(cc)),
          sp.gradient.stops,
          TileMode.Clamp,
        ),
      );
    } else {
      facePaint.setColor(mix(sp.faceRGB, 0));
    }

    // Null when the skin has no overlay, which is also every skin on the
    // reduced motion tier — see `sp` above.
    const overlay = sp.overlay
      ? (() => {
          const dotPaint = Skia.Paint();
          dotPaint.setAntiAlias(true);
          dotPaint.setColor(mix(sp.pipRGB, 0));
          const strokePaint = Skia.Paint();
          strokePaint.setAntiAlias(true);
          strokePaint.setStyle(PaintStyle.Stroke);
          strokePaint.setStrokeCap(StrokeCap.Round);
          strokePaint.setColor(mix(sp.pipRGB, 0));
          // The lit half of a texture (see OverlayStroke.light): brushed metal
          // is bright and shadowed hairlines together, and a fracture inside
          // ice is brighter than the ice. Inking those in the mark colour like
          // everything else drew them as damage to the face. A second paint
          // rather than a per-stroke setColor, because the worklet may not
          // allocate and must not carry one branch's style into the next —
          // the same rule `ink` is kept inline for.
          const lightPaint = Skia.Paint();
          lightPaint.setAntiAlias(true);
          lightPaint.setStyle(PaintStyle.Stroke);
          lightPaint.setStrokeCap(StrokeCap.Round);
          lightPaint.setColor(Skia.Color("#FFFFFF"));
          const art = overlayArt(sp.overlay, sp.overlaySeed);
          // Built here, once per skin: the worklet used to Path.Make one of
          // these per stroke on every frame of the settle squash.
          const strokePaths = art.strokes.map((st) => {
            const path = Skia.PathBuilder.Make();
            st.pts.forEach(([px, py], i) => {
              if (i === 0) path.moveTo(x + px * size, y + py * faceH);
              else path.lineTo(x + px * size, y + py * faceH);
            });
            return path.detach();
          });
          return { art, strokePaths, dotPaint, strokePaint, lightPaint };
        })()
      : null;

    // Everything below used to be constructed inside the picture worklet, on
    // every frame of the ~140ms settle squash — ~17 frames at 120Hz, each
    // rebuilding the same paints, paths, a gradient shader and blur filters.
    // None of it depends on anything but the skin and the size, so it is built
    // here once and the worklet only draws it. dicePictureAllocations.test
    // pins that the worklet stays that way.
    const rounded = size * 0.24;
    const edgeRRect = Skia.RRectXY(Skia.XYWHRect(x, y, size, size), rounded, rounded);
    const faceRRect = Skia.RRectXY(Skia.XYWHRect(x, y, size, faceH), rounded, rounded);

    const motif = sp.motif
      ? (() => {
          const path = Skia.PathBuilder.Make();
          const mr = size * sp.motif.scale;
          appendMotif(path, sp.motif.kind, c, c - 1.5, mr);
          const style = motifStyle(sp.motif.kind);
          const paint = Skia.Paint();
          paint.setAntiAlias(true);
          paint.setColor(Skia.Color(sp.motif.color));
          paint.setAlphaf(sp.motif.alpha);
          if (style.style === "stroke") {
            paint.setStyle(PaintStyle.Stroke);
            paint.setStrokeWidth(style.width * mr);
          }
          return { path: path.detach(), paint };
        })()
      : null;

    const polish = polishOf(sp);
    const sheen =
      sp.sheen > 0
        ? (() => {
            const gloss = Skia.Paint();
            gloss.setAntiAlias(true);
            gloss.setShader(
              polish ? polishShader(polish, [x, y], [x + size, y + faceH]) :
              Skia.Shader.MakeLinearGradient(
                { x, y },
                { x: x + size * 0.15, y: y + faceH * 0.72 },
                [
                  Skia.Color(`rgba(255,255,255,${sp.sheen})`),
                  Skia.Color(`rgba(255,255,255,${sp.sheen * 0.45})`),
                  Skia.Color("rgba(255,255,255,0)"),
                ],
                [0, 0.38, 0.62],
                TileMode.Clamp,
              ),
            );
            const rim = Skia.Paint();
            rim.setAntiAlias(true);
            rim.setStyle(PaintStyle.Stroke);
            rim.setStrokeWidth(size * 0.028);
            rim.setColor(Skia.Color(`rgba(255,255,255,${sp.sheen * 0.42})`));
            const inset = size * 0.018;
            const rimRRect = Skia.RRectXY(
              Skia.XYWHRect(x + inset, y + inset, size - inset * 2, faceH - inset * 2),
              rounded * 0.92,
              rounded * 0.92,
            );
            return { gloss, rim, rimRRect };
          })()
        : null;

    const framePaint = sp.frame
      ? (() => {
          const frame = Skia.Paint();
          frame.setAntiAlias(true);
          frame.setStyle(PaintStyle.Stroke);
          frame.setStrokeWidth(size * 0.045);
          frame.setColor(Skia.Color(sp.frame));
          if (sp.material === "glass") frame.setAlphaf(0.72);
          return frame;
        })()
      : null;

    // Light that has gone through the glass and gathers low on the right.
    const caught =
      sp.material === "glass"
        ? (() => {
            const paint = Skia.Paint();
            paint.setAntiAlias(true);
            const [r, g, b] = iceOf(sp);
            paint.setShader(
              Skia.Shader.MakeRadialGradient(
                { x: x + size * 0.7, y: y + faceH * 0.78 },
                size * 0.72,
                [0.8, 0.4, 0].map((a) => Skia.Color(`rgba(${r},${g},${b},${a})`)),
                [0, 0.45, 1],
                TileMode.Clamp,
              ),
            );
            return paint;
          })()
        : null;

    const ink = Skia.Paint();
    ink.setAntiAlias(true);
    ink.setColor(mix(sp.pipRGB, 0));

    // The "not rolled yet" swirl: an outward spiral stroke.
    const swirlInk = Skia.Paint();
    swirlInk.setAntiAlias(true);
    swirlInk.setColor(mix(sp.pipRGB, 0));
    swirlInk.setStyle(PaintStyle.Stroke);
    swirlInk.setStrokeWidth(size * 0.085);
    swirlInk.setStrokeCap(StrokeCap.Round);
    swirlInk.setStrokeJoin(StrokeJoin.Round);
    const swirl = Skia.PathBuilder.Make();
    const steps = 44;
    for (let i = 0; i <= steps; i++) {
      const st = i / steps;
      const angle = st * 2.25 * 2 * Math.PI - Math.PI / 2;
      const radius = size * 0.3 * Math.pow(st, 0.85);
      const sx = c + Math.cos(angle) * radius;
      const sy = c - 1.5 + Math.sin(angle) * radius;
      if (i === 0) swirl.moveTo(sx, sy);
      else swirl.lineTo(sx, sy);
    }

    // One path per face value, so a landing only picks the right one.
    type SkPath = ReturnType<typeof Skia.Path.Make>;
    const shape = sp.pipShape;
    let numeralPaths: SkPath[] = [];
    let pipPaths: SkPath[] = [];
    if (shape === "numeral") {
      const nr = size * (NUMERAL_FACE_R / 2); // face-local -> px: a face spans `size`
      numeralPaths = [1, 2, 3, 4, 5, 6].map((v) => {
        const path = Skia.PathBuilder.Make();
        appendNumeral(path, v as Numeral, c, c - 1.5, nr);
        return path.detach();
      });
    } else if (shape !== "dot") {
      const r = size * 0.12;
      pipPaths = [1, 2, 3, 4, 5, 6].map((v) => {
        const path = Skia.PathBuilder.Make();
        for (const [px, py] of PIP_XY[v]!) {
          appendPip(path, shape, x + px * size, y + py * faceH, r);
        }
        return path.detach();
      });
    }

    const numeralStroke = Skia.Paint();
    numeralStroke.setAntiAlias(true);
    numeralStroke.setStyle(PaintStyle.Stroke);
    numeralStroke.setStrokeCap(StrokeCap.Round);
    numeralStroke.setStrokeJoin(StrokeJoin.Round);
    const numeralGlow = sp.glow ? Skia.MaskFilter.MakeBlur(BlurStyle.Normal, size * 0.06, true) : null;

    const pipGlow = sp.glow
      ? (() => {
          const glow = Skia.Paint();
          glow.setAntiAlias(true);
          glow.setColor(Skia.Color(sp.glow));
          glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, size * 0.08, true));
          return glow;
        })()
      : null;
    const pipOutline = Skia.Paint();
    pipOutline.setAntiAlias(true);
    pipOutline.setStyle(PaintStyle.Stroke);
    pipOutline.setStrokeWidth(size * 0.034);
    pipOutline.setStrokeJoin(StrokeJoin.Round);
    pipOutline.setColor(mix(sp.pipRGB, -0.45));

    // The landed face's half of the clear body — see `kit.bodyLayer`.
    const bodyLayer = sp.clarity > 0 ? Skia.Paint() : null;
    bodyLayer?.setAlphaf(bodyAlpha(sp));

    return {
      edge,
      bodyLayer,
      facePaint,
      overlay,
      x,
      y,
      faceH,
      edgeRRect,
      faceRRect,
      motif,
      sheen,
      caught,
      keyline: keylineOf(sp),
      framePaint,
      ink,
      swirlInk,
      swirl: swirl.detach(),
      numeralPaths,
      numeralStroke,
      numeralGlow,
      pipPaths,
      pipGlow,
      pipOutline,
    };
  }, [sp, size]);

  // Canvas is padded beyond the die so the mid-flight scale-up and the ground
  // shadow have room (corner-on at apex the cube's half-diagonal reaches
  // √3 · 1.3 · size/2 ≈ 1.13 · size/2); the layout footprint stays `size`.
  const pad = Math.round(size * 0.65);
  const canvasSide = size + pad * 2;
  const c = canvasSide / 2;
  // The cube has to be laid out around SOME face, so an unanswered roll still
  // arranges itself around a placeholder — that part is unavoidable and
  // harmless, because the arrangement is only geometry.
  const shownValue = value ?? 1;
  const faces = useMemo(() => cubeFaces(shownValue, sidesTurn(spinSeq)), [shownValue, spinSeq]);
  // What may actually be INKED onto those faces, which is a different question:
  // null until the server has answered. See tumbleFaceValue for why a lap that
  // never stops on the placeholder is still read as one.
  const inkValue = tumbleFaceValue(value);

  const picture = useDerivedValue(() => {
    const mix = mixColor;

    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, canvasSide, canvasSide));
    const phi = spin.value;
    const q = settle.value;
    // In the air until the landing arc has finished; the squash and the flat
    // face are the same beat, so one value says which half of the roll this is.
    const tumbling = q <= 0;
    const air = lift.value; // 0 grounded → 1 at throw height

    // Ground shadow: shrinks and fades while the die is airborne.
    const shadow = kit.shadow;
    shadow.setAlphaf(0.26 * (1 - air * 0.55));
    const shW = size * 0.5 * (1 - air * 0.3);
    const shH = size * 0.13 * (1 - air * 0.3);
    canvas.drawOval(Skia.XYWHRect(c - shW, c + size * 0.56 - shH, shW * 2, shH * 2), shadow);

    if (tumbling) {
      // EVERY AXIS IS AN INTEGER MULTIPLE OF THE SAME PHASE, which is what makes
      // the whole roll work: at any whole `phi` both angles are whole turns, so
      // the cube is at identity with the rolled face square to the camera. The
      // landing therefore only has to reach a whole number — it never has to
      // reach a particular MOMENT — and the wait can run as long as the server
      // needs without the die ever stopping anywhere it shouldn't.
      const ax = DICE_TURNS_X * 2 * Math.PI * phi;
      const ay = spinDir.value * DICE_TURNS_Y * 2 * Math.PI * phi;
      // Wobble, riding a sine of the phase so it is exactly zero at every whole
      // revolution. Anything that did not vanish there would leave the die
      // tilted at rest and undo the guarantee above.
      const az = WOBBLE * Math.sin(2 * Math.PI * phi);
      const h = (size / 2) * (1 + 0.3 * air); // grows toward the camera mid-flight

      // All of these were built here, every frame. They belong to the skin,
      // not the frame — see `kit`.
      const core = kit.core;
      const facePaint = kit.facePaint;
      const pipPaint = kit.pipPaint;
      const outlinePaint = kit.outlinePaint;
      const glossPaint = kit.glossPaint;
      const numeralPaint = kit.numeralPaint;

      // Cull faces nearly edge-on (they draw as stray hairline slivers).
      // One pass, and the cull happens BEFORE the other two axes are rotated:
      // the map/filter pair this replaces rotated all three vectors of all six
      // faces before throwing half of them away. (A scratch array reused
      // between frames would be better still, but Reanimated freezes the plain
      // objects a worklet captures, so the allocation has to live in here.)
      // `lam` and `m` are computed HERE, once per face, rather than at each use
      // site. Both passes below project through the identical matrix, and the
      // three lighting terms in pass 2 all read the same normal — so the old
      // shape ran faceMatrix twice and lambert three times per face, per frame,
      // every time producing the number it had just produced.
      const visible: {
        face: DieFace;
        lam: number;
        m: ReturnType<typeof Skia.Matrix>;
      }[] = [];
      for (const face of faces) {
        const n = rotateVec(face.n, ax, ay, az);
        if (n.z >= -0.06) continue;
        const u = rotateVec(face.u, ax, ay, az);
        const v = rotateVec(face.v, ax, ay, az);
        visible.push({ face, lam: lambert(n), m: Skia.Matrix(faceMatrix(u, v, n, h, c, c)) });
      }
      const visibleCount = visible.length;

      // A clear body goes down as one translucent layer (see `kit.bodyLayer`);
      // its polish and its numbers are drawn after, at full strength, so they
      // read as light on glass rather than as part of the tint.
      const glass = kit.bodyLayer;
      if (glass) canvas.saveLayer(glass);

      // Pass 1 — slightly oversized dark cores behind the faces, so the gaps
      // left by rounded face corners read as the die's darker edges. Core
      // rounding matches the faces so the silhouette stays curved — the
      // resting face rounds at 24% of its edge (see below), and local units
      // span 2 per edge, so 0.5 here is that same 24% scaled up 4%. Skipped
      // when the die is face-on (single face): there are no gaps to fill and
      // the core would show as a rim around the landing face.
      if (visibleCount > 1) {
        for (let i = 0; i < visibleCount; i++) {
          canvas.save();
          canvas.concat(visible[i]!.m);
          canvas.drawRRect(kit.coreRRect, core);
          canvas.restore();
        }
      }

      // The gloss and the marks on one face, in its own local units.
      const finishFace = (face: (typeof visible)[number]["face"], lam: number) => {
        if (kit.glossShader) {
          // Scaled by the face's own lambert term so the cube's polish turns
          // with it, instead of every side glinting equally. The gradient runs
          // full white to clear, so this alpha reproduces exactly what baking
          // it into the gradient's colors used to.
          glossPaint.setShader(kit.glossShader);
          glossPaint.setAlphaf(sp.sheen * (0.35 + 0.65 * lam));
          canvas.drawRRect(kit.faceRRect, glossPaint);
        }
        // INK ONLY WHAT IS TRUE. Blank while the roll is still waiting on its
        // number, so the only face the player can ever read is a real one.
        //
        // This guard has been described here since c4450a5 and was never
        // actually written — the pips below were painted unconditionally, over
        // faces laid out around `value ?? 1`. Since every lap eases out to
        // camera-on, that is the whole of the "die lands on 1, then rolls again
        // and gets the actual number" report. A bare tumbling cube reads as a
        // die that is still going, which is exactly what it is.
        if (inkValue === null) {
          // Waiting on the server: the swirl, not a number and not nothing. See
          // dieMath.swirlPoints.
          canvas.drawPath(kit.swirlPath, kit.swirlPaint);
        } else if (sp.pipShape === "dot") {
          for (const [px, py] of PIP_XY[face.value]!) {
            canvas.drawCircle((px - 0.5) * 1.84, (py - 0.5) * 1.84, 0.17, pipPaint);
          }
        } else if (sp.pipShape === "numeral") {
          // One figure per face, at the same cap height the landed face uses
          // (0.29 of the die, and a face spans 2 local units). Stroked, so the
          // rim trick above becomes a plain wider under-stroke rather than an
          // outline around a fill. The path is face-local, so it is the same
          // one on every face and every frame showing this value.
          const nr = NUMERAL_FACE_R;
          const numeral = kit.pipPathFor[face.value - 1]!;
          numeralPaint.setStrokeWidth(nr * NUMERAL_STROKE * NUMERAL_KEYLINE);
          numeralPaint.setColor(kit.numeralKeyColor);
          canvas.drawPath(numeral, numeralPaint);
          numeralPaint.setStrokeWidth(nr * NUMERAL_STROKE);
          numeralPaint.setColor(kit.numeralInkColor);
          canvas.drawPath(numeral, numeralPaint);
        } else {
          const facePips = kit.pipPathFor[face.value - 1]!;
          canvas.drawPath(facePips, outlinePaint);
          canvas.drawPath(facePips, pipPaint);
        }
      };

      // Pass 2 — lit faces with their pips (face-local geometry comes out as
      // properly foreshortened shapes through the same matrix). Corner radius
      // 0.48 = the resting face's 24%, keeping the rounding constant between
      // the tumble and the flat die. Premium skins keep their gradient and
      // pip shape here too, not just once landed — only the decorative
      // overlay texture and the pip glow stay landed-only: those cost a lot
      // more per draw, and at tumbling speed neither would read anyway.
      for (let i = 0; i < visibleCount; i++) {
        const { face, lam, m } = visible[i]!;
        canvas.save();
        canvas.concat(m);
        if (kit.faceShader) {
          facePaint.setShader(kit.faceShader);
          // The shader replaces per-face lambert shading, so fake back a hint
          // of it via alpha (modulates the shader's own output) — otherwise a
          // gradient skin's cube looks flat next to a solid-color one's.
          facePaint.setAlphaf(0.72 + 0.28 * lam);
        } else {
          facePaint.setShader(null);
          facePaint.setColor(mix(sp.faceRGB, -0.46 + 0.62 * lam));
        }
        canvas.drawRRect(kit.faceRRect, facePaint);
        if (!glass) finishFace(face, lam);
        canvas.restore();
      }

      if (glass) {
        canvas.restore();
        for (let i = 0; i < visibleCount; i++) {
          const { face, lam, m } = visible[i]!;
          canvas.save();
          canvas.concat(m);
          finishFace(face, lam);
          canvas.restore();
        }
      }
    } else {
      // Settled flat face with the landing squash (pivoting at the die's base).
      // The tap-me wiggle lives on the Canvas view's transform instead — inside
      // this recording it forced a full picture re-record every frame for as
      // long as the die was tappable, hogging the UI thread between turns.
      const squash = Math.sin(Math.PI * Math.min(q, 1));
      canvas.concat(Skia.Matrix(rotateScaleAbout(0, 1 + 0.07 * squash, 1 - 0.11 * squash, c, c + size / 2)));

      // Everything drawn from here on comes out of `landedKit`, built once per
      // skin. Only the squash matrix above and a few colors are per-frame work.
      const { x, y, faceH, faceRRect } = landedKit;

      // A clear body goes down as one translucent layer — see `kit.bodyLayer`.
      if (landedKit.bodyLayer) canvas.saveLayer(landedKit.bodyLayer);
      canvas.drawRRect(landedKit.edgeRRect, landedKit.edge);
      canvas.drawRRect(faceRRect, landedKit.facePaint);
      if (landedKit.bodyLayer) canvas.restore();

      // Overlay: a cheap deterministic texture pass (grain/veins/stars/facets),
      // clipped to the face. The tumble never touches it.
      if (landedKit.overlay) {
        const { art, strokePaths, dotPaint, strokePaint, lightPaint } = landedKit.overlay;
        canvas.save();
        canvas.clipRRect(faceRRect, ClipOp.Intersect, true);
        for (const d of art.dots) {
          dotPaint.setAlphaf(d.a);
          canvas.drawCircle(x + d.x * size, y + d.y * faceH, d.r * size, dotPaint);
        }
        for (let i = 0; i < art.strokes.length; i++) {
          const st = art.strokes[i]!;
          const ink = st.light ? lightPaint : strokePaint;
          ink.setAlphaf(st.a);
          ink.setStrokeWidth(st.w * size);
          canvas.drawPath(strokePaths[i]!, ink);
        }
        canvas.restore();
      }

      // Ornament: a struck figure behind the numeral, clipped to the face.
      // Drawn after the overlay texture (which says what the face is made of)
      // and before the gloss, so the polish sits over the decoration the way
      // a lacquer coat sits over an inlay.
      if (landedKit.motif) {
        canvas.save();
        canvas.clipRRect(faceRRect, ClipOp.Intersect, true);
        canvas.drawPath(landedKit.motif.path, landedKit.motif.paint);
        canvas.restore();
      }

      // Polished finish: a light sweep off the top-left of the face, then a lit
      // rim just inside the edge. Matte skins (sheen 0) skip it entirely.
      if (landedKit.caught) canvas.drawRRect(faceRRect, landedKit.caught);
      if (landedKit.sheen) {
        canvas.save();
        canvas.clipRRect(faceRRect, ClipOp.Intersect, true);
        canvas.drawRRect(faceRRect, landedKit.sheen.gloss);
        canvas.restore();
        canvas.drawRRect(landedKit.sheen.rimRRect, landedKit.sheen.rim);
      }

      // Frame: a rim stroke reserved for the top prestige skins.
      if (landedKit.framePaint) {
        canvas.drawRRect(faceRRect, landedKit.framePaint);
      }

      if (idle || value === null) {
        // Swirl pattern: "not rolled yet".
        canvas.drawPath(landedKit.swirl, landedKit.swirlInk);
      } else if (sp.pipShape === "dot") {
        const pip = size * 0.17;
        for (const [px, py] of PIP_XY[shownValue]!) {
          canvas.drawCircle(x + px * size, y + py * faceH, pip / 2, landedKit.ink);
        }
      } else if (sp.pipShape === "numeral") {
        // One path, stroked repeatedly from widest to narrowest, so each pass
        // survives only as a rim around the next: the optional glow, a darker
        // keyline, the bevel on polished skins, then the ink itself.
        const nr = size * (NUMERAL_FACE_R / 2);
        const numeral = landedKit.numeralPaths[shownValue - 1]!;
        const w = nr * NUMERAL_STROKE;
        const stroke = landedKit.numeralStroke;
        const pass = (width: number, color: ReturnType<typeof Skia.Color>, alpha: number, dy: number) => {
          stroke.setStrokeWidth(width);
          stroke.setColor(color);
          stroke.setAlphaf(alpha);
          canvas.save();
          canvas.translate(0, dy);
          canvas.drawPath(numeral, stroke);
          canvas.restore();
        };

        if (sp.glow && landedKit.numeralGlow) {
          stroke.setMaskFilter(landedKit.numeralGlow);
          pass(w, Skia.Color(sp.glow), 1, 0);
          stroke.setMaskFilter(null);
        }
        pass(w * NUMERAL_KEYLINE, landedKit.keyline, 1, 0);
        if (sp.sheen > 0 && sp.material !== "glass") {
          pass(w * 1.22, mix(sp.pipRGB, -0.55), Math.min(1, sp.sheen * 1.3), nr * 0.055);
          pass(w * 1.22, sp.material === "metal" ? mix(sp.faceRGB, 0) : mix(sp.pipRGB, 0.6), Math.min(1, sp.sheen * 1.5), -nr * 0.055);
        }
        pass(w, mix(sp.pipRGB, 0), 1, 0);
      } else {
        // Shaped pips: a soft glow underneath, a darker outline that carries
        // the silhouette at ~48px, then the solid fill on top.
        const pipPath = landedKit.pipPaths[shownValue - 1]!;
        if (landedKit.pipGlow) canvas.drawPath(pipPath, landedKit.pipGlow);
        canvas.drawPath(pipPath, landedKit.pipOutline);
        canvas.drawPath(pipPath, landedKit.ink);
      }
    }

    return rec.finishRecordingAsPicture();
  });

  return <DieBox dice={dice} pad={pad} reach={10} wiggle={wiggle} picture={picture} />;
}
