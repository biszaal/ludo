# The game pop-ups in 3D

Quick match, Play with friends, Play vs AI, and Pass & play. Approved
by Bishal on 2026-12-30. He picked the look the same day from Chrome previews: picture tiles (A),
with the section's picture on top of the window (from B), and for Quick match the
die between two pawns.

## Why

Home is made of raised 3D pieces now. The four windows it opens are still flat grey
boxes, and they don't match each other: two are centred, two slide up from the
bottom, and the choices are drawn in two different styles.

## What players get

- **One window for all four.** Centred, raised like Home's tiles, with a picture
  standing on its top edge, the title in the middle under it, and a round close
  button.
- **The picture on top.** Quick match: the player's own die between a red and a
  yellow pawn. Play with friends, Vs AI, Pass & play: the picture from the Home
  button that was tapped.
- **Picture tiles.** Every choice shows what it is. The chosen one turns blue with a
  white edge, and its picture makes a small hop.
  - Mode: four pawns home, a lightning bolt, four dice.
  - Table: the player's own board with a pawn on each seat that plays.
  - Entry: piles of coins that grow from 100 to 1K to 10K. Free is a heart.
  - Players: one pawn and one to three robots, or two to four pawns.
- **The room code** goes into four boxes. Each letter becomes a white key as it is
  typed. Joining still comes first.
- **PLAY and Start game** are Home's thick white key and stay in place. When the
  house rules are open, only the list above them scrolls.

Nothing changes in what a button does, in prices, in rules, or in who can play. Every
control there today stays, including the Mode row that shows only while online Blitz
is on, "need coins" opening Get coins, the ad for a free entry, and Manage friends.

### A fault fixed on the way

In Quick match the chosen card loses part of its outline, and card shadows are cut off at
the sides, because the scrolling area clips them.

## Not in this step

- Other windows (daily bonus, Get coins, gifts, account). They share the same shell
  and must look exactly as they do now.
- The search for opponents and the welcome screens, which show the same small table
  picture. They come with the waiting room.
- Words in these windows that are English in every language: the house rules, the
  room notes, "1 vs 1", "4 players", "Free". An old gap that deserves its own change.

## Approaches

- **A. Extend the shared window, ready-made pictures, live board and die (picked).**
  `Sheet` learns to carry a picture on top and a fixed button below. Pieces that never
  change are pictures. The board, the seat pawns and the die depend on what the
  player owns, so the app draws them, as it does on Home.
- **B. A separate window just for these four.** Leaves `Sheet` alone, but the keyboard,
  screen reader, tablet and Android bar handling would then live in two places.
- **C. Pictures for the board and die too.** Slightly less drawing, but the window
  would show a board the player doesn't own.

## How

**Window** (`SetupSheet`). `Sheet` was split instead of given more inputs: the dimmed
backdrop with its keyboard handling (`Overlay`) and the drawing at the app's root
(`usePresented`) are now shared, and the raised window has its own file. The other
windows run through the same code as before. The picture sits beside the card, not inside
it, because the card cuts off what leaves it; on Android it needs a higher elevation than
the card or it is drawn behind. The two scale in together. The scrolling part runs to the
card's edges and pads itself, so shadows are never cut, and its lines fade at the top and
bottom while there is more to see.

**Tiles** (`PictureTile`). Built on Home's `Slab`, which gains a blue face for the
chosen state. White text on the blue must reach 4.5 to 1 where it sits; the preview's
blue is slightly too light at the top, so it goes one step darker. `ModePicker` is
redrawn with these tiles and `SelectTile`, which nothing else uses, goes.

**Pictures.** Thirteen new ones in `assets/images/home`: classic, blitz, frenzy, free,
three coin piles, three groups with robots, three groups of people. That's about 170 KB.
Home's `vs`, `pass` and `room` are made again at 440 pixels, because the window shows
them at twice Home's size, about 55 KB more. The models join `scripts/home3d`.

**Board tiles** (`SeatBoard`). `BoardSurface` and `PawnShape` on one canvas, in the
player's board theme, one large pawn per playing seat. Seats come from `seatColors`, so
two players sit across from each other as in the game. The boards are the slowest part to
draw, so they come just after the window, while it is still growing onto the screen.

**Die and pawns.** The game's own `Dice`, lying still, in the skin the player owns, so it
is 2D for someone who chose 2D.

**Code boxes** (`CodeField`). One ordinary text field, invisible, over four boxes. Paste,
keyboard suggestions and screen readers work as they do now. Same rules as today: letters
and digits, capitals, four at most, Join from three. Join turns white when it can be
pressed.

**Sizes** (`lib/setupWindow.ts`, pure and tested). Full size when the window fits
between the status bar and the bottom of the screen, slim when it doesn't, and only then
scrolling. The size is settled when the window opens: opening the house rules or the
keyboard only scrolls, so nothing changes size under a finger. In the preview everything fits an iPhone SE (375 x 667) without scrolling,
except with the house rules open. On narrower phones the code boxes shrink so Join keeps
at least 84 points. On tablets the window keeps its column width and everything grows
with the usual tablet scale.

**Keyboard.** The friends window is taller than what the keyboard leaves on a small phone.
It shrinks to the space left and scrolls, so the code boxes and Join are always visible.
In this window the lower buttons scroll with the rest.

**Errors.** Quick match shows its red message just above PLAY, outside the scrolling
part, so it can't be missed. Friends keeps its message under the code.

**Words.** Two new short lines for the mode tiles, "All four home" and "First one home",
in all seven languages. Vs AI, with three tiles in the row, keeps today's full line
underneath.

**Movement.** The window scales in as now, and a chosen picture hops once. No hop when
motion is reduced. Nothing moves by itself.

**Screen readers.** Pictures are skipped. Tiles keep today's names and say whether they
are selected.

## Checks before it ships

- Unit tests: full, slim or scrolling for every window on the screens in Home's table,
  with house rules open, with too few coins, and with the keyboard up; which picture each
  choice shows; what the code boxes accept.
- The app's full test suite and type check.
- Real screenshots beside the approved preview, shown to Bishal: all four windows on a
  small phone, a large phone, a tablet and Android; too few coins; keyboard up; house
  rules open; a 2D die; another board; Spanish and Hindi.
- Every other window that uses `Sheet`, looked at once.
- One game started from each window, and one room joined by code, against the pretend
  server.
- How long Quick match takes to open, before and after. A run on real phones only if it
  gets slower.

## What the checks found (30 December)

- Everything fits without scrolling on an iPhone SE, an iPhone 18 Pro, an iPad and an
  Android phone, also with too few coins. With the house rules open or the keyboard up the
  list scrolls and the main button, or the code boxes with Join, stay in view. With
  the system's text set very large, the fuller windows scroll a little.
- All seven languages fit.
- Vs AI (Frenzy, three players) and Pass & play (Blitz, four) started what was tapped.
  Quick match, Create a room and Join sent the right request to the pretend server and
  opened the right screen. An entry the player can't afford opened Get coins.
- Six other windows were compared before and after, pixel by pixel. No difference beyond
  what two pictures of the same version show.
- Opening Quick match, with the code built as players get it: the window is on its way in
  about 15 ms, as before. The boards follow about 30 ms later. All drawing is done after
  about 85 ms on an iPhone simulator and 60 to 125 ms on an Android emulator, against 50
  before. Not run on a real phone.
- Fixed on the way: the code field's own letters showed through on Android, Join stopped
  short of the edge on iPad, PLAY's two lines overflowed at large text sizes (on Home too).
- The pictures came to about 260 KB, not the 225 KB planned.

## Shipping

One pull request, after the new Home, which it is built on. Goes out as an update to the
installed apps. The merge and the update each wait for Bishal's OK.
