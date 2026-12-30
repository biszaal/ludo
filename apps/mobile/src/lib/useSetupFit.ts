/** The sizes for a window that starts a game, on this screen. The rules are in setupWindow.ts. */

import { useMemo, useState } from "react";
import { useSafeAreaFrame } from "react-native-safe-area-context";
import { useLayout } from "./useLayout";
import { setupFit, type SetupFit, type SetupWindow } from "./setupWindow";

export function useSetupFit(window: SetupWindow, modes: number, broke = false): SetupFit {
  // The frame, not the window's height: on Android that leaves out the system bars,
  // which the insets then take off a second time.
  const { width, height } = useSafeAreaFrame();
  const { insets, scale } = useLayout();
  // As it was on opening. Winning a free entry must not resize the tiles.
  const [ad] = useState(broke);
  return useMemo(
    () => setupFit({ window, modes, broke: ad, width, height, top: insets.top, bottom: insets.bottom, scale }),
    [window, modes, ad, width, height, insets.top, insets.bottom, scale],
  );
}
