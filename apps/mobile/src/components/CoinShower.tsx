/**
 * The prize flying to the balance (sums: lib/coinShower). One clock, one picture
 * a frame. A jackpot also rains confetti. Laid over the whole spin window; the
 * window decides what happens when the first piece lands.
 */

import { useEffect, useMemo, useRef } from "react";
import { Easing, useDerivedValue, useSharedValue, withTiming } from "react-native-reanimated";
import { Canvas, FilterMode, MipmapMode, Picture, Skia } from "@shopify/react-native-skia";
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

export function CoinShower({ shower, width, height, onLand, onDone }: { shower: Shower; width: number; height: number; onLand: () => void; onDone: () => void }) {
  const light = useEffectsTier() !== "full";
  const clock = useSharedValue(0);
  const calls = useRef({ onLand, onDone });
  calls.current = { onLand, onDone };

  const kit = useMemo(() => {
    const kind = shower.prize.gems ? ("gem" as const) : ("coin" as const);
    const pieces = throwPieces(pieceCount(shower.prize, shower.jackpot, light), shower.from, shower.jackpot);
    const slips = shower.jackpot ? throwSlips(light ? 24 : 70, width, CONFETTI) : [];
    const edge = Skia.Paint();
    edge.setAntiAlias(true);
    edge.setColor(Skia.Color("#A65F00"));
    const image = pieceImage(kind);
    return {
      kind,
      pieces,
      image,
      whole: Skia.XYWHRect(0, 0, image?.width() ?? 1, image?.height() ?? 1),
      home: shower.home,
      paint: Skia.Paint(),
      edge,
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
    if (kit.image)
      for (const p of kit.pieces) {
        const at = pieceAt(p, t, kit.home);
        if (!at) continue;
        // A coin turning edge-on: narrower, with its edge showing behind it.
        const face = Math.cos(at.turn);
        const wide = kit.kind === "gem" ? 0.55 + 0.45 * Math.abs(face) : Math.max(0.12, Math.abs(face));
        canvas.save();
        canvas.translate(at.x, at.y);
        if (kit.kind === "coin") canvas.drawOval(Skia.XYWHRect((face < 0 ? -0.16 : 0.16) * p.r - p.r * wide, -p.r, 2 * p.r * wide, 2 * p.r), kit.edge);
        canvas.scale(wide, 1);
        canvas.drawImageRectOptions(kit.image, kit.whole, Skia.XYWHRect(-p.r * 1.2, -p.r * 1.2, p.r * 2.4, p.r * 2.4), FilterMode.Linear, MipmapMode.None, kit.paint);
        canvas.restore();
      }
    return rec.finishRecordingAsPicture();
  }, [kit, width, height]);

  return (
    <Canvas pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height }}>
      <Picture picture={picture} />
    </Canvas>
  );
}
