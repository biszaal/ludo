/**
 * How one screen gives way to the next (components/ScreenStack.tsx).
 *
 * A focus pull rather than a slide: the outgoing screen settles back and
 * dissolves while the incoming one comes forward into place. Depth carries the
 * direction — pushing arrives from slightly in front, going back from behind —
 * so the motion still says which way you went without a drift that fights the
 * dock holding still underneath.
 *
 * A window that opens the next screen leaves the same way (RaisedWindow's `fades`),
 * so the two go as one.
 */

import { Easing, withTiming } from "react-native-reanimated";

const DURATION = 260;
/** How far off 1.0 a screen sits at the far end of the pull. */
const DEPTH = 0.03;

export function focusInFromFront() {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ scale: 1 + DEPTH }] },
    animations: {
      opacity: withTiming(1, { duration: DURATION, easing: Easing.out(Easing.cubic) }),
      transform: [{ scale: withTiming(1, { duration: DURATION, easing: Easing.out(Easing.cubic) }) }],
    },
  };
}

export function focusInFromBehind() {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ scale: 1 - DEPTH }] },
    animations: {
      opacity: withTiming(1, { duration: DURATION, easing: Easing.out(Easing.cubic) }),
      transform: [{ scale: withTiming(1, { duration: DURATION, easing: Easing.out(Easing.cubic) }) }],
    },
  };
}

export function focusInFlat() {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ scale: 1 }] },
    animations: {
      opacity: withTiming(1, { duration: DURATION, easing: Easing.out(Easing.cubic) }),
      transform: [{ scale: withTiming(1, { duration: DURATION, easing: Easing.out(Easing.cubic) }) }],
    },
  };
}

export function focusOut() {
  "worklet";
  return {
    initialValues: { opacity: 1, transform: [{ scale: 1 }] },
    animations: {
      opacity: withTiming(0, { duration: DURATION, easing: Easing.in(Easing.cubic) }),
      transform: [{ scale: withTiming(1 - DEPTH, { duration: DURATION, easing: Easing.in(Easing.cubic) }) }],
    },
  };
}
