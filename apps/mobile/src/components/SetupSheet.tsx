/**
 * The window that starts a game: Quick match, Play with friends, Vs AI, Pass & play.
 * A raised card with the picture of the button that opened it on its top edge.
 */

import type { ReactNode, RefObject } from "react";
import type { ScrollViewInstance } from "react-native";
import { RaisedWindow } from "./RaisedWindow";
import { SetupArt } from "./SetupArt";
import { ART, ART_AIR, artInside, type SetupFit, type SetupWindow } from "../lib/setupWindow";
import { resolveBoardTheme } from "../render/boardThemes";
import { resolveDiceSkin } from "../render/diceSkins";
import { useProfile } from "../store/profileStore";
import { useSettings } from "../store/settingsStore";

interface SetupSheetProps {
  window: SetupWindow;
  fit: SetupFit;
  title: string;
  onClose: () => void;
  /** Kept below the scrolling part. */
  footer?: ReactNode;
  /** The window has a text field. */
  keyboardAvoiding?: boolean;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  children: ReactNode;
}

export function SetupSheet({ window, fit, ...rest }: SetupSheetProps) {
  const theme = resolveBoardTheme(useSettings((s) => s.boardThemeId));
  const diceSkin = resolveDiceSkin(useProfile((s) => s.diceSkinId));
  const { scale, art, gap, padBottom } = fit;
  const inside = artInside(window, art, scale);
  return (
    <RaisedWindow
      {...rest}
      fades
      scale={scale}
      gap={gap}
      padTop={inside + ART_AIR}
      padBottom={padBottom}
      art={{ node: <SetupArt window={window} scale={art * scale} theme={theme} diceSkin={diceSkin} />, height: ART[window].h * art * scale, inside }}
    />
  );
}
