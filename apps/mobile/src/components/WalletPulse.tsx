/**
 * The wallet pills' "it landed" moment (pulse to confirm). Every reward in the
 * app (chest, spin, ads, results, purchases, exchanges) ends at a pill, so this
 * is the one place that confirms all of them.
 *
 * Only a GAIN pulses (see isGain): the first balance read is loading, and a
 * drop is spending, which should not feel like a reward.
 *
 * Full motion: the pill springs to 1.12 and back while the number counts up
 * inside the Doherty budget. Reduced motion (the OS setting, or a device that
 * cannot afford it): the number changes at once and the pill blinks its
 * opacity, which is still a confirmation and moves nothing.
 *
 * Transform and opacity only (DESIGN.md §6), on the UI thread. The count-up is
 * a short run of React renders of one small Text; it stops itself at the target.
 */

import { useEffect, useRef, useState } from "react";
import {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { COUNT_UP_MS, countUpAt, isGain } from "../lib/countUp";
import { useFullMotion } from "../lib/useMotion";

const PULSE_SCALE = 1.12;

const swell = () =>
  withSequence(
    withTiming(PULSE_SCALE, { duration: 110, easing: Easing.out(Easing.quad) }),
    withSpring(1, { stiffness: 220, damping: 14 }),
  );
const blink = () =>
  withSequence(
    withTiming(0.45, { duration: 90, easing: Easing.out(Easing.quad) }),
    withTiming(1, { duration: 220, easing: Easing.out(Easing.quad) }),
  );

/** Returns the number to draw (mid count-up it trails the real balance) and the
 *  animated style for the pill's outer view. Accessibility labels should keep
 *  reading the real balance, not `shown`.
 *
 *  `nudge` pulses the pill without a gain, each time it goes up: a gift was
 *  already in the balance when its coins visibly arrive.
 *
 *  `wait` keeps the old number for as long as it is true: the coins are paid, and
 *  still flying here. */
export function useWalletPulse(balance: number | null, nudge = 0, wait = false) {
  const full = useFullMotion();
  const before = useRef(balance);
  if (!wait) before.current = balance;
  const value = wait ? before.current : balance;
  const last = useRef(value);
  const [shown, setShown] = useState(value);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    const from = last.current;
    last.current = value;
    if (!isGain(from, value) || from === null || value === null) {
      setShown(value);
      return;
    }
    if (!full) {
      setShown(value);
      opacity.value = blink();
      return;
    }
    scale.value = swell();
    const start = performance.now();
    let frame = 0;
    const tick = () => {
      const t = (performance.now() - start) / COUNT_UP_MS;
      setShown(countUpAt(from, value, t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // A newer balance (or unmount) takes over from wherever this one got to.
    return () => cancelAnimationFrame(frame);
  }, [value, full, scale, opacity]);

  const nudged = useRef(nudge);
  useEffect(() => {
    if (nudge === nudged.current) return;
    nudged.current = nudge;
    if (full) scale.value = swell();
    else opacity.value = blink();
  }, [nudge, full, scale, opacity]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return { shown, style };
}
