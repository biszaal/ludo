/**
 * Shared secondary-screen header: a drawn back chevron at the far left, the
 * title beside it, optional pills on the right.
 *
 * Back sits LEFT because that is where iOS and Android both put it; on the
 * right it read as a dead end on pushed screens and as a mystery button on the
 * tabs. Tab roots (Shop, Friends, Account) pass `back={false}`: the dock is
 * their way home, and a back arrow on a top-level tab is non-standard.
 */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Canvas, Path } from "@shopify/react-native-skia";
import { ContentColumn } from "./ContentColumn";
import { useNav } from "../store/navStore";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { font, palette, radius, space } from "../theme";
import { useT } from "../i18n";

export function ScreenHeader({ title, right, back = true }: { title: string; right?: ReactNode; back?: boolean }) {
  const pop = useNav((s) => s.pop);
  const t = useT();
  return (
    <ContentColumn
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingHorizontal: space.xl,
        paddingTop: space.sm,
        // Same row height with or without the 44pt back button, so a tab and
        // a pushed screen put their content at the same place.
        minHeight: 44 + space.sm,
      }}
    >
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={pop}
          onPressIn={() => {
            playSound("tap");
            tapLight();
          }}
          hitSlop={8}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: radius.pill,
            backgroundColor: palette.raisedSlate,
            borderWidth: 1,
            borderColor: palette.hairline,
            alignItems: "center",
            justifyContent: "center",
            transform: [{ scale: pressed ? 0.96 : 1 }],
          })}
        >
          <BackChevron size={16} />
        </Pressable>
      ) : null}
      <Text
        numberOfLines={1}
        style={{ flex: 1, fontFamily: font.display, fontSize: 22, color: palette.porcelain }}
      >
        {title}
      </Text>
      {right ? <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>{right}</View> : null}
    </ContentColumn>
  );
}

/** Drawn left-pointing chevron (no text glyphs in chrome). */
export function BackChevron({ size }: { size: number }) {
  const s = size;
  return (
    <Canvas style={{ width: s, height: s }}>
      <Path
        path={`M ${s * 0.65} ${s * 0.1} L ${s * 0.25} ${s * 0.5} L ${s * 0.65} ${s * 0.9}`}
        color={palette.porcelain}
        style="stroke"
        strokeWidth={s * 0.16}
        strokeCap="round"
        strokeJoin="round"
      />
    </Canvas>
  );
}
