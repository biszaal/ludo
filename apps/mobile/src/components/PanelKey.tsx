/**
 * A key of the control panel in Settings: a picture, what it is, and On or Off. A key that
 * is on is blue. Without `on` it is a door to somewhere else.
 *
 * It grows with its words rather than cutting them, and the keys beside it grow along.
 */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Slab } from "./Slab";
import { font, palette } from "../theme";
import { useT } from "../i18n";

export const PANEL_EDGE = 5;
export const PANEL_RAD = 18;
/** Quieter words on a blue key. */
export const ON_BLUE = "#E6ECFF";

interface PanelKeyProps {
  picture: ReactNode;
  label: string;
  /** A quieter line under it. A key with `on` says On or Off by itself. */
  detail?: string;
  on?: boolean;
  /** Pressing it opens something instead of turning it. */
  opens?: boolean;
  /** What a screen reader says, when that is more than the label, and what the key is for. */
  spoken?: string;
  hint?: string;
  height: number;
  /** The picture's height. */
  art: number;
  scale: number;
  /** Not known yet: grey, and it takes no press. */
  waiting?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export function PanelKey({ picture, label, detail, on, opens = false, spoken, hint, height, art, scale, waiting = false, disabled = false, onPress }: PanelKeyProps) {
  const t = useT();
  const turns = on !== undefined && !opens;
  const state = waiting ? undefined : on === undefined ? detail : t(on ? "settings.on" : "settings.off");
  const inert = waiting || disabled;
  return (
    <Pressable
      accessibilityRole={turns ? "switch" : "button"}
      accessibilityLabel={turns || !state ? spoken ?? label : `${spoken ?? label}, ${state}`}
      accessibilityHint={hint}
      accessibilityState={turns ? { checked: on, disabled: inert, busy: waiting } : { disabled: inert, busy: waiting }}
      disabled={inert}
      onPress={onPress}
      style={{ flex: 1 }}
    >
      {({ pressed }) => (
        <Slab
          rad={PANEL_RAD}
          edge={PANEL_EDGE}
          tone={on ? "chosen" : "tile"}
          pressed={pressed}
          style={{ flex: 1 }}
          faceStyle={{ flex: 1, minHeight: height - PANEL_EDGE, alignItems: "center", paddingTop: 6 * scale, paddingBottom: 4, paddingHorizontal: 4 }}
        >
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ height: art, alignItems: "center", justifyContent: "center", marginBottom: 3 * scale, opacity: waiting ? 0.25 : on === false ? 0.5 : 1 }}
          >
            {picture}
          </View>
          <Text
            // One word stays on one line and shrinks; it would break in the middle.
            numberOfLines={label.includes(" ") ? 2 : 1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            maxFontSizeMultiplier={1.4}
            style={{ fontFamily: font.semibold, fontSize: 14 * scale, color: waiting ? palette.mutedSteel : palette.porcelain, textAlign: "center" }}
          >
            {label}
          </Text>
          {state ? (
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: on ? ON_BLUE : palette.mutedSteel, marginTop: 1 }}>
              {state}
            </Text>
          ) : null}
        </Slab>
      )}
    </Pressable>
  );
}
