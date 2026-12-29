import { cleanDisplayName, MAX_DISPLAY_NAME_LENGTH } from "../lib/displayName";
/**
 * Local player identity — display name, avatar and dice skin, persisted on
 * device. Used for local games and (from the online milestone) synced to the
 * Supabase profiles table so friends see it in the lobby — and, for the dice
 * skin, see it on the board whenever this player rolls.
 *
 * Every device mints a random guest handle ("guest362829") once and falls back
 * to it whenever no name is set — never a placeholder like "You", which used to
 * sync to the server and label every seat "You" on everyone's screen.
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { kvStorage } from "../lib/storage";
import type { FirstGamePayout, FirstGameStage } from "../lib/firstGameFlow";
import { firstRollDoneOnUpdate } from "../lib/rollCue";
import { randomFreeAvatar } from "../render/avatars";

export const MAX_NAME_LENGTH = MAX_DISPLAY_NAME_LENGTH;

export function makeGuestName(): string {
  return `guest${Math.floor(100000 + Math.random() * 900000)}`;
}

interface ProfileState {
  displayName: string;
  /** This device's permanent fallback identity, minted on first launch. */
  guestName: string;
  avatarId: string;
  /** Equipped dice skin id; "classic" inherits the board theme and needs no
   *  entitlement. Synced to profiles.dice_skin the same way avatarId is. */
  diceSkinId: string;
  /**
   * Has this device been offered the first-run name prompt yet?
   *
   * Set by ChooseNameScreen whether the player names themselves OR skips, so
   * the prompt is a one-time thing and never nags. Existing installs are
   * migrated to `true` — someone already playing must not be stopped by an
   * onboarding screen on their next update.
   */
  namePromptSeen: boolean;
  /**
   * When this device last asked the player to secure their guest account, and
   * how many times it ever has. The rule that reads them is lib/savePrompt.ts;
   * they live here because they describe this device's relationship with the
   * player, exactly as namePromptSeen does.
   *
   * NOT migrated to "already asked" the way namePromptSeen was, and the
   * difference matters: an existing player who has never linked an account is
   * precisely who this is for. They are the ones holding balances, and the ones
   * August stranded.
   */
  savePromptAt: number | null;
  savePromptCount: number;
  /**
   * Has this device shown the welcome intro, or decided it is not for this
   * player? (lib/firstGame.ts) Not migrated: an existing install defaults to
   * false and is retired the moment its stats or its account show a game.
   */
  introSeen: boolean;
  /**
   * Has Home opened the first-game spin by itself? It does that once, the
   * first time it finds the spin owed (a player's first finished game), as
   * the reward moment; after that the tile's badge is the only nudge. Not
   * migrated: an existing install defaults to false, so a player who never
   * claimed theirs gets the one automatic opening too.
   */
  firstSpinShown: boolean;
  /**
   * Where this phone is with the welcome gift (lib/firstGameFlow.ts):
   * "none" until a brand-new player leaves the intro, "playing" while it is
   * on offer, "owed" back on Home with nothing finished, "reward" once a game is
   * finished and the reward and name steps are owed,
   * "done" for good. Not migrated: an existing install reads "none" and is
   * retired by the intro rule before it can ever move.
   */
  firstGameStage: FirstGameStage;
  setFirstGameStage: (stage: FirstGameStage) => void;
  /**
   * What the welcome gift paid, kept from the moment the claim is answered
   * (when the first game finishes) until Home shows it. Null when nothing is
   * waiting to be shown. Not migrated: a stored profile without it reads null,
   * and Home then claims an owed reward itself, as before.
   */
  firstGamePayout: FirstGamePayout | null;
  /**
   * Has this phone's player ever tapped a die to roll (lib/rollCue.ts)? Until
   * then their own die pulses and the roll line is loud. Migrated in v5: a
   * stored profile past the intro with no first game under way is a player
   * who has rolled before.
   */
  firstRollDone: boolean;
  markFirstRollDone: () => void;
  setName: (name: string) => void;
  markNamePromptSeen: () => void;
  markIntroSeen: () => void;
  markFirstSpinShown: () => void;
  markSavePromptShown: (at: number) => void;
  /** Back to never-asked — for a deliberate sign-out or account deletion, where
   *  the device is starting a new guest's life over. */
  resetSavePrompt: () => void;
  setAvatar: (id: string) => void;
  setDiceSkin: (id: string) => void;
}

const initialGuestName = makeGuestName();

export const useProfile = create<ProfileState>()(
  persist(
    (set, get) => ({
      displayName: initialGuestName,
      guestName: initialGuestName,
      namePromptSeen: false,
      savePromptAt: null,
      savePromptCount: 0,
      introSeen: false,
      firstSpinShown: false,
      firstGameStage: "none",
      setFirstGameStage: (stage) => set({ firstGameStage: stage }),
      firstGamePayout: null,
      firstRollDone: false,
      markFirstRollDone: () => {
        if (!get().firstRollDone) set({ firstRollDone: true });
      },
      // A new phone only: a stored profile brings its own face and wins.
      avatarId: randomFreeAvatar(),
      diceSkinId: "classic",
      setName: (name) => {
        const trimmed = cleanDisplayName(name);
        set({ displayName: trimmed.trim().length === 0 ? get().guestName : trimmed });
      },
      markNamePromptSeen: () => set({ namePromptSeen: true }),
      markIntroSeen: () => set({ introSeen: true }),
      markFirstSpinShown: () => set({ firstSpinShown: true }),
      markSavePromptShown: (at) =>
        set((st) => ({ savePromptAt: at, savePromptCount: st.savePromptCount + 1 })),
      resetSavePrompt: () => set({ savePromptAt: null, savePromptCount: 0 }),
      setAvatar: (id) => set({ avatarId: id }),
      setDiceSkin: (id) => set({ diceSkinId: id }),
    }),
    {
      name: "ludo-profile",
      version: 5,
      storage: createJSONStorage(kvStorage),
      // v1 had no guestName and defaulted displayName to the literal "You".
      // v2 had no namePromptSeen: anyone with a stored profile is an EXISTING
      // player, and the first-run prompt must not appear on their next update.
      migrate: (persisted, version) => {
        let p = persisted as Partial<ProfileState>;
        if (version < 2) {
          const guestName = makeGuestName();
          const unnamed = !p.displayName || p.displayName.trim().length === 0 || p.displayName === "You";
          p = { ...p, guestName, displayName: unnamed ? guestName : p.displayName };
        }
        if (version < 3) p = { ...p, namePromptSeen: true };
        // v4 adds the save-account prompt counters. Deliberately NOT seeded as
        // "already asked": an existing guest is the person most at risk here,
        // and silencing the prompt for exactly them would defeat it.
        if (version < 4) p = { ...p, savePromptAt: null, savePromptCount: 0 };
        // v5 adds the first-roll cue's flag: an existing player must not get
        // a "how to roll" pulse on their next update.
        if (version < 5) p = { ...p, firstRollDone: firstRollDoneOnUpdate(p) };
        return p as ProfileState;
      },
    },
  ),
);
