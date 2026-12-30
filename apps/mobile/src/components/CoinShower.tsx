/**
 * The prize flying to the balance (sums: lib/coinShower). One clock, one picture
 * a frame. A jackpot also rains confetti. Laid over the whole spin window; the
 * window decides what happens when the first piece lands.
 */

import { useEffect, useMemo, useRef } from "react";
import { Easing, useDerivedValue, useSharedValue, withTiming } from "react-native-reanimated";
import { Canvas, FilterMode, MipmapMode, Picture, Skia, type SkCanvas, type SkImage, type SkPaint, type SkPicture, type SkRect } from "@shopify/react-native-skia";
import { pieceAt, pieceCount, showerTimes, throwPieces, throwSlips } from "../lib/coinShower";
import { useEffectsTier } from "../lib/useMotion";
import { pieceImage } from "../render/wheelLabels";

const CONFETTI = ["#FF3D94", "#19E3FF", "#FFC83A", "#A64DFF", "#FFFFFF"];
/** Confetti keeps falling after the last coin is home. */
const RAIN_MS = 5200;

export interface Shower {
  prize: { coins?: number; gems?: number };
  jackpot: boolean;
  /** The winning wedge, and the balance the pieces fly to, in this view. */
  from: { x: number; y: number };
  home: { x: number; y: number };
}

interface PieceKit {
  kind: "coin" | "gem";
  image: SkImage | null;
  whole: SkRect;
  paint: SkPaint;
  edge: SkPaint;
}

function pieceKit(kind: "coin" | "gem"): PieceKit {
  const edge = Skia.Paint();
  edge.setAntiAlias(true);
  edge.setColor(Skia.Color("#A65F00"));
  const image = pieceImage(kind);
  return { kind, image, whole: Skia.XYWHRect(0, 0, image?.width() ?? 1, image?.height() ?? 1), paint: Skia.Paint(), edge };
}

function drawPiece(canvas: SkCanvas, kit: PieceKit, r: number, at: { x: number; y: number; turn: number }): void {
  "worklet";
  if (!kit.image) return;
  // A coin turning edge-on: narrower, with its edge showing behind it.
  const face = Math.cos(at.turn);
  const wide = kit.kind === "gem" ? 0.55 + 0.45 * Math.abs(face) : Math.max(0.12, Math.abs(face));
  canvas.save();
  canvas.translate(at.x, at.y);
  if (kit.kind === "coin") canvas.drawOval(Skia.XYWHRect((face < 0 ? -0.16 : 0.16) * r - r * wide, -r, 2 * r * wide, 2 * r), kit.edge);
  canvas.scale(wide, 1);
  canvas.drawImageRectOptions(kit.image, kit.whole, Skia.XYWHRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4), FilterMode.Linear, MipmapMode.None, kit.paint);
  canvas.restore();
}

/** One coin of it, for SpinWindow to draw ahead of time. */
export function showerSample(area: SkRect): SkPicture {
  const rec = Skia.PictureRecorder();
  drawPiece(rec.beginRecording(area), pieceKit("coin"), 14, { x: 40, y: 24, turn: 0.8 });
  return rec.finishRecordingAsPicture();
}

export function CoinShower({ shower, width, height, onLand, onDone }: { shower: Shower; width: number; height: number; onLand: () => void; onDone: () => void }) {
  const light = useEffectsTier() !== "full";
  const clock = useSharedValue(0);
  const calls = useRef({ onLand, onDone });
  calls.current = { onLand, onDone };

  const kit = useMemo(() => {
    const pieces = throwPieces(pieceCount(shower.prize, shower.jackpot, light), shower.from, shower.jackpot);
    const slips = shower.jackpot ? throwSlips(light ? 24 : 70, width, CONFETTI) : [];
    return {
      piece: pieceKit(shower.prize.gems ? "gem" : "coin"),
      pieces,
      home: shower.home,
      slips: slips.map((s) => {
        const p = Skia.Paint();
        p.setColor(Skia.Color(s.color));
        return { ...s, paint: p };
      }),
      ...showerTimes(pieces),
    };
    // One shower per win: a new size mid-flight must not throw it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shower]);

  useEffect(() => {
    const total = Math.max(kit.last, kit.slips.length ? RAIN_MS : 0);
    clock.value = 0;
    clock.value = withTiming(total, { duration: total, easing: Easing.linear });
    const landed = setTimeout(() => calls.current.onLand(), kit.first);
    const done = setTimeout(() => calls.current.onDone(), total);
    return () => {
      clearTimeout(landed);
      clearTimeout(done);
    };
  }, [kit, clock]);

  const picture = useDerivedValue(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, width, height));
    const t = clock.value;
    for (const s of kit.slips) {
      const turn = s.turn + s.spin * t;
      canvas.save();
      canvas.translate(s.x + s.vx * t + Math.sin(turn) * 8, s.y + s.vy * t);
      canvas.rotate((turn * 180) / Math.PI, 0, 0);
      canvas.scale(1, Math.cos(turn * 1.7));
      canvas.drawRect(Skia.XYWHRect(-s.side / 2, -s.side / 3, s.side, s.side * 0.66), s.paint);
      canvas.restore();
    }
    for (const p of kit.pieces) {
      const at = pieceAt(p, t, kit.home);
      if (at) drawPiece(canvas, kit.piece, p.r, at);
    }
    return rec.finishRecordingAsPicture();
  }, [kit, width, height]);

  return (
    <Canvas pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height }}>
      <Picture picture={picture} />
    </Canvas>
  );
}
