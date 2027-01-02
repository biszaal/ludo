/** Help improve Ludo: what is collected and what never is, and the switch. */

import { Pressable, Text } from "react-native";
import { DarkKey } from "./DarkKey";
import { GripSwitch } from "./GripSwitch";
import { PictureWindow, WindowProblem, WindowWords } from "./PictureWindow";
import { Slab } from "./Slab";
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
  const { scale } = useLayout();
  return (
    <PictureWindow picture="bars" title={t("settings.analytics")} onClose={onClose}>
      <WindowWords scale={scale}>{t("settings.analyticsHint")}</WindowWords>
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
            <GripSwitch on={on} />
          </Slab>
        )}
      </Pressable>
      <WindowProblem scale={scale}>{failed ? t("common.somethingWentWrong") : null}</WindowProblem>
      {onRetry ? <DarkKey label={t("common.retry")} height={50 * scale} scale={scale} working={busy} onPress={onRetry} /> : null}
    </PictureWindow>
  );
}
