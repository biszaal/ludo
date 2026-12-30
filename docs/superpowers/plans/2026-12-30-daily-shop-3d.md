# Daily Bonus and Shop in 3D Implementation Plan

**Goal:** The daily bonus becomes a road the player's pawn walks home, and the shop becomes picture tiles with a buy window and a Preview of the player's own table.

**Architecture:** The raised card of the game windows becomes a part of its own (`RaisedWindow`). Everything that decides (the road, window sizes, set offers, where things stand on the preview table) is pure and tested in Node; components only draw it. Owning, buying and putting in use live in one hook that the shop, Preview and Customize share.

**Tech Stack:** React Native 0.88, Skia, Reanimated 4, zustand, vitest, headless Chrome for the pictures.

**Spec:** docs/superpowers/specs/2026-12-30-daily-shop-3d-design.md

## Global Constraints

- The four game windows and Customize look exactly as before, pixel by pixel.
- Prices, sets, what is for sale, item order, daily amounts, messages and confirmations stay as they are.
- Nothing covers a shop picture and nothing is greyed out. Nothing moves by itself. Reduced motion moves nothing.
- Text on squares, tiles and keys reaches 4.5 to 1.
- iPhone SE (375 x 667) shows the daily bonus without scrolling.
- Images carry width, height and `fadeDuration={0}`. JavaScript and pictures only, nothing native.
- Every line in these windows comes from the seven locale files. No `lineHeight` on translated text.

## Review Focus

- The window opens before the wallet has loaded, or with no connection: no wrong promise, and a way to try again (Task 3).
- Closing the bonus window during the claim, the hop or the coins: nothing breaks, the reminder still asks once (Task 4, pretend server).
- The server changes the number of days, or puts the gems on another day: the road still draws (Task 3 test).
- A set bought while the item list is stale: both pieces are the player's at once (Task 5 test).
- The item being previewed becomes the player's or leaves the catalog while Preview is open: no price of 0 is offered (Task 5 test).

---

### Task 1: Pictures

**Files:** Modify `scripts/home3d/shader.glsl`, `scripts/home3d/render.mjs`, `src/lib/homeArt.ts`, `src/render/homeImages.ts`; 10 new and 2 larger files in `assets/images/home`; Test `__tests__/homeArt.test.ts`

**Produces:** `HomePicture` gains `day1`..`day6`, `gems1`..`gems3`, `adScreen`; `dayPicture(day)`, `gemPicture(index, count)`.

- [ ] Tests: `dayPicture(1)` is day1, 6 and above day6; `gemPicture` gives gems1 first, gems3 last, gems2 between. Port the models, render, record sizes. Pass, commit.

### Task 2: The raised window

**Files:** Create `src/components/RaisedWindow.tsx`; Modify `src/components/SetupSheet.tsx`

**Produces:** `RaisedWindow { title, onClose, scale, gap, padBottom, padTop, art?: { node, height, inside }, corner?, over?, footer?, keyboardAvoiding?, scrollRef?, children }`. `corner` is drawn beside the card and never cut by it; `over` covers the whole screen and takes no presses.

- [ ] Move the card over, SetupSheet passes its picture. Type check, `setupWindow` tests, commit. Pixel comparison in Task 9.

### Task 3: The road

**Files:** Create `src/lib/dailyRoad.ts`; Test `__tests__/dailyRoad.test.ts`

**Produces:**
- `dailyRoad(wallet: { streakDay, bonusClaimable }, economy, gemsEnabled): DailyRoad` with `days: { day, coins, gems, state: "done" | "today" | "later" }[]`, `pawn` (0 is the yard), `home`, `claim: Prize | null`, `tomorrow: Prize | null`.
- `roadFit({ width, height, top, bottom, scale, days }): RoadFit` with `slim`, `inner`, `square: { w, h }`, `spots: { x, y }[]`, `road: { x, y }[]`, `roadHeight`, `gap`, `key`, `padTop`, `padBottom`, `estimate`, `room`.

- [ ] Tests: every banked day 0 to 7, claimable and not (states, pawn, claim, tomorrow); gems only on the claim that arrives at the gem day, never at rest there, never with gems off; tomorrow agrees with `tomorrowsBonus`; 5 and 10 day ladders and another gem day; squares inside `inner` and not touching on every screen; SE fits. Fail, implement, pass, commit.

### Task 4: The daily bonus window

**Files:** Modify `src/components/DailyBonusSheet.tsx`, `src/screens/HomeScreen.tsx`, seven locales; Create `src/components/RoadSquare.tsx`, `src/components/HoppingPawn.tsx`

**Consumes:** Tasks 1 to 3, `RewardFlight`, `PushPromptOffer.onClaim()`.
**Produces:** `DailyBonusSheet { onClose, pills?: () => PrizePoints, onLand?: (kind) => void }`.

- [ ] The claim code stays word for word except what follows a success: hold the old road, hop to the day in the answer, then show the new road, cheer, coins. Ask for reminders after the window has closed, if anything was claimed. Type check, tests, commit.

### Task 5: Shared shop rules

**Files:** Create `src/lib/useCosmetics.ts`; Modify `src/lib/cosmetics.ts`, `src/store/entitlementsStore.ts`, `src/components/CosmeticsBrowser.tsx`, `AvatarSwatch.tsx`, `ThemeSwatch.tsx`, `DiceSwatch.tsx`; Test `__tests__/cosmetics.test.ts`, `__tests__/entitlementsStore.test.ts`

**Produces:**
- `setOffer(category, item, catalog): { other: "board" | "dice", item, price, saving } | null` and `itemStatus(category, item, equipped, catalog): "inUse" | "yours" | { price, currency } | null` in `cosmetics.ts`, `catalog = { owned, prices, currencies }`.
- `useCosmetics(): { catalog, view, refresh, equipped, equip, buy, buying, funds }`; `buy(category, item, withSet)` resolves to an error message or null, and puts what was bought in use.
- `useEntitlements.buy("set.x")` marks `theme.x` and `dice.x` owned too.

- [ ] Tests for the four produced rules, including no offer when the other half is owned or not for sale, and `null` status for something not in the catalog. Fail, implement; `CosmeticsBrowser` keeps only the locker. Pass, commit.

### Task 6: The shop

**Files:** Create `src/components/ShopBrowser.tsx`, `src/components/ShopTile.tsx`, `src/components/Price.tsx`; Modify `src/screens/ShopScreen.tsx`, `src/components/GemsSection.tsx`, locales; Delete `src/components/GemRow.tsx`, `src/components/GemHoard.tsx` when nothing uses them

**Produces:** `ShopTile { category, item, status, width, scale, onPress(item) }` (memo); `Price { price, currency, size }`; `ItemPicture { category, id, size }`.

- [ ] Tabs, count line, tiles, skeleton, load failure, Gems tab with the same handlers. Type check, tests, commit.

### Task 7: Buying

**Files:** Create `src/components/BuyWindow.tsx`; Delete `src/components/PriceTag.tsx`; locales

**Produces:** `BuyWindow { category, item, withSet, onWithSet, onPreview, onGetCoins, onGetGems, onClose }`.

- [ ] Item on top, set switch, have and after, Preview and Unlock, error above the buttons. Type check, commit.

### Task 8: Preview

**Files:** Create `src/lib/tableScene.ts`, `src/components/PreviewTable.tsx`; Test `__tests__/tableScene.test.ts`; locales

**Produces:** `tableScene(width, height, focus): { board, table: Place, die: Place, avatar: Place }`, `Place = { x, y, size, scale }`, `focus = CosmeticCategory | "set"`; `PreviewTable { start: { category, item?, withSet }, onGetCoins, onGetGems, onClose }`.

- [ ] Tests: every piece inside its box for every focus on phone, SE and tablet; the die grows in dice, the avatar in avatars; the avatar never covers the die. Fail, implement, pass, commit.

### Task 9: Checks

- [ ] Full test suite in shards, type check, locale tests.
- [ ] Pixel comparison of the four game windows and Customize against the pop-ups branch.
- [ ] Real screenshots beside the approved preview: SE, large iPhone, iPad, Android; every tab; too few coins and gems; a set; 2D die; another board; Spanish and Hindi; very large text.
- [ ] Pretend server: a whole week and the day after, missed day, unanswered claim, double claim, buying, a set, a refused purchase, an exchange.
- [ ] Opening times before and after. Then show Bishal.
