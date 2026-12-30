/**
 * Add a friend, three ways.
 *
 * 1. Their code or yours. Yours is on top to copy or share: sharing is how the game
 *    spreads, and it works outside the app.
 * 2. By name: one exact match, looked up on the server (opFriendSearch). Exact only,
 *    so this finds someone you know and is not a list of players to browse. The server
 *    also holds back players who blocked you, bots, and too many searches.
 * 3. People you just played with who aren't friends yet. The server takes hidden bots
 *    out first, because the app cannot tell which seats were bots (0009).
 *
 * One box takes both a name and a code, because someone handed "ABC234" shouldn't have to
 * know which it is.
 */

import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Share, Text, View, type ScrollViewInstance } from "react-native";
import * as Clipboard from "expo-clipboard";
import { DarkKey } from "./DarkKey";
import { Field } from "./Field";
import { PersonRow } from "./PersonRow";
import { KEYBOARD_MS, PictureWindow, WindowProblem, WindowWords } from "./PictureWindow";
import { SkeletonBlock, SkeletonGroup } from "./Skeleton";
import { SmallKey } from "./SmallKey";
import { WhiteKey } from "./WhiteKey";
import { flagEmoji } from "../lib/flags";
import { relationshipTo } from "../lib/friendship";
import { tapLight } from "../lib/haptics";
import { friendInviteUrl } from "../lib/inviteLinks";
import { windowArt } from "../lib/panel";
import { friendShareMessage } from "../lib/referrals";
import { CARD_MARGIN, CARD_PAD } from "../lib/setupWindow";
import { playSound } from "../lib/sound";
import { useLayout } from "../lib/useLayout";
import { useLoadPhase } from "../lib/useLoadPhase";
import { lookupFriendCode, searchPlayerByName, type LookupReferral, type Profile } from "../net/api";
import { useFriends } from "../store/friendsStore";
import { useProfile } from "../store/profileStore";
import { useReferrals } from "../store/referralStore";
import { font, palette } from "../theme";
import { useT } from "../i18n";

/** The window is long, so its picture is smaller than the others'. */
const TALL = 116;
const CODE_LENGTH = 6;
const MAX_NAME_LENGTH = 20;
/** The friend-code alphabet (0015): no O/0/I/1. Input matching this exactly is
 *  worth trying as a code before treating it as a name. */
const CODE_SHAPE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const LETTER_GAP = 6;
/** A row's face. */
const FACE = 42;

export function AddFriendWindow({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { width, height, maxWidth, scale } = useLayout();
  const { slim, gap } = windowArt({ height, scale }, TALL);
  const myCode = useFriends((s) => s.myCode);
  const recent = useFriends((s) => s.recentPlayers);
  const recentLoaded = useFriends((s) => s.recentLoaded);
  const pendingCode = useFriends((s) => s.pendingCode);
  const displayName = useProfile((s) => s.displayName);
  const rewardOn = useReferrals((s) => s.data?.config.enabled === true);

  const [entry, setEntry] = useState("");
  const [focused, setFocused] = useState(false);
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState<Profile | null>(null);
  /** Set when this lookup recorded a referral: the new player hears what they get. */
  const [referral, setReferral] = useState<LookupReferral | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [notSent, setNotSent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void useFriends.getState().loadMyCode();
    void useFriends.getState().loadRecentPlayers();
    void useReferrals.getState().load();
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    if (!myCode) return;
    tapLight();
    await Clipboard.setStringAsync(myCode);
    setCopied(true);
  };
  const share = async () => {
    if (!myCode) return;
    tapLight();
    try {
      // The link opens the app for a friend who has it, and the store page for one who doesn't.
      await Share.share({ message: friendShareMessage(t, displayName, myCode, friendInviteUrl(myCode), rewardOn) });
    } catch {
      // Closed without sharing.
    }
  };

  const search = useRef(0);
  const lookup = async (value: string) => {
    const raw = value.trim();
    if (raw.length === 0) return;
    Keyboard.dismiss();
    const mine = ++search.current;
    setLooking(true);
    setNotFound(null);
    setNotSent(null);
    setFound(null);
    setReferral(null);
    const show = (user: Profile, reward: LookupReferral | null) => {
      if (mine !== search.current) return;
      setFound(user);
      setReferral(reward);
      playSound("pop");
    };
    try {
      // Tried as a code first. A miss goes on to the names, because a username of six
      // letters is allowed and could otherwise never be found.
      if (CODE_SHAPE.test(raw.toUpperCase())) {
        const byCode = await lookupFriendCode(raw.toUpperCase()).catch(() => null);
        if (byCode) return show(byCode.user, byCode.referral ?? null);
      }
      show((await searchPlayerByName(raw)).user, null);
    } catch (e) {
      if (mine === search.current) setNotFound(e instanceof Error ? e.message : t("friends.lookupFailed"));
    } finally {
      if (mine === search.current) setLooking(false);
    }
  };

  // A friend's link landed here (lib/invite): put its code in the box and look it up.
  useEffect(() => {
    const code = useFriends.getState().takePendingCode();
    if (!code) return;
    setEntry(code);
    void lookup(code);
    // lookup is made again on every render; the code is what matters.
  }, [pendingCode]);

  const list = useRef<ScrollViewInstance>(null);
  const boxAt = useRef(0);
  // The keyboard leaves room for little more than the box, so the box goes to the top,
  // just below where the list fades out.
  useEffect(() => {
    if (!focused) return;
    const timer = setTimeout(() => list.current?.scrollTo({ y: Math.max(0, boxAt.current - 12) }), KEYBOARD_MS);
    return () => clearTimeout(timer);
  }, [focused]);

  const codeView = useLoadPhase(!!myCode, false);
  const recentView = useLoadPhase(recentLoaded, false);
  const inner = Math.min(width - CARD_MARGIN * 2, maxWidth ?? Infinity) - CARD_PAD * 2;
  const letter = {
    width: Math.floor(Math.min((slim ? 42 : 46) * scale, (inner - LETTER_GAP * (CODE_LENGTH - 1)) / CODE_LENGTH)),
    height: Math.round((slim ? 46 : 52) * scale),
  };
  const row = (p: Profile) => <FoundRow key={p.user_id} profile={p} scale={scale} onProblem={setNotSent} />;

  return (
    <PictureWindow
      picture="add"
      tall={TALL}
      title={t("friends.addFriend")}
      subtitle={codeView === "stalled" ? undefined : t("friends.giveCode")}
      onClose={onClose}
      keyboardAvoiding
      scrollRef={list}
      footer={notSent ? <WindowProblem scale={scale}>{notSent}</WindowProblem> : undefined}
    >
      {/* Without a code there is still a name to be found by. */}
      {codeView === "stalled" ? (
        <>
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={{ fontFamily: font.display, fontSize: 24 * scale, color: palette.porcelain, textAlign: "center" }}>
            {displayName}
          </Text>
          <WindowWords scale={scale}>{t("friends.searchHint")}</WindowWords>
        </>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={myCode ? `${t("friends.copyFriendCode")}, ${[...myCode].join(" ")}` : t("friends.loadingFriendCode")}
            disabled={!myCode}
            onPress={() => void copy()}
            style={{ flexDirection: "row", justifyContent: "center", gap: LETTER_GAP, marginTop: 2, marginBottom: 2 }}
          >
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <Letter key={i} {...letter}>
                {myCode?.[i] ?? ""}
              </Letter>
            ))}
          </Pressable>
          <View style={{ flexDirection: "row", gap }}>
            <View style={{ flex: 1 }}>
              <DarkKey label={t(copied ? "common.copied" : "common.copy")} height={53 * scale} scale={scale} disabled={!myCode} onPress={() => void copy()} />
            </View>
            <View style={{ flex: 1 }}>
              <WhiteKey label={t("common.share")} height={53 * scale} rad={18} edge={5} textSize={17 * scale} disabled={!myCode} onPress={() => void share()} />
            </View>
          </View>
        </>
      )}

      <View onLayout={(e) => (boxAt.current = e.nativeEvent.layout.y)} style={{ gap: 5, marginTop: 2 }}>
        <Label scale={scale}>{t("friends.orFind")}</Label>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
          <View style={{ flex: 1 }}>
            <Field
              sunken
              value={entry}
              // Names are free text, so nothing is taken out of them here. A code gets its
              // capitals when it is looked up.
              onChangeText={(next) => {
                setEntry(next.slice(0, MAX_NAME_LENGTH));
                setNotFound(null);
                setFound(null);
              }}
              placeholder={t("friends.usernameOrCode")}
              accessibilityLabel={t("friends.usernameOrFriendCode")}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={MAX_NAME_LENGTH}
              returnKeyType="search"
              onSubmitEditing={() => void lookup(entry)}
              focused={focused}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
            />
          </View>
          <SmallKey tone="dark" label={t("friends.find")} spoken={t("friends.findPlayer")} height={46} textSize={15} scale={scale} disabled={entry.trim().length === 0} working={looking} onPress={() => void lookup(entry)} />
        </View>
      </View>
      <WindowProblem scale={scale}>{notFound}</WindowProblem>
      {found ? row(found) : null}
      {found && referral ? (
        <WindowWords scale={scale}>{t("referral.lookupNote", { name: found.display_name, games: referral.gamesRequired, coins: referral.inviteeCoins })}</WindowWords>
      ) : null}

      {recentView === "skeleton" ? (
        <SkeletonGroup label={t("friends.loadingRecent")} style={{ gap }}>
          {[0, 1].map((i) => (
            <SkeletonBlock key={i} width="100%" height={(FACE + 6) * scale} rad={18} index={i} style={{ backgroundColor: "rgba(255,255,255,0.08)" }} />
          ))}
        </SkeletonGroup>
      ) : recent.length > 0 ? (
        <View style={{ gap: 5, marginTop: 2 }}>
          <Label scale={scale}>{t("friends.recentlyPlayedWith")}</Label>
          {recent.map(row)}
        </View>
      ) : null}
    </PictureWindow>
  );
}

function Label({ scale, children }: { scale: number; children: string }) {
  return (
    <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14 * scale, color: "#C3CBD8", paddingLeft: 4 }}>
      {children}
    </Text>
  );
}

/** One letter of the code on a raised white tile. */
function Letter({ width, height, children }: { width: number; height: number; children: string }) {
  return (
    <View style={{ borderRadius: 14, backgroundColor: "#97A0B0", paddingBottom: 4 }}>
      <View style={{ width, height, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundImage: "linear-gradient(#FFFFFF, #E4E9F1)", borderTopWidth: 1.5, borderTopColor: "#FFFFFF" }}>
        <Text allowFontScaling={false} style={{ fontFamily: font.mono, fontSize: Math.min(height * 0.48, width * 0.55), color: palette.feltCharcoal }}>
          {children}
        </Text>
      </View>
    </View>
  );
}

/** Someone who was looked up or played with: Add, or what has already been asked. */
function FoundRow({ profile, scale, onProblem }: { profile: Profile; scale: number; onProblem: (problem: string | null) => void }) {
  const t = useT();
  const me = useFriends((s) => s.userId);
  const friendships = useFriends((s) => s.friendships);
  const { sendRequest, accept, viewPlayer } = useFriends.getState();
  const id = profile.user_id;
  // The store shows a request as sent at once, and takes it back if the server says no.
  const rel = relationshipTo(friendships, me, id);
  const go = async (action: Promise<void>) => {
    onProblem(null);
    await action.catch((e) => onProblem(e instanceof Error ? e.message : t("friends.requestFailed")));
  };
  return (
    <PersonRow person={{ id, name: profile.display_name, flag: flagEmoji(profile.country), avatar: profile.avatar_id }} medal={FACE} scale={scale} onOpen={() => void viewPlayer(id)}>
      {rel.kind === "none" ? (
        <SmallKey label={t("common.add")} spoken={`${t("friends.addFriendShort")}, ${profile.display_name}`} scale={scale} onPress={() => void go(sendRequest(id))} />
      ) : rel.kind === "incoming" ? (
        <SmallKey label={t("common.accept")} spoken={`${t("common.accept")}, ${profile.display_name}`} scale={scale} onPress={() => void go(accept(rel.id))} />
      ) : rel.kind === "outgoing" ? (
        <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 14 * scale, color: palette.mutedSteel, paddingHorizontal: 4 }}>
          {t("friends.requested")}
        </Text>
      ) : null}
    </PersonRow>
  );
}
