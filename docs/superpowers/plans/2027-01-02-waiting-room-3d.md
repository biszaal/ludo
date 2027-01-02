# Waiting Room With Its Chat: Implementation Plan (step 1 of 3)

**Goal:** the waiting room, its chat, the invite window and the quick match search in the approved 3D look.

**Architecture:** two pure modules decide everything that can be wrong: who sits where and what the
keys say (`lib/roomTable.ts`), and how big things are (`lib/roomFit.ts`). `RoomTable` draws the seats
for the waiting room and quick match. The chat is the chat of the game with a raised look, without a
turn clock in the room.

**Spec:** `docs/superpowers/specs/2027-01-02-waiting-room-results-3d-design.md`. Sizes and colours come
from the approved preview, `Ludo previews/Waiting room and results.html`.

## Global constraints

- No server change. `QUICK_MESSAGES` does not change: the server has the same list.
- Every new line in en, es, pt-BR, hi, bn, ne and ur. Nepali and Bengali use the digits 0 to 9.
- No `lineHeight` on translated text. Every `TextInput` sets `letterSpacing`. Images get a width and a height.
- A worklet stands above the worklets that use it.
- With reduced motion things are simply in their new place.
- The ad in quick match keeps its size, its place and its distance from Cancel.
- The chat in a game keeps its place, its size and its turn clock.
- The Friends page must look the same before and after.

## Review focus

1. A face that has not arrived yet: an empty disc, never somebody else's face.
2. The fourth person joins and the start fails, because someone is short of coins: the host needs a
   key to try again, and reads the reason.
3. The game starts while the player types: the messages and the half-typed one are there in the game,
   and old messages do not pop up again beside the faces.
4. The player is a guest whose colour changes when a third person joins: still bottom left.
5. A phone on its side or very large text: every key can be reached.

Each has a test or a screenshot in the task that owns it.

## Tasks

### 1. Pictures

`scripts/home3d/{render.mjs,shader.glsl}`, `lib/homeArt.ts`, `render/homeImages.ts`.

- New pieces `chat`, `talk`, `link`, `bot`, `pair`, `find`. `friends` is drawn larger, because it also
  stands on the invite window.
- Check: `__tests__/homeArt.test.ts` and `assets.test.ts` pass; look at the six files.

### 2. Who sits where, and what the keys say

`lib/roomTable.ts`, `__tests__/roomTable.test.ts`.

- `dealtColors(count, gameId, fill): Color[]`, the colours as the game will deal them. With `fill` and
  two people: the first and the third of four.
- `roomTable({ people, me, colors, size, fill }): { view: Color; seats: Seat[] }`. Four corners, in the
  order bottom left, top left, top right, bottom right. A seat is `{ corner, color, kind: "person", id }`,
  `"bot"`, `"free"` or `"none"`. The player is always bottom left.
- `roomKey({ isHost, count, fill, starting, failed }): "invite" | "start" | "startBots" | "starting" | "wait"`.
- Tests: one to four people, as the first and as every other one, for all four rotations of the game
  id; bots for 1, 2 and 3 people; two on the diagonal; somebody leaves; the player not in the list yet;
  quick match for 2 and 4; every `roomKey` answer, and four people with a failed start.

### 3. How big things are

`lib/roomFit.ts`, `__tests__/roomFit.test.ts`.

- `roomFit({ width, height, top, bottom, scale }): RoomFit` with the heights of every row, `k` for the
  table, and `fits`. `k` is for the fullest foot, so the table does not change size when a row comes or
  goes.
- `quickFit({ …, ad })` the same for quick match, with the ad's height taken off first.
- `talkingFit({ from, to, tall, k })`: how much the table shrinks above the chat.
- Tests: fits without scrolling on 375×667, 360×640, 360×800, 402×874, 440×956 and 1024×1366; quick
  match fits with the ad on the same phones; on its side `fits` is false.

### 4. Seats

`components/TableSeat.tsx` out of `FriendsTable.tsx`; `components/RoomTable.tsx`; `LetterTile` out of
`AddFriendWindow.tsx`; `GripSwitch` out of `HelpImproveWindow.tsx`.

- `RoomTable({ k, people, me, colors, size, fill, stake, searching, bubbles, hideText, onEmpty })`.
- From back to front: the board turned to the player's colour, the discs, the coins, the people, the
  bubbles. People are keyed by their id and slide when their corner changes. Somebody who arrives drops
  onto the seat, with the sound quick match has today. Nobody drops when the screen opens.
- Tags: You, Host, Away, Bot. A green plus for somebody who is not a friend yet.
- Check: screenshots of the Friends page are the same before and after.

### 5. Chat

`lib/chatPhrases.ts`, `lib/chat.ts`, `lib/chatLayout.ts`, `store/onlineStore.ts`, `ChatSheet`,
`ChatHeader`, `ChatTranscript`, `ChatBar`, `ChatBubble`, `ReactionBar`, `GameView`.

- `ROOM_MESSAGES = ["Hi!", "Ready?", "Let's start!", "One minute", "Good luck!", "Hurry up!"]`, each
  with a translation.
- `latestBubbles` gets `at`. A bubble older than its reading time does not show when it is mounted.
- `chatDraft` in the store; `ChatSheet` reads it when it opens and keeps it up to date.
- `ChatSheet`: `turn` and `onRoll` can be left out, `quick` is the list of quick texts, `share` is how
  much of the free room it takes, and `top` is a shared value with its upper edge.
- `EmojiKeys` out of `ReactionBar`, for the tray in the room.
- Tests: the new phrases in every language; the draft survives the start and not the leaving; the age
  of a bubble; the height of the sheet for the room.

### 6. Invite window

`InviteFriendsSheet.tsx`.

- `PictureWindow` with `friends`, a `PersonRow` for each friend, online first. Invite, sending, Invited,
  Try again, Already here. Below it "Add a new friend", which opens `AddFriendWindow` on top.
- Nobody yet: the words, a white WhatsApp key, and "Add a new friend".
- "Invited" stays for a minute when the window is closed and opened again.

### 7. Waiting room

`LobbyScreen.tsx`, `components/{RoomCode,RoomInvite}.tsx`.

- Head, code row, table, foot, as in the preview. The middle scrolls when the screen is too low, and the
  foot stays.
- Chat open: the code row and the foot fade, the table moves up and shrinks. Android's back key closes
  the chat or the emojis first.
- The emoji tray takes the place of the bots row and the invite row.
- A message that arrives while the chat is closed is read out with its sender.

### 8. Quick match

`QuickMatchSearch.tsx`; `TableSeats.tsx` goes if nothing uses it any more.

### 9. Words and checks

- Seven languages; remove the lines nothing uses any more.
- All app tests and the type check.
- Screenshots next to the preview: small phone, large phone, tablet, Android; Nepali, Spanish, Hindi and
  Urdu; very large text; on its side. The chat in a game before and after. The Friends page before and
  after.
- Two people in one room against the pretend server: join, chat, start while one of them types.
- A page for Bishal with the preview and the app side by side. His OK before step 2.
