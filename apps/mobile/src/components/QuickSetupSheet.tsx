/**
 * Pre-game setup for online quick match, as a popup off the Home hub: pick
 * the mode, the table (1v1 / 4-player) and the stake tier, then one PLAY.
 *
 * Watching an ad covers the ENTRY FEE only — a seat at the table, never an
 * edge in play. Stake tiers are validated server-side; this list is display.
 */

import { useState } from "react";
import { Pressable, Text } from "react-native";
import { ModePicker } from "./ModePicker";
import { CoinPile, PictureTile } from "./PictureTile";
import { PlayCta } from "./PlayCta";
import { SeatBoard } from "./SeatBoard";
import { Choice, Note, TileRow } from "./SetupParts";
import { SetupSheet } from "./SetupSheet";
import { Slab } from "./Slab";
import { formatCompact } from "../lib/format";
import { canAfford, potFor } from "../lib/economy";
import { stakePicture } from "../lib/homeArt";
import { tileWidth } from "../lib/setupWindow";
import { onlineModes, type OnlineMode } from "../lib/standings";
import { useSetupFit } from "../lib/useSetupFit";
import { watchForReward } from "../lib/ads/rewarded";
import { useAdsReady } from "../lib/ads/useAdsReady";
import { resolveBoardTheme } from "../render/boardThemes";
import { useWallet } from "../store/walletStore";
import { useConfig } from "../store/configStore";
import { useOnlineStore } from "../store/onlineStore";
import { useSettings } from "../store/settingsStore";
import { font, palette } from "../theme";
import { useT } from "../i18n";

interface QuickSetupSheetProps {
  onClose: () => void;
  /** The player is short on coins and tapped a tier they can't afford. */
  onNeedCoins: () => void;
  /** The table to start on: the welcome intro opens this on the size picked there. */
  initialSize?: 2 | 4;
}

const TABLES = [[2, "home.oneVsOne"], [4, "intro.fourPlayers"]] as const;

export function QuickSetupSheet({ onClose, onNeedCoins, initialSize = 2 }: QuickSetupSheetProps) {
  const t = useT();
  const balance = useWallet((s) => s.balance);
  const tiers = useConfig((s) => s.config.economy.stakeTiers);
  const freeEntryOn = useConfig((s) => s.config.ads.rewarded.freeEntry);
  const adsAvailable = useAdsReady();
  const quickMatch = useOnlineStore((s) => s.quickMatch);
  const connecting = useOnlineStore((s) => s.status === "connecting");
  const error = useOnlineStore((s) => s.error);
  const theme = resolveBoardTheme(useSettings((s) => s.boardThemeId));

  const modes = onlineModes(useConfig((s) => s.config.modes.blitzOnline));
  const [mode, setMode] = useState<OnlineMode>("classic");
  const [size, setSize] = useState<2 | 4>(initialSize);
  const [stake, setStake] = useState<number>(tiers[0] ?? 100);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const lowest = tiers[0] ?? 100;
  const broke = !canAfford(balance, lowest);
  const canWatchIn = broke && freeEntryOn && adsAvailable;
  const stakeAffordable = canAfford(balance, stake);
  const fit = useSetupFit("quick", modes.length, broke);

  const watchForEntry = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await watchForReward("free-entry");
      if (res.status === "granted") setNote(t("coins.entryCovered"));
      else if (res.status === "pending") setNote(t("coins.rewardTryAgain"));
      else if (res.status === "dismissed") setNote(t("coins.watchFullAd"));
      else if (res.status === "unavailable") setNote(res.message ?? t("coins.noAdAvailable"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupSheet
      window="quick"
      fit={fit}
      title={t("home.quickMatch")}
      onClose={onClose}
      footer={
        <>
          {error ? <Note fit={fit} problem center>{error}</Note> : null}
          <PlayCta
            stake={stake}
            busy={connecting}
            height={fit.key}
            onPress={() => {
              if (!stakeAffordable) {
                onNeedCoins();
                return;
              }
              void quickMatch(size, stake, mode);
            }}
          />
        </>
      }
    >
      <ModePicker fit={fit} options={modes} value={mode} onChange={setMode} />

      <Choice fit={fit} label={t("stats.table")}>
        <TileRow fit={fit}>
          {TABLES.map(([seats, name]) => (
            <PictureTile
              key={seats}
              picture={(box) => <SeatBoard size={Math.min(box.width, box.height)} seats={seats} theme={theme} />}
              label={t(name)}
              width={tileWidth(fit.inner, TABLES.length, fit.gap)}
              height={fit.tile.table}
              scale={fit.scale}
              selected={size === seats}
              onPress={() => setSize(seats)}
            />
          ))}
        </TileRow>
      </Choice>

      <Choice fit={fit} label={t("home.entry")}>
        <TileRow fit={fit}>
          {tiers.map((tier, i) => {
            const affordable = canAfford(balance, tier);
            const pot = potFor(tier, size);
            return (
              <PictureTile
                key={tier}
                picture={(box) => <CoinPile name={stakePicture(i, tiers.length)} box={box} />}
                label={formatCompact(tier)}
                mono
                detail={affordable ? t("coins.pot", { pot: formatCompact(pot) }) : t("coins.needCoins")}
                width={tileWidth(fit.inner, tiers.length, fit.gap)}
                height={fit.tile.stake}
                scale={fit.scale}
                selected={stake === tier && affordable}
                dimmed={!affordable}
                accessibilityRole={affordable ? "radio" : "button"}
                accessibilityLabel={affordable ? t("home.entryA11y", { coins: tier, pot }) : t("home.entryShortA11y", { coins: tier })}
                onPress={() => {
                  if (affordable) setStake(tier);
                  else onNeedCoins();
                }}
              />
            );
          })}
        </TileRow>
      </Choice>

      {broke ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("coins.watchAdForEntry")}
          disabled={!canWatchIn || busy}
          onPress={() => void watchForEntry()}
          style={{ opacity: canWatchIn && !busy ? 1 : 0.55 }}
        >
          {({ pressed }) => (
            <Slab rad={16} edge={5} tone="tile" pressed={pressed} faceStyle={{ paddingHorizontal: 14, paddingVertical: fit.slim ? 6 : 10, gap: 1 }}>
              <Text style={{ fontFamily: font.semibold, fontSize: 15 * fit.scale, color: palette.porcelain }}>
                {canWatchIn ? t("coins.watchAdToPlayFree") : t("coins.needToEnter", { coins: lowest })}
              </Text>
              <Text style={{ fontFamily: font.medium, fontSize: 12.5 * fit.scale, color: palette.mutedSteel }}>
                {note ?? (busy ? t("common.loading") : t("coins.coversEntry"))}
              </Text>
            </Slab>
          )}
        </Pressable>
      ) : null}
    </SetupSheet>
  );
}
