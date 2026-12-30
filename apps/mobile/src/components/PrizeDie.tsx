/**
 * A dice design held up as a prize: the die the game itself rolls
 * (render/dieShader.ts), turning slowly on the spot so that all its sides are
 * seen. The shop's DieCube is drawn for a small square, and looks flat this big.
 */

import { useEffect, useMemo } from "react";
import { PixelRatio } from "react-native";
import { cancelAnimation, Easing, useDerivedValue, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { Canvas, Picture, Skia } from "@shopify/react-native-skia";
import { diceRenderParams, type DiceSkin } from "../render/diceSkins";
import { dieSheet } from "../render/dieFaces";
import { diePolish, dieProgram, materialUniforms } from "../render/dieProgram";
import { DIE_REACH, dieUniforms, sideTiles } from "../render/dieShader";

const TURN_MS = 9000;
/** Sharpest a side is ever drawn, as in Dice.tsx. */
const TILE_MAX = 512;
const TILES = sideTiles(5);

export function PrizeDie({ skin, size, turning }: { skin: DiceSkin; size: number; turning: boolean }) {
  const phase = useSharedValue(0);
  useEffect(() => {
    if (!turning) return;
    phase.value = 0;
    phase.value = withRepeat(withTiming(1, { duration: TURN_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(phase);
  }, [turning, phase]);

  const kit = useMemo(() => {
    const sp = diceRenderParams(skin);
    const half = size / 2 / DIE_REACH;
    const pixel = 1 / PixelRatio.get();
    const tile = Math.min(TILE_MAX, Math.ceil((half * 2) / pixel));
    const sheet = dieSheet(sp, tile);
    return { program: dieProgram(sp.material), sheet: sheet ? [sheet] : null, paint: Skia.Paint(), half, pixel, tile, polish: diePolish(sp), own: materialUniforms(sp) };
  }, [skin, size]);

  const picture = useDerivedValue(() => {
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, size, size));
    if (kit.program && kit.sheet) {
      const at = dieUniforms(0, 0, 2 * Math.PI * phase.value, TILES, kit.half, kit.pixel, kit.tile, kit.polish, kit.own);
      kit.paint.setShader(kit.program.makeShaderWithChildren(at, kit.sheet));
      canvas.translate(size / 2, size / 2);
      canvas.drawCircle(0, 0, size / 2, kit.paint);
    }
    return rec.finishRecordingAsPicture();
  });

  return (
    <Canvas style={{ width: size, height: size }}>
      <Picture picture={picture} />
    </Canvas>
  );
}
