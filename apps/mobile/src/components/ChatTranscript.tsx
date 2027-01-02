/**
 * The chat's message list. It opens at the newest message and follows new ones;
 * a player who has scrolled up to read is left where they are, with a button to
 * come back.
 *
 * The list is inverted: the newest message is its first row, drawn at the
 * bottom. That is what keeps the newest in view when the keyboard opens and the
 * list gets shorter, with nothing here having to scroll to an end that is still
 * moving.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Platform, Pressable, Text, View } from "react-native";
import Animated, { Easing, FadeInDown, FadeOut } from "react-native-reanimated";
import { arrive } from "../lib/arrive";
import { NEWEST_SLOP, transcript } from "../lib/chatLayout";
import { displayPhrase } from "../lib/chatPhrases";
import { useT } from "../i18n";
import type { ChatEvent } from "../store/onlineStore";
import { Medal } from "./ItemPicture";
import { font, palette, radius, shade, space, teamColor } from "../theme";

/** Only spam runs past this: a full 80-character message takes three. */
const MAX_LINES = 4;
/** The sender's face, and the room every message of theirs leaves for it. */
const FACE = 30;
const BESIDE_FACE = FACE + 8;

export interface ChatSender {
  name: string;
  /** Seat colour, for the dot beside the name. */
  color: string;
  /** Null until it has arrived: no face is shown. */
  avatar: string | null;
}

interface ChatTranscriptProps {
  events: ChatEvent[];
  myUserId: string | null;
  senderOf: (userId: string) => ChatSender;
  onRetry: (id: string) => void;
  /** Block the sender and file a report about this message. */
  onReport: (userId: string, message: string) => void;
}

export function ChatTranscript({ events, myUserId, senderOf, onRetry, onReport }: ChatTranscriptProps) {
  const t = useT();
  const list = useRef<FlatList>(null);
  const atNewest = useRef(true);
  const [missed, setMissed] = useState(false);
  // What was here when chat opened is not news, so it doesn't slide in.
  const openedAt = useRef(Date.now()).current;

  const rows = useMemo(() => transcript(events).reverse(), [events]);
  const newest = rows[0]?.event;

  const toNewest = useCallback(() => {
    setMissed(false);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  useEffect(() => {
    if (!newest || newest.at < openedAt) return;
    if (newest.fromUserId === myUserId) toNewest();
    else if (!atNewest.current) setMissed(true);
  }, [newest?.id]);

  /**
   * Long-press someone else's message to block and report them.
   *
   * One action, not two. Someone who has just been abused wants it to stop;
   * offering "Block" and "Report" separately makes them do the reporting work
   * to get the silence, and most people take the silence and skip the report,
   * which is how a moderation queue ends up empty while players leave.
   *
   * The confirm spells out that it takes effect now, because it does: the store
   * mutes locally before the request goes out.
   */
  const confirmReport = (userId: string, message: string) => {
    Alert.alert(t("chat.blockTitle", { name: senderOf(userId).name }), t("chat.blockBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("friends.blockAndReport"), style: "destructive", onPress: () => onReport(userId, message) },
    ]);
  };
  // The rows are memoized, so what they call has to keep its identity.
  const latest = useRef({ confirmReport, onRetry });
  latest.current = { confirmReport, onRetry };
  const hold = useCallback((userId: string, message: string) => latest.current.confirmReport(userId, message), []);
  const retry = useCallback((id: string) => latest.current.onRetry(id), []);

  if (rows.length === 0) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space.xl }}>
        <Text style={{ fontFamily: font.regular, fontSize: 14, color: palette.mutedSteel, textAlign: "center" }}>{t("chat.empty")}</Text>
      </View>
    );
  }

  const someoneElse = rows.some((r) => r.event.fromUserId !== myUserId);
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={list}
        inverted
        data={rows}
        keyExtractor={(r) => r.event.id}
        renderItem={({ item: { event, first } }) => {
          const own = event.fromUserId === myUserId;
          const sender = own ? null : senderOf(event.fromUserId);
          return (
            <Row
              id={event.id}
              userId={event.fromUserId}
              text={event.value}
              own={own}
              first={first}
              failed={event.failed ?? false}
              arriving={event.at >= openedAt}
              name={sender?.name ?? ""}
              color={sender?.color ?? ""}
              avatar={sender?.avatar ?? null}
              onHold={hold}
              onRetry={retry}
            />
          );
        }}
        // Drawn above the oldest message. A long-press is invisible unless it
        // is named, and here it costs the composer no room.
        ListFooterComponent={
          someoneElse ? (
            <Text style={{ paddingBottom: 6, fontFamily: font.regular, fontSize: 12, color: palette.mutedSteel, textAlign: "center" }}>
              {t("chat.holdToReport")}
            </Text>
          ) : undefined
        }
        // Reading further up: new rows must not push the text being read. At
        // the newest message: follow them.
        maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: NEWEST_SLOP }}
        onScroll={(e) => {
          atNewest.current = e.nativeEvent.contentOffset.y < NEWEST_SLOP;
          if (atNewest.current) setMissed(false);
        }}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: 6 }}
      />
      {missed ? (
        <Animated.View
          entering={arrive(FadeInDown.duration(200))}
          exiting={FadeOut.duration(140)}
          pointerEvents="box-none"
          style={{ position: "absolute", left: 0, right: 0, bottom: space.sm, alignItems: "center" }}
        >
          <Pressable
            accessibilityRole="button"
            onPress={toNewest}
            hitSlop={8}
            style={({ pressed }) => ({
              height: 32,
              paddingHorizontal: 14,
              borderRadius: radius.pill,
              backgroundColor: palette.porcelain,
              justifyContent: "center",
              transform: [{ scale: pressed ? 0.96 : 1 }],
            })}
          >
            <Text style={{ fontFamily: font.semibold, fontSize: 13, color: palette.feltCharcoal }}>{t("chat.newMessages")}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

interface RowProps {
  id: string;
  userId: string;
  text: string;
  own: boolean;
  /** First of a run: carries the sender's face and name. */
  first: boolean;
  failed: boolean;
  /** Arrived while the list was open, so it slides in. */
  arriving: boolean;
  name: string;
  color: string;
  avatar: string | null;
  onHold: (userId: string, message: string) => void;
  onRetry: (id: string) => void;
}

const Row = memo(function Row({ id, userId, text, own, first, failed, arriving, name, color, avatar, onHold, onRetry }: RowProps) {
  const t = useT();
  return (
    <Animated.View
      entering={arrive(arriving ? FadeInDown.duration(220).easing(Easing.out(Easing.cubic)) : undefined)}
      style={{
        maxWidth: "86%",
        marginTop: first ? space.sm : 3,
        alignSelf: own ? "flex-end" : "flex-start",
        paddingLeft: own ? 0 : BESIDE_FACE,
      }}
    >
      {first && !own ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", left: 0, top: 2 }}>
          <Medal id={avatar} size={FACE} />
        </View>
      ) : null}
      <Pressable
        // Own messages have nothing to report, and a sent one nothing to retry.
        disabled={own && !failed}
        onPress={failed ? () => onRetry(id) : undefined}
        onLongPress={own ? undefined : () => onHold(userId, text)}
        delayLongPress={350}
        accessibilityRole={own && !failed ? undefined : "button"}
        accessibilityHint={own ? undefined : t("chat.holdToReportA11y", { name })}
        style={({ pressed }) => ({ alignItems: own ? "flex-end" : "flex-start", opacity: pressed ? 0.6 : 1 })}
      >
        <View
          style={{
            borderRadius: 16,
            // The corner nearest whoever wrote it.
            ...(own ? { borderBottomRightRadius: 5 } : { borderBottomLeftRadius: 5 }),
            paddingHorizontal: space.md,
            paddingTop: 6,
            paddingBottom: 7,
            ...(own ? { backgroundImage: "linear-gradient(#5B7BF0, #3551BE)" } : { backgroundColor: "#3A4456" }),
            opacity: failed ? 0.55 : 1,
          }}
        >
          {first && !own ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 1 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
              <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.semibold, fontSize: 12, color: "#B4BCC8" }}>
                {name}
              </Text>
            </View>
          ) : null}
          <Text numberOfLines={MAX_LINES} style={{ fontFamily: font.medium, fontSize: 15, color: own ? "#FFFFFF" : palette.porcelain }}>
            {displayPhrase(text)}
          </Text>
        </View>
        {failed ? (
          <Text style={{ marginTop: 2, fontFamily: font.medium, fontSize: 12, color: shade(teamColor.red, 0.35) }}>{t("chat.notSent")}</Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
});
