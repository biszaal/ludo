/**
 * Coin-balance pill (home header, profile). Reads the wallet store; renders
 * nothing until the first balance arrives so a signed-out fresh install
 * doesn't flash a meaningless zero.
 */

import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useWallet } from "../store/walletStore";
import { SquarePiece } from "./HomePiece";
import { Slab } from "./Slab";
import { useWalletPulse } from "./WalletPulse";
import { formatCompact } from "../lib/format";
import { font, palette, radius, space } from "../theme";
import { useT } from "../i18n";

/** Pass `onPress` to make the pill a doorway to the Get Coins sheet. A dot
 *  marks an unclaimed daily bonus so the balance itself is the entry point. */
export function CoinsPill({
  compact = false,
  onPress,
  placeholder = false,
  nudge,
  wait,
}: {
  compact?: boolean;
  onPress?: () => void;
  /** Hold the pill's footprint (flat, no number) until the first balance lands,
   *  so a header that mounts before the wallet read does not jump. */
  placeholder?: boolean;
  /** Goes up to pulse the pill without a gain (see useWalletPulse). */
  nudge?: number;
  /** Keep the old number while the coins that raised it are still on their way. */
  wait?: boolean;
}) {
  const t = useT();
  const balance = useWallet((s) => s.balance);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const pulse = useWalletPulse(balance, nudge, wait);
  if (balance === null) return placeholder ? <PillPlaceholder compact={compact} width={compact ? 64 : 88} /> : null;
  const coins = t("coins.count", { count: balance });

  const body = (pressed: boolean) => (
    <Animated.View style={pulse.style}>
      <PillFace compact={compact} pressed={pressed}>
        <CoinGlyph size={compact ? 16 : PILL_ICON} />
        {/* Compact form here; the sheet this opens shows the exact number. */}
        <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.mono, fontSize: compact ? 13 : 15, color: palette.porcelain }}>
          {formatCompact(pulse.shown ?? balance)}
        </Text>
        {onPress && bonusClaimable ? (
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 3.5,
              backgroundColor: "#F5C542",
              marginLeft: 1,
            }}
          />
        ) : null}
      </PillFace>
    </Animated.View>
  );

  if (!onPress) {
    return <View accessibilityLabel={coins}>{body(false)}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${coins}, ${bonusClaimable ? t("home.dailyBonusReady") : t("coins.getCoins")}`}
      onPress={onPress}
      hitSlop={PILL_SLOP}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

/** Fitts: the compact pill is about 26pt tall, so 8pt of slop all round left it
 *  at 42. Vertical slop takes it past 44. Sideways slop is 4 a side because the
 *  pills sit 8pt apart (space.sm) in every header: at 8 a side the two shared
 *  a strip where a tap could open either one. They are 56pt+ wide already. */
export const PILL_SLOP = { top: 10, bottom: 10, left: 4, right: 4 };

const PILL_FACE = 34;
const PILL_EDGE = 3;
/** The coin or gem in the hub's pill. */
export const PILL_ICON = 25;

/** What a balance sits on: a raised slab on the hub, and flat where it is `compact`
 *  (the headers of the other screens). */
export function PillFace({ compact, pressed, children }: { compact: boolean; pressed: boolean; children: ReactNode }) {
  const row = { flexDirection: "row", alignItems: "center" } as const;
  if (!compact) {
    return (
      <Slab
        rad={radius.pill}
        edge={PILL_EDGE}
        pressed={pressed}
        faceStyle={{ ...row, height: PILL_FACE, gap: 6, paddingLeft: 5, paddingRight: space.md }}
      >
        {children}
      </Slab>
    );
  }
  return (
    <View
      style={{
        ...row,
        gap: 5,
        paddingHorizontal: space.sm,
        paddingVertical: 4,
        borderRadius: radius.pill,
        backgroundColor: palette.liftedSlate,
        borderTopWidth: 1,
        borderTopColor: "rgba(255,255,255,0.10)",
        opacity: pressed ? 0.75 : 1,
      }}
    >
      {children}
    </View>
  );
}

/** The pill's shape with no number in it, for the first frames before a balance exists. */
export function PillPlaceholder({ compact, width }: { compact: boolean; width: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        height: compact ? 26 : PILL_FACE + PILL_EDGE,
        borderRadius: radius.pill,
        backgroundColor: palette.liftedSlate,
        opacity: 0.5,
      }}
    />
  );
}

/** The coin, wherever one is shown. */
export function CoinGlyph({ size = 16 }: { size?: number }) {
  return <SquarePiece name="coin" size={size} />;
}
