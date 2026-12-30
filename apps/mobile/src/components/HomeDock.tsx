/**
 * The bottom dock: one continuous raised tray with four doorways, a 3D piece each
 * (Home / Shop / Friends / Account). Counts and handlers come in as props —
 * the dock renders, its owner decides.
 *
 * How to play is deliberately not here: it is a leaf reached from Settings and
 * the pause menu, and a fifth item would crowd four labels off the tray.
 */

import { Pressable, Text, View } from "react-native";
import { SquarePiece } from "./HomePiece";
import { Slab, SLAB_EDGE } from "./Slab";
import { friendsBadge, type HomePicture } from "../lib/homeArt";
import { HOME_NATURAL } from "../lib/layout";
import type { TabName } from "../lib/tabs";
import { font, palette, radius, teamColor } from "../theme";
import { plural, useT } from "../i18n";

interface HomeDockProps {
  onHome: () => void;
  onShop: () => void;
  onFriends: () => void;
  onAccount: () => void;
  /** Pending friend requests: a red number on Friends. */
  requestCount: number;
  /** Friends online right now: a green one, unless a request is waiting. */
  onlineCount: number;
  /** Tray height, under-edge included. */
  height: number;
  /** The doorway you are currently standing in: larger, brighter, bolder. */
  active?: TabName | null;
}

export function HomeDock({ onHome, onShop, onFriends, onAccount, requestCount, onlineCount, height, active = null }: HomeDockProps) {
  const t = useT();
  // Pieces and labels ride the tray, so a compressed dock keeps both readable.
  const k = height / HOME_NATURAL.dock;
  const edge = Math.round(SLAB_EDGE * Math.min(1, k));
  const badge = friendsBadge(requestCount, onlineCount);
  const friends = [
    t("friends.title"),
    requestCount > 0 ? plural("friends.requests_one", "friends.requests_other", requestCount) : null,
    onlineCount > 0 ? `${t("friends.onlineNow")}: ${onlineCount}` : null,
  ];
  const item = (tab: TabName) => ({ k, active: active === tab });
  return (
    <Slab edge={edge} faceStyle={{ height: height - edge, flexDirection: "row", alignItems: "stretch" }}>
      <DockItem {...item("home")} picture="home" label={t("home.home")} onPress={onHome} />
      <DockItem {...item("shop")} picture="shop" label={t("shop.title")} onPress={onShop} />
      <DockItem
        {...item("friends")}
        picture="friends"
        label={t("friends.title")}
        spoken={friends.filter(Boolean).join(", ")}
        badge={badge}
        onPress={onFriends}
      />
      <DockItem {...item("account")} picture="you" label={t("account.title")} onPress={onAccount} />
    </Slab>
  );
}

const BADGE = {
  requests: { backgroundColor: teamColor.red, color: palette.porcelain },
  online: { backgroundColor: "#3FCB74", color: "#06240F" },
} as const;

interface DockItemProps {
  picture: HomePicture;
  label: string;
  /** What a screen reader says, when that is more than the label. */
  spoken?: string;
  onPress: () => void;
  badge?: ReturnType<typeof friendsBadge>;
  active: boolean;
  k: number;
}

function DockItem({ picture, label, spoken, onPress, badge = null, active, k }: DockItemProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={spoken ?? label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: "center",
        justifyContent: "flex-end",
        paddingBottom: Math.round(5 * k),
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ opacity: active ? 1 : 0.88 }}>
        <SquarePiece name={picture} size={Math.round((active ? 42 : 36) * k)} />
      </View>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={{
          fontFamily: active ? font.semibold : font.medium,
          fontSize: Math.max(9.5, Math.min(15, 11.5 * k)),
          color: active ? palette.porcelain : palette.mutedSteel,
        }}
      >
        {label}
      </Text>
      {badge ? (
        <View
          style={{
            position: "absolute",
            top: 5 * k,
            left: "50%",
            marginLeft: 9 * k,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: radius.pill,
            backgroundColor: BADGE[badge.kind].backgroundColor,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.display, fontSize: 11, color: BADGE[badge.kind].color }}>{badge.text}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
