/**
 * A mode tile for the hub's three-across row. Terse by design: a 3D piece over a
 * one-word-ish label — the PlaySetupSheet carries the details once tapped.
 */

import { Pressable, Text } from "react-native";
import { HomePiece } from "./HomePiece";
import { Slab, SLAB_EDGE } from "./Slab";
import { PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import { HOME_NATURAL } from "../lib/layout";
import { useLayout } from "../lib/useLayout";
import { font, palette } from "../theme";

export function ModeTile({
  label,
  picture,
  onPress,
  height,
}: {
  label: string;
  picture: HomePicture;
  onPress: () => void;
  /** Height from the hub's budget. */
  height: number;
}) {
  const { scale } = useLayout();
  const k = height / HOME_NATURAL.tile;
  const edge = Math.round(SLAB_EDGE * Math.min(scale, k));
  const text = Math.max(11, Math.min(17, 13.5 * k));
  const foot = Math.round(8 * k);
  // The picture takes what the label leaves, so a squeezed row shrinks the art
  // rather than pressing it against the word.
  const [w, h] = PICTURE_SIZE[picture];
  const room = height - edge - foot - text * 1.3 - 2;
  const width = Math.min(74 * k, (room * w) / h);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ flex: 1 }}>
      {({ pressed }) => (
        <Slab
          edge={edge}
          pressed={pressed}
          faceStyle={{ height: height - edge, alignItems: "center", justifyContent: "flex-end", paddingBottom: foot, paddingHorizontal: 6 }}
        >
          <HomePiece name={picture} width={width} style={{ marginBottom: 2 }} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={{ fontFamily: font.semibold, fontSize: text, color: palette.porcelain }}
          >
            {label}
          </Text>
        </Slab>
      )}
    </Pressable>
  );
}
