/**
 * Play-with-friends flow, off the hub and into a centered POPUP: join by code,
 * or pick what the game is worth and open a room. The only TextInput on Home
 * lives here, so the shell's keyboardAvoiding mode handles the keyboard. No
 * close-on-success wiring: joining/creating pushes the lobby and ScreenStack
 * unmounts Home.
 *
 * A popup rather than a bottom band because this is a short decision, not a
 * list to browse — and because a card that is already vertically centred lifts
 * cleanly when the keyboard opens instead of being shoved off the top.
 *
 * JOINING COMES FIRST, and the order is the fix rather than a preference.
 * Creating a room and joining one are not symmetric acts: the host is browsing,
 * while the guest has been sent four letters by someone already sitting in a
 * lobby waiting for them. Leading with the stake tiles and "Create a room" put
 * a decision the guest does not have to make above the one thing they came in
 * to do, with the field itself below a divider at the bottom of the sheet —
 * small, ghost-buttoned, and reported as simply not findable.
 *
 * So the code boxes open the sheet, with a real button beside them that turns
 * white when it can be pressed, and hosting sits below under its own heading. A host loses nothing: they are
 * exploring the sheet anyway, and "Create a room" is still plainly there.
 *
 * The pot is the HOST's choice and nobody pays on the way in — the server
 * collects from every seat when the game actually starts. That is why tiers you
 * can't currently afford are still offered as disabled rather than hidden: you
 * may well top up before anyone presses start, and a tier that silently
 * vanishes reads like a bug.
 */

import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CodeField } from "./CodeField";
import { ModePicker } from "./ModePicker";
import { CoinPile, FitPiece, PictureTile } from "./PictureTile";
import { Choice, Note, PlainKey, TileRow } from "./SetupParts";
import { SetupSheet } from "./SetupSheet";
import { WhiteKey } from "./WhiteKey";
import { onlineModes, type OnlineMode } from "../lib/standings";
import { formatCompact } from "../lib/format";
import { stakePicture } from "../lib/homeArt";
import { canJoin } from "../lib/roomCode";
import { LINE, codeRow, tileWidth } from "../lib/setupWindow";
import { useSetupFit } from "../lib/useSetupFit";
import { useOnlineStore } from "../store/onlineStore";
import { useConfig } from "../store/configStore";
import { useWallet } from "../store/walletStore";
import { useNav } from "../store/navStore";
import { font, palette } from "../theme";
import { useT } from "../i18n";

export function RoomSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const create = useOnlineStore((s) => s.create);
  const join = useOnlineStore((s) => s.join);
  const status = useOnlineStore((s) => s.status);
  const error = useOnlineStore((s) => s.error);
  const push = useNav((s) => s.push);
  const connecting = status === "connecting";
  /** Which of the two keys is waiting for the server. */
  const [asked, setAsked] = useState<"join" | "create">("join");

  const tiers = useConfig((s) => s.config.economy.stakeTiers);
  const balance = useWallet((s) => s.balance);
  const [stake, setStake] = useState(0);
  const modes = onlineModes(useConfig((s) => s.config.modes.blitzOnline));
  const [mode, setMode] = useState<OnlineMode>("classic");

  const fit = useSetupFit("room", modes.length);
  const row = codeRow(fit.inner, fit.scale);
  const pots = [0, ...tiers];
  const rule = <View style={{ flex: 1, height: 1, backgroundColor: "rgba(255,255,255,0.12)" }} />;

  return (
    <SetupSheet window="room" fit={fit} title={t("home.playWithFriends")} onClose={onClose} keyboardAvoiding>
      <Choice fit={fit} label={t("home.gotCode")}>
        <View style={{ flexDirection: "row", gap: row.space }}>
          <CodeField value={code} onChange={setCode} box={row.box} gap={row.gap} height={fit.code} scale={fit.scale} />
          <View style={{ width: row.join }}>
            <WhiteKey
              height={fit.code}
              rad={16}
              edge={5}
              textSize={17 * fit.scale}
              label={connecting && asked === "join" ? t("common.joining") : t("lobby.join")}
              disabled={!canJoin(code) || connecting}
              working={connecting && asked === "join"}
              onPress={() => {
                setAsked("join");
                void join(code);
              }}
            />
          </View>
        </View>
      </Choice>
      {error ? <Note fit={fit} problem>{error}</Note> : <Note fit={fit}>Four letters, from whoever set the game up.</Note>}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {rule}
        <Text style={{ fontFamily: font.medium, fontSize: 12.5 * fit.scale, color: palette.mutedSteel }}>or start your own</Text>
        {rule}
      </View>

      <ModePicker fit={fit} options={modes} value={mode} onChange={setMode} />

      <Choice fit={fit} label={t("home.playFor")}>
        <TileRow fit={fit}>
          {pots.map((pot, i) => (
            <PictureTile
              key={pot}
              picture={(box) => (pot === 0 ? <FitPiece name="free" box={box} width={40 * fit.scale} /> : <CoinPile name={stakePicture(i - 1, tiers.length)} box={box} />)}
              label={pot === 0 ? "Free" : formatCompact(pot)}
              mono={pot > 0}
              width={tileWidth(fit.inner, pots.length, fit.gap)}
              height={fit.tile.roomStake}
              scale={fit.scale}
              selected={stake === pot}
              onPress={() => setStake(pot)}
            />
          ))}
        </TileRow>
      </Choice>
      {/* Always two lines tall, so choosing a pot doesn't move the tiles. */}
      <View style={{ minHeight: LINE.note * 2 * fit.scale }}>
        {stake > 0 && balance !== null && balance < stake ? (
          <Note fit={fit} problem>{`You have ${formatCompact(balance)}. Top up before starting, or pick a smaller pot.`}</Note>
        ) : (
          <Note fit={fit} coin>
            {stake === 0 ? "A friendly game. No coins change hands." : `Everyone pays ${formatCompact(stake)} when the game starts. Winner takes the pot.`}
          </Note>
        )}
      </View>

      <PlainKey
        fit={fit}
        label={connecting && asked === "create" ? t("common.creating") : t("lobby.createRoom")}
        onPress={() => {
          if (connecting) return;
          setAsked("create");
          void create(stake, mode);
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("home.manageFriends")}
        hitSlop={8}
        onPress={() => {
          onClose();
          push("friends");
        }}
        style={({ pressed }) => ({ alignSelf: "center", opacity: pressed ? 0.7 : 1, paddingVertical: 6 * fit.scale, paddingHorizontal: 12 })}
      >
        <Text style={{ fontFamily: font.semibold, fontSize: 14 * fit.scale, color: "#C3CBD8" }}>{t("home.manageFriends")}</Text>
      </Pressable>
    </SetupSheet>
  );
}
