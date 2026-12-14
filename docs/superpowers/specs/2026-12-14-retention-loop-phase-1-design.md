# Retention loop phase 1 (1.3.6): skin shop, 7-day streak, daily missions — design

Date: 2026-12-14. Product proposal approved in principle by Bishal on 14 Dec ("Good idea").
Status: **spec only, not started.** Building waits for the gates below and for Bishal's answers to the
decisions in section 15.

## Hard rules for this build

- **Do not start until 1.3.5 is live on both iOS and Android.** Then bump to **1.3.6** and nothing else. Never skip versions.
- **Every production change needs Bishal's explicit OK first:** merge, migration, edge deploy, OTA, store submission, and every remote-config flag switch. Never run `supabase db push --include-all`. Apply migrations one file at a time, in order.
- **Player-facing copy:** never mention quick-match bots or dice assistance. Never say "no real money". Use exactly: "Coins have no cash value and can't be cashed out." Spins stay free (nothing here adds a paid spin or puts a spin behind a purchase). Everything must work on phone and iPad.
- All three features ship **OFF** behind remote-config flags. Flipping any flag is Bishal's call.

## 1. The short version

Most of what was asked for **already exists**, so this upgrades live systems rather than building from scratch. Checked against the 1.3.5 code and by read-only SQL on production on 14 Dec:

- A coin shop with a catalog already sells 30 dice skins, 22 board themes, 34 avatars and 9 sets (coins or gems). Equipped dice already show to opponents online.
- A 7-day daily-bonus streak already exists (50 to 200 coins, 5 gems on day 7, resets if a UTC day is missed). It is not holding people: **327 of the 393 players who ever claimed it claimed exactly once.** Only 25 ever claimed twice. One account has reached day 7.
- There is **no** mission system, **no** exclusive/earn-only skin, **no** token-skin category, and **no** server-side record of offline games per player.

So phase 1 is:

1. **Shop:** make the existing shop reachable and tempting for a player who earns about 100 coins a day (a "Starter shelf", an "earn it" tile, "you can afford this now" nudges). Add exactly **one** new piece of art: the day-7 exclusive die.
2. **Streak:** keep the live claim maths untouched. Add the earn-only day-7 skin, a progress bar on Home, a tomorrow preview and clear reset copy.
3. **Missions:** new. 3 daily missions plus a bar reward, counting **online and offline** games, server-authoritative.

## 2. Goal and success metric

- **Goal:** give a new player a reason to come back tomorrow, and somewhere to spend what they earn.
- **Baseline (13 Dec, real accounts, Nepal days):** December D1 **8.1%** (7/86), D7 **2.2%** (1/46). Players who finished an online game: D1 **9.4%**. Online queuing fell from **50%** of new accounts (1 to 9 Dec) to **23%** (10 to 12 Dec). Many players only play offline.
- **Gate to phase 2 (1.3.7 chests plus win-streak flame):** D1 moves from about 9% toward 15%. With only 10 to 15 real signups a day, the concrete rule: after the flags have been on for **14 days**, with **at least 150 new accounts** in the post-launch cohort, **D1 at or above 13% and D7 at or above 4%**. If the cohort is smaller, report the numbers and the leading indicators (section 10) and let Bishal decide. Do not call a result on fewer than 100 accounts.
- **Guardrails:** online queue rate must not fall below 23%. Coins minted by this work must stay at or under 250 per active player per day. No rise in support or feedback complaints about rewards.

## 3. What already exists (reuse these, do not rebuild)

Base branch: the 1.3.x line is `feat/reward-spin` (PR #44 `feat/offline-play-counts` is rebased on it). **`master` is stale** (version 1.3.3, migrations only to 0094). Confirm the 1.3.5 release commit with Bishal and branch from that.

**Server (`supabase/`)**

- `functions/game/economy.ts`: `opDailyBonus` (streak, gem finale), `opShopBuy` (server price, debit then grant, refund on failure), `opEntitlementsGet`, `opConfig`, wallet ops. Constants `DAILY_BONUS_BASE=50`, `DAILY_STREAK_STEP=25`, `DAILY_STREAK_MAX=7`.
- `daily_bonus_claim(p_user,p_base,p_step,p_max)` (0033, fixed in 0039, `prev_streak_day` added in 0057). One transaction, UTC day, ext_id `daily:user:date`. The streak **clamps at 7** on purpose (0057): loyal players keep earning 200 a day, and the gem finale pays only on arrival (`prev_streak_day !== gemDay`).
- `wallets` (`balance, purchased_balance, last_bonus_on, streak_day, gems`), `wallet_txns` (unique `ext_id`), RPCs `wallet_apply` and `gem_apply` (service role only, replay-safe).
- `catalog` (sku, kind, price, currency, active), `entitlements` (user_id, sku, source), `profiles.dice_skin` plus trigger `enforce_dice_skin_ownership` (0014). `setParts()` for set purchases.
- **Config pattern:** `app_config` row `default`, JSON, deep-merged with a region row. Seed pattern in 0094 (`first_game_reward_config()`, seeded OFF, only if null). Server-only block pattern in 0086 and 0088 (`spin` plus `allowlistUserIds`, stripped from `opConfig`). Live on 14 Dec: `event.firstGameReward.enabled=true`, `spin.enabled=true` with a 3-account allowlist, `event.doubleDaily.enabled=false`.
- **Device pattern:** `functions/game/firstGameReward.ts`, `install.ts` (`deviceHash`), `device_record`, `user_devices`, `first_game_reward_devices` (not cascaded on account delete).
- **Staged-rollout pattern:** `spin_enabled(user)` (on for everyone or allowlisted test accounts).
- **Spin coupling to watch:** `spin_effective_streak` (0086) copies the streak rule with 7 hard-coded, and `spin_matches_finished` counts online finished games. **Do not change `daily_bonus_claim` semantics or `wallets.streak_day`**, or the spin tiers break.
- Router `functions/game/index.ts`, `LIMITS` and `rateOk` in `lib.ts`, `afterResponse()` for deferred work, `finish.ts settleIfFinished` (online match end), `turn.ts` (`Move.captures: string[]` exists in the engine).
- PR #44 (migration 0096, `offlinePlay.ts`): anonymous daily offline counts, not linked to accounts. **Keep it separate** (see privacy, section 12).

**App (`apps/mobile/src/`)**

- Shop: `screens/ShopScreen.tsx`, `components/CosmeticsBrowser.tsx` (Avatar/Board/Dice/Gems tabs, hero preview, BuySheet, equip), `lib/cosmetics.ts` (`sellableItems`, `ownedItems`), `store/entitlementsStore.ts`, `render/diceSkins.ts` (30 skins, `DiceSkinId`, `resolveDiceSkin` falls back to classic for unknown ids, so an older build never breaks on a new skin), `render/boardThemes.ts`.
- Streak: `components/DailyBonusSheet.tsx` (3/3/1 calendar), `components/DailyChestTile.tsx` (Home), `lib/economy.ts` (`dailyBonusLadder`, `nextDailyBonus`), `store/dailyBonusStore.ts`, `lib/bonusReminder.ts` plus `bonusSchedule.ts` (local "chest is ready" reminder, already built), `lib/pushPromptOffer.ts`.
- Config: `store/configStore.ts` (`AppConfig`, `DEFAULT_CONFIG`, `mergeConfig` **drops keys the build does not know**, so old builds ignore new blocks).
- Offline games: `store/gameStore.ts`, `store/frenzyStore.ts` (`botIds` tells vs-computer from pass and play), `lib/feedback.ts` (diffs GameState; knows captures, finishes, the mover), `lib/offlinePlayReport.ts` (PR #44; the pattern to copy), `store/statsStore.ts`.
- Layout: `lib/layout.ts` (`layoutTier`, `TABLET_MIN_SHORT_SIDE=700`, `contentMaxWidth` 600 on tablet, `uiScale` 1.3), `lib/useLayout.ts`, `components/ContentColumn.tsx`, the Home hub height budget in `HomeScreen.tsx`. `DESIGN.md §7` bans equal-card grids outside Home.
- i18n: 7 locales in `src/i18n/locales/` (en, bn, es, hi, ne, pt-BR, ur).

**Production facts (read-only SQL, 14 Dec 2026)**

- 918 wallets. **Median balance 500** (p10 400, p90 600). Starting balance is 500, so nobody earns their way up today.
- Daily-bonus claims: 393 players ever claimed. 327 once, 25 twice, 16 three times. Current streak_day: day 1 = 367 wallets, day 2 = 15, day 3 = 4, day 4 = 3, day 6 = 2, day 7 = 1.
- Coin shop: 112 purchases by 32 players. Cheapest coin dice: cherry and mint at 400. Then midnight 600, bubblegum 800, walnut 1,500, marble 2,000, neon 2,500, then gold 8,000 and up. Boards: night, sand and walnut at 600. Only **19 of 554** real profiles wear a dice skin.
- Opt-in analytics (`product_events`) holds almost nothing (one opted-in account). **Measure from server tables, not client analytics.**

These numbers come from the proposal and should be re-checked when the build is approved.

## 4. Feature A: skin shop (make the existing shop work)

**Player experience**

- **Starter shelf:** a pinned row at the top of the Shop's Dice and Board tabs (and the Customize locker), titled "Starter picks", showing the 10 items from `retention.shop.shelfSkus` (default below). Each tile shows the item, price, and either **Buy**, **Equip** or a gap line: "340 more coins". Tapping a gap line opens the Missions sheet (feature C) so the shop pulls players into earning.
- **Earn-only tile:** the day-7 die appears in Dice with a lock and "Keep a 7-day streak to unlock". Tapping opens the daily bonus calendar. It can never be bought.
- **"You can afford it" nudge:** after a mission or streak claim, if the balance now covers an unowned shelf item, show a small card once: "You can get Cherry dice now" with **Equip**-after-buy. At most once per day. This is the main conversion lever.
- **Visible to opponents:** equipped **dice** (and avatar) already show to every player online via `profiles.dice_skin` and offline for the human seat (`GameScreen diceSkinFor`). **Boards stay viewer-side only** (opponents do not see your board; seat colours must stay readable). **There is no token-skin category**, and pawns follow the board theme. Do not build one in 1.3.6 (decision 3).
- **How many skins:** the shelf is 10 existing items, so "8 to 10" is met with no new art. Only one new skin is drawn: the day-7 die. More art is phase 2 or later.

**Default shelf** (`retention.shop.shelfSkus`): `dice.cherry` 400, `dice.mint` 400, `dice.midnight` 600, `dice.bubblegum` 800, `dice.walnut` 1,500, `dice.marble` 2,000, `dice.neon` 2,500, `theme.night` 600, `theme.sand` 600, `theme.walnut` 600. **Do not change any existing price.** Skins are cosmetic only; nothing here may affect a match.

**Client:** new `components/StarterShelf.tsx`, edits to `CosmeticsBrowser.tsx`, `ShopScreen.tsx`, `store/entitlementsStore.ts` (read `earnOnly`), `lib/cosmetics.ts` (`shelfItems()`), `render/diceSkins.ts` (new skin, new optional field `acquire: "earn"`).

**Server:** `opEntitlementsGet` returns `earnOnly: [{sku, hint:"streak7"}]` when the streak flag is on for the caller. `opShopBuy` refuses earn-only rows ("Earn this one by keeping a 7-day streak.").

## 5. Feature B: 7-day streak (the claim maths stay as they are)

**Player experience**

- Days 1 to 6 keep today's coins (50, 75, 100, 125, 150, 175). **Day 7 pays 200 coins, 5 gems and the exclusive die once per account.** After that the streak stays at 7 and pays 200 a day (existing clamp; decision 8).
- **Home progress bar:** the daily chest tile gets a 7-segment bar and "Day 3 of 7" with the exclusive die's icon at the end. Unclaimed today: the open chest plus "+100". It stays one tile (see section 11).
- **Calendar sheet:** the day-7 cell shows the die preview ("Exclusive. Only from a 7-day streak"). Under the grid, the reset rule: "Miss a day and your streak starts over at day 1. A new day starts at 5:45 AM." (format the next UTC midnight in the player's local time using `nextResetAfter` in `bonusSchedule.ts`).
- **After a claim:** "Come back tomorrow for 75 coins. 6 days to the Solstice die." The reminder opt-in already fires from `PushPromptOffer.onClaim`; do not add notification work (timed chest notifications are 1.3.7).
- **Day-7 moment:** a celebration sheet with the die rolling, and **Equip now**.
- **Optional, only if under half a day of work:** at streak day 3, offer the existing save-account prompt (`lib/savePrompt.ts`): "Save your account so a new phone keeps your streak." 1,056 of 1,189 accounts are anonymous guests, and a reinstall loses the streak.

**Rules and anti-tamper**

- The server decides the day: UTC date from `now()` in `daily_bonus_claim`. The app never sends a date, so changing the phone clock cannot skip or repeat a day. Phone-clock use stays cosmetic (countdown text and the local reminder).
- The skin grant happens **inside `opDailyBonus`** only when this claim arrives at day 7 (`prev_streak_day !== 7`, same guard as the gems, 0057), is idempotent (primary key `(user_id, sku)`), and is checked against the flag again server-side.
- Existing accounts: anyone already at day 6 or 7 when the flag goes on gets the skin on their next arrival at day 7. The one account at day 7 today does not get it automatically.
- Never touch the finale gem logic or `daily_bonus_claim`. The skin is a second, separate grant.

## 6. Feature C: 3 daily missions (offline and online)

**Missions (defaults, all config):**

| Mission | Target | Coins |
| --- | --- | --- |
| Capture 2 tokens | 2 | 30 |
| Bring 1 token home | 1 | 30 |
| Finish 2 games | 2 | 40 |
| **Bar complete (all 3 claimed)** | 3 of 3 | **+100** |

Maximum **200 coins a day**. No gems. Resets at 00:00 UTC (show the local time). Same three missions for everyone in 1.3.6. Rotation is a later idea.

**What counts**

- **Online:** captures by your own tokens (`Move.captures`), your token reaching home, and a finished game you were still in (not one you left), same rule as `spin_matches_finished`.
- **Offline:** games vs the computer in Classic, Blitz and Frenzy. **Pass and play does not count by default** (one person can farm both sides; decision 5).
- Progress from both sources is added together and clamped to the target.

**Player experience**

- **Home:** a slim "Daily goals" strip under the chest and spin row: three pips and a bar, tap to open the sheet. Hidden on short screens by the hub budget, same as the presence row.
- **Missions sheet:** three rows with progress bars and a **Claim** button, the bar reward, the reset time, and the footer "Coins have no cash value and can't be cashed out."
- **Results screen:** small chips after a game: "+1 capture", "Goal done". Offline games fill the bars instantly (optimistic local progress). Coins are paid only after the server accepts, so a "Syncing" state shows when the phone is offline.
- A player with no network can still see progress fill; the claim waits for a connection.

**How offline games are reported (server-authoritative, bounded)**

- A new pure module `lib/missionTally.ts` watches the same game-store transitions as `feedback.ts` and `offlinePlayReport.ts` and tallies, for the human seat only: captures made, tokens brought home, finished or not, and the game's duration. Each game gets a client UUID made when it starts and stored with the tally so a retry cannot double count.
- `lib/missionReport.ts` (wiring like `offlinePlayReport.ts`, started from `App.tsx`) sends finished games to op `missionsReport` right away if online, otherwise at next launch or foreground. A failed send keeps the game; never loop-retry.
- The server accepts a game only if all of these hold: game id is new for that user; players 2 to 4; vs-computer only; duration at least `minGameSeconds` (default 90) and at most 3 hours; reported within 36 hours; captures at most 16 and also at most duration divided by 3 seconds; homes at most 4; **at most 6 offline games counted per UTC day** (`maxGamesPerDay`); games from one user must not overlap in time. A game is credited to the **UTC day it is received**, never to a day the phone claims, so clock changes cannot reach back into yesterday.
- **Known limit, accepted:** a modified phone can forge offline reports. The damage is capped at 200 coins a day per account, with no effect on any match (coins buy looks and match entries only), plus the device cap below. Note this in the PR.
- **Device cap:** rewards are paid to at most **1 account per device per UTC day** (`mission_reward_devices`, copy the 0094 pattern with the device hash). This blocks mass guest-account farming. Bots (`bot_identities`) never earn.

## 7. Data model and migrations

Next free numbers are **0098 and 0099** (0096 is PR #44, 0097 is live). **Re-check the number before writing; it may have moved.** Two files so each feature can be applied or rolled back on its own. Apply one at a time, only with Bishal's OK. All new tables: RLS on, no client policies (service role only, like `first_game_rewards`), user_id `references auth.users(id) on delete cascade` so the 0097 account-deletion cleanup keeps working (device tables are deliberately not cascaded). All functions: `security definer`, `set search_path = public, pg_temp`, then **revoke from public, anon, authenticated and grant to service_role by name** (the 0024/0026/0057 lesson: recreating a function restores default grants).

**0098_streak_skin_and_retention_config.sql** (features A and B)

- `alter table catalog add column acquire text not null default 'buy' check (acquire in ('buy','earn'))`.
- Seed the new skin: `('dice.solstice','dice',0,'coins',false)` with `acquire='earn'` (inactive so old builds never list it; the id is a placeholder, decision 1).
- Replace `enforce_dice_skin_ownership()` so it enforces ownership when the catalog row is priced **or** `acquire='earn'`, even when inactive (today it only looks at active priced rows, so without this change anyone could set an earn-only skin on their own profile). Keep the "silently clear, never raise" behaviour.
- Seed `app_config.default.retention` **OFF**, only if the key is missing (copy 0094's `jsonb_set` guard):

```json
{ "shop": { "enabled": false, "shelfSkus": ["...10 skus above..."] },
  "streak": { "enabled": false, "skinSku": "dice.solstice" },
  "missions": { "enabled": false,
    "targets": { "capture": 2, "home": 1, "match": 2 },
    "rewards": { "capture": 30, "home": 30, "match": 40, "bar": 100 },
    "offline": { "enabled": true, "maxGamesPerDay": 6, "minGameSeconds": 90 },
    "countPassAndPlay": false, "oneAccountPerDevicePerDay": true },
  "allowlistUserIds": [] }
```

- `retention_config()` and `retention_enabled(p_user, p_feature)` (on for everyone, or the user is in `allowlistUserIds`; copy `spin_enabled`). Server clamps every reward (each at most 500, bar at most 1,000).
- Table `streak_skin_grants(user_id, sku, granted_at, primary key (user_id, sku))` and function `streak_skin_grant(p_user, p_sku)` returning boolean (insert on conflict do nothing, upsert `entitlements(source='grant')`).
- ROLLBACK: set `retention.*.enabled` to false (instant). Tables and functions can stay.

**0099_daily_missions.sql** (feature C)

- `mission_progress(user_id, day date, capture int, home int, match int, offline_games int, updated_at, primary key (user_id, day))`.
- `mission_events(user_id, ext_id text, kind text, amount int, day date, created_at, unique (user_id, ext_id))`: idempotency for both online hooks (ext_id `game:id:stateVersion`) and offline games (`offline:gameId`). Prune rows older than 3 days with a small guarded cron like 0021.
- `mission_claims(user_id, day, mission text check in ('capture','home','match','bar'), coins, claimed_at, primary key (user_id, day, mission))` and `mission_reward_devices(device_hash, day, user_id, primary key (device_hash, day))`.
- Functions: `mission_add(p_user, p_kind, p_amount, p_ext_id)` (online hook, advisory lock per user, clamp to target, ignore bots), `mission_report_offline(...)` (all the checks above), `mission_state(p_user)` (jsonb for the app), `mission_claim(p_user, p_mission, p_device_hash)`.
- Pays through the existing ledger: `wallet_apply(p_user, coins, 'mission-reward', null, 'earned', 'mission:USER:DAY:MISSION')` and the bar as `'mission-bar'` with ext_id `'mission-bar:USER:DAY'`. New wallet reasons: **`mission-reward`, `mission-bar`**. A repeat claim finds the first answer and pays nothing.

## 8. Server ops (edge function `game`)

- New file `supabase/functions/game/missions.ts` with ops **`missionsState`**, **`missionsReport`**, **`missionsClaim`** (claim sends the device id, like `opFirstGameReward`). Add them to the `index.ts` router and add `missions` limits to `LIMITS` in `lib.ts`. Always answer 200 with a payload or `{error}`, like every other op.
- **Hooks (deferred with `afterResponse`, so they never slow or fail a turn):** in `turn.ts` where a move is applied, call `mission_add` for captures and for a token reaching home; in `finish.ts settleIfFinished` call it for finished-game credit for each human seat still in. Skip entirely when the flag is off.
- **Edits to existing ops:** `opDailyBonus` (skin grant on arrival, add `skin` to the response), `opShopBuy` (earn-only guard), `opEntitlementsGet` (`earnOnly`), `opConfig` (strip `retention.allowlistUserIds` the way `spin` is stripped).
- **Compatibility:** all additive. Old apps never call the new ops and ignore new response fields. New apps on a server without the ops get "Unknown op." and must hide the features quietly (same as PR #44). Deploy order: migration, then function, then app, each with Bishal's OK.

## 9. Remote config and rollout

- Add the `retention` block to `AppConfig` and `DEFAULT_CONFIG` in `configStore.ts`, **all `enabled: false`** (new keys are dropped by old builds' merge, which is what we want). Add `lib/retention.ts` with small selectors (`useRetention("missions")`) so screens never read the raw config.
- **Flags are the only switch.** The client hides each feature when its flag is off; the server re-checks the flag on every write, so a tampered config cannot mint anything.
- **Test accounts first:** put Bishal's test accounts in `allowlistUserIds` so the features are visible to them while OFF for everyone. Verify on a real iPhone, an Android phone and an iPad.
- **Suggested order (all need Bishal's OK):** (1) ship 1.3.6 with all flags OFF; (2) allowlist test; (3) turn on **shop shelf and streak** together, then **missions** once the privacy items in section 12 are done. Decision 9 covers staggering versus all at once.

## 10. Measuring D1 and D7 per feature (server-side)

Do not rely on the opt-in analytics (it sees almost no one). Write a read-only script `scripts/operations/retention-loop.sql` (same style as `product-metrics.sql`, run by an operator role) using the owner's retention definition (any session, wallet, quick-match or ad-reward return, Nepal days) from `user_activity`, `wallet_txns` and the new tables.

| Feature | Leading indicators (daily, from tables) | Outcome |
| --- | --- | --- |
| Streak | Of players who claimed on day N, share who claim again on day N+1 (today about 6% ever claim twice). Players reaching day 3 and day 7. `streak_skin_grants` count. | D1 and D7 for accounts whose first claim was on signup day versus not. |
| Missions | Share of daily-active players with at least 1 mission claimed. Bar completions. Offline versus online share of progress (answers "offline or bouncing"). Offline reports rejected, by reason. | D1 and D7 for accounts with a mission claim on day 0, versus without (note the selection bias, so also report overall cohort D1 and D7). |
| Shop | Share of new accounts with a first coin purchase inside 7 days. Shelf purchases by sku. Coins earned versus coins spent per day. | Same cohort D1 and D7. |

Add five product events to `lib/analytics.ts` only as a bonus for opted-in players: `streak_claimed`, `mission_claimed`, `mission_bar_done`, `shelf_viewed`, `shelf_purchase`. The tables above are the source of truth. Report a before-and-after cohort comparison for 14 days. A holdout is optional (decision 9).

## 11. Layout: phone and iPad

- Everything goes through `useLayout()` and `ContentColumn`. Tablet = shorter side at least 700 (`TABLET_MIN_SHORT_SIDE`), content max width 600, `uiScale` 1.3. Check split-view widths too (a narrow pane must fall back to phone).
- **Home:** add `metrics.goals` to the hub height budget in `HomeScreen.tsx` and `lib/layout.ts` and drop it first on short screens (before the presence row), so the dock and PLAY never move. Keep the streak bar inside the existing chest tile; do not add a second row of equal cards (`DESIGN.md §7`). Extend `__tests__/layout.test.ts`.
- **Sheets** (Missions, calendar, nudge): use the existing `Sheet` and `sheetHost`, so only the top sheet is reachable (VoiceOver and TalkBack rule in the release checklist). Buttons at least 44 points. Text must survive larger text sizes.
- **Shop shelf:** a horizontal row on phone; on iPad show all 10 in a 5 by 2 grid inside the 600-wide column. Hero preview keeps its pinned layout.
- **Every new string** goes through `t()` with keys in all 7 locales (the i18n tests enforce parity). Check **Urdu (right to left)** on the new strip and sheets.
- The day-7 die needs a preview in `CosmeticPreview` on both sizes.

## 12. Privacy and store forms (blocker for the missions flag, not for merging code)

PR #44 promises offline counts are **not linked to any account**. Missions need the opposite: a game report tied to the account so a reward can be paid. That is fine as app functionality, but it must be stated before the missions flag goes on:

- **Privacy policy (website repo):** add a line like "To pay daily goal rewards, the app sends the number of games you finish offline and the captures you make, linked to your account."
- **App Store privacy labels:** Usage Data, Product Interaction, **linked to you**, purpose App Functionality.
- **Play Data safety:** App activity, In-app actions, collected, not shared, purpose App functionality.
- Send counts only: no opponent names, no moves, no timestamps beyond duration. Bishal does the store forms; list them in the PR body.

## 13. Test plan

**Automated** (must pass in CI: `npm run typecheck:edge`, `npm run typecheck`, `npm test`, `npm run test:concurrency`; committed `packages/engine/dist` and `packages/bot/dist` unchanged)

- **SQL** (`scripts/tests/missions.test.mjs`, `streakSkin.test.mjs`, using `helpers/economySchema.mjs`, same style as `firstGameReward.test.mjs` and `spin.test.mjs`): flag off pays nothing; allowlist works; clamp to target; claim twice pays once; bar only after all 3; offline: duplicate game id, overlap, too short, too many, future time, old report, forged huge counts, bot user; device cap; day assigned by receipt time; reward clamps; skin grant once per account; skin trigger clears a worn earn-only skin the user does not own; `opShopBuy` refuses earn-only.
- **Concurrency** (`scripts/test-missions-concurrency.mjs`, like `test-first-game-concurrency.mjs`): two parallel claims, two parallel reports of the same game, two accounts racing one device, parallel day-7 arrivals.
- **Edge (Deno):** `missions.test.ts` for validation, rate limits, flag gating; update `economy.test.ts` and `dailyFinale.test.ts` for the skin grant, and confirm the **gem finale is unchanged**.
- **App (vitest):** `missions.test.ts`, `missionTally.test.ts` (replay recorded GameState sequences: capture, home, finish, leave, pass and play excluded, Frenzy, Blitz), `missionStore.test.ts` (persist and retry), `streakBar.test.ts`, `configStore.test.ts` (new block merges, old blocks intact), `cosmetics.test.ts`, `diceSkins.test.ts` (31 skins, `ALLOWED_KEYS` adds `acquire`, parity with 0098), `layout.test.ts`, i18n parity.
- **Backward compatibility:** a 1.3.5 build against the new server (flags on and off) behaves as before; a 1.3.5 build seeing an opponent with the new die shows classic and does not crash (`resolveDiceSkin`).

**Manual on real devices** (iPhone, Android phone, iPad portrait and split view; record evidence in the release checklist)

- Fresh install: Home layout with all flags off is **pixel-identical** to 1.3.5.
- Flags on for an allowlisted account: play 2 offline games vs the computer (capture, home, finish), see bars fill, claim offline, then airplane mode: finish a game, reconnect, see "Syncing" then paid once. Same account on two phones.
- Streak: day 1 to 7 using test tools Bishal approves (or SQL on a **staging** copy; **never write to production data by hand**). Skip a day: resets to 1. Change the phone clock back and forward: nothing changes.
- Shop: buy a shelf skin, equip it, play online, confirm the opponent sees the dice; try to equip the earn-only die without it (must clear). Insufficient coins shows the gap line.
- Copy review: no "bots", no "dice assistance", no "no real money"; the cash-value line appears wherever coins are rewarded.
- Run the Urdu pass, VoiceOver and TalkBack on the new sheets.

## 14. Delivery plan

1. **PR 1 (flags and streak):** 0098, `opDailyBonus` and shop guards, config block and selectors, streak bar, calendar copy, day-7 die.
2. **PR 2 (shop shelf):** shelf, earn-only tile, afford nudge.
3. **PR 3 (missions):** 0099, ops, hooks, tally and report, strip, sheet, results chips.

Each PR: tests green, flags OFF, a description listing the migrations, the deploy order and the rollback (set the flag false). Ask Bishal before merging, before each migration, before each deploy and before any flag change.

## 15. Decisions for Bishal (suggested default in bold)

1. **Day-7 exclusive die:** name and look. Default: **"Solstice", a warm gold to ember gradient die with a glowing pip; Bishal approves art before the build is final.**
2. **Starter shelf:** which 10 items, and do prices stay? Default: **the 10 listed in section 4, all prices unchanged.** (Optional later: a one-time 25% off the first coin purchase.)
3. **New art beyond the day-7 die, and a token-skin category?** Default: **no new art, no token skins in 1.3.6 (pawns follow the board theme; boards stay viewer-side).**
4. **Mission targets and rewards:** default **capture 2 / home 1 / finish 2; 30 / 30 / 40 coins plus a 100-coin bar (200 a day max), no gems.**
5. **What counts offline:** default **vs-computer games in Classic, Blitz and Frenzy count; pass and play does not; 6 offline games a day, 90 seconds minimum.**
6. **Streak grace day or "streak saver"?** Default: **none in 1.3.6** (the live rule: miss a UTC day, back to day 1). Changing it means changing `spin_effective_streak` too.
7. **Day boundary:** default **keep UTC (5:45 AM in Nepal)**, shown in local time. Local-midnight resets are clock-forgeable and would diverge from the spin.
8. **After day 7:** default **keep the clamp (200 coins a day), skin once only**, as 0057 intended.
9. **Rollout and measurement:** default **shelf plus streak together after allowlist testing, missions after the privacy items, no holdout** (about 12 signups a day cannot support a split test; judge on the 14-day before-and-after plus leading indicators). Alternative: stagger each feature a week apart or hold out 50%, at the cost of slower or noisier reads.
10. **Device cap:** default **1 rewarded account per device per day**; raise to 2 if family iPads matter.
11. **Privacy and store forms (section 12):** Bishal updates the policy and both store forms before the missions flag. Default: **yes, blocker for missions only.**
12. **Phase 2 gate:** default **14 days, at least 150 new accounts, D1 at or above 13% and D7 at or above 4%.**
13. **Optional streak save-account nudge at day 3:** default **include only if it is small.**
14. **Base branch:** which branch or commit is the 1.3.5 release base? Default: **the commit Bishal names when 1.3.5 goes live.**
15. **Translations:** default **the builder drafts all 6 non-English locales; Bishal or a native speaker reviews before the flags go on.**

## 16. Out of scope (do not build now)

- **1.3.7:** timed victory chests with local notifications, win-streak flame and multiplier.
- **1.3.8:** locked prestige tables, piggy-bank vault, weekly 20-player leagues.
- Also not now: new coin packs or prices, daily-mission rotation, clubs, chat or tournaments, paid spins, any gameplay change.
