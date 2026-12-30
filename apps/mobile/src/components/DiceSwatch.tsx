/**
 * A selectable dice-skin tile: the die as a small 3D cube (DieCube) over its name.
 * The tile around it is shared with ThemeSwatch.tsx.
 */

import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { DieCube } from "./DieCube";
import type { DiceSkin } from "../render/diceSkins";
import { font, palette, radius, space } from "../theme";

const THUMB = 72;

interface DiceSwatchProps {
  skin: DiceSkin;
  selected: boolean;
  onSelect: () => void;
}

/**
 * Memoized: the locker renders these in an unvirtualized ScrollView, so all of
 * them stay mounted, and every one carries its own Skia canvas. A store write
 * anywhere (a wallet refresh, an entitlement landing) re-rendered the lot.
 */
export const DiceSwatch = memo(function DiceSwatch({ skin, selected, onSelect }: DiceSwatchProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${skin.label} dice`}
      onPress={onSelect}
      style={({ pressed }) => ({
        width: "22%",
        alignItems: "center",
        padding: space.xs,
        borderRadius: radius.md,
        borderWidth: 1.5,
        borderColor: selected ? palette.porcelain : "transparent",
        backgroundColor: selected ? palette.raisedSlate : "transparent",
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <View style={{ width: THUMB, height: THUMB }}>
        <DieCube skin={skin} size={THUMB} />
      </View>
      <Text
        numberOfLines={1}
        style={{
          marginTop: space.xs,
          fontFamily: font.medium,
          fontSize: 12,
          color: selected ? palette.porcelain : palette.mutedSteel,
        }}
      >
        {skin.label}
      </Text>
    </Pressable>
  );
});
