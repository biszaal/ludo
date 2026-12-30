/** The account is saved: which one it is, and the way out of it. */

import { useState } from "react";
import { DarkKey } from "./DarkKey";
import { DARK_KEY, PictureWindow, WindowProblem, WindowWords } from "./PictureWindow";
import { signOutToGuest } from "../lib/auth";
import { useLayout } from "../lib/useLayout";
import { useT } from "../i18n";

interface SignedInWindowProps {
  /** Null for some Apple accounts, which are safe without ever giving us one. */
  email: string | null;
  onSignedOut: () => void;
  onClose: () => void;
}

export function SignedInWindow({ email, onSignedOut, onClose }: SignedInWindowProps) {
  const t = useT();
  const { scale } = useLayout();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const signOut = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await signOutToGuest();
      onSignedOut();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <PictureWindow
      picture="safe"
      title={t("account.safe")}
      onClose={busy ? () => {} : onClose}
      footer={<DarkKey label={t("account.signOut")} height={DARK_KEY * scale} scale={scale} working={busy} onPress={() => void signOut()} />}
    >
      <WindowWords scale={scale}>{email ? t("account.signedInAs", { email }) : t("account.signedIn")}</WindowWords>
      <WindowWords scale={scale}>{t("account.backedUp")}</WindowWords>
      <WindowProblem scale={scale}>{failed ? t("common.somethingWentWrong") : null}</WindowProblem>
    </PictureWindow>
  );
}
