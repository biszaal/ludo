# In-game chat

Status: built on `feat/in-game-chat`. App code only: no server change, no new
native packages, so it can ship as an over-the-air update.

## Why

Chat filled the screen while the turn clock ran. It opened at the oldest message
and never scrolled, bubbles faded before they could be read, a second message
wiped the first, and a message that failed to send disappeared without a word.

The goal is to read and answer in a second or two without losing track of the
game.

## Approaches considered

| While typing | |
|---|---|
| **A sheet with a height limit (chosen)** | The top of the board stays visible and undimmed, and the board slides up to meet the sheet. |
| Shrinking the whole game above the chat | Keeps everything in view, but taps on a board a third of its size are unreliable on small phones. |

| While playing | |
|---|---|
| **Bubbles plus a message bar (chosen)** | A text that arrives mid-roll is still there after the move. |
| Better bubbles only, with a count on the chat button | Less to look at, but a missed bubble means opening chat. |

## What it does

**Message bar** (`ChatBar`). Sits between the reactions and menu buttons. Shows
the newest unread text, with a count when there is more than one. A long text
scrolls through once, then rests on two lines. Clears when chat opens or the
player answers.

**Bubbles** (`ChatBubble`). Up to five lines, so only spam is cut. Time on screen
follows length: 3 to 7 seconds, less for the player's own. Two can stack. Touches
pass through to the board. Texts read in the open chat do not pop up afterwards.

**Chat sheet** (`ChatSheet`, `ChatTranscript`). About 60% of the room above the
keyboard. Opens at the newest message and follows new ones; a player who has
scrolled up stays put and gets a "New messages" button. Quick texts are one
sideways row at the bottom. A quick text closes chat and then sends; a typed one
keeps chat and the keyboard open. A half-typed message survives closing.

**Header** (`ChatHeader`). On the player's turn it is the turn clock: it drains in
their colour, counts the seconds and turns red with the ring on their avatar.
*Roll* closes chat and rolls. *Move* closes chat, because the player has to pick a
pawn. On auto-play it offers *Take over*.

**Sending** (`onlineStore`). The text box clears only if the message was taken. One
the server refused is marked "Not sent. Tap to try again." After a timeout the
first copy may have arrived, so a retry can occasionally show twice.

**Closing.** Tapping the board, the ×, or Android back (keyboard first, then chat,
then the pause menu). Chat also closes for a win, the results and the pause menu.

## Decisions worth keeping

- **The sheet's height and position are separate values.** The keyboard only moves
  the sheet; its height is set once, for where the keyboard will end up. Resizing
  on every frame laid the list out again each time, and the keyboard covered the
  text box.
- **The sheet continues 480pt below what is visible.** Android clips children
  drawn outside their parent, so a separate filler view left the board showing in
  a thin line above the keyboard.
- **The overlay is not marked as modal for accessibility.** Doing so hid the sheet
  and the keyboard from screen readers.
- **`QUICK_MESSAGES` is unchanged**, because `supabase/functions/game/botChat.ts`
  mirrors it.
- **Vs-computer and Frenzy games stay emoji only.**

## Still to check on real phones

Two phones in a friend room, one of them Android: chat during both turns, a
message arriving while scrolled up, sending with the network off, and a game that
ends while typing. Store builds draw behind Android's system bars, which the test
app does not, so the sheet's bottom edge needs a look there.
