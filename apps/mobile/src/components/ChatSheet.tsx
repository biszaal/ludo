/**
 * In-room chat, over a game that keeps running.
 *
 * The sheet is limited to part of the screen and dims nothing, so the board
 * stays in sight above it (GameView slides the board up to meet it). From the
 * top: the header, which is also the turn clock; the messages; the text box; and
 * the quick texts in one row that scrolls sideways, nearest the thumb.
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
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { ChatHeader, type ChatTurn } from "./ChatHeader";
import { ChatTranscript, type ChatSender } from "./ChatTranscript";
import { CHAT_MAX_LEN } from "../lib/chat";
import { CHAT_COMPOSER, CHAT_QUICK_ROW, chatSheetHeight } from "../lib/chatLayout";
import { QUICK_MESSAGES, displayPhrase } from "../lib/chatPhrases";
import { useLayout } from "../lib/useLayout";
import { useFullMotion } from "../lib/useMotion";
import { useT } from "../i18n";
import type { ChatEvent } from "../store/onlineStore";
import { depth, font, palette, radius, space } from "../theme";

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
  turn: ChatTurn;
  /** What was typed when chat was last closed. */
  initialDraft: string;
  onDraftChange: (draft: string) => void;
  /** The draft changed to something non-empty: the player is typing. */
  onTyping?: () => void;
  /** False if the message was not taken, so the text box keeps it. */
  onSend: (text: string) => boolean;
  /** A quick text: closes chat and sends. */
  onQuick: (text: string) => void;
  onRetry: (id: string) => void;
  onReport: (userId: string, message: string) => void;
  /** Close chat, then roll. */
  onRoll: () => void;
  onClose: () => void;
}

export function ChatSheet({
  events,
  myUserId,
  senderOf,
  turn,
  initialDraft,
  onDraftChange,
  onTyping,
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
        }),
      paddingBottom: BEHIND_KEYBOARD + Math.max(0, insets.bottom - room.value),
    }),
    [height, insets.top, insets.bottom],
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
          entering={full ? SlideInDown.duration(260).easing(Easing.out(Easing.cubic)) : FadeIn.duration(140)}
          exiting={full ? SlideOutDown.duration(220).easing(Easing.in(Easing.quad)) : FadeOut.duration(120)}
        >
          <Animated.View
            style={[
              {
                backgroundColor: palette.raisedSlate,
                borderTopLeftRadius: radius.lg,
                borderTopRightRadius: radius.lg,
                borderWidth: 1,
                borderBottomWidth: 0,
                borderColor: palette.hairline,
                borderTopColor: depth.highlight,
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
            <Composer initialDraft={initialDraft} onDraftChange={onDraftChange} onTyping={onTyping} onSend={onSend} />
            <QuickRow onQuick={onQuick} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** Holds the draft itself, so typing re-renders this row and not the list. */
function Composer({
  initialDraft,
  onDraftChange,
  onTyping,
  onSend,
}: Pick<ChatSheetProps, "initialDraft" | "onDraftChange" | "onTyping" | "onSend">) {
  const t = useT();
  const [draft, setDraft] = useState(initialDraft);
  const empty = draft.trim().length === 0;

  const change = (text: string) => {
    setDraft(text);
    onDraftChange(text);
    if (text.trim().length > 0) onTyping?.();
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
          height: 42,
          borderRadius: 21,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.14)",
          backgroundColor: palette.feltCharcoal,
          paddingHorizontal: space.lg,
          paddingVertical: 0,
          color: palette.porcelain,
          fontFamily: font.regular,
          fontSize: 16,
          // Or it keeps the room code box's spacing (see Field).
          letterSpacing: 0,
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("chat.send")}
        accessibilityState={{ disabled: empty }}
        disabled={empty}
        onPress={send}
        hitSlop={4}
        style={({ pressed }) => ({
          width: 42,
          height: 42,
          borderRadius: 21,
          backgroundColor: palette.porcelain,
          alignItems: "center",
          justifyContent: "center",
          opacity: empty ? 0.35 : 1,
          transform: [{ scale: pressed ? 0.92 : 1 }],
        })}
      >
        <ArrowUp />
      </Pressable>
    </View>
  );
}

/** Drawn, like every other glyph in the game's chrome. */
function ArrowUp() {
  const bar = { position: "absolute" as const, width: 2.5, borderRadius: 1.25, backgroundColor: palette.feltCharcoal };
  return (
    <View style={{ width: 18, height: 18 }}>
      <View style={[bar, { left: 7.75, top: 2, height: 14 }]} />
      <View style={[bar, { left: 5, top: 0.5, height: 9, transform: [{ rotate: "45deg" }] }]} />
      <View style={[bar, { left: 10.5, top: 0.5, height: 9, transform: [{ rotate: "-45deg" }] }]} />
    </View>
  );
}

function QuickRow({ onQuick }: { onQuick: (text: string) => void }) {
  return (
    <View style={{ height: CHAT_QUICK_ROW }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.md, paddingTop: 2 }}
      >
        {QUICK_MESSAGES.map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            onPress={() => onQuick(q)}
            style={({ pressed }) => ({
              height: 36,
              paddingHorizontal: 14,
              borderRadius: radius.pill,
              justifyContent: "center",
              backgroundColor: pressed ? palette.porcelain : palette.liftedSlate,
              borderTopWidth: 1,
              borderTopColor: depth.highlight,
              transform: [{ scale: pressed ? 0.95 : 1 }],
            })}
          >
            {({ pressed }) => (
              <Text style={{ fontFamily: font.medium, fontSize: 14, color: pressed ? palette.feltCharcoal : palette.porcelain }}>
                {displayPhrase(q)}
              </Text>
            )}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
