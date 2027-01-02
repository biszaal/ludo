/**
 * Invite Ludo Classic friends to the room the player is in. Those who are online come
 * first: they can turn up before everybody gets tired of waiting. A friend who is offline
 * gets the invitation as a notification.
 *
 * A new player has no friends here yet, and must not end at an empty list. So then the
 * white key is WhatsApp, where their friends already are.
 */

import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { AddFriendWindow } from "./AddFriendWindow";
import { DarkKey } from "./DarkKey";
import { HomePiece } from "./HomePiece";
import { PersonRow } from "./PersonRow";
import { DARK_KEY, PictureWindow, WHITE_KEY, WindowWords } from "./PictureWindow";
import { SkeletonBlock, SkeletonGroup } from "./Skeleton";
import { SmallKey } from "./SmallKey";
import { WhiteKey } from "./WhiteKey";
import { formatExact } from "../lib/format";
import { acceptedFriendIds, isOnline, sortFriendsByPresence } from "../lib/friendship";
import { inviteRoomOnWhatsApp } from "../lib/invite";
import { windowArt } from "../lib/panel";
import { registerForPush } from "../lib/push";
import { useLayout } from "../lib/useLayout";
import { useLoadPhase } from "../lib/useLoadPhase";
import { usePeople } from "../lib/usePeople";
import { useFriends } from "../store/friendsStore";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** How long a friend stays "Invited". After that they can be asked again. */
const INVITED_MS = 60_000;
const FACE = 42;

interface InviteFriendsWindowProps {
  roomCode: string;
  stake: number;
  /** In the room already. */
  here: string[];
  /** When each friend was invited (ms). The room keeps it, so it is still known when this window opens again. */
  invited: Readonly<Record<string, number>>;
  onInvited: (id: string) => void;
  onClose: () => void;
}

export function InviteFriendsWindow({ roomCode, stake, here, invited, onInvited, onClose }: InviteFriendsWindowProps) {
  const t = useT();
  const { height, scale } = useLayout();
  const { gap } = windowArt({ height, scale });
  const me = useFriends((s) => s.userId);
  const friendships = useFriends((s) => s.friendships);
  const presence = useFriends((s) => s.presence);
  const loaded = useFriends((s) => s.loaded);
  const failed = useFriends((s) => s.failed);
  const person = usePeople();
  const [asking, setAsking] = useState<Record<string, "sending" | "failed" | undefined>>({});
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void useFriends.getState().init();
    void useFriends.getState().refresh();
    // The same question the Friends page asks. Inviting somebody who may not have the game
    // open is the other moment at which it explains itself.
    void registerForPush();
    // The green dots go out, and "Invited" ends, while the window is open.
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(tick);
  }, []);

  const friends = useMemo(() => sortFriendsByPresence(acceptedFriendIds(friendships, me), presence, now), [friendships, me, presence, now]);
  const view = useLoadPhase(loaded, failed);
  const nobody = friends.length === 0 && (view === "content" || view === "stalled");

  const ask = async (id: string) => {
    setAsking((was) => ({ ...was, [id]: "sending" }));
    try {
      await useFriends.getState().inviteToRoom(id, roomCode, stake);
      onInvited(id);
      setNow(Date.now());
      setAsking((was) => ({ ...was, [id]: undefined }));
    } catch {
      // Too many, blocked, or no connection: the key says so, and not "Invited".
      setAsking((was) => ({ ...was, [id]: "failed" }));
    }
  };

  return (
    <>
      <PictureWindow
        picture="friends"
        title={t("lobby.inviteFriends")}
        onClose={onClose}
        footer={
          <View style={{ gap }}>
            {nobody ? (
              <WhiteKey label={t("invite.whatsapp")} height={WHITE_KEY * scale} onPress={() => void inviteRoomOnWhatsApp(roomCode, stake)}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <HomePiece name="chat" width={36 * scale} />
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: font.display, fontSize: 18 * scale, color: palette.feltCharcoal }}>
                    {t("invite.whatsapp")}
                  </Text>
                </View>
              </WhiteKey>
            ) : null}
            <DarkKey label={t("friends.addNew")} height={DARK_KEY * scale} scale={scale} onPress={() => setAdding(true)} />
          </View>
        }
      >
        <WindowWords scale={scale}>
          {nobody ? t("friends.noneToInvite") : stake > 0 ? t("friends.notifyStake", { coins: formatExact(stake) }) : t("friends.notifyOnRoom")}
        </WindowWords>
        {nobody ? null : friends.length === 0 ? (
          <SkeletonGroup label={t("friends.loadingFriends")} style={{ gap }}>
            {[0, 1, 2].map((i) => (
              <SkeletonBlock key={i} width="100%" height={(FACE + 19) * scale} rad={18} index={i} style={{ backgroundColor: "rgba(255,255,255,0.08)" }} />
            ))}
          </SkeletonGroup>
        ) : (
          friends.map((id) => {
            const p = person(id);
            const online = isOnline(presence[id], now);
            const seated = here.includes(id);
            const state = asking[id];
            return (
              <PersonRow
                key={id}
                person={p}
                medal={FACE}
                tone="tile"
                online={online || seated}
                faded={!online && !seated}
                scale={scale}
                detail={seated ? t("match.alreadyHere") : t(online ? "friends.onlineNow" : "friends.offline")}
              >
                {seated ? null : now - (invited[id] ?? 0) < INVITED_MS ? (
                  <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14 * scale, color: "#8BE3AE", paddingHorizontal: 6 }}>
                    {t("friends.sent")}
                  </Text>
                ) : (
                  <SmallKey
                    label={t(state === "failed" ? "common.retry" : "common.invite")}
                    spoken={state === "failed" ? `${t("friends.retryInvite")}, ${p.name}` : t("friends.inviteName", { name: p.name })}
                    tone={online ? "white" : "dark"}
                    scale={scale}
                    working={state === "sending"}
                    onPress={() => void ask(id)}
                  />
                )}
              </PersonRow>
            );
          })
        )}
      </PictureWindow>
      {adding ? <AddFriendWindow onClose={() => setAdding(false)} /> : null}
    </>
  );
}
