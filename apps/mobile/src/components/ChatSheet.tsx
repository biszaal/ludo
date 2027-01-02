/**
 * In-room chat, over a game that keeps running and over a room that is waiting for it.
 *
 * The sheet is limited to part of the screen and dims nothing, so the board
 * stays in sight above it (GameView slides the board up to meet it, and the waiting
 * room makes its table smaller). From the top: the header, which in a game is also
 * the turn clock; the messages; the text box; and the quick texts in one row that
 * scrolls sideways, nearest the thumb.
 *
 * Everything is ephemeral broadcast. Nothing is stored, so the list only holds
 * what arrived while you were in the room.
 */

import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useKeyboardHandler } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  makeMutable,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { CHAT_RADIUS, ChatHeader, type ChatTurn } from "./ChatHeader";
import { ChatTranscript, type ChatSender } from "./ChatTranscript";
import { WELL } from "./Slab";
import { SmallKey } from "./SmallKey";
import { arrive } from "../lib/arrive";
import { CHAT_MAX_LEN } from "../lib/chat";
import { CHAT_COMPOSER, CHAT_QUICK_ROW, chatSheetHeight } from "../lib/chatLayout";
import { QUICK_MESSAGES, displayPhrase } from "../lib/chatPhrases";
import { useLayout } from "../lib/useLayout";
import { useFullMotion } from "../lib/useMotion";
import { useT } from "../i18n";
import { useOnlineStore, type ChatEvent } from "../store/onlineStore";
import { depth, font, palette, space } from "../theme";

/**
 * How far the sheet carries on below what is seen of it, behind the keyboard.
 * iOS rounds the keyboard's corners and Android's can sit a pixel low; without
 * this the board shows through. Taller than any keyboard, so the sheet is still
 * solid all the way down while the two are moving.
 */
const BEHIND_KEYBOARD = 480;

/** The height the keyboard last opened to, so the sheet can be laid out for it
 *  before it appears. 0 until it has, or when it stays away. */
const lastKeyboard = makeMutable(0);
/** By now a keyboard that is coming has started to. */
const KEYBOARD_WAIT_MS = 500;

interface ChatSheetProps {
  events: ChatEvent[];
  myUserId: string | null;
  senderOf: (userId: string) => ChatSender;
  /** Left out before the game: then the header only says that this is the chat. */
  turn?: ChatTurn;
  /** The texts that go out with one tap. */
  quick?: readonly string[];
  /** Of the room above the keyboard (lib/chatLayout.ts). */
  share?: number;
  /** Follows the sheet's upper edge, in points from the top of the window. */
  top?: SharedValue<number>;
  /** False if the message was not taken, so the text box keeps it. */
  onSend: (text: string) => boolean;
  /** A quick text: closes chat and sends. */
  onQuick: (text: string) => void;
  onRetry: (id: string) => void;
  onReport: (userId: string, message: string) => void;
  /** Close chat, then roll. */
  onRoll?: () => void;
  onClose: () => void;
}

/** A change this large is the keyboard opening, and not a finger dragging it. */
const LEAP = 40;

export function ChatSheet({
  events,
  myUserId,
  senderOf,
  turn,
  quick = QUICK_MESSAGES,
  share,
  top,
  onSend,
  onQuick,
  onRetry,
  onReport,
  onRoll,
  onClose,
}: ChatSheetProps) {
  const t = useT();
  const full = useFullMotion();
  const { height, insets, maxWidth } = useLayout();

  // The library is what reports the keyboard under Android's edge-to-edge,
  // where the window no longer resizes (see Sheet.tsx).
  //
  // Two values, because moving the sheet is cheap and resizing it is not: a new
  // height lays the whole list out again. `keyboard` is where the keyboard is,
  // and only moves the sheet. `room` is the keyboard height the sheet is laid
  // out for. When the keyboard opens that jumps straight to where it will end
  // up, so opening is one layout and then pure movement; laid out frame by
  // frame, the sheet fell behind and the keyboard covered the text box. When
  // the keyboard is dragged or put away the two move together, so the sheet's
  // top edge never jumps.
  const keyboard = useSharedValue(0);
  const [expected] = useState(() => lastKeyboard.value);
  const room = useSharedValue(expected);
  const opening = useSharedValue(false);
  useKeyboardHandler(
    {
      onStart: (e) => {
        "worklet";
        opening.value = e.height > 0 && keyboard.value === 0;
        if (opening.value) {
          room.value = e.height;
          lastKeyboard.value = e.height;
        }
      },
      onMove: (e) => {
        "worklet";
        keyboard.value = e.height;
        if (!opening.value) room.value = e.height;
      },
      onInteractive: (e) => {
        "worklet";
        opening.value = false;
        keyboard.value = e.height;
        room.value = e.height;
      },
      onEnd: (e) => {
        "worklet";
        opening.value = false;
        keyboard.value = e.height;
        room.value = e.height;
      },
    },
    [],
  );

  // No keyboard after all (a hardware one is attached): take the full height.
  useEffect(() => {
    const id = setTimeout(() => {
      if (opening.value || keyboard.value > 0) return;
      lastKeyboard.value = 0;
      room.value = withTiming(0, { duration: 200 });
    }, KEYBOARD_WAIT_MS);
    return () => clearTimeout(id);
  }, [keyboard, opening, room]);

  const sizeStyle = useAnimatedStyle(
    () => ({
      height:
        BEHIND_KEYBOARD +
        chatSheetHeight({
          windowHeight: height,
          insetTop: insets.top,
          insetBottom: insets.bottom,
          keyboardHeight: room.value,
          share,
        }),
      paddingBottom: BEHIND_KEYBOARD + Math.max(0, insets.bottom - room.value),
    }),
    [height, insets.top, insets.bottom, share],
  );
  // Where the edge ends up, and not where it is while the keyboard moves, so that what
  // makes room for the sheet moves there once.
  useAnimatedReaction(
    () => height - room.value - chatSheetHeight({ windowHeight: height, insetTop: insets.top, insetBottom: insets.bottom, keyboardHeight: room.value, share }),
    (now, before) => {
      if (!top || now === before) return;
      top.value = before !== null && Math.abs(now - before) > LEAP ? withTiming(now, { duration: 260, easing: Easing.out(Easing.cubic) }) : now;
    },
    [height, insets.top, insets.bottom, share, top],
  );
  const riseStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -keyboard.value }] }));

  return (
    <View
      onAccessibilityEscape={onClose}
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 30, justifyContent: "flex-end", alignItems: "center" }}
    >
      <Pressable
        accessibilityLabel={t("chat.close")}
        onPress={onClose}
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      />
      {/* The rise is on the overlay's own child. One level further in, the sheet
          would be drawn outside its parent, where a screen reader loses it. */}
      <Animated.View style={[{ width: "100%", maxWidth, marginBottom: -BEHIND_KEYBOARD }, riseStyle]}>
        <Animated.View
          needsOffscreenAlphaCompositing
          entering={arrive(full ? SlideInDown.duration(260).easing(Easing.out(Easing.cubic)) : FadeIn.duration(140))}
          exiting={full ? SlideOutDown.duration(220).easing(Easing.in(Easing.quad)) : FadeOut.duration(120)}
        >
          <Animated.View
            style={[
              {
                // The colour too, for the shadow under it on Android.
                backgroundColor: "#191E27",
                backgroundImage: "linear-gradient(#2A3242, #191E27 60%)",
                borderTopLeftRadius: CHAT_RADIUS,
                borderTopRightRadius: CHAT_RADIUS,
                borderTopWidth: 2,
                borderTopColor: "rgba(255,255,255,0.16)",
                shadowColor: "#000",
                shadowOpacity: 0.4,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: -6 },
                elevation: 12,
              },
              sizeStyle,
            ]}
          >
            <ChatHeader turn={turn} onRoll={onRoll} onClose={onClose} />
            <ChatTranscript events={events} myUserId={myUserId} senderOf={senderOf} onRetry={onRetry} onReport={onReport} />
            <Composer onSend={onSend} />
            <QuickRow texts={quick} onQuick={onQuick} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** Holds the draft itself, so typing re-renders this row and not the list. */
function Composer({ onSend }: Pick<ChatSheetProps, "onSend">) {
  const t = useT();
  const [draft, setDraft] = useState(() => useOnlineStore.getState().chatDraft);
  const empty = draft.trim().length === 0;

  const change = (text: string) => {
    setDraft(text);
    useOnlineStore.setState({ chatDraft: text });
    if (text.trim()) useOnlineStore.getState().sayTyping();
  };
  const send = () => {
    if (!empty && onSend(draft)) change("");
  };

  return (
    <View style={{ height: CHAT_COMPOSER, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md }}>
      <TextInput
        accessibilityLabel={t("chat.message")}
        autoFocus
        value={draft}
        onChangeText={change}
        placeholder={t("chat.messagePlaceholder")}
        placeholderTextColor={palette.mutedSteel}
        maxLength={CHAT_MAX_LEN}
        returnKeyType="send"
        // Send without giving up the keyboard: the next message is often next.
        submitBehavior="submit"
        onSubmitEditing={send}
        style={{
          flex: 1,
          ...WELL,
          height: 44,
          borderRadius: 15,
          paddingHorizontal: space.lg,
          paddingVertical: 0,
          color: palette.porcelain,
          fontFamily: font.medium,
          fontSize: 16,
          // Or it keeps the room code box's spacing (see Field).
          letterSpacing: 0,
        }}
      />
      <SmallKey label={t("chat.send")} height={37} textSize={15} scale={1} disabled={empty} onPress={send} />
    </View>
  );
}

function QuickRow({ texts, onQuick }: { texts: readonly string[]; onQuick: (text: string) => void }) {
  return (
    <View style={{ height: CHAT_QUICK_ROW }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.md, paddingTop: 2 }}
      >
        {texts.map((q) => (
          <Pressable key={q} accessibilityRole="button" onPress={() => onQuick(q)}>
            {({ pressed }) => (
              <View style={{ borderRadius: 12, backgroundColor: "#10141B", paddingBottom: pressed ? 1 : 3, marginTop: pressed ? 2 : 0 }}>
                <View style={{ height: 34, borderRadius: 12, paddingHorizontal: 13, justifyContent: "center", backgroundImage: "linear-gradient(#4B566B, #343D4C)", borderTopWidth: 1.5, borderTopColor: depth.highlight }}>
                  <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14, color: palette.porcelain }}>
                    {displayPhrase(q)}
                  </Text>
                </View>
              </View>
            )}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
