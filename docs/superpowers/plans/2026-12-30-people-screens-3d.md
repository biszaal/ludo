# Friends, Account and Settings in 3D Implementation Plan

**Goal:** Settings becomes a control panel, Account a player card with four doors, Friends a table that friends sit down at.

**Architecture:** Three steps on three branches, each good enough to go out alone: Settings, Account, Friends. What decides (sizes, name rules, who sits where) is pure and tested in Node; components only draw it. Pages that become windows use `RaisedWindow`.

**Tech Stack:** React Native 0.88, Skia, Reanimated 4, zustand, vitest, headless Chrome for the pictures.

**Spec:** docs/superpowers/specs/2026-12-30-people-screens-3d-design.md

## Global Constraints

- What things do, their limits, amounts and confirmations stay as they are. Nothing on the server.
- Sizes and colours come from `Ludo previews/Friends, account and settings.html`.
- Text on keys, cards and rows reaches 4.5 to 1. Nothing moves by itself. Reduced motion moves nothing.
- Images carry width, height and `fadeDuration={0}`. JavaScript and pictures only, nothing native.
- Every line on these pages comes from the seven locale files. No `lineHeight` on translated text.
- The shop, the daily bonus and the four game windows look exactly as before, pixel by pixel.
- No step may show Delete account nowhere: it is in both places until step 2.

## Review Focus

- A deletion whose answer is lost: the app never says it failed when the account is gone, and never wipes the phone when it is not (Task 4 test).
- A signed-in player opening Account on a slow link: never offered to save an account that is already saved (Task 6 test).
- Pressing Play twice, or leaving Friends while the room opens: one room, one invitation each (Task 11 test, pretend server).
- A seated friend who is removed, blocked, or joins the room by themselves: no empty name and no second seat (Task 9 test).
- A friend's link opened from Home, from Friends, and during a game: the window opens once with the code looked up (Task 10, pretend server).

---

## Step 1: Settings (`feat/settings-3d`)

### Task 1: Pictures

**Files:** Modify `scripts/home3d/shader.glsl`, `scripts/home3d/render.mjs`, `src/lib/homeArt.ts`, `src/render/homeImages.ts`; 10 new files in `assets/images/home`; Test `__tests__/homeArt.test.ts` (its size check covers the new files)

**Produces:** `HomePicture` gains `sound`, `music`, `buzz`, `moves`, `letter`, `bell`, `bars`, `globe`, `book`, `write`.

- [ ] Port the models, render, record sizes. The size test passes, commit.

### Task 2: Sizes

**Files:** Create `src/lib/panel.ts`; Test `__tests__/panel.test.ts`

**Produces:** `panelFit({ width, height, scale }): PanelFit` with `slim`, `gap`, `volume`, `key`, `dice`, `link` and, for each, its `picture` height; `panelHeight(fit, { keys, doors })`; `inRows(count): number[]` (6 is 3 and 3, 5 is 3 and 2, 4 is 2 and 2, 3 is 3).

- [ ] Tests: everything fits without scrolling on a normal phone with 6 keys and 3 doors; heights are 144/103/110/46 there and 136/98/108/44 below 700 points; tablets are 1.3 times larger; `inRows`. Fail, implement, pass, commit.

### Task 3: The panel

**Files:** Create `src/components/PanelKey.tsx`, `src/components/VolumeKey.tsx`; Modify `src/components/VolumeSlider.tsx`, `src/components/DiceStylePicker.tsx`, `src/components/Slab.tsx`, `src/screens/SettingsScreen.tsx`, seven locales; Delete `src/components/SettingRow.tsx` when nothing uses it

**Produces:**
- `Slab` tone `lit` (`linear-gradient(#5B7BF0, #3551BE)`, under `#1A2963`).
- `PanelKey { picture: ReactNode, label, detail?, on?: boolean, hint?, height, art, scale, disabled?, onPress }`: a switch when `on` is given, a button otherwise.
- `VolumeKey { picture, label, hint, on, onToggle, value, onChange, onCommit?, height, art, scale }`.

- [ ] Every handler of today's screen stays word for word: push registration, bonus reminder, motion preference, flag with its way back, analytics with its error and Try again, ad privacy with its error, the ad report. My flag is grey and takes no press until the server has answered. Type check, tests, commit.

### Task 4: Deleting the account

**Files:** Create `src/components/DeleteAccountWindow.tsx`; Modify `src/lib/auth.ts`, locales; Test `__tests__/deleteAccount.test.ts`

**Produces:** `DeleteAccountWindow { onClose, onSave }`; `deleteAccount(): Promise<AuthResult>` returns `ok` also when the call failed but the account no longer exists (`getUser` answers `user_not_found`).

- [ ] Tests: refused, still there: `ok: false`, the phone keeps its identity; no answer and `getUser` fails for want of a connection: the same; no answer and `user_not_found`: `ok: true` and a new guest; plain success. Fail, implement, pass.
- [ ] The window: `deleteGuard`'s words, "Save my account instead" for a guest, a second question for a guest, the error above the keys, Home afterwards (`useNav.reset("home")`). Commit.

### Task 5: Checks for step 1

- [ ] Full test suite in shards, type check, locale tests.
- [ ] Screenshots beside the preview: small and normal iPhone, iPad, Android; keys on and off; flag unknown; help window; both delete questions and the failure; Spanish, Hindi, Urdu; very large text.
- [ ] Opening time before and after. Then show Bishal.

## Step 2: Account (`feat/account-3d`)

### Task 6: What Account knows

**Files:** Create `src/lib/accountCard.ts`; Test `__tests__/accountCard.test.ts`

**Produces:**
- `nameState({ draft, edited, mine, displayName }): { current, guest, locked, claiming, spends }`, the rules of today's screen moved unchanged.
- `accountDoor(identity, phase): "wait" | "failed" | "guest" | "saved"`.
- `gameTotals(totals): { games, wins, rate }`: Pass and play counts as games and never in `rate`.

- [ ] Tests: an untouched name is never "claiming"; a restored account whose phone still holds the guest name; first name free, second spends, third locked; `wait` and never `guest` before the answer. Fail, implement, pass, commit.

### Task 7: The windows of Account

**Files:** Create `src/components/LookWindow.tsx`, `src/components/NameWindow.tsx`, `src/components/GamesWindow.tsx`, `src/components/GameRow.tsx`; Modify `src/components/AccountSheet.tsx`, `src/screens/HomeScreen.tsx`, `src/components/ProfileChip.tsx`, `src/store/navStore.ts`, `src/components/ScreenStack.tsx`, pictures `cup`, `safe`, `clock`, locales; Delete `ProfileScreen.tsx`, `CosmeticsBrowser.tsx`, `StatsContent.tsx` and the swatches nothing else uses

**Produces:** `LookWindow { category, onClose }`, `NameWindow { onClose }`, `GamesWindow { onClose }`, `GameRow { record }`.

- [ ] `AccountSheet` keeps its props, steps and messages; the email form opens from its own key; the password box says 8 for a new password and nothing when signing in. Type check, tests, commit.

### Task 8: The player card

**Files:** Create `src/components/PlayerCard.tsx`; Modify `src/screens/AccountScreen.tsx`, locales. Website: `GameDeleteAccount.tsx`, `GamePrivacyPolicy.tsx` and its test, on its own branch.

- [ ] Card, four doors, last four games, See all. Delete account leaves this page. Checks as in Task 5, plus saving, signing in, signing out and a taken name against the pretend server. Show Bishal.

## Step 3: Friends (`feat/friends-3d`)

### Task 9: Who sits where

**Files:** Create `src/lib/friendTable.ts`; Test `__tests__/friendTable.test.ts`

**Produces:** `friendTable({ me, picked, friends, room }): { seats: ({ id, here } | null)[3], picked: string[], free: number, key: "add" | "hint" | "play" | "invite" | "full" }`, `room` null or the user ids in it; `sit(picked, id, free): string[] | "full"`.

- [ ] Tests: none to three picked; one to four people in the room; a picked friend who is no longer a friend, or is in the room now; a fourth is refused; standing up. Fail, implement, pass, commit.

### Task 10: The windows of Friends

**Files:** Create `src/components/PlayerWindow.tsx`, `src/components/AddFriendWindow.tsx`; Modify `src/store/friendsStore.ts`, `src/lib/invite.ts`, `src/store/navStore.ts`, `src/components/ScreenStack.tsx`, pictures `add`, `gift`, `seatRed`, `seatGreen`, `seatYellow`, `seatBlue`, `seatFree`, locales; Delete `PlayerProfileScreen.tsx`, `AddFriendScreen.tsx`

**Produces:** `viewPlayer(userId)` only sets who is shown and fetches; `closePlayer()`; `useFriends.adding: boolean`. A friend's link sets `pendingCode` and `adding` and goes to Friends.

- [ ] Every action and question of both pages, word for word. Type check, tests, commit.

### Task 11: The table

**Files:** Create `src/components/FriendsTable.tsx`, `src/components/FriendTile.tsx`; Modify `src/screens/FriendsScreen.tsx`, `src/components/InviteCard.tsx`, `src/store/friendsStore.ts`, locales; Test `__tests__/playWithFriends.test.ts`

**Produces:** `playWith(ids: string[]): Promise<void>` in the friends store: one room, then every invitation; a second call while the first runs does nothing.

- [ ] Tests: three friends make one room and three invitations; one failed invitation doesn't stop the others; no room, no invitation; two calls make one room. Fail, implement, pass, commit.
- [ ] Table, key, requests, list, sent, invite card, loading, failure, nobody yet. Checks as in Task 5, plus the pretend server list in the spec. Show Bishal.
