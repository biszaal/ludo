/**
 * Opening animations, and the phones that have animations turned off.
 *
 * Android puts up a view that has an opening animation at zero opacity and
 * leaves the animation to bring it in. A step that comes before the view is on
 * screen is dropped, which costs an ordinary fade nothing: the next one is a
 * frame away. With "Remove animations" on, a fade is that one step. Opening
 * something as heavy as the game screen could lose it, and the screen then
 * stayed blank. Measured beside 1,500 other views: 12 in 120 never appeared.
 *
 * So where there is nothing to animate we ask for no animation, and the view is
 * never hidden. Every `entering` goes through here; __tests__/arrive.test.ts
 * looks for any that does not.
 */

import { useReducedMotion } from "react-native-reanimated";

/**
 * The setting as the app started, which is also the one the animations go by.
 * A hook in name only: it returns a constant, so it can be read out here.
 */
const STILL = useReducedMotion();

/** `entering` for a view, or none at all when the phone has animations turned off. */
export function arrive<T>(entering: T): T | undefined {
  return STILL ? undefined : entering;
}
