# Game Pop-ups in 3D Implementation Plan

**Goal:** Quick match, Play with friends, Vs AI and Pass & play become one matching raised window with 3D picture tiles and the section's picture on top.

**Architecture:** `Sheet` gains `art` and `footer` for centred windows. A pure module sizes the tiles so each window fits its screen. Fixed pieces are pictures from `scripts/home3d`; the board, pawns and die are drawn live from what the player owns.

**Tech Stack:** React Native 0.88, Skia, Reanimated 4, vitest, headless Chrome for the pictures.

**Spec:** docs/superpowers/specs/2026-12-30-game-popups-3d-design.md

## Global Constraints

- Every control and rule of today's windows stays; onlineModes decides whether the Mode row shows.
- Windows that don't pass `art` look exactly as before.
- White text on the chosen blue reaches 4.5:1 where it sits.
- iPhone SE (375 x 667) shows every window without scrolling, except with house rules open.
- Images carry both width and height and `fadeDuration={0}`. JavaScript and pictures only, nothing native.
- Two new words, in all seven languages: `mode.classicShort` "All four home", `mode.blitzShort` "First one home".

## Review Focus

- Keyboard up on a small phone: code boxes and Join stay on screen (Task 4, checked on SE and Android).
- Pasting "ab-12x" or lower case into the code: four clean capitals (Task 3 test).
- Fewer coins than the cheapest entry on the smallest phone: PLAY still visible (Task 1 test).
- Very narrow phone (320 wide): four entry tiles and the code row fit their width (Task 1 test).
- Config sends one mode or a different number of entry tiers: rows still fill the width (Task 5).

---

### Task 1: Sizes

**Files:** Create `apps/mobile/src/lib/setupWindow.ts`; Test `apps/mobile/__tests__/setupWindow.test.ts`

**Interfaces — Produces:** `setupFit({ window, modes, broke, width, height, top, bottom, scale }): SetupFit` with `slim`, `gap`, `art` (0.6 to 1), `tile: { modeWide, modeTall, table, stake, roomStake, who }` (total heights), `estimate`, `room`; `ART: Record<SetupWindow, { w, h, up }>`; `codeRow(inner, scale): { box, gap, join }`.

- [ ] Tests: on every screen in Home's table each window's `estimate <= room` (broke and not); iPhone 15 Pro and larger are full size; opening the rules is not an input; `codeRow(252)` gives `join >= 84` and `box >= 34`. Run, see them fail.
- [ ] Implement: try full tiles, then slim, then slim with art 0.8, then 0.6; take the first that fits, else the last. Run, pass, commit.

### Task 2: Pictures

**Files:** Modify `scripts/home3d/shader.glsl`, `scripts/home3d/render.mjs`, `src/lib/homeArt.ts`, `src/render/homeImages.ts`; Create 13 files in `assets/images/home`; Test `__tests__/homeArt.test.ts` (it already checks every file's size against `PICTURE_SIZE`)

**Interfaces — Produces:** `HomePicture` gains `classic blitz frenzy free coins1 coins2 coins3 bots2 bots3 bots4 people2 people3 people4`; `stakePicture(index, count)`, `whoPicture(kind, count)`.

- [ ] Tests for `stakePicture` (0 is coins1, last is coins3, in between coins2) and `whoPicture`. Move the models over, render, record sizes, `vs`, `pass`, `room` at 440 px. Pass, commit.

### Task 3: Parts

**Files:** Modify `Slab.tsx`, `PlayCta.tsx`; Create `WhiteKey.tsx`, `PictureTile.tsx`, `SeatBoard.tsx`, `SetupArt.tsx`, `SetupParts.tsx`, `CodeField.tsx`, `src/lib/roomCode.ts`; Test `__tests__/roomCode.test.ts`

**Interfaces — Produces:** `Slab tone="table" | "tile" | "chosen"`; `WhiteKey { height, onPress, label, disabled?, children }`; `PictureTile { picture, label, detail?, height, wide?, mono?, selected, dimmed?, onPress, a11y?, role? }`; `cleanCode(text): string`, `canJoin(code): boolean`; `CodeField { value, onChange, box, gap, height }`.

- [ ] `cleanCode("ab-12x")` is "AB12"; `canJoin` false at 2, true at 3 and 4. Fail, implement, pass, commit.

### Task 4: The window

**Files:** Modify `Sheet.tsx`

**Interfaces — Produces:** `art?: { node, height, inside }`, `footer?: ReactNode`, `scrollRef?`.

- [ ] Without `art`, the rendered styles are untouched. With it: wrapper holds picture and card, both shrink for the keyboard, scrolling part runs edge to edge, fade while more is below. Commit.

### Task 5: The four windows

**Files:** Modify `ModePicker.tsx`, `QuickSetupSheet.tsx`, `RoomSheet.tsx`, `PlaySetupSheet.tsx`, `HomeScreen.tsx` if needed, seven locales; Delete `SelectTile.tsx`

- [ ] Rebuild each on the parts above, keep every handler. Type check and full tests. Commit.

### Task 6: Checks

- [ ] Real screens on iPhone SE, 18 Pro, iPad and Android; keyboard; rules; few coins; 2D die; other board; Spanish and Hindi; every other `Sheet` window; one game from each window and a join by code; opening time before and after. Record results in the spec, show Bishal.
