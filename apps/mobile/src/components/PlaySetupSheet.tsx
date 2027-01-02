/**
 * Pre-game window for local play, against the computer or passing one phone: mode,
 * how many sit down, optional house-rules toggles (per-launch, not persisted: house
 * rules are a table agreement, not a device setting), and Start game.
 */

import { useRef, useState } from "react";
import { Pressable, Text, View, type ScrollViewInstance } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { DEFAULT_RULES, type RuleConfig } from "@ludo/engine";
import { ModePicker } from "./ModePicker";
import { FitPiece, PictureTile } from "./PictureTile";
import { SettingRow } from "./SettingRow";
import { Choice, TileRow } from "./SetupParts";
import { SetupSheet } from "./SetupSheet";
import { WhiteKey } from "./WhiteKey";
import { arrive } from "../lib/arrive";
import { EXPOSED_RULES } from "../lib/exposedRules";
import { whoPicture } from "../lib/homeArt";
import { LINE, tileWidth } from "../lib/setupWindow";
import type { Variant } from "../lib/standings";
import { useSetupFit } from "../lib/useSetupFit";
import { font, palette } from "../theme";
import { useT } from "../i18n";

const COUNTS = [2, 3, 4] as const;
/** Frenzy is vs AI only: on one shared phone nobody could reach their own die. */
const VARIANTS: Record<PlayMode, Variant[]> = { ai: ["classic", "blitz", "frenzy"], pass: ["classic", "blitz"] };

export type PlayMode = "ai" | "pass";

interface PlaySetupSheetProps {
  mode: PlayMode;
  onStart: (players: number, bots: number, rules: Partial<RuleConfig>, variant: Variant) => void;
  onClose: () => void;
}

export function PlaySetupSheet({ mode, onStart, onClose }: PlaySetupSheetProps) {
  const t = useT();
  const [variant, setVariant] = useState<Variant>("classic");
  const [count, setCount] = useState<(typeof COUNTS)[number]>(2);
  const [rules, setRules] = useState<Partial<RuleConfig>>({});
  const [showRules, setShowRules] = useState(false);
  const fit = useSetupFit(mode, VARIANTS[mode].length);
  const scroller = useRef<ScrollViewInstance | null>(null);
  const rulesY = useRef(0);

  const ruleValue = (key: keyof RuleConfig) => rules[key] ?? DEFAULT_RULES[key];

  return (
    <SetupSheet
      window={mode}
      fit={fit}
      title={mode === "ai" ? t("home.playVsAiLong") : t("home.passAndPlay")}
      onClose={onClose}
      scrollRef={scroller}
      footer={
        <WhiteKey
          height={fit.key}
          textSize={20 * fit.scale}
          label={t("lobby.startGame")}
          onPress={() => onStart(count, mode === "ai" ? count - 1 : 0, rules, variant)}
        />
      }
    >
      <ModePicker fit={fit} options={VARIANTS[mode]} value={variant} onChange={setVariant} />

      <Choice fit={fit} label={mode === "ai" ? t("game.playersYouPlusAi") : t("game.players")}>
        <TileRow fit={fit}>
          {COUNTS.map((n) => (
            <PictureTile
              key={n}
              picture={(box) => <FitPiece name={whoPicture(mode, n)} box={box} />}
              label={`${n}`}
              mono
              width={tileWidth(fit.inner, COUNTS.length, fit.gap)}
              height={fit.tile.who}
              scale={fit.scale}
              selected={n === count}
              onPress={() => setCount(n)}
            />
          ))}
        </TileRow>
      </Choice>

      {/* Frenzy plays fixed rules — most of the house rules are about turns. */}
      {variant !== "frenzy" && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("game.houseRules")}
          accessibilityState={{ expanded: showRules }}
          onLayout={(e) => {
            rulesY.current = e.nativeEvent.layout.y;
          }}
          onPress={() => setShowRules((v) => !v)}
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", minHeight: LINE.rules * fit.scale, paddingHorizontal: 4, opacity: pressed ? 0.85 : 1 })}
        >
          <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 15.5 * fit.scale, color: palette.porcelain }}>{t("game.houseRules")}</Text>
          <PlusMinus open={showRules} />
        </Pressable>
      )}

      {showRules && variant !== "frenzy" && (
        <Animated.View
          entering={arrive(FadeIn.duration(140))}
          // They open below what can be seen, so bring them up under the finger.
          onLayout={() => scroller.current?.scrollTo({ y: rulesY.current, animated: true })}
          style={{ gap: 2, paddingHorizontal: 4 }}
        >
          {EXPOSED_RULES.map((rule) => (
            <SettingRow
              key={rule.key}
              label={t(rule.label)}
              hint={t(rule.hint)}
              value={ruleValue(rule.key) as boolean}
              onChange={(v) => setRules((r) => ({ ...r, [rule.key]: v }))}
            />
          ))}
        </Animated.View>
      )}
    </SetupSheet>
  );
}

/** Drawn, not typed: + closed, − open. */
function PlusMinus({ open }: { open: boolean }) {
  const bar = { position: "absolute", left: 0, top: 7, width: 16, height: 2.5, borderRadius: 2, backgroundColor: "#C3CBD8" } as const;
  return (
    <View style={{ width: 16, height: 16 }}>
      <View style={bar} />
      {open ? null : <View style={[bar, { transform: [{ rotate: "90deg" }] }]} />}
    </View>
  );
}
