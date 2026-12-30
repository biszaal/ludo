/**
 * The hub's one dominant button, and Quick match's: the thick white key with a
 * two-line label (PLAY over the mode + stake).
 */

import { Text, View } from "react-native";
import { CoinGlyph } from "./CoinsPill";
import { WhiteKey } from "./WhiteKey";
import { formatCompact } from "../lib/format";
import { useLayout } from "../lib/useLayout";
import { HOME_NATURAL } from "../lib/layout";
import { font, palette, shade } from "../theme";
import { useLocale, useT, type Locale } from "../i18n";

/** Two lines in a key of fixed height leave little room for larger system text. */
const MAX_TEXT = 1.1;
/**
 * The other scripts join their letters, which spacing pulls apart, and need taller lines,
 * so their word is smaller to keep off the key's edges.
 */
const LATIN: ReadonlySet<Locale> = new Set<Locale>(["en", "es", "pt-BR"]);

interface PlayCtaProps {
  onPress: () => void;
  /** Entry stake quoted under the label (from remote config). */
  stake: number;
  /** A match is being found — label swaps and presses are ignored. */
  busy?: boolean;
  /** Total height (face + under-edge) from the budget of the screen it is on. */
  height: number;
}

export function PlayCta({ onPress, stake, busy = false, height }: PlayCtaProps) {
  const t = useT();
  const latin = LATIN.has(useLocale((s) => s.locale));
  const { scale } = useLayout();
  // The type rides the piece: a budget that squeezes PLAY shrinks its label in
  // step, so the word never crowds the two edges it sits between.
  const k = height / Math.round(HOME_NATURAL.cta * scale);
  const title = Math.round(Math.max(16, Math.min(33, 25 * scale * k)));
  const sub = Math.round(Math.max(10, Math.min(17, 13 * scale * k)));
  return (
    <WhiteKey
      height={height}
      rad={22}
      label={busy ? t("match.finding") : t("home.playA11y", { coins: stake })}
      onPress={() => {
        if (!busy) onPress();
      }}
    >
      <Text maxFontSizeMultiplier={MAX_TEXT} style={{ fontFamily: font.display, fontSize: latin ? title : Math.round(title * 0.84), color: palette.feltCharcoal, letterSpacing: latin ? 1 : 0 }}>
        {t(busy ? "home.finding" : "home.play").toUpperCase()}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Text maxFontSizeMultiplier={MAX_TEXT} style={{ fontFamily: font.medium, fontSize: sub, color: shade(palette.feltCharcoal, 0.35) }}>
          {busy ? t("match.lookingForOpponents") : `${t("home.quickMatch")} ·`}
        </Text>
        {!busy && (
          <>
            <CoinGlyph size={Math.round(sub * 1.25)} />
            <Text maxFontSizeMultiplier={MAX_TEXT} style={{ fontFamily: font.mono, fontSize: sub, color: shade(palette.feltCharcoal, 0.35) }}>
              {formatCompact(stake)}
            </Text>
          </>
        )}
      </View>
    </WhiteKey>
  );
}
