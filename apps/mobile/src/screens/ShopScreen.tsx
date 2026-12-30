/**
 * Shop: the one place to buy every cosmetic, and gems. The coins pill opens the Get
 * coins sheet; the gems pill goes to the Gems tab, as every gem pill in the app does.
 */

import { useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { TableBackground } from "../components/TableBackground";
import { useDockClearance } from "../components/TabDock";
import { ContentColumn } from "../components/ContentColumn";
import { CoinsPill } from "../components/CoinsPill";
import { GemsPill } from "../components/GemsPill";
import { SHOP_SIDE, ShopBrowser } from "../components/ShopBrowser";
import { RemoveAdsSection } from "../components/RemoveAdsSection";
import { DailyBonusSheet } from "../components/DailyBonusSheet";
import { GetCoinsSheet } from "../components/GetCoinsSheet";
import { SpinSheet } from "../components/SpinSheet";
import { useLayout } from "../lib/useLayout";
import { font, palette, space } from "../theme";
import { useT } from "../i18n";

export function ShopScreen() {
  const t = useT();
  const { scale } = useLayout();
  const [coinsSheet, setCoinsSheet] = useState(false);
  const [bonus, setBonus] = useState(false);
  const [spin, setSpin] = useState(false);
  const dockPad = useDockClearance();

  // No bottom edge: the dock floats over this screen and pays that inset
  // itself. The scrolling part buys its own room back with dockClearance.
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      <ContentColumn style={{ flex: 1, paddingTop: space.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: SHOP_SIDE, marginBottom: 10, minHeight: 37 }}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            maxFontSizeMultiplier={1.2}
            style={{ flex: 1, fontFamily: font.display, fontSize: 26 * scale, color: palette.porcelain }}
          >
            {t("shop.title")}
          </Text>
          <GemsPill placeholder />
          <CoinsPill placeholder onPress={() => setCoinsSheet(true)} />
        </View>
        <View style={{ marginHorizontal: SHOP_SIDE }}>
          <RemoveAdsSection />
        </View>
        <ShopBrowser bottomInset={space.xl + dockPad} onGetCoins={() => setCoinsSheet(true)} />
      </ContentColumn>

      {coinsSheet && (
        <GetCoinsSheet
          onClose={() => setCoinsSheet(false)}
          onDailyBonus={() => {
            setCoinsSheet(false);
            setBonus(true);
          }}
          onSpin={() => {
            setCoinsSheet(false);
            setSpin(true);
          }}
        />
      )}
      {bonus && <DailyBonusSheet onClose={() => setBonus(false)} />}
      {spin && <SpinSheet onClose={() => setSpin(false)} />}
    </SafeAreaView>
  );
}
