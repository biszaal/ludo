/**
 * Another player's window: who they are, whether they are around, and what can be done:
 * play with them, invite them, answer their request, remove or block them.
 *
 * It shows games played and games won, never a loss count. In a party game a visible
 * "2 wins, 31 losses" makes people stop playing. Only online games count, because only
 * they reach the server (0016), so the label says so.
 */

import { useState } from "react";
import { View } from "react-native";
import { DANGER, DarkKey } from "./DarkKey";
import { Medal } from "./ItemPicture";
import { LoadFailed } from "./LoadFailed";
import { DARK_KEY, WHITE_KEY, WindowProblem, WindowWords } from "./PictureWindow";
import { RaisedWindow } from "./RaisedWindow";
import { LOADING_BAR } from "./Slab";
import { SkeletonBlock, SkeletonGroup } from "./Skeleton";
import { Stat } from "./Stat";
import { TextKey } from "./TextKey";
import { WhiteKey } from "./WhiteKey";
import { askBlock, askCancel, askIgnore, askRemove } from "../lib/friendQuestions";
import { isOnline, publicRecord, relationshipTo } from "../lib/friendship";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { useLoadPhase } from "../lib/useLoadPhase";
import { useMyRoom } from "../lib/useMyRoom";
import { usePeople } from "../lib/usePeople";
import { useFriends } from "../store/friendsStore";
import { useOnlineStore } from "../store/onlineStore";
import { plural, useT } from "../i18n";

/** The face is what the window is about, so it is larger than other windows' pictures. */
const TALL = 148;

export function PlayerWindow({ userId, onClose }: { userId: string; onClose: () => void }) {
  const t = useT();
  const { height, scale } = useLayout();
  const { slim, art, inside, gap, padTop, padBottom } = windowArt({ height, scale }, TALL);
  const known = useFriends((s) => userId in s.profiles);
  const stats = useFriends((s) => s.stats[userId]);
  const seen = useFriends((s) => s.presence[userId]);
  const friendships = useFriends((s) => s.friendships);
  const me = useFriends((s) => s.userId);
  const opening = useFriends((s) => s.opening);
  const { viewPlayer, sendRequest, accept, remove, block, inviteToRoom, playWith } = useFriends.getState();
  const room = useMyRoom();
  const { name, flag, avatar } = usePeople()(userId);

  /** The action on its way, so only its own key shows it. */
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [invited, setInvited] = useState(false);
  const busy = pending !== null || opening;

  // From the rows themselves, so accepting a request changes the keys at once.
  const rel = relationshipTo(friendships, me, userId);
  const online = rel.kind !== "none" && isOnline(seen, Date.now());
  const record = publicRecord(stats);
  const view = useLoadPhase(known, false);

  const run = async (key: string, action: () => Promise<void>, ask?: (name: string) => Promise<boolean>) => {
    if (ask && !(await ask(name))) return;
    setPending(key);
    setProblem(null);
    try {
      await action();
      // Each of the actions that ask first ends what this window is about.
      if (ask) onClose();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : t("common.somethingWentWrong"));
    } finally {
      setPending(null);
    }
  };

  const play = async () => {
    setProblem(null);
    await playWith([userId]);
    const { status, error } = useOnlineStore.getState();
    if (status === "error") setProblem(error);
  };

  const white = { height: WHITE_KEY * scale, textSize: 18 * scale };
  const dark = { height: DARK_KEY * scale, scale };

  if (view !== "content") {
    return (
      <RaisedWindow
        title=""
        onClose={onClose}
        scale={scale}
        gap={gap}
        padTop={padTop}
        padBottom={padBottom}
        art={{ node: <View style={{ width: art, height: art, borderRadius: art / 2, backgroundColor: LOADING_BAR }} />, height: art, inside }}
      >
        <View style={{ minHeight: 150 * scale, justifyContent: "center" }}>
          {view === "stalled" ? (
            <LoadFailed message={t("friends.playerLoadFailed")} onRetry={() => void viewPlayer(userId)} />
          ) : view === "skeleton" ? (
            <SkeletonGroup label={t("friends.loadingPlayer")} style={{ alignItems: "center", gap: 12 }}>
              <SkeletonBlock width={150 * scale} height={20 * scale} index={0} />
              <SkeletonBlock width={90 * scale} height={13 * scale} index={1} />
              <SkeletonBlock width="100%" height={WHITE_KEY * scale} rad={20} index={2} />
            </SkeletonGroup>
          ) : null}
        </View>
      </RaisedWindow>
    );
  }

  const here = room.waiting && room.people.some((p) => p.user_id === userId);
  return (
    <RaisedWindow
      title={flag ? `${name} ${flag}` : name}
      subtitle={rel.kind === "incoming" ? t("friends.wantsFriends") : rel.kind === "none" ? undefined : t(online ? "friends.onlineNow" : "friends.offline")}
      onClose={onClose}
      scale={scale}
      gap={gap}
      padTop={padTop}
      padBottom={padBottom}
      art={{ node: <Medal id={avatar} size={art} online={online} />, height: art, inside }}
    >
      {record ? (
        <View style={{ flexDirection: "row", gap }}>
          <Stat picture="clock" value={`${record.games}`} label={t("friends.gamesOnline")} large scale={scale} slim={slim} />
          <Stat picture="cup" value={`${record.wins}`} label={plural("friends.winsLabel_one", "friends.winsLabel_other", record.wins)} large scale={scale} slim={slim} />
        </View>
      ) : null}
      {rel.kind === "outgoing" ? <WindowWords scale={scale}>{t("friends.nameNotAnswered", { name })}</WindowWords> : null}
      {rel.kind === "friends" && here ? <WindowWords scale={scale}>{t("friends.alreadyInRoom", { name })}</WindowWords> : null}
      <WindowProblem scale={scale}>{problem}</WindowProblem>

      {rel.kind === "none" ? <WhiteKey {...white} label={t("friends.addFriendShort")} disabled={busy} onPress={() => void run("add", () => sendRequest(userId))} /> : null}
      {rel.kind === "incoming" ? (
        <>
          <WhiteKey {...white} label={t("common.accept")} disabled={busy} onPress={() => void run("accept", () => accept(rel.id))} />
          <DarkKey {...dark} label={t("common.ignore")} disabled={busy} working={pending === "ignore"} onPress={() => void run("ignore", () => remove(rel.id), askIgnore)} />
        </>
      ) : null}
      {rel.kind === "outgoing" ? (
        <DarkKey {...dark} label={t("friends.cancelRequest")} disabled={busy} working={pending === "cancel"} onPress={() => void run("cancel", () => remove(rel.id), askCancel)} />
      ) : null}
      {rel.kind === "friends" && room.canInvite && !here ? (
        <WhiteKey
          {...white}
          label={invited ? t("friends.invitationSent", { name }) : t("friends.inviteToYourRoom")}
          disabled={busy || invited}
          working={pending === "invite"}
          onPress={() =>
            void run("invite", async () => {
              await inviteToRoom(userId, room.code!, room.stake);
              setInvited(true);
            })
          }
        />
      ) : null}
      {rel.kind === "friends" && (room.canHost || opening) ? (
        <WhiteKey {...white} label={t("friends.playA11y", { name })} disabled={busy} working={opening} onPress={() => void play()} />
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 16 }}>
        {rel.kind === "friends" ? (
          <TextKey label={t("friends.removeFriend")} scale={scale} disabled={busy} onPress={() => void run("remove", () => remove(rel.id), askRemove)} />
        ) : null}
        <TextKey label={t("friends.block")} color={DANGER} scale={scale} disabled={busy} onPress={() => void run("block", () => block(userId), askBlock)} />
      </View>
    </RaisedWindow>
  );
}
