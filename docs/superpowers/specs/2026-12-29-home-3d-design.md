# Home in 3D

Approved by Bishal on 2026-12-29. He picked the look the same day from Chrome
previews: version A, the real board with the pawns beside it, a 3D die and
a white PLAY button.

## Why

The emojis, avatars, dice and spin wheel are now 3D. Home still has flat grey
icons and a flat die, so the first screen looks older than what it leads to. The
other screens follow, one at a time, each with its own preview first.

## What players get

- **The board scene.** The board and pawns they own, as today, about 14% larger on
  a common phone. The die becomes the 3D one from the game, in the skin they own,
  with 6 on top. A player who chose the 2D die in Settings sees the 2D die.
- **PLAY** stays white, thicker, and sinks when pressed.
- **Daily bonus**: a wooden chest. When a bonus is waiting it opens, shows its
  gold and gives a small shake every few seconds.
- **Spin**: the new wheel from the spin wheel work, in the metal of the player's
  next spin. Dimmed while waiting, bright with a gold edge and a number when a spin
  is owed, grey with a lock while locked.
- **Vs AI, Pass & play, Friends room**: a pawn and a robot; a phone being handed
  over; three pawns round a table.
- **Coins, gems, settings**: 3D pieces.
- **The bottom bar**: a house, a shop bag, two pawns, one pawn. The tab you are on
  is larger, brighter and has a bolder name.

### Three small changes that come with it

1. **"2 friends online" moves** from its own line to a green number on the Friends
   button. That line takes 26 points of height even when nobody is online, and the
   thicker pieces need that room. If a friend request is waiting, its red number
   shows instead, because it needs an answer.
2. **The small die-coloured square on the Shop icon goes.** The 3D die in the
   scene already shows what the player owns.
3. **Coins and gems change everywhere, not only on Home.** All screens share one
   coin and one gem. Changing only Home's would leave two different coins one tap
   apart, and gift coins fly into Home's coin counter.

### Two faults fixed on the way

- The board's shine is drawn past its rounded corners. `Board.tsx` draws it without
  clipping it to the plate, so this fixes the board in games too.
- Home's die always has dots, even when the player's die has numbers.

## Not in this step

- The pop-ups Home opens (Quick match, Play with friends, Vs AI, Pass & play, daily
  bonus). They are next, with their own preview. Until then they keep their cards
  and gain only the new coin and gem.
- Any change to what a button does, to prices, or to rewards.
- The background, the ad or promo strip, the guest strip and the event banner.

It must not make Home slower to open, make it scroll, or shrink the board on any
phone.

## Approaches

- **A. Pictures for the icons, live drawing for the board and die (picked).** The
  icons never change, so they are ready-made pictures. The board, pawns and die
  depend on what the player owns, so the app keeps drawing them itself. Works in the
  installed apps as an update, with no store release.
- **B. Draw everything live in 3D.** No picture files, but about a dozen more 3D
  drawings on the first screen, which is where weak phones struggle.
- **C. One ready-made picture of the whole scene.** Fastest to show, but it needs a
  picture for every board with every die, and a new set for each new item.

## How

**Pictures.** Twelve new ones in `assets/images/home`, about 125 KB in all: chest shut
and open, vs, pass, room, home, shop, friends, you, coin, gem and gear. The scripts that make them move to `scripts/home3d`, next to
`emoji3d` and `avatar3d`. Shown with React Native's `Image`, with both width and
height set and no fade.

**Wheel.** Home keeps calling `MiniWheel`, which the spin wheel branch
(`feat/spin-wheel-3d`) has already redrawn with the same inputs. Either can merge
first. Its pictures are 144 pixels, slightly soft at Home's new size, so they are
made again at 192 or more after that branch merges.

**Scene** (`HeroDiorama`). Board size becomes the smaller of 71% of the width and
84% of the height (76% of the width on tablets). With `n` as the
board's side, measured from its middle: green pawn (0.42n, -0.34n), blue (0.54n,
-0.16n), red (-0.54n, 0.38n), with radii in the ratio 0.55, 0.7 and 1 where 1 is
0.092n; die (0.485n, 0.344n), size 0.183n; tilt -0.05. The hard oval shadow becomes a soft
one under the plate. The die is the game's own `Dice`, told to
lie still: without that it asks Android for its highest refresh rate for as long as
it is on screen. It follows the 2D or 3D choice in Settings by itself.

**Raised pieces.** A new `Slab` gives Home's tiles and the bottom bar their thicker
edge and soft top light. `Surface3D` stays as it is, because 21 other files use it
and those screens have not been previewed yet. The chest and wheel stand a little
above their tiles, so they sit beside the tile's face, which cuts off what leaves it.

**Bottom bar.** Home and the Shop, Friends and Account tabs share `HomeDock`, so all
four change together.

**Heights** (`homeMetrics`). Chest row 48 to 60, PLAY 64 to 65, tiles 96 to 104,
bar 64 to 68, and the friends line goes. Tried with a copy of the app's own layout
code:

| Screen | Board today | Board new | With guest strip and event banner |
|---|---|---|---|
| iPhone SE, 1st | 124 | 125 | 91 to 92 |
| iPhone SE, 3rd | 160 | 165 | 124 to 128 |
| iPhone 13 mini | 213 | 233 | 131 to 135 |
| iPhone 15 Pro | 224 | 256 | 157 to 161 |
| iPhone 15 Pro Max | 247 | 283 | 220 to 226 |
| iPad 10.9 | 409 | 432 | 352 to 360 |

Nothing scrolls on any of them.

**Movement.** Only the chest's shake and the spin tile's glow. Both stop when motion
is reduced. The board scene is still.

**Screen readers.** The pictures are decoration and are skipped. Every button keeps
its name. The Friends button also says how many friends are online.

## Checks before it ships

- Unit tests: `homeMetrics` for all the screens above, with and without the strips;
  which badge the Friends button shows; which chest and wheel show in each state.
- The app's full test suite and type check.
- Real screenshots from the iPhone simulator and Android emulator beside the approved
  picture, shown to Bishal: small phone, large phone, tablet, guest strip and event
  banner showing, 2D die, a numbered die, and the longest language on the tiles.
- Every screen that shows a coin or gem, looked at once.
- How long Home takes to appear, before and after. A run on real phones only if that
  gets worse.

## Shipping

One pull request. Goes out as an update to the installed apps, after the spin wheel,
so Home never shows the old flat wheel among 3D pieces. The merge and the update each
wait for Bishal's OK.
