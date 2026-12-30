/**
 * Account: the player's card, four doors, and the last games. Everything that can be
 * changed opens a window over the page: the look, saving the account, the games, the name.
 * Deleting the account is at the bottom of Settings.
 */

import { useCallback, useEffect, useState, type ComponentProps } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AccountSheet } from "../components/AccountSheet";
import { CoinsPill } from "../components/CoinsPill";
import { ContentColumn } from "../components/ContentColumn";
import { DoorKey } from "../components/DoorKey";
import { GameList } from "../components/GameRow";
import { GamesWindow } from "../components/GamesWindow";
import { GemsPill } from "../components/GemsPill";
import { HomePiece } from "../components/HomePiece";
import { LookWindow } from "../components/LookWindow";
import { NameWindow } from "../components/NameWindow";
import { PageHead, PAGE_SIDE } from "../components/PageHead";
import { PlayerCard } from "../components/PlayerCard";
import { SignedInWindow } from "../components/SignedInWindow";
import { WELL } from "../components/Slab";
import { TableBackground } from "../components/TableBackground";
import { useDockClearance } from "../components/TabDock";
import { TextKey } from "../components/TextKey";
import { accountDoor, gameTotals, nameState } from "../lib/accountCard";
import { getIdentity, type AuthIdentity } from "../lib/auth";
import type { CosmeticCategory } from "../lib/cosmetics";
import { useEquipped } from "../lib/useCosmetics";
import { useLayout } from "../lib/useLayout";
import { useLoadPhase } from "../lib/useLoadPhase";
import { getMyProfile, type MyProfile } from "../net/api";
import { useNav } from "../store/navStore";
import { useProfile } from "../store/profileStore";
import { useStats } from "../store/statsStore";
import { font, palette, space } from "../theme";
import { plural, useT } from "../i18n";

/** Shorter screens than this get a smaller card and lower doors. */
const SHORT = 700;
/** The rest is behind "See all". */
const LAST_GAMES = 4;

type Open = "save" | "saved" | "games" | "name" | CosmeticCategory;

export function AccountScreen() {
  const t = useT();
  const { height, scale } = useLayout();
  const slim = height < SHORT;
  const push = useNav((s) => s.push);
  const displayName = useProfile((s) => s.displayName);
  const equipped = useEquipped();
  const totals = useStats((s) => s.totals);
  const recent = useStats((s) => s.recent);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  const [identity, setIdentity] = useState<AuthIdentity | null>(null);
  const [failed, setFailed] = useState(false);
  /** Every try gets the full wait before the door says it couldn't check. */
  const [tries, setTries] = useState(0);
  /** The name the server has. Null while it loads, and when it can't be asked. */
  const [mine, setMine] = useState<MyProfile | null>(null);
  const refresh = useCallback(async () => {
    setFailed(false);
    await Promise.all([getIdentity().then(setIdentity, () => setFailed(true)), getMyProfile().then(setMine)]);
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const { current, guest, locked } = nameState({ draft: "", edited: false, mine, displayName });
  const { games, wins } = gameTotals(totals);
  const gamesWord = plural("stats.games_one", "stats.games_other", games);
  const winsWord = plural("stats.wins_one", "stats.wins_other", wins);

  const size = { scale, height: Math.round((slim ? 104 : 112) * scale), art: Math.round((slim ? 46 : 52) * scale) };
  const dockPad = useDockClearance();

  // No bottom edge: the dock floats over this screen and pays that inset itself. The
  // scrolling part buys its own room back with dockClearance.
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      <ContentColumn style={{ flex: 1, paddingTop: space.sm }}>
        <PageHead title={t("account.title")}>
          <GemsPill placeholder />
          <CoinsPill placeholder />
        </PageHead>
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingTop: 2, paddingHorizontal: PAGE_SIDE, paddingBottom: space.xl + dockPad }}>
          <PlayerCard
            name={current}
            guest={guest}
            line={games === 0 ? t("stats.noGames") : t("stats.gamesAndWins", { games: gamesWord, wins: winsWord })}
            equipped={equipped}
            slim={slim}
            scale={scale}
            onLook={setOpen}
          />

          <View style={{ flexDirection: "row", gap: 10, marginTop: slim ? 2 : 6 }}>
            <SafeDoor
              key={tries}
              {...size}
              identity={identity}
              failed={failed}
              onRetry={() => {
                setTries(tries + 1);
                void refresh();
              }}
              onSave={() => setOpen("save")}
              onSaved={() => setOpen("saved")}
            />
            <DoorKey {...size} picture="cup" label={t("stats.yourGames")} detail={games === 0 ? t("stats.noneYet") : winsWord} onPress={() => setOpen("games")} />
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <DoorKey
              {...size}
              picture="you"
              label={t("account.yourName")}
              // Whether the one change is left is the server's to say.
              detail={t(!mine ? "account.findYou" : guest ? "account.pickFree" : locked ? "account.nameUsed" : "account.changeOnce")}
              onPress={() => setOpen("name")}
            />
            <DoorKey {...size} picture="gear" label={t("settings.title")} detail={t("account.settingsDetail")} onPress={() => push("settings")} />
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, marginBottom: -6, minHeight: 32 * scale, paddingHorizontal: 4 }}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 15 * scale, color: "#DCE2EC" }}>
              {t("stats.lastPlayed")}
            </Text>
            {recent.length > 0 ? <TextKey label={t("stats.seeAll")} scale={scale} onPress={() => setOpen("games")} /> : null}
          </View>
          {recent.length > 0 ? (
            <GameList games={recent.slice(0, LAST_GAMES)} scale={scale} />
          ) : (
            <View style={{ ...WELL, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
              <HomePiece name="clock" width={46 * scale} />
              <Text maxFontSizeMultiplier={1.5} style={{ flex: 1, fontFamily: font.medium, fontSize: 14.5 * scale, color: "#D6DCE6" }}>
                {t("stats.firstHere")}
              </Text>
            </View>
          )}
        </ScrollView>
      </ContentColumn>

      {open === "avatar" || open === "board" || open === "dice" ? <LookWindow category={open} onClose={close} /> : null}
      {open === "games" ? <GamesWindow onClose={close} /> : null}
      {open === "name" ? <NameWindow mine={mine} onSaved={setMine} onClose={close} /> : null}
      {open === "save" ? (
        <AccountSheet
          initialMode="save"
          onClose={() => {
            close();
            void refresh();
          }}
        />
      ) : null}
      {open === "saved" ? (
        <SignedInWindow
          email={identity?.email ?? null}
          onSignedOut={() => {
            close();
            // The next guest's name is on the phone already. The old one's must not stay up.
            setMine(null);
            void refresh();
          }}
          onClose={close}
        />
      ) : null}
    </SafeAreaView>
  );
}

interface SafeDoorProps extends Pick<ComponentProps<typeof DoorKey>, "scale" | "height" | "art"> {
  identity: AuthIdentity | null;
  failed: boolean;
  onRetry: () => void;
  onSave: () => void;
  onSaved: () => void;
}

/** Whether the account is saved. Apart from the page, because it draws itself again and
 *  again while it waits for the answer. */
function SafeDoor({ identity, failed, onRetry, onSave, onSaved, ...size }: SafeDoorProps) {
  const t = useT();
  const phase = useLoadPhase(identity !== null, failed);
  switch (accountDoor(identity, phase)) {
    case "wait":
      return <DoorKey {...size} picture="safe" label={t("account.loadingAccount")} detail="" waiting={phase === "hidden" ? "blank" : "bars"} onPress={onRetry} />;
    case "failed":
      return <DoorKey {...size} picture="safe" label={t("account.notChecked")} detail={t("common.retry")} onPress={onRetry} />;
    case "guest":
      return <DoorKey {...size} picture="safe" label={t("guest.saveYourAccount")} detail={t("account.onThisPhone")} gold onPress={onSave} />;
    case "saved":
      return <DoorKey {...size} picture="safe" label={t("account.safe")} detail={identity?.email ?? t("account.signedIn")} onPress={onSaved} />;
  }
}
