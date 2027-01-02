/**
 * The keys under the table of a waiting room, from top to bottom: bots for the free seats,
 * the message bar with the emojis, inviting friends, and the white key. lib/roomTable.ts
 * says what the white key does, lib/roomFit.ts how high each of them is.
 */

import { Image, Pressable, Text, View } from "react-native";
import Animated, { Easing, FadeInDown, FadeOut } from "react-native-reanimated";
import { ChatBar, type BarMessage } from "./ChatBar";
import { DarkKey } from "./DarkKey";
import { GripSwitch } from "./GripSwitch";
import { HomePiece, SquarePiece } from "./HomePiece";
import { EmojiKeys } from "./ReactionBar";
import { Slab } from "./Slab";
import { KEY_EDGE, WhiteKey } from "./WhiteKey";
import { arrive } from "../lib/arrive";
import { EMOJIS } from "../lib/emoji";
import { formatExact } from "../lib/format";
import { tapLight } from "../lib/haptics";
import { PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import { playSound } from "../lib/sound";
import { font, palette } from "../theme";
import { plural, useT } from "../i18n";

/** Of everything here that is not white. */
const EDGE = 5;
/** Between keys that stand side by side. */
const BESIDE = 10;
const SQUARE = 70;

interface KeyProps {
  /** With its under-edge. */
  height: number;
  slim: boolean;
  scale: number;
}

const press = () => {
  playSound("tap");
  tapLight();
};

function Tall({ name, height }: { name: HomePicture; height: number }) {
  const [w, h] = PICTURE_SIZE[name];
  return <HomePiece name={name} width={(height * w) / h} />;
}

export function BotsSwitch({ free, on, height, slim, scale, onChange }: KeyProps & { free: number; on: boolean; onChange: (on: boolean) => void }) {
  const t = useT();
  const label = plural("lobby.fill_one", "lobby.fill_other", free);
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={t("lobby.botsVisibleHint")} accessibilityState={{ checked: on }} onPressIn={press} onPress={() => onChange(!on)}>
      {({ pressed }) => (
        <Slab rad={18} edge={EDGE} tone="tile" pressed={pressed} faceStyle={{ height: height - EDGE, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 12 }}>
          <Tall name="bot" height={(slim ? 32 : 40) * scale} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: 15.5 * scale, color: palette.porcelain }}>
              {label}
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.medium, fontSize: 12.5 * scale, color: palette.mutedSteel }}>
              {t("lobby.botsVisibleHint")}
            </Text>
          </View>
          <GripSwitch on={on} />
        </Slab>
      )}
    </Pressable>
  );
}

interface TalkRowProps {
  message: BarMessage | null;
  unread: number;
  height: number;
  scale: number;
  onChat: () => void;
  onEmojis: () => void;
}

/** Say something, or send an emoji. */
export function TalkRow({ message, unread, height, scale, onChat, onEmojis }: TalkRowProps) {
  const t = useT();
  const size = Math.round(36 * scale);
  return (
    <View style={{ flexDirection: "row", gap: BESIDE }}>
      <ChatBar picture message={message} unread={unread} height={height} onPress={onChat} style={{ flex: 1 }} />
      <Pressable accessibilityRole="button" accessibilityLabel={t("game.reactions")} onPressIn={press} onPress={onEmojis}>
        {({ pressed }) => (
          <Slab rad={17} edge={EDGE} tone="tile" pressed={pressed} faceStyle={{ width: 52 * scale, height: height - EDGE, alignItems: "center", justifyContent: "center" }}>
            <Image source={EMOJIS[0]!.still} fadeDuration={0} resizeMode="contain" accessible={false} style={{ width: size, height: size }} />
          </Slab>
        )}
      </Pressable>
    </View>
  );
}

interface InviteRowProps extends KeyProps {
  /** Nobody is here yet, so this is the white key. */
  main: boolean;
  onInvite: () => void;
  onWhatsApp: () => void;
  onLink: () => void;
}

/** Friends in the game, and beside them the two ways to reach everybody else. */
export function InviteRow({ main, height, slim, scale, onInvite, onWhatsApp, onLink }: InviteRowProps) {
  const t = useT();
  const label = t("lobby.inviteFriends");
  const square = { face: height - (main ? KEY_EDGE : EDGE), art: (main ? (slim ? 31 : 35) : slim ? 25 : 29) * scale, scale };
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: BESIDE }}>
      <View style={{ flex: 1 }}>
        {main ? (
          <WhiteKey label={label} height={height} onPress={onInvite}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
              <Tall name="pair" height={(slim ? 32 : 36) * scale} />
              <KeyWords size={18 * scale}>{label}</KeyWords>
            </View>
          </WhiteKey>
        ) : (
          <DarkKey label={label} height={height} scale={scale} icon={<Tall name="friends" height={(slim ? 29 : 33) * scale} />} onPress={onInvite} />
        )}
      </View>
      <Square {...square} picture="chat" label={t("invite.whatsappShort")} spoken={t("invite.whatsapp")} onPress={onWhatsApp} />
      <Square {...square} picture="link" label={t("invite.linkShort")} spoken={t("invite.shareLink")} onPress={onLink} />
    </View>
  );
}

interface SquareProps {
  picture: HomePicture;
  label: string;
  spoken: string;
  face: number;
  art: number;
  scale: number;
  onPress: () => void;
}

function Square({ picture, label, spoken, face, art, scale, onPress }: SquareProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} onPressIn={press} onPress={onPress}>
      {({ pressed }) => (
        <Slab rad={18} edge={EDGE} tone="tile" pressed={pressed} faceStyle={{ width: SQUARE * scale, height: face, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 4 }}>
          <Tall name={picture} height={art} />
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} style={{ fontFamily: font.semibold, fontSize: 11.5 * scale, color: palette.porcelain }}>
            {label}
          </Text>
        </Slab>
      )}
    </Pressable>
  );
}

function KeyWords({ size, children }: { size: number; children: string }) {
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, fontFamily: font.display, fontSize: size, color: palette.feltCharcoal }}>
      {children}
    </Text>
  );
}

/** Start, and what it costs everybody. */
export function StartKey({ label, stake, height, scale, working, onPress }: { label: string; stake: number; height: number; scale: number; working: boolean; onPress: () => void }) {
  const t = useT();
  const pays = stake > 0 ? t("lobby.everyonePaysShort", { coins: formatExact(stake) }) : null;
  return (
    <WhiteKey label={pays ? `${label}. ${pays}` : label} height={height} working={working} onPress={onPress}>
      <KeyWords size={19 * scale}>{label}</KeyWords>
      {pays ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <SquarePiece name="coin" size={16 * scale} />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: "#566074" }}>
            {pays}
          </Text>
        </View>
      ) : null}
    </WhiteKey>
  );
}

/** What a guest reads in the white key's place. */
export function WaitLine({ height, scale, children }: { height: number; scale: number; children: string }) {
  return (
    <View style={{ height, justifyContent: "center", paddingHorizontal: 8 }}>
      <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semibold, fontSize: 17 * scale, color: palette.porcelain, textAlign: "center" }}>
        {children}
      </Text>
    </View>
  );
}

/** Three rows of emojis, with the space round them. */
const trayKey = (slim: boolean, scale: number) => (slim ? 46 : 54) * scale;
const TRAY_PAD = 8;
export const trayHeight = (slim: boolean, scale: number) => Math.ceil(EMOJIS.length / 6) * trayKey(slim, scale) + TRAY_PAD * 2 + EDGE;

interface EmojiTrayProps {
  slim: boolean;
  scale: number;
  /** From the bottom of the screen. */
  bottom: number;
  side: number;
  maxWidth: number | undefined;
  onSend: (id: string) => void;
  onClose: () => void;
}

/** One tap sends and closes; a tap anywhere else only closes. */
export function EmojiTray({ slim, scale, bottom, side, maxWidth, onSend, onClose }: EmojiTrayProps) {
  const t = useT();
  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("react.close")} onPress={onClose} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
      <Animated.View
        entering={arrive(FadeInDown.duration(200).easing(Easing.out(Easing.cubic)))}
        exiting={FadeOut.duration(120)}
        pointerEvents="box-none"
        style={{ position: "absolute", bottom, width: "100%", maxWidth, alignSelf: "center", paddingHorizontal: side }}
      >
        <Slab rad={22} edge={EDGE} tone="tile" faceStyle={{ flexDirection: "row", flexWrap: "wrap", padding: TRAY_PAD }}>
          <EmojiKeys
            height={trayKey(slim, scale)}
            onSend={(id) => {
              onSend(id);
              onClose();
            }}
          />
        </Slab>
      </Animated.View>
    </View>
  );
}
