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
import { useT } from "../i18n";
import { DIE_SHAPE, type DiceStyle } from "../render/dieRoll";
import { resolveDiceSkin } from "../render/diceSkins";
import { useProfile } from "../store/profileStore";
import { useSettings } from "../store/settingsStore";
import { font, palette, radius, space } from "../theme";

const DIE = 48;
/** Room for the taller of the two, so that both labels sit on one line. */
const DIE_ROOM = Math.round(DIE * (1 + 2 * DIE_SHAPE["3d"].overhang));

export function DiceStylePicker() {
  const chosen = useSettings((s) => s.diceStyle);
  const choose = useSettings((s) => s.setDiceStyle);
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: space.md, paddingVertical: space.md }}>
      {(["3d", "2d"] as const).map((style) => (
        <Tile key={style} style={style} selected={style === chosen} onPick={() => choose(style)} />
      ))}
    </View>
  );
}

function Tile({ style, selected, onPick }: { style: DiceStyle; selected: boolean; onPick: () => void }) {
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
      style={({ pressed }) => ({
        flex: 1,
        alignItems: "center",
        gap: space.xs,
        paddingVertical: space.md,
        borderRadius: radius.md,
        backgroundColor: selected ? palette.liftedSlate : "transparent",
        borderWidth: 1.5,
        borderColor: selected ? palette.porcelain : palette.hairline,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ height: DIE_ROOM, justifyContent: "center" }}
      >
        <Die value={roll.value} spinSeq={roll.seq} size={DIE} skin={skin} />
      </View>
      <Text style={{ fontFamily: font.semibold, fontSize: 15, color: selected ? palette.porcelain : palette.mutedSteel }}>{name}</Text>
    </Pressable>
  );
}
