/** Looks a player up for the Friends page and its windows, by user id. */

import { flagEmoji } from "./flags";
import { useFriends } from "../store/friendsStore";
import { useOnlineStore } from "../store/onlineStore";
import { useT } from "../i18n";

export interface Person {
  id: string;
  name: string;
  flag: string | null;
  avatar: string;
}

export function usePeople(): (id: string) => Person {
  const t = useT();
  const friends = useFriends((s) => s.profiles);
  // Someone in the player's room need not be a friend.
  const room = useOnlineStore((s) => s.profiles);
  return (id) => {
    const p = friends[id] ?? room[id];
    return { id, name: p?.display_name ?? t("friends.ludoPlayer"), flag: flagEmoji(p?.country), avatar: p?.avatar_id ?? "orbit-moss" };
  };
}
