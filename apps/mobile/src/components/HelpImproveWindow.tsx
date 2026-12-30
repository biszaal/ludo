/** Help improve Ludo: what is collected and what never is, and the switch. */

import { Pressable, Text, View } from "react-native";
import { DarkKey } from "./DarkKey";
import { HomePiece } from "./HomePiece";
import { RaisedWindow } from "./RaisedWindow";
import { PROBLEM } from "./SetupParts";
import { Slab } from "./Slab";
import { PICTURE_SIZE } from "../lib/homeArt";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { font, palette } from "../theme";
import { useT } from "../i18n";

interface HelpImproveWindowProps {
  on: boolean;
  onChange: (on: boolean) => void;
  /** The server didn't take the last change. */
  failed: boolean;
  /** Try that change again. */
  onRetry: (() => void) | null;
  busy: boolean;
  onClose: () => void;
}

export function HelpImproveWindow({ on, onChange, failed, onRetry, busy, onClose }: HelpImproveWindowProps) {
  const t = useT();
  const { height, scale } = useLayout();
  const { art, inside, gap, padTop, padBottom } = windowArt({ height, scale });
  const [w, h] = PICTURE_SIZE.bars;
  return (
    <RaisedWindow
      title={t("settings.analytics")}
      onClose={onClose}
      scale={scale}
      gap={gap}
      padTop={padTop}
      padBottom={padBottom}
      art={{ node: <HomePiece name="bars" width={(art * w) / h} />, height: art, inside }}
    >
      <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: font.medium, fontSize: 14 * scale, color: "#C3CBD8", textAlign: "center", marginHorizontal: 10, marginBottom: 4 }}>
        {t("settings.analyticsHint")}
      </Text>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={t("settings.shareGames")}
        accessibilityState={{ checked: on, disabled: busy, busy }}
        disabled={busy}
        onPress={() => onChange(!on)}
      >
        {({ pressed }) => (
          <Slab rad={18} edge={5} tone="tile" pressed={pressed} faceStyle={{ minHeight: 55 * scale, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 16 }}>
            <Text maxFontSizeMultiplier={1.5} style={{ flex: 1, fontFamily: font.semibold, fontSize: 16 * scale, color: palette.porcelain }}>
              {t("settings.shareGames")}
            </Text>
            <Switch on={on} />
          </Slab>
        )}
      </Pressable>
      {failed ? (
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5} style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: PROBLEM, textAlign: "center" }}>
          {t("common.somethingWentWrong")}
        </Text>
      ) : null}
      {onRetry ? <DarkKey label={t("common.retry")} height={50 * scale} scale={scale} working={busy} onPress={onRetry} /> : null}
    </RaisedWindow>
  );
}

/** Sunk into the key, with a grip that slides: green when on. */
function Switch({ on }: { on: boolean }) {
  return (
    <View style={{ width: 58, height: 33, borderRadius: 12, backgroundColor: on ? "#1F7D48" : "#0E1218", borderTopWidth: 1.5, borderTopColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: on ? "flex-end" : "flex-start", paddingHorizontal: 4 }}>
      <View style={{ width: 25, borderRadius: 9, backgroundColor: on ? "#97A0B0" : "#5C6574", paddingBottom: 3 }}>
        <View style={{ height: 21, borderRadius: 9, backgroundImage: on ? "linear-gradient(#FFFFFF, #DDE3EC)" : "linear-gradient(#C6CDD9, #99A2B2)" }} />
      </View>
    </View>
  );
}
