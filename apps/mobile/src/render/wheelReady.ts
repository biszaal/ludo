/**
 * The program that draws the reward wheel's face, and building it ahead of time.
 *
 * A cheap Android phone needs about half a second to build it, and does so on the
 * thread that keeps the screen moving, the first time the face is drawn. So on
 * such a phone the same thing is drawn once before, very small and out of sight,
 * on a thread of its own: Android keeps what a graphics chip has built for the
 * whole app, and the real face then finds it ready. The window's other drawings
 * can go the same way (drawAhead).
 */

import { BlendMode, FilterMode, MipmapMode, Skia, TileMode, type SkPicture, type SkRuntimeEffect } from "@shopify/react-native-skia";
import { createWorkletRuntime, scheduleOnRN, scheduleOnRuntime, type WorkletRuntime } from "react-native-worklets";
import { MAX_WEDGES, WHEEL_SKSL, wheelUniforms } from "./wheelShader";

let program: SkRuntimeEffect | null | undefined;
export const wheelProgram = (): SkRuntimeEffect | null => (program ??= Skia.RuntimeEffect.Make(WHEEL_SKSL));

let ready = false;
let waiting: (() => void)[] | null = null;
/** Kept for good: its thread holds the drawing library's link to the chip. */
let runtime: WorkletRuntime | null = null;

export const wheelIsReady = (): boolean => ready;

function finish(): void {
  ready = true;
  const calls = waiting ?? [];
  waiting = [];
  calls.forEach((call) => call());
}

/** Build it now, out of the way, and call back once that is done. Asked twice, it
 *  builds once. Whatever goes wrong, the wheel builds it itself as it always did. */
export function prepareWheel(density: number, done?: () => void): void {
  if (ready) return done?.();
  if (waiting) return void (done && waiting.push(done));
  waiting = done ? [done] : [];
  try {
    const effect = wheelProgram();
    // Like the real labels in every way that changes the program: a picture, in
    // ordinary memory, read the same way.
    const labels = Skia.Surface.Make(8, 8)
      ?.makeImageSnapshot()
      .makeShaderOptions(TileMode.Decal, TileMode.Decal, FilterMode.Linear, MipmapMode.None);
    if (!effect || !labels) return finish();
    const uniforms = wheelUniforms({
      middle: [4, 4], stage: 8, side: 8, turn: 10, count: 8, gold: 1, won: -1, lift: 0, glow: 0,
      look: { x: 0, y: 0, share: 1 }, metal: [1, 1, 1], paint: new Array<number>(MAX_WEDGES * 3).fill(0.5),
    });
    const plus = BlendMode.Plus;
    runtime = createWorkletRuntime({ name: "wheel" });
    scheduleOnRuntime(runtime, () => {
      "worklet";
      try {
        const paint = Skia.Paint();
        paint.setBlendMode(plus);
        paint.setShader(effect.makeShaderWithChildren(uniforms, [labels]));
        // Twice: the second drawing can need a build of its own.
        for (let i = 0; i < 2; i++) {
          const surface = Skia.Surface.MakeOffscreen(16, 16);
          if (!surface) break;
          const canvas = surface.getCanvas();
          canvas.scale(density, density);
          canvas.drawPaint(paint);
          surface.flush();
          // Reading it back is what waits for the chip to have finished.
          surface.makeImageSnapshot().readPixels();
        }
      } catch {
        // Then the real face builds it.
      }
      scheduleOnRN(finish);
    });
  } catch {
    finish();
  }
}

/** Draw each of these once, out of sight, on the thread prepareWheel started, so
 *  that what they need is built too. They are `width` by `height` at most. */
export function drawAhead(pictures: SkPicture[], width: number, height: number, density: number): void {
  if (!runtime) return;
  try {
    scheduleOnRuntime(runtime, () => {
      "worklet";
      try {
        for (const picture of pictures) {
          const surface = Skia.Surface.MakeOffscreen(Math.ceil(width * density), Math.ceil(height * density));
          if (!surface) return;
          const canvas = surface.getCanvas();
          canvas.scale(density, density);
          canvas.drawPicture(picture);
          surface.flush();
          surface.makeImageSnapshot().readPixels();
        }
      } catch {
        // Then each is built when it is first shown.
      }
    });
  } catch {
    // As above.
  }
}
