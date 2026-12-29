/**
 * Coin-balance pill (home header, profile). Reads the wallet store; renders
 * nothing until the first balance arrives so a signed-out fresh install
 * doesn't flash a meaningless zero.
 */

import { Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useWallet } from "../store/walletStore";
import { useWalletPulse } from "./WalletPulse";
import { formatCompact } from "../lib/format";
import { font, palette, radius, space } from "../theme";

/** Pass `onPress` to make the pill a doorway to the Get Coins sheet. A dot
 *  marks an unclaimed daily bonus so the balance itself is the entry point. */
export function CoinsPill({
  compact = false,
  onPress,
  placeholder = false,
  nudge,
}: {
  compact?: boolean;
  onPress?: () => void;
  /** Hold the pill's footprint (flat, no number) until the first balance lands,
   *  so a header that mounts before the wallet read does not jump. */
  placeholder?: boolean;
  /** Goes up to pulse the pill without a gain (see useWalletPulse). */
  nudge?: number;
}) {
  const balance = useWallet((s) => s.balance);
  const bonusClaimable = useWallet((s) => s.bonusClaimable);
  const pulse = useWalletPulse(balance, nudge);
  if (balance === null) return placeholder ? <PillPlaceholder compact={compact} width={compact ? 64 : 88} /> : null;

  const body = (pressed: boolean) => (
    <Animated.View style={pulse.style}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: compact ? space.sm : space.md,
          paddingVertical: compact ? 4 : 6,
          borderRadius: radius.pill,
          backgroundColor: palette.liftedSlate,
          borderTopWidth: 1,
          borderTopColor: "rgba(255,255,255,0.10)",
          opacity: pressed ? 0.75 : 1,
        }}
      >
        <CoinGlyph size={compact ? 14 : 16} />
        {/* Compact form here; the sheet this opens shows the exact number. */}
        <Text style={{ fontFamily: font.mono, fontSize: compact ? 13 : 15, color: palette.porcelain }}>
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
      </View>
    </Animated.View>
  );

  if (!onPress) {
    return <View accessibilityLabel={`${balance} coins`}>{body(false)}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={bonusClaimable ? `${balance} coins, daily bonus ready` : `${balance} coins, get more`}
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

/** The pill's shape with no number in it, for the first frames before a balance exists. */
export function PillPlaceholder({ compact, width }: { compact: boolean; width: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        height: compact ? 26 : 32,
        borderRadius: radius.pill,
        backgroundColor: palette.liftedSlate,
        opacity: 0.5,
      }}
    />
  );
}

/** Drawn coin: a gold disc with a darker rim — no icon fonts, matches the
 *  app's flat-drawn glyph style. */
export function CoinGlyph({ size = 16 }: { size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: "#F5C542",
        borderWidth: Math.max(1.5, size * 0.12),
        borderColor: "#C8951B",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          width: size * 0.34,
          height: size * 0.34,
          borderRadius: size * 0.17,
          backgroundColor: "#FFE08A",
        }}
      />
    </View>
  );
}
