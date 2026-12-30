/**
 * Delete account. What it says and how often it asks comes from lib/deleteGuard: a guest is
 * told what they hold, offered to save the account instead, and asked twice, because nothing
 * can bring a guest account back.
 *
 * The white key never deletes. If deleting fails the window stays and says so.
 */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { DANGER, DarkKey } from "./DarkKey";
import { HomePiece } from "./HomePiece";
import { RaisedWindow } from "./RaisedWindow";
import { PROBLEM } from "./SetupParts";
import { WhiteKey } from "./WhiteKey";
import { deleteAccount, getIdentity } from "../lib/auth";
import { deleteGuard } from "../lib/deleteGuard";
import { PICTURE_SIZE } from "../lib/homeArt";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { useWallet } from "../store/walletStore";
import { font } from "../theme";
import { useT } from "../i18n";

interface DeleteAccountWindowProps {
  onClose: () => void;
  /** To saving the account instead. */
  onSave: () => void;
  onDeleted: () => void;
}

export function DeleteAccountWindow({ onClose, onSave, onDeleted }: DeleteAccountWindowProps) {
  const t = useT();
  const { height, scale } = useLayout();
  const { art, inside, gap, padTop, padBottom } = windowArt({ height, scale });
  // Unknown reads as a guest: the guarded way only adds a question, while the other could
  // let a guest delete with a single press.
  const [isGuest, setIsGuest] = useState(true);
  const coins = useWallet((s) => s.balance);
  const gems = useWallet((s) => s.gems);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void getIdentity().then(
      (who) => {
        if (live) setIsGuest(who.isGuest);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const guard = deleteGuard({ isGuest, coins, gems });

  const remove = async () => {
    if (guard.secondConfirm && !sure) return setSure(true);
    setProblem(null);
    setBusy(true);
    const res = await deleteAccount();
    setBusy(false);
    if (res.ok) onDeleted();
    else setProblem(res.error);
  };

  const [w, h] = PICTURE_SIZE.you;
  const key = 58 * scale;
  return (
    <RaisedWindow
      title={t(sure ? "account.deleteForGoodTitle" : "account.deleteAccountTitle")}
      // On its way it can't be called back, so the window waits for the answer.
      onClose={busy ? () => {} : onClose}
      scale={scale}
      gap={gap}
      padTop={padTop}
      padBottom={padBottom}
      art={{ node: <HomePiece name="you" width={(art * w) / h} />, height: art, inside }}
      footer={
        <View style={{ gap }}>
          {problem ? (
            <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5} style={{ fontFamily: font.medium, fontSize: 13.5 * scale, color: PROBLEM, textAlign: "center" }}>
              {problem}
            </Text>
          ) : null}
          {guard.offerSave && !sure ? (
            <WhiteKey height={key} label={t("account.saveInstead")} textSize={18 * scale} onPress={onSave} />
          ) : (
            <WhiteKey height={key} label={t("account.keepAccount")} textSize={18 * scale} disabled={busy} onPress={onClose} />
          )}
          <DarkKey label={t(sure ? "account.deleteForGood" : "common.delete")} height={52 * scale} scale={scale} color={DANGER} working={busy} onPress={() => void remove()} />
        </View>
      }
    >
      <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: font.medium, fontSize: 14.5 * scale, color: "#C3CBD8", textAlign: "center", marginHorizontal: 8, marginBottom: 4 }}>
        {sure ? t("account.deleteForGoodBody") : guard.message}
      </Text>
    </RaisedWindow>
  );
}
