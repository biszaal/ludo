/**
 * Delete account. What it says and how often it asks comes from lib/deleteGuard: a guest is
 * told what they hold, offered to save the account instead, and asked twice, because nothing
 * can bring a guest account back.
 *
 * The white key never deletes. If deleting fails the window stays and says so.
 */

import { useEffect, useState } from "react";
import { View } from "react-native";
import { DANGER, DarkKey } from "./DarkKey";
import { DARK_KEY, PictureWindow, WHITE_KEY, WindowProblem, WindowWords } from "./PictureWindow";
import { WhiteKey } from "./WhiteKey";
import { deleteAccount, getIdentity } from "../lib/auth";
import { deleteGuard } from "../lib/deleteGuard";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { useWallet } from "../store/walletStore";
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
  const { gap } = windowArt({ height, scale });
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

  const key = WHITE_KEY * scale;
  return (
    <PictureWindow
      picture="you"
      title={t(sure ? "account.deleteForGoodTitle" : "account.deleteAccountTitle")}
      // On its way it can't be called back, so the window waits for the answer.
      onClose={busy ? () => {} : onClose}
      footer={
        <View style={{ gap }}>
          <WindowProblem scale={scale}>{problem}</WindowProblem>
          {guard.offerSave && !sure ? (
            <WhiteKey height={key} label={t("account.saveInstead")} textSize={18 * scale} onPress={onSave} />
          ) : (
            <WhiteKey height={key} label={t("account.keepAccount")} textSize={18 * scale} disabled={busy} onPress={onClose} />
          )}
          <DarkKey label={t(sure ? "account.deleteForGood" : "common.delete")} height={DARK_KEY * scale} scale={scale} color={DANGER} working={busy} onPress={() => void remove()} />
        </View>
      }
    >
      <WindowWords scale={scale}>{sure ? t("account.deleteForGoodBody") : guard.message}</WindowWords>
    </PictureWindow>
  );
}
