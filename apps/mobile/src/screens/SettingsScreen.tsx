/**
 * Settings: a control panel. Every key does its job at once, and a key that is on is blue;
 * there is no Save. Sound comes first because it is what people come here for.
 *
 * The lines that used to explain each setting are what a screen reader says after its name.
 * Only Help improve needs its explanation read, so it opens a window. Deleting the account
 * is the last thing on the page.
 */

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AccountSheet } from "../components/AccountSheet";
import { ContentColumn } from "../components/ContentColumn";
import { DANGER, DarkKey } from "../components/DarkKey";
import { DeleteAccountWindow } from "../components/DeleteAccountWindow";
import { DiceStylePicker } from "../components/DiceStylePicker";
import { FeedbackSheet } from "../components/FeedbackSheet";
import { HelpImproveWindow } from "../components/HelpImproveWindow";
import { HomePiece } from "../components/HomePiece";
import { LanguageSheet } from "../components/LanguageSheet";
import { PageHead, PAGE_SIDE } from "../components/PageHead";
import { PanelKey } from "../components/PanelKey";
import { PROBLEM } from "../components/SetupParts";
import { TableBackground } from "../components/TableBackground";
import { VolumeKey } from "../components/VolumeKey";
import { APP_VERSION } from "../lib/appVersion";
import { describeAdsDiagnostics } from "../lib/ads/diagnostics";
import { adsDiagnostics, adsPrivacyRequired, showAdsPrivacyOptions, subscribeAdsReady } from "../lib/ads/provider";
import { cancelBonusReminder, scheduleBonusReminder } from "../lib/bonusReminder";
import { flagEmoji } from "../lib/flags";
import { PICTURE_SIZE, type HomePicture } from "../lib/homeArt";
import { inRows, panelFit, PANEL_TOP } from "../lib/panel";
import { registerForPush, unregisterPush } from "../lib/push";
import { playSound } from "../lib/sound";
import { useLayout } from "../lib/useLayout";
import { useFullMotion } from "../lib/useMotion";
import { getMyProfile, setCountryShown, setProductAnalyticsConsent } from "../net/api";
import { useNav } from "../store/navStore";
import { useSettings } from "../store/settingsStore";
import { useWallet } from "../store/walletStore";
import { font, palette, space } from "../theme";
import { LOCALE_NAMES, useLocale, useT } from "../i18n";

/** Shown when the player's flag is off or not known: a plain white one. */
const NO_FLAG = "\u{1F3F3}\uFE0F";

export function SettingsScreen() {
  const settings = useSettings();
  const [analyticsBusy, setAnalyticsBusy] = useState(false);
  const [analyticsError, setAnalyticsError] = useState(false);
  const [analyticsRetry, setAnalyticsRetry] = useState<boolean | null>(null);
  const changeAnalytics = async (enabled: boolean) => {
    if (analyticsBusy) return;
    setAnalyticsBusy(true); setAnalyticsError(false); setAnalyticsRetry(null);
    if (!enabled) settings.setAnalytics(false);
    try { await setProductAnalyticsConsent(enabled); settings.setAnalytics(enabled); }
    catch { setAnalyticsError(true); setAnalyticsRetry(enabled); }
    finally { setAnalyticsBusy(false); }
  };
  // My flag (0083). Undefined until the server answers: the key waits, grey. Null when it
  // can't say, or on a server without the column: no key, rather than one that lies.
  const [countryShown, setCountryShownState] = useState<boolean | null | undefined>(undefined);
  const [country, setCountry] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void getMyProfile().then((p) => {
      if (!live) return;
      setCountryShownState(p?.countryShown ?? null);
      setCountry(p?.country ?? null);
    });
    return () => {
      live = false;
    };
  }, []);
  const changeCountryShown = async (shown: boolean) => {
    const before = countryShown;
    setCountryShownState(shown);
    if (!(await setCountryShown(shown))) return setCountryShownState(before);
    // Hiding the flag wiped it, and showing it again is when the server fills it in.
    if (shown && !country) setCountry((await getMyProfile())?.country ?? null);
  };
  const privacyRequired = useSyncExternalStore(subscribeAdsReady, adsPrivacyRequired, adsPrivacyRequired);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyError, setPrivacyError] = useState(false);
  const fullMotion = useFullMotion();
  const push = useNav((s) => s.push);
  const pop = useNav((s) => s.pop);
  const { height, scale } = useLayout();
  const fit = panelFit({ height, scale });
  const t = useT();
  const activeLocale = useLocale((s) => s.locale);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  // What the ad stack last said (lib/ads/diagnostics), read when revealed —
  // a snapshot, so long-press again to refresh it.
  const [adsReport, setAdsReport] = useState<string[] | null>(null);

  const openAdPrivacy = async () => {
    setPrivacyBusy(true);
    setPrivacyError(false);
    try { setPrivacyError(!await showAdsPrivacyOptions()); }
    finally { setPrivacyBusy(false); }
  };

  const same = { height: fit.key, art: fit.keyArt, scale };
  const piece = (name: HomePicture) => <HomePiece name={name} width={(fit.keyArt * PICTURE_SIZE[name][0]) / PICTURE_SIZE[name][1]} />;
  const keys = [
    <PanelKey key="buzz" {...same} picture={piece("buzz")} label={t("settings.haptics")} hint={t("settings.hapticsHint")} on={settings.hapticsOn} onPress={() => settings.setHaptics(!settings.hapticsOn)} />,
    // On or off over a preference with three states. It says what the app is ACTUALLY doing,
    // so on a phone we judged slow it already reads off, and pressing it pins the choice.
    // There is no way back to "auto" from here, and that is fine: once someone has an
    // opinion, it should be the one that counts.
    <PanelKey key="moves" {...same} picture={piece("moves")} label={t("settings.animations")} hint={t(fullMotion ? "settings.animationsFull" : "settings.animationsReduced")} on={fullMotion} onPress={() => settings.setMotionPref(fullMotion ? "reduced" : "full")} />,
    <PanelKey
      key="invites"
      {...same}
      picture={piece("letter")}
      label={t("settings.invites")}
      spoken={t("settings.notificationsInvites")}
      hint={t("settings.notificationsHint")}
      on={settings.pushOn}
      onPress={() => {
        const on = !settings.pushOn;
        settings.setPush(on);
        // Registration is what actually starts/stops delivery; the
        // stored flag alone would leave a live token behind.
        void (on ? registerForPush() : unregisterPush());
      }}
    />,
    <PanelKey
      key="bonus"
      {...same}
      picture={piece("bell")}
      label={t("settings.bonusReminder")}
      hint={t("settings.bonusReminderHint")}
      on={settings.bonusRemindersOn}
      onPress={() => {
        const on = !settings.bonusRemindersOn;
        settings.setBonusReminders(on);
        // Scheduled on the device, so turning it on has to re-arm the
        // reminder from what the wallet already knows — waiting for the
        // next refresh would silently skip a day.
        const w = useWallet.getState();
        void (on ? scheduleBonusReminder(w.bonusClaimable, w.streakDay) : cancelBonusReminder());
      }}
    />,
    ...(countryShown === null
      ? []
      : [
          <PanelKey
            key="flag"
            {...same}
            picture={
              <Text allowFontScaling={false} style={{ fontSize: fit.keyArt * 0.8 }}>
                {(countryShown && flagEmoji(country)) || NO_FLAG}
              </Text>
            }
            label={t("settings.myFlag")}
            spoken={t("settings.showCountry")}
            hint={t("settings.showCountryHint")}
            on={countryShown ?? false}
            waiting={countryShown === undefined}
            onPress={() => void changeCountryShown(!countryShown)}
          />,
        ]),
    <PanelKey key="help" {...same} picture={piece("bars")} label={t("settings.helpImprove")} spoken={t("settings.analytics")} on={settings.analyticsOn} opens onPress={() => setHelpOpen(true)} />,
  ];
  const doors = [
    <PanelKey key="language" {...same} picture={piece("globe")} label={t("settings.language")} detail={LOCALE_NAMES[activeLocale]} onPress={() => setLanguageOpen(true)} />,
    <PanelKey key="rules" {...same} picture={piece("book")} label={t("settings.howToPlay")} onPress={() => push("howToPlay")} />,
    <PanelKey key="feedback" {...same} picture={piece("write")} label={t("settings.feedback")} spoken={t("settings.sendFeedback")} onPress={() => setFeedbackOpen(true)} />,
    ...(privacyRequired ? [<PanelKey key="ads" {...same} picture={piece("adScreen")} label={t("settings.adPrivacy")} disabled={privacyBusy} onPress={() => void openAdPrivacy()} />] : []),
  ];

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.tableBlue }}>
      <TableBackground />
      <ContentColumn style={{ flex: 1, paddingTop: PANEL_TOP }}>
        <PageHead title={t("settings.title")} onBack={pop} />
        <SafeAreaView edges={["bottom"]} style={{ flex: 1 }}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: fit.gap, paddingHorizontal: PAGE_SIDE }}>
            <View style={{ flexDirection: "row", gap: fit.gap }}>
              <VolumeKey
                picture="sound"
                label={t("settings.soundEffects")}
                hint={t("settings.soundEffectsHint")}
                on={settings.soundOn}
                onToggle={settings.setSound}
                value={settings.soundVolume}
                onChange={settings.setSoundVolume}
                // A sound you can't hear while dragging is one you have to leave Settings to
                // judge. Music needs no example: it is already playing.
                onCommit={() => playSound("tap")}
                height={fit.volume}
                art={fit.volumeArt}
                scale={scale}
              />
              <VolumeKey
                picture="music"
                label={t("settings.music")}
                hint={t("settings.musicHint")}
                on={settings.musicOn}
                onToggle={settings.setMusic}
                value={settings.musicVolume}
                onChange={settings.setMusicVolume}
                height={fit.volume}
                art={fit.volumeArt}
                scale={scale}
              />
            </View>
            <Rows gap={fit.gap}>{keys}</Rows>
            <DiceStylePicker height={fit.dice} die={fit.die} gap={fit.gap} scale={scale} />
            <Rows gap={fit.gap}>{doors}</Rows>
            {privacyError ? (
              <Text accessibilityRole="alert" style={{ fontFamily: font.medium, fontSize: 14 * scale, color: PROBLEM, textAlign: "center" }}>{t("settings.adPrivacyError")}</Text>
            ) : null}
            <DarkKey label={t("account.deleteAccount")} height={fit.remove} scale={scale} color={DANGER} onPress={() => setDeleting(true)} />
            {/* Long-press: the ad diagnostics. Unlabelled on purpose — it is for
                reading why ads are not showing on a real phone, not for players. */}
            <Pressable
              onLongPress={() => setAdsReport(describeAdsDiagnostics(adsDiagnostics()))}
              delayLongPress={800}
              hitSlop={{ bottom: 14, left: 40, right: 40 }}
              style={{ minHeight: fit.version - fit.gap, alignSelf: "center", justifyContent: "center", marginBottom: space.xs }}
            >
              <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: font.medium, fontSize: 13 * scale, color: palette.mutedSteel, textAlign: "center" }}>Ludo {APP_VERSION}</Text>
              {adsReport ? (
                <Text selectable style={{ fontFamily: font.mono, fontSize: 11, color: palette.mutedSteel, marginTop: space.xs }}>
                  {adsReport.join("\n")}
                </Text>
              ) : null}
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </ContentColumn>

      {feedbackOpen ? <FeedbackSheet onClose={() => setFeedbackOpen(false)} /> : null}
      {languageOpen ? <LanguageSheet onClose={() => setLanguageOpen(false)} /> : null}
      {helpOpen ? (
        <HelpImproveWindow
          on={settings.analyticsOn}
          onChange={(on) => void changeAnalytics(on)}
          failed={analyticsError}
          onRetry={analyticsRetry === null ? null : () => void changeAnalytics(analyticsRetry)}
          busy={analyticsBusy}
          onClose={() => setHelpOpen(false)}
        />
      ) : null}
      {deleting ? (
        <DeleteAccountWindow
          onClose={() => setDeleting(false)}
          onSave={() => {
            setDeleting(false);
            setSaving(true);
          }}
          onDeleted={() => useNav.getState().reset("home")}
        />
      ) : null}
      {saving ? <AccountSheet initialMode="save" onClose={() => setSaving(false)} /> : null}
    </SafeAreaView>
  );
}

/** Keys side by side, three to a row. */
function Rows({ gap, children }: { gap: number; children: ReactNode[] }) {
  let next = 0;
  return inRows(children.length).map((count, i) => {
    const row = children.slice(next, (next += count));
    return <View key={i} style={{ flexDirection: "row", gap }}>{row}</View>;
  });
}
