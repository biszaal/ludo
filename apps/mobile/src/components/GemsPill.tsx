/**
 * Gem-balance pill — CoinsPill's premium sibling. Compact form everywhere
 * (formatCompact). Renders nothing until the first wallet read, same as
 * CoinsPill.
 *
 * Tapping goes to the Shop's Gems tab, from wherever it is pressed. It used to
 * open a slide-up sheet, which meant the answer to "where do gems come from"
 * was a different surface depending on which pill you tapped; now there is one
 * destination and the pill is a doorway to it. Pass `onPress` to override.
 */

import { Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { GemGlyph } from "./GemGlyph";
import { PILL_ICON, PILL_SLOP, PillFace, PillPlaceholder } from "./CoinsPill";
import { useWallet } from "../store/walletStore";
import { useWalletPulse } from "./WalletPulse";
import { useCosmeticsUI } from "../store/cosmeticsUI";
import { goToTab } from "./TabDock";
import { formatCompact } from "../lib/format";
import { font, palette } from "../theme";
import { plural, useT } from "../i18n";

export function GemsPill({
  compact = false,
  onPress,
  placeholder = false,
  nudge,
  wait,
}: {
  compact?: boolean;
  onPress?: () => void;
  /** Hold the pill's footprint until the first balance lands (see CoinsPill). */
  placeholder?: boolean;
  /** Goes up to pulse the pill without a gain (see useWalletPulse). */
  nudge?: number;
  /** Keep the old number while the gems that raised it are still on their way. */
  wait?: boolean;
}) {
  const t = useT();
  const gems = useWallet((s) => s.gems);
  const setTab = useCosmeticsUI((s) => s.setTab);
  const pulse = useWalletPulse(gems, nudge, wait);
  if (gems === null) return placeholder ? <PillPlaceholder compact={compact} width={compact ? 56 : 88} /> : null;
  const label = plural("gems.count_one", "gems.count_other", gems);

  const press =
    onPress ??
    (() => {
      setTab("gems");
      goToTab("shop");
    });

  const body = (pressed: boolean) => (
    <Animated.View style={pulse.style}>
      <PillFace compact={compact} pressed={pressed}>
        <GemGlyph size={compact ? 16 : PILL_ICON} />
        <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.mono, fontSize: compact ? 13 : 15, color: palette.porcelain }}>
          {formatCompact(pulse.shown ?? gems)}
        </Text>
      </PillFace>
    </Animated.View>
  );

  if (press === undefined) {
    return <View accessibilityLabel={label}>{body(false)}</View>;
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${t("gems.getGems")}`} onPress={press} hitSlop={PILL_SLOP}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}
