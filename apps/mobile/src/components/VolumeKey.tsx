/**
 * Sound effects, or Music: press the picture to turn it on or off, drag underneath for how
 * loud. The slider stays while the sound is off, dimmed, because it is what the sound comes
 * back at.
 */

import { useState } from "react";
import { Pressable, Text } from "react-native";
import { HomePiece } from "./HomePiece";
import { PANEL_EDGE, PANEL_RAD } from "./PanelKey";
import { Slab } from "./Slab";
import { VolumeSlider } from "./VolumeSlider";
import { PICTURE_SIZE } from "../lib/homeArt";
import { font, palette } from "../theme";

interface VolumeKeyProps {
  picture: "sound" | "music";
  label: string;
  hint: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  value: number;
  onChange: (value: number) => void;
  /** The finger has left the slider. */
  onCommit?: () => void;
  height: number;
  art: number;
  scale: number;
}

export function VolumeKey({ picture, label, hint, on, onToggle, value, onChange, onCommit, height, art, scale }: VolumeKeyProps) {
  const [held, setHeld] = useState(false);
  const [w, h] = PICTURE_SIZE[picture];
  return (
    <Slab
      rad={PANEL_RAD}
      edge={PANEL_EDGE}
      tone={on ? "chosen" : "tile"}
      pressed={held}
      style={{ flex: 1 }}
      faceStyle={{ flex: 1, minHeight: height - PANEL_EDGE, paddingTop: 8 * scale, paddingHorizontal: 12, justifyContent: "space-between" }}
    >
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityState={{ checked: on }}
        onPress={() => onToggle(!on)}
        onPressIn={() => setHeld(true)}
        onPressOut={() => setHeld(false)}
        style={{ alignItems: "center", gap: 3 * scale }}
      >
        <HomePiece name={picture} width={(art * w) / h} style={{ opacity: on ? 1 : 0.5 }} />
        <Text numberOfLines={label.includes(" ") ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 16 * scale, color: palette.porcelain, textAlign: "center" }}>
          {label}
        </Text>
      </Pressable>
      <VolumeSlider label={label} value={value} onChange={onChange} onCommit={onCommit} disabled={!on} />
    </Slab>
  );
}
