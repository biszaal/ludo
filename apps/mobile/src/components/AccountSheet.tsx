/**
 * Save the account, or sign in to one. Optional by design: it exists so a guest CAN make
 * their purchases durable, never to gate play. One window goes between saving this guest
 * as an account and getting back an existing one.
 *
 * Apple and Google are one press. Email needs two boxes to type in, so it has its own key
 * and opens them.
 */

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Platform, Text, View, type ScrollViewInstance } from "react-native";
import { BrandMark } from "./BrandMark";
import { DarkKey } from "./DarkKey";
import { Field } from "./Field";
import { DARK_KEY, PictureWindow, WHITE_KEY, WindowProblem, WindowWords } from "./PictureWindow";
import { TextKey } from "./TextKey";
import { WhiteKey } from "./WhiteKey";
import { linkProvider, saveAccount, signIn, signInWithProvider, type LinkProvider } from "../lib/auth";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { font } from "../theme";
import { useT } from "../i18n";

type Mode = "save" | "signin";

/**
 * Minimum for a NEW password, and the number in account.passwordHint and
 * account.passwordTooShort. Above Supabase's default 6 on purpose: breached-
 * password checking (HaveIBeenPwned) is a Pro-plan feature and this project is
 * on Free, so length is the only lever available. Modest by design — the
 * account guards a coin balance and cosmetics, holds no payment details, and is
 * optional in the first place, so a wall of complexity rules would cost more
 * sign-ups than it prevents takeovers.
 */
const MIN_NEW_PASSWORD = 8;
/** The keyboard is up, and the window has moved out of its way. */
const KEYBOARD_MS = 350;

/**
 * `heading` lets a caller replace the title and the line under it without forking the window.
 * The save-account PROMPT needs to say why it appeared — a player who has just
 * bought gems and a player three games in are being asked the same thing for
 * visibly different reasons — while the Account screen, where the player came
 * looking, wants the plain wording. Same window either way, so the flow can only
 * be got wrong in one place.
 */
export function AccountSheet({
  initialMode,
  onClose,
  heading,
}: {
  initialMode: Mode;
  onClose: () => void;
  heading?: { title: string; message: string };
}) {
  const t = useT();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [withEmail, setWithEmail] = useState(false);
  const [box, setBox] = useState<"email" | "password">("email");
  const [busy, setBusy] = useState(false);
  /** Which of them started the request in flight, so only that one shows it. */
  const [via, setVia] = useState<LinkProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** It worked. An email still has to be confirmed before the account is safe. */
  const [done, setDone] = useState<"saved" | "confirm" | null>(null);

  const { height, scale } = useLayout();
  const { gap } = windowArt({ height, scale });
  const saving = mode === "save";

  /**
   * Apple first on iOS, and present at all only there.
   *
   * The App Store requires Sign in with Apple wherever a third-party login is
   * offered, and Apple's guidelines expect it to be at least as prominent as
   * the alternatives — so it leads. On Android it would be a worse version of
   * Google for no reason, so it is simply absent.
   */
  const providers: LinkProvider[] = Platform.OS === "ios" ? ["apple", "google"] : ["google"];

  const runProvider = async (provider: LinkProvider) => {
    if (busy) return;
    setError(null);
    setVia(provider);
    setBusy(true);
    try {
      const res = saving ? await linkProvider(provider) : await signInWithProvider(provider);
      if (!res.ok) {
        // An empty message is a deliberate cancel — the player closed the sheet.
        // Saying anything here would turn a change of mind into a failure.
        if (res.error) setError(res.error);
        return;
      }
      if (saving) setDone("saved");
      else onClose(); // restored + rehydrated
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    const em = email.trim();
    if (!em || !password) {
      setError(t("account.enterEmailAndPassword"));
      return;
    }
    // Only gate NEW passwords on length. Applying this to sign-in too would
    // lock out anyone who registered under the old 6-character minimum — they
    // could no longer reach the account they already have. Wrong credentials
    // are the server's call to make, not a length check's.
    if (saving && password.length < MIN_NEW_PASSWORD) {
      setError(t("account.passwordTooShort"));
      return;
    }
    setBusy(true);
    try {
      const res = saving ? await saveAccount(em, password) : await signIn(em, password);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (saving) {
        setDone(res.needsConfirm ? "confirm" : "saved");
      } else {
        onClose(); // restored + rehydrated
      }
    } finally {
      setBusy(false);
    }
  };

  // A small phone's keyboard, with its offer of a strong password, leaves room for one box.
  // It is the one being typed in, once the keyboard has come up.
  const list = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (!withEmail) return;
    const timer = setTimeout(() => (box === "email" ? list.current?.scrollTo({ y: 0 }) : list.current?.scrollToEnd()), KEYBOARD_MS);
    return () => clearTimeout(timer);
  }, [withEmail, box, error]);

  const swap = (next: Mode) => {
    setMode(next);
    setWithEmail(false);
    setError(null);
  };

  // Everything that ASKS for something disappears once the account is saved. Leaving the
  // keys and the boxes up after a Google or Apple link had worked read as a second demand,
  // so people typed their details into a form that was no longer for them.
  if (done) {
    return (
      <PictureWindow
        picture="safe"
        title={t(done === "saved" ? "account.safe" : "account.checkEmail")}
        onClose={onClose}
        footer={<WhiteKey height={WHITE_KEY * scale} textSize={18 * scale} label={t("common.done")} onPress={onClose} />}
      >
        <WindowWords scale={scale}>{t(done === "saved" ? "account.savedFollows" : "account.confirmLinkEmail")}</WindowWords>
      </PictureWindow>
    );
  }

  const title = saving ? (heading?.title ?? t("guest.saveYourAccount")) : t("account.signIn");
  const words = saving ? (heading?.message ?? t("account.saveBlurb")) : t("account.signInBlurb");
  return (
    <PictureWindow
      picture={withEmail ? undefined : "safe"}
      title={title}
      onClose={onClose}
      onBack={withEmail ? () => (setWithEmail(false), setError(null)) : undefined}
      keyboardAvoiding
      scrollRef={list}
      footer={
        withEmail ? (
          <View style={{ gap }}>
            <WindowProblem scale={scale}>{error}</WindowProblem>
            <WhiteKey
              height={WHITE_KEY * scale}
              textSize={18 * scale}
              label={t(saving ? "account.saveAccount" : "account.signIn")}
              working={busy}
              onPress={() => void submit()}
            />
            {/* The message sends them to signing in, so the way there comes with it. */}
            {error === t("account.emailTaken") ? <TextKey label={t("account.signIn")} scale={scale} onPress={() => (setMode("signin"), setError(null))} /> : null}
          </View>
        ) : undefined
      }
    >
      {withEmail ? (
        <>
          <Labelled
            label={t("account.email")}
            scale={scale}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCorrect={false}
            autoComplete="email"
            autoFocus
            onFocus={() => setBox("email")}
          />
          <Labelled
            label={t("account.password")}
            scale={scale}
            value={password}
            onChangeText={setPassword}
            // An older account may have a shorter one, so signing in asks for no length.
            placeholder={saving ? t("account.passwordHint") : undefined}
            secureTextEntry
            autoComplete={saving ? "new-password" : "current-password"}
            onFocus={() => setBox("password")}
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
          />
        </>
      ) : (
        <>
          <WindowWords scale={scale}>{words}</WindowWords>
          <WindowProblem scale={scale}>{error}</WindowProblem>
          {providers.map((provider) => (
            <DarkKey
              key={provider}
              icon={<BrandMark brand={provider} size={20 * scale} />}
              label={t("account.continueWith", {
                action: t(saving ? "common.continue" : "account.signIn"),
                provider: t(provider === "apple" ? "account.apple" : "account.google"),
              })}
              height={DARK_KEY * scale}
              scale={scale}
              onPress={() => void runProvider(provider)}
              disabled={busy}
              working={busy && via === provider}
            />
          ))}
          <DarkKey
            icon={<BrandMark brand="email" size={20 * scale} />}
            label={t("account.useEmail")}
            height={DARK_KEY * scale}
            scale={scale}
            disabled={busy}
            onPress={() => (setWithEmail(true), setError(null))}
          />
          <TextKey label={t(saving ? "account.haveOne" : "account.saveInstead")} scale={scale} disabled={busy} onPress={() => swap(saving ? "signin" : "save")} />
        </>
      )}
    </PictureWindow>
  );
}

/** A box to type in, with its name above it. */
function Labelled({ label, scale, ...field }: { label: string; scale: number } & ComponentProps<typeof Field>) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 5 }}>
      <Text accessible={false} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semibold, fontSize: 14 * scale, color: "#C3CBD8", paddingLeft: 4 }}>
        {label}
      </Text>
      <Field sunken accessibilityLabel={label} autoCapitalize="none" {...field} focused={focused} onFocus={(e) => (setFocused(true), field.onFocus?.(e))} onBlur={() => setFocused(false)} />
    </View>
  );
}
