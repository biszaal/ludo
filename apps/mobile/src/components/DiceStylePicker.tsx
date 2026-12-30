/**
 * Settings' choice between the 3D die and the 2D one. Each tile holds the real
 * thing in the skin the player has on, and rolls it when picked: how it rolls is
 * half of what they are choosing.
 *
 * "3D" and "2D" are the same in every language the game speaks.
 */

import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SolidDie } from "./Dice";
import { FlatDie } from "./FlatDie";
import { PANEL_EDGE, PANEL_RAD } from "./PanelKey";
import { ChosenRim } from "./PictureTile";
import { Slab } from "./Slab";
import { useT } from "../i18n";
import { DIE_SHAPE, type DiceStyle } from "../render/dieRoll";
import { resolveDiceSkin } from "../render/diceSkins";
import { useProfile } from "../store/profileStore";
import { useSettings } from "../store/settingsStore";
import { font, palette } from "../theme";

interface Size {
  height: number;
  die: number;
  gap: number;
  scale: number;
}

export function DiceStylePicker({ gap, ...size }: Size) {
  const chosen = useSettings((s) => s.diceStyle);
  const choose = useSettings((s) => s.setDiceStyle);
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap }}>
      {(["3d", "2d"] as const).map((style) => (
        <Tile key={style} style={style} selected={style === chosen} onPick={() => choose(style)} {...size} />
      ))}
    </View>
  );
}

function Tile({ style, selected, onPick, height, die, scale }: Omit<Size, "gap"> & { style: DiceStyle; selected: boolean; onPick: () => void }) {
  const t = useT();
  const skin = resolveDiceSkin(useProfile((s) => s.diceSkinId));
  const [roll, setRoll] = useState({ value: 5, seq: 0 });
  const Die = style === "3d" ? SolidDie : FlatDie;
  const name = style.toUpperCase();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${t("shop.dice")} ${name}`}
      onPress={() => {
        onPick();
        // Never the number it already shows, or the roll looks like nothing.
        setRoll((r) => ({ value: ((r.value + Math.floor(Math.random() * 5)) % 6) + 1, seq: r.seq + 1 }));
      }}
      style={{ flex: 1 }}
    >
      {({ pressed }) => (
        <Slab
          rad={PANEL_RAD}
          edge={PANEL_EDGE}
          tone={selected ? "chosen" : "tile"}
          pressed={pressed}
          faceStyle={{ minHeight: height - PANEL_EDGE, alignItems: "center", justifyContent: "flex-end", paddingTop: 5 * scale, paddingBottom: 9 * scale }}
        >
          <View
            pointerEvents="none"
            collapsable={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            // Room for the taller of the two, so that both names sit on one line.
            style={{ height: Math.round(die * (1 + 2 * DIE_SHAPE["3d"].overhang)), justifyContent: "center" }}
          >
            <Die value={roll.value} spinSeq={roll.seq} size={die} skin={skin} />
          </View>
          <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 16 * scale, color: palette.porcelain }}>{name}</Text>
          {selected ? <ChosenRim rad={PANEL_RAD} /> : null}
        </Slab>
      )}
    </Pressable>
  );
}
