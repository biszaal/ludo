/**
 * The player's name. The first one is free, then it can be changed once, after a question.
 * The rules are nameState's (lib/accountCard.ts).
 *
 * Nothing is saved while it is being typed: 0030's trigger counts every rename, and saving
 * half a name would use up the one change.
 */

import { useEffect, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { Field } from "./Field";
import { PictureWindow, WHITE_KEY, WindowProblem, WindowWords } from "./PictureWindow";
import { WhiteKey } from "./WhiteKey";
import { nameState } from "../lib/accountCard";
import { cleanDisplayName } from "../lib/displayName";
import { windowArt } from "../lib/panel";
import { useLayout } from "../lib/useLayout";
import { isNameTaken, type MyProfile } from "../net/api";
import { confirm } from "../store/confirmStore";
import { MAX_NAME_LENGTH, useProfile } from "../store/profileStore";
import { useT } from "../i18n";

const CHECK_AFTER_MS = 600;

interface NameWindowProps {
  /** What the server has. Null when it couldn't be asked, which locks nothing. */
  mine: MyProfile | null;
  onSaved: (mine: MyProfile) => void;
  onClose: () => void;
}

export function NameWindow({ mine, onSaved, onClose }: NameWindowProps) {
  const t = useT();
  const { height, scale } = useLayout();
  const { gap } = windowArt({ height, scale });
  const displayName = useProfile((s) => s.displayName);
  const [typed, setTyped] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Closing it while the name is being checked saves nothing. */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const wanted = cleanDisplayName(typed ?? "").trim();
  const { current, guest, locked, claiming, spends } = nameState({ draft: wanted, edited: typed !== null, mine, displayName });
  const asking = claiming && wanted.length > 0;

  useEffect(() => {
    setTaken(false);
    if (!asking) return;
    let live = true;
    const timer = setTimeout(() => {
      void isNameTaken(wanted).then((is) => {
        if (live) setTaken(is);
      });
    }, CHECK_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [wanted, asking]);

  const save = async () => {
    if (!asking || taken || busy) return;
    Keyboard.dismiss();
    setBusy(true);
    // Asked again, because the answer to the last letter may still be on its way.
    const is = await isNameTaken(wanted);
    if (!open.current) return;
    setBusy(false);
    if (is) return setTaken(true);
    if (spends) {
      const sure = await confirm({
        title: t("account.changeUsernameTitle"),
        message: t("account.renameBody", { from: current, to: wanted }),
        confirmLabel: t("account.changeIt"),
        destructive: true,
      });
      if (!sure) return;
    }
    useProfile.getState().setName(wanted);
    // Shown as spent at once. profileSync reads it back and puts it right if the server refused.
    onSaved({ ...mine, displayName: wanted, nameChangedAt: spends ? new Date().toISOString() : (mine?.nameChangedAt ?? null) });
    onClose();
  };

  if (locked) {
    return (
      <PictureWindow picture="you" title={current} onClose={onClose}>
        <WindowWords scale={scale}>{t("account.nameUsedBody")}</WindowWords>
      </PictureWindow>
    );
  }
  return (
    <PictureWindow
      picture="you"
      title={t(guest ? "account.pickName" : "account.yourName")}
      onClose={onClose}
      keyboardAvoiding
      footer={
        <View style={{ gap }}>
          <WindowProblem scale={scale}>{taken ? t("account.nameTaken") : null}</WindowProblem>
          <WhiteKey height={WHITE_KEY * scale} textSize={18 * scale} label={t("account.saveUsername")} disabled={!asking || taken} working={busy} onPress={() => void save()} />
        </View>
      }
    >
      <WindowWords scale={scale}>{t(guest ? "account.pickNameBody" : "account.changeNameBody")}</WindowWords>
      <Field
        sunken
        accessibilityLabel={t("account.yourName")}
        // A guest's number is not a name to correct letter by letter, so their box starts empty.
        value={typed ?? (guest ? "" : current)}
        onChangeText={setTyped}
        focused={focused}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (wanted.length === 0) setTyped(null);
        }}
        placeholder={current}
        maxLength={MAX_NAME_LENGTH}
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        editable={!busy}
      />
    </PictureWindow>
  );
}
