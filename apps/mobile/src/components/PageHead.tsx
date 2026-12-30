/**
 * The top of the shop and of the pages made after it: the name in large letters, the way
 * back on a page that has one, and whatever belongs on the right.
 */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { BackChevron } from "./ScreenHeader";
import { Slab } from "./Slab";
import { useLayout } from "../lib/useLayout";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { font, palette, space } from "../theme";
import { useT } from "../i18n";

/** The page's own side margin. */
export const PAGE_SIDE = 16;

export function PageHead({ title, onBack, children }: { title: string; onBack?: () => void; children?: ReactNode }) {
  const t = useT();
  const { scale } = useLayout();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: PAGE_SIDE, marginBottom: 10, minHeight: 37 }}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={onBack}
          onPressIn={() => {
            playSound("tap");
            tapLight();
          }}
          hitSlop={6}
          style={{ marginRight: 4 }}
        >
          {({ pressed }) => (
            <Slab rad={19} edge={3} tone="tile" pressed={pressed} faceStyle={{ width: 38, height: 38, alignItems: "center", justifyContent: "center", paddingRight: 2 }}>
              <BackChevron size={16} />
            </Slab>
          )}
        </Pressable>
      ) : null}
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={1.2}
        style={{ flex: 1, fontFamily: font.display, fontSize: 26 * scale, color: palette.porcelain }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
