# A Board That Holds Still Implementation Plan

**Goal:** Nothing on the game screen moves unless the player moves it, the windows that start a game fade into the next screen, and the wheel's progress line can be read.

**Architecture:** What to say under the board is a pure function; a small component draws it in a box of fixed height. The tray's place and how far the game gives way are pure functions in layout.ts, fed by measured layouts and run on the UI thread.

**Tech Stack:** React Native 0.88, Reanimated 4, Skia, vitest.

**Spec:** docs/superpowers/specs/2027-01-02-board-holds-still-design.md

## Global Constraints

- JavaScript only, nothing native: it has to reach the 1.3.5 and 1.3.6 apps as an update.
- No lineHeight on any text here: Android drops the last word of Hindi, Nepali and Bengali lines.
- Every new or changed line in all seven languages.
- Player-facing words never mention quick-match opponents.
- Phones and tablets.

## Review Focus

- The longest line (the bot is playing for you) on a 360 point phone, in every language: one line, not cut (Task 1, checked on screen).
- The board changes size or the phone rotates while the tray is open: the game still clears it (Task 3, values come from live layouts).
- Chat opened from the tray: the game goes from one lift to the other without dropping down first (Task 3).
- A very short Android phone with a button bar (360 x 592): the game never shrinks below 70% (Task 3 test).
- Reduce Motion on: windows and the tray still open and close (Task 4, checked on screen).

---

### Task 1: The line under the board

**Files:** create `src/lib/statusLine.ts`, `src/components/StatusLine.tsx`, `__tests__/statusLine.test.ts`; modify `src/lib/projection.ts`, `src/store/onlineStore.ts`, `src/store/gameStore.ts`, `src/components/GameView.tsx`, the three game screens, seven locales; tests `projection`, `rollCue`, `gameStore`.

**Interfaces:** `statusLine(input): { text: StatusText; loud: boolean; mine: boolean }` picks, in order: the first-roll cue, the Frenzy hint, news, the player's own next step, a note, nothing. `Projection.news: string | null` and `news` in both stores.

- [ ] Tests: each of those cases, in that order; nothing at all on somebody else's turn; `project()` gives news for a busted six, a finished seat and a win, and null otherwise.
- [ ] Implement; the box is 28 points times the tablet scale, one line, in landscape three lines.
- [ ] `status.busted` and a shorter `game.autopilot` in seven languages; remove words nobody uses any more.
- [ ] Commit.

### Task 2: The connection note floats

**Files:** `src/components/GameView.tsx`; test in `statusLine.test.ts`.

- [ ] Test: the note is drawn in a box that takes no room.
- [ ] Implement, commit.

### Task 3: The tray makes room

**Files:** `src/lib/layout.ts`, `src/components/ReactionBar.tsx`, `src/components/GameView.tsx`; test `layout.test.ts`.

**Interfaces:** `trayCell(height): number`, `trayHeight(cell, columns)`, `traySpace({ areaTop, areaHeight, gameTop, gameHeight, footer, tray }): { up: number; scale: number }` (a worklet).

- [ ] Tests on real screens: iPhone SE, 360 x 640 with and without a button bar, iPhone 18 Pro, Pro Max, iPad: the game's bottom edge ends above the tray, its top never leaves the safe area, a game that already clears the tray does not move, scale is 1 wherever sliding is enough and never under 0.65.
- [ ] Implement; landscape keeps the tray in the rail. Commit.

### Task 4: Windows that start a game fade into it

**Files:** create `src/lib/screenMotion.ts` (the four transitions from `ScreenStack.tsx`); modify `ScreenStack.tsx`, `RaisedWindow.tsx` (`fades?: boolean`), `SetupSheet.tsx`.

- [ ] Move the transitions unchanged; `fades` swaps the closing movement for `focusOut`. Commit.

### Task 5: The wheel's progress line

**Files:** `src/lib/spinLayout.ts`, `src/components/SpinWindow.tsx`; test `spinLayout.test.ts`.

**Interfaces:** `SpinLayout` gains `lampScale`, `streakText`, `lampsHeight`.

- [ ] Test on every screen in the file: lamps and text fit between the wheel and the note with at least 8 points above, and the dots fit the window's width.
- [ ] Implement, commit.

### Task 6: Check it all

- [ ] Type check, all app tests.
- [ ] Simulator: one round on iPhone with mixed names, the board's place measured per frame; tray and wheel on iPhone SE, 18 Pro, iPad; landscape iPad; all seven languages for the longest lines; Android emulator for tray, line, window hand-over.
- [ ] Pull request.
