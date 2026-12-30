/**
 * The hub's one dominant CTA: a big raised Porcelain piece with a two-line
 * label (PLAY over the mode + stake). Same depth recipe as Button — face over
 * a darker under-edge; pressing seats it without changing total height. On the hub
 * it is a thicker key, lit from above, like the slabs around it.
 */

import { Pressable, Text, View } from "react-native";
import { CoinGlyph } from "./CoinsPill";
import { formatCompact } from "../lib/format";
import { useLayout } from "../lib/useLayout";
import { playSound } from "../lib/sound";
import { tapLight } from "../lib/haptics";
import { HOME_NATURAL } from "../lib/layout";
import { depth, font, palette, radius, shade, space } from "../theme";
import { useT } from "../i18n";

/** The hub key's under-edge. */
const HUB_EDGE = 7;

interface PlayCtaProps {
  onPress: () => void;
  /** Entry stake quoted under the label (from remote config). */
  stake: number;
  /** A match is being found — label swaps and presses are ignored. */
  busy?: boolean;
  /** Total height (face + under-edge) from the hub's budget. Unset — as in the
   *  quick-setup sheet — keeps the natural size the piece has always had. */
  height?: number;
}

export function PlayCta({ onPress, stake, busy = false, height }: PlayCtaProps) {
  const t = useT();
  const { scale } = useLayout();
  const hub = height !== undefined;
  const edge = hub ? HUB_EDGE : depth.edge;
  // The type rides the piece: a budget that squeezes PLAY shrinks its label in
  // step, so the word never crowds the two edges it sits between.
  const k = hub ? height / Math.round(HOME_NATURAL.cta * scale) : 1;
  const rad = hub ? 22 : radius.lg;
  const title = Math.round(Math.max(16, Math.min(33, (hub ? 25 : 22) * scale * k)));
  const sub = Math.round(Math.max(10, Math.min(17, (hub ? 13 : 12) * scale * k)));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={busy ? t("match.finding") : t("home.playA11y", { coins: stake })}
      onPress={() => {
        if (!busy) onPress();
      }}
      onPressIn={() => {
        playSound("tap");
        tapLight();
      }}
    >
      {({ pressed }) => {
        const down = pressed && !busy;
        return (
          <View
            style={{
              borderRadius: rad,
              backgroundColor: hub ? "#97A0B0" : shade(palette.porcelain, -0.45),
              paddingBottom: down ? 1 : edge,
              marginTop: down ? edge - 1 : 0,
              ...depth.shadow,
            }}
          >
            <View
              style={{
                // Height, not minHeight, once budgeted: a minimum would win over
                // the budget on a short screen and put the tower back over the fold.
                height: hub ? height - edge : undefined,
                minHeight: hub ? undefined : Math.round(60 * scale),
                borderRadius: rad,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: palette.porcelain,
                backgroundImage: hub ? "linear-gradient(#FFFFFF, #E9EDF3)" : undefined,
                borderTopWidth: 1,
                borderTopColor: "rgba(255,255,255,0.6)",
                paddingHorizontal: space.xl,
                paddingVertical: hub ? 0 : space.sm,
                gap: 2,
              }}
            >
              <Text style={{ fontFamily: font.display, fontSize: title, color: palette.feltCharcoal, letterSpacing: 1 }}>
                {busy ? "FINDING…" : "PLAY"}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Text style={{ fontFamily: font.medium, fontSize: sub, color: shade(palette.feltCharcoal, 0.35) }}>
                  {busy ? t("match.lookingForOpponents") : `${t("home.quickMatch")} ·`}
                </Text>
                {!busy && (
                  <>
                    <CoinGlyph size={hub ? Math.round(sub * 1.25) : sub} />
                    <Text style={{ fontFamily: font.mono, fontSize: sub, color: shade(palette.feltCharcoal, 0.35) }}>
                      {formatCompact(stake)}
                    </Text>
                  </>
                )}
              </View>
            </View>
          </View>
        );
      }}
    </Pressable>
  );
}
