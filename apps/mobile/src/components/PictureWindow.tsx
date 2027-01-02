/**
 * A window with one ready-made picture on its top edge and, mostly, one thing to say or to
 * ask: deleting the account, saving it, the player's name, their games.
 */

import type { ReactNode, RefObject } from "react";
import { Text, type ScrollViewInstance } from "react-native";
import { HomePiece } from "./HomePiece";
import { RaisedWindow } from "./RaisedWindow";
import { PROBLEM } from "./SetupParts";
import { PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { font } from "../theme";

/** The heights of the keys in these windows, before the tablet scale. */
export const WHITE_KEY = 58;
export const DARK_KEY = 52;
/** After this long the keyboard is up, and the window has moved out of its way. */
export const KEYBOARD_MS = 350;

interface PictureWindowProps {
  /** Left out where there is typing to do: the keyboard needs its room. */
  picture?: HomePicture;
  /** The picture's height on a full-size phone, where the usual one leaves too little room. */
  tall?: number;
  title: string;
  /** A quieter line under it. */
  subtitle?: string;
  onClose: () => void;
  onBack?: () => void;
  /** Kept below the scrolling part. */
  footer?: ReactNode;
  /** The window has a text field. */
  keyboardAvoiding?: boolean;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  children?: ReactNode;
}

export function PictureWindow({ picture, tall, children, ...rest }: PictureWindowProps) {
  const { height, scale } = useLayout();
  const { art, inside, gap, padTop, padBottom } = windowArt({ height, scale }, tall);
  return (
    <RaisedWindow
      {...rest}
      scale={scale}
      gap={gap}
      // In line with the round keys beside the title.
      padTop={picture ? padTop : 17 * scale}
      padBottom={padBottom}
      art={picture ? { node: <HomePiece name={picture} width={art * (PICTURE_SIZE[picture][0] / PICTURE_SIZE[picture][1])} />, height: art, inside } : undefined}
    >
      {children}
    </RaisedWindow>
  );
}

/** What the window says, in the middle under its title. */
export function WindowWords({ scale, children }: { scale: number; children: string }) {
  return (
    <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: font.medium, fontSize: 14.5 * scale, color: "#C3CBD8", textAlign: "center", marginHorizontal: 8, marginBottom: 4 }}>
      {children}
    </Text>
  );
}

/** What went wrong, read out as soon as it shows. */
export function WindowProblem({ scale, children }: { scale: number; children: string | null }) {
  if (!children) return null;
  return (
    <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5} style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: PROBLEM, textAlign: "center" }}>
      {children}
    </Text>
  );
}
