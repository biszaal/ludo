# The daily bonus and the shop in 3D

Approved by Bishal on 2026-12-30. He picked both looks that day from Chrome previews: "The
road home" for the daily bonus, "Picture tiles" for the shop, plus a Preview button that
shows the player's own set on a table. He asked for both fixes below in the same note.

The approved preview is the reference for every size, colour and distance:
`Ludo previews/Daily bonus and shop.html`.

## Why

Home and the four windows that start a game are made of raised 3D pieces now. The daily
bonus and the shop, one tap away from Home, are still flat and grey. The shop also hides
what it sells: locked boards are greyed out and price tags cover faces and dice.

## Two mistakes in today's daily bonus

1. **After a missed day the app promises too much.** The server doesn't tell the phone that
   the streak is broken. The phone shows the next day, for example day 4 and 125 coins, and
   the claim then pays day 1, 50 coins. In the last 30 days this was 23 of 101 claims, by
   10 players. Home's chest and Get coins show the same wrong amount.
2. **After day 7 it shows gems that are not paid.** The streak stays at 7, so the player gets
   200 coins every day. The 5 gems are paid only on the day they reach day 7, but the window
   shows them every day.

## What players get

### Daily bonus

- **A road of seven squares.** The player's pawn stands on the last day they claimed. Claimed
  days are red with a tick, today is gold, the rest are white with a pile of coins that
  grows each day. Day 7 is a wide square with the chest: home.
- **A pipe joins the days,** with arrows for the way it goes, because the second row runs from
  right to left. It is red behind the pawn and steel ahead of it.
- **Claiming is a move.** The pawn hops to today's square and the coins fly to the counter on
  Home. Then the window says what tomorrow brings.
- **Before day 1, or after a missed day,** the pawn waits in a small yard circle at the top
  left and comes out onto the first square, as in a real game.
- **After day 7** the pawn stays home. The square says Home and 200 coins, without gems.

### Shop

- **Four tabs with pictures:** avatars, boards, dice, gems. The first three show what the
  player uses now.
- **Picture tiles,** three in a row, each with its name and its price, "Yours" or "In use"
  underneath. Nothing covers the picture and nothing is greyed out. The one in use is blue.
- **A line under the tabs:** "4 of 22 are yours", and the Preview button.
- **Buying opens a raised window** with the item standing on its top edge, what the player
  has and will have left, and a switch to add the matching die or board at the set price.
- **Preview** is a full page: the player's board, die and avatar together on the table.
  Tapping any avatar, board or die puts it on the table, and it can be unlocked right there.
  Tapping the die rolls it, as the shop's large die does now.
  - From the line under the tabs it opens with the player's own set.
  - From the buy window it opens with that item on the table. Closing it goes back to the
    buy window.
- **Gems tab:** gem packs, the ad, and the three exchanges as raised tiles with pictures.

Prices, sets, what is for sale, the order of the items and the daily amounts stay as they are.
Tapping something the player owns still puts it in use at once, in the shop and in Preview.
Something only tried on is forgotten when Preview closes.

One small addition: with too few coins, the buy window offers Get coins. Today it offers only
Cancel, while gem items already have Get gems.

## Not in this step

- **Customize, in Account.** It shares its code with the shop today and must look exactly as
  it does now. It comes with the account screens.
- **The Starter Pack.** Its card has its place above the tiles, and is built in its own work.
- **Remove ads.** Switched off today. If it is switched on, its card shows above the tabs in
  the old look.
- The Get coins window, and the doubled coins on event weekends, which the window doesn't
  mention today either.

## Approaches

**The shop**

- **A. The shop gets its own screen parts; the rules are shared (picked).** Owning, buying,
  putting in use and set prices move to one place that the shop, Preview and Customize all
  use. Each draws itself.
- **B. One browser with two looks, as now.** Fewer files, but every change has to suit two
  designs, and Customize could change by accident.
- **C. Customize in the new look too.** One look everywhere, but nobody has approved how it
  should look there.

**The missed day**

- **A. The server says 0 days when the streak is broken (picked).** One line. Every version
  of the app already on phones shows the right amount at once.
- **B. The server sends the date and the app works it out.** Only fixes updated apps, and the
  phone's clock can be wrong.

## How

**The missed day** (`opWalletState`, `supabase/functions/game/economy.ts`). `streakDay` is the
stored number when the last claim was today or yesterday by the server's day, otherwise 0. The stored
number and the claim don't change. This is its own small pull request, on the main code and
not on the redesign, so it can go live without waiting for the other screens.

**The gems after day 7** (`lib/dailyRoad.ts`, new, pure and tested). It decides from the wallet
and the settings: each day's state, where the pawn stands, today's and tomorrow's coins, and
gems only when the claim arrives at the gem day. If the update reaches a phone before the
server fix, the amounts are no worse than today.

**The window** (`RaisedWindow`). The card from `SetupSheet` (picture on top, title, scrolling
part, fixed button, close) becomes a part of its own, used by the game windows, the daily
bonus and buying. The four game windows must come out the same, pixel by pixel.

**The road** (`DailyBonusSheet`). Squares and road are drawn by the app, the piles and the chest are
pictures. The road's red and the pawn's are fixed, not the board's, so white and dark text on
them can always be read. Numbers on red squares are dark, not white as in the preview, and
the grey ones go darker, to reach 4.5 to 1.

**Claiming.** The code that claims, retries and explains failures stays as it is.
- The pawn moves only after the server has answered, and to the day in the answer, which is
  right even if midnight passed with the window open.
- If the claim fails, the pawn stays and the message shows just above the button.
- If it was already claimed on another phone, the pawn goes to the right square without coins.
- The reminder question opens once the window is closed. Since 30 November it could not
  appear after a claim at all: it never opens over a window, and this window is one.
- The coins use the flight that gifts already use, and it is never waited for: closing the
  window at any moment is safe.

**Shared rules** (`lib/useCosmetics.ts`). Taken from `CosmeticsBrowser` unchanged: what is in
use, putting in use, buying, the set offer. `CosmeticsBrowser` keeps only Customize. The price
tags drawn over items go, since nothing uses them any more.

**Shop** (`ShopBrowser`, `ShopTile`). Tiles use the pictures the app already has: avatar
images, the live board and the live die. Only the open tab is mounted, as now. The grey
loading tiles and the "didn't load" message stay, in the new shape. Preview shows once prices are
known.

**Buying** (`BuyWindow`). One window for coins and gems. The set switch changes the price and adds
the other piece to the picture. It also shows when the player can't afford the set; then
the button says what is missing. A failed purchase shows its message above the buttons.

**Preview** (`PreviewTable`, `lib/tableScene.ts`). Home's table scene, plus the avatar. The kind of
thing being tried comes forward: the die grows when dice are open, the avatar when avatars
are. One item is tried at a time, with its set partner. It is presented like the windows, so
Android's back button closes it first, and Get coins opens on top of it.

**Gems tab** (`GemsSection`). Same steps, messages and confirmations. Only the drawing changes. The
exchange still asks first, because it can't be undone.

**Pictures.** Ten new ones made by `scripts/home3d`: six coin piles, three gem piles, the ad
screen. The two chests are made again larger, because day 7 shows them at twice Home's size. About
170 KB in all.

**Words.** Everything in these windows in all seven languages, including lines that are
English everywhere today, such as "Miss a day". Names of items stay as they are.

**Sizes.** Tested in Node like the game windows: full size when it fits, slim when it doesn't,
then scrolling. The daily bonus fits an iPhone SE without scrolling. On tablets everything
keeps the column width and grows with the usual scale.

**Movement.** The pawn's hop, the coins, and an item dropping onto the table. With reduced
motion nothing moves; things are simply in their new place. Nothing moves by itself.

**Screen readers.** Each square says its day, its reward and whether it is claimed, today or
later. Each tile says its name, and its price or that it is yours or in use. Pictures are
skipped.

## Checks before it ships

- The server fix: tests for a claim today, yesterday, two days ago, never, and at day 7.
- Unit tests: the road for every day from 0 to after day 7, claimed and not; gems shown only
  when they are paid; window sizes on the usual screens; the table scene; the set offer.
- The app's full test suite and type check.
- Real screenshots beside the approved preview, shown to Bishal: small phone, large phone,
  tablet, Android; every tab; too few coins and gems; a set; a 2D die; another board;
  Spanish and Hindi; very large text.
- Against the pretend server: a whole week and the day after, a missed day, a claim with no
  answer, a claim made twice, buying an item and a set, a refused purchase, an exchange.
- The four game windows and Customize, before and after, pixel by pixel.
- How long the shop, a tab, Preview and the daily bonus take to open, before and after, on an
  iPhone simulator and a slow Android emulator. A run on real phones only if it gets slower.

## Shipping

Two pull requests.

1. **The server fix,** on its own. It can go live as soon as Bishal agrees, for every
   player, with no app update.
2. **The redesign,** built on the game pop-ups and merged after them. It goes out as an
   update to the installed apps.

Each merge, the server change and the update each wait for Bishal's OK.
