# Four small fixes: a board that holds still

Approved by Bishal on 2027-01-02 from films of each fix in the app
(`Ludo previews/Four small fixes.html`). He chose A for the turn line.

## Why

Bishal saw all four while playing: the board twitches on every turn, Quick match collapses
after PLAY, the emoji tray hides the game, and the wheel's progress line is hard to read.

## What is wrong today, and what changes

1. **The board moves when the turn changes.** Two lines sit under the board and the board is
   centred in what they leave. An emoji or a Nepali name makes a line taller: 101, 102.7 or
   105.7 points for the block, so the board moves up to 2.4 points. Long lines that wrap move it more.
   - One line with a fixed height. The same block height on every turn, in every language.
   - No "Waiting for…". The ring and the die show whose turn it is.
   - Words appear when there is something to do or to know: roll, move a token, no moves, three 6s,
     a player finished, the bot is playing for you.
   - A screen reader still hears whose turn it is.
   - The connection note at the top floats over the game instead of pushing it down.
2. **Quick match collapses after PLAY.** The window shrinks to a dot in 140 ms when the search screen
   opens. It now stays in place and fades with the screens, 260 ms. The same for the other three windows
   that start a game. Every other window closes as before.
3. **The emoji tray covers the game.** It opens 108 points up, whatever is there. It now opens right
   above the buttons. The game slides up as far as it needs to, and if that is not enough it gets smaller,
   so the board, every player and the die stay in view. Landscape (tablets): the tray keeps off the board.
4. **The wheel's progress line is cramped.** Larger dots, 18 point white text (23 on tablets), and clear
   space above and below. The wheel gives up the room.

## Approaches considered

- **Turn line:** A, no waiting text (chosen). B, one fixed line that still says who is awaited: as still,
  but it repeats the ring. Keeping both lines at a fixed height: costs 20 points of board room for nothing.
- **Tray:** slide only, as chat does: on phones the die and the names stay hidden. Slide and shrink (chosen).
- **Quick match:** hold the picture's height (it already holds). Fade in place (chosen).

## Not part of this

The daily bonus path, the waiting room, chat, typing dots, ads.
