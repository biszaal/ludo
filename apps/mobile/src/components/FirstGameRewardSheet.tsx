/**
 * The welcome gift after a new player's first game, win or lose. Shown by Home
 * once the server has paid it (lib/firstGameFlow.ts); closing it moves on to
 * the name and save steps.
 */

import { Text, View } from "react-native";
import { Sheet } from "./Sheet";
import { Button } from "./Button";
import { CoinGlyph } from "./CoinsPill";
import { GemGlyph } from "./GemGlyph";
import { font, palette, space } from "../theme";
import { useT } from "../i18n";

export function FirstGameRewardSheet({ coins, gems, onClose }: { coins: number; gems: number; onClose: () => void }) {
  const t = useT();
  return (
    <Sheet onClose={onClose} variant="popup">
      <View style={{ alignItems: "center", gap: space.lg, paddingVertical: space.md }}>
        <Text style={{ fontFamily: font.display, fontSize: 24, color: palette.porcelain, textAlign: "center" }}>
          {t("firstGame.rewardTitle")}
        </Text>
        <Text style={{ fontFamily: font.regular, fontSize: 16, color: palette.mutedSteel, textAlign: "center" }}>
          {t("firstGame.rewardBody")}
        </Text>
        <View style={{ flexDirection: "row", gap: space.xl }}>
          {coins > 0 ? <Prize glyph={<CoinGlyph size={32} />} amount={coins} /> : null}
          {gems > 0 ? <Prize glyph={<GemGlyph size={32} />} amount={gems} /> : null}
        </View>
        {coins > 0 ? (
          <Text style={{ fontFamily: font.regular, fontSize: 13, color: palette.mutedSteel, textAlign: "center" }}>
            {t("firstGame.coinsNote")}
          </Text>
        ) : null}
        <Button label={t("common.continue")} onPress={onClose} />
      </View>
    </Sheet>
  );
}

function Prize({ glyph, amount }: { glyph: React.ReactNode; amount: number }) {
  return (
    <View style={{ alignItems: "center", gap: space.sm }}>
      {glyph}
      <Text style={{ fontFamily: font.display, fontSize: 22, color: palette.porcelain }}>+{amount}</Text>
    </View>
  );
}
