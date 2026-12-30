/**
 * A selectable avatar tile: the drawn chip.
 * Mirrors DiceSwatch/ThemeSwatch so the three cosmetic grids read the same.
 */

import { Pressable } from "react-native";
import { AvatarGlyph } from "./Avatar";
import { avatarName } from "../render/avatars";
import { palette, radius, space } from "../theme";

interface AvatarSwatchProps {
  id: string;
  selected: boolean;
  onSelect: () => void;
}

export function AvatarSwatch({ id, selected, onSelect }: AvatarSwatchProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={avatarName(id)}
      onPress={onSelect}
      style={({ pressed }) => ({
        width: "22%",
        alignItems: "center",
        padding: space.xs,
        borderRadius: radius.md,
        borderWidth: 1.5,
        borderColor: selected ? palette.porcelain : "transparent",
        backgroundColor: selected ? palette.raisedSlate : "transparent",
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      <AvatarGlyph id={id} size={56} />
    </Pressable>
  );
}
