# The waiting room, its chat and the results in 3D

Bishal picked the looks on 2027-01-02 from Chrome previews: "Your table" for the waiting room and
"Gold card" for the results. He asked for these changes: Invite friends is the main key and invites
Ludo Classic friends, with WhatsApp beside it; players can chat easily while they wait; after
finishing, "Watch the rest" is the main key and Leave is red.

The approved preview is the reference for every size, colour and distance:
`Ludo previews/Waiting room and results.html`.

## Why

These are the last big screens with the old look. They are also where friends wait for each other,
and where a player decides whether to play again.

## What is wrong today

1. **Start is hard to reach.** On a normal iPhone it is cut off, and on a small one it is out of
   sight below the list of seats.
2. **Friends can't talk while they wait.** The server already passes on messages in a waiting
   room. The app only shows chat once the game has started.
3. **Inviting a friend from the app is the third and quietest key.**
4. **The winner screen shows too many coins.** With 3 or 4 players it shows everything that was
   paid in. At 1,000 coins each and 4 players it says +4,000, and the winner gets 2,500. The
   results screen is right.

## What players get

### Waiting room

- **Your own board with four seats.** You sit bottom left. Friends drop into the other seats, and
  the coins pile up in the middle. An empty seat opens the invite window.
- **Room code** on top. Tap it to copy.
- **Alone:** a big white "Invite friends", with WhatsApp and Link beside it.
- **Two or more, or bots on:** the host gets a big white "Start with 3", with the coins everyone
  pays. Invite friends, WhatsApp and Link are dark keys above it.
- **Four people:** the game starts by itself, as now. The key says "Starting…".
- **In a friend's room:** the same table, invite keys and chat, and "Waiting for Maya to start…".
- **Fill the empty seats with bots:** a switch for the host, in friendly rooms only, as now.
- The bottom keys are always on screen.

### Invite friends

A raised window with your Ludo Classic friends, online ones first. Invite turns into "Invited", and
friends already at the table say "Already here". "Add a new friend" is below the list.

**No friends in the app yet:** the window says so, and its white key is WhatsApp. New players have
no friends here yet, so they must not end at an empty list.

### Chat while you wait

- **A message bar** as soon as another person is in the room. It shows the newest message you have
  not read, and how many there are.
- **Tap it to type.** The table gets smaller and stays in sight above the chat.
- **Quick texts:** Hi!, Ready?, Let's start!, One minute, Good luck!, Hurry up! One tap sends the
  text and closes the chat. A typed message keeps it open, as in a game.
- **Emojis** open from the key beside the bar, in a place of their own. They cover nobody.
- **Messages pop up beside the face that sent them.** Three dots show that someone is typing.
- **The messages follow into the game,** and so does a half-typed one.

### Quick match

The same table with its two or four seats, and the search bar below. No chat, because it lasts a
few seconds. The words keep their place when "Finding an opponent…" becomes "Opponent found".

### When you finish

- **A large card with your face:** gold with a crown for the winner, silver for second, bronze for
  third, and the coins that place really gets.
- **White "Watch the rest", dark "See standings", red "Leave".**
- "Your place is safe. The coins come when the game ends, even if you leave now."
- **If the game is over,** the only key is "See results". In a two-player game the other player
  sees the same card: "Maya won".

### Results

- **A gold card for the winner** and a thick row for everyone else, with place, flag, coins and a
  plus to add them as a friend.
- **Rematch:** the answers go on the faces: a tick, a cross, or a question mark.
- **Come back tomorrow** is a strip with the seven days. When a chest or a spin is waiting now, the
  strip is a gold key that opens it.
- **Others still racing:** white "Watch the rest", red "Leave".

Coins, prizes, who may start, bots and the rules for a rematch stay as they are.

## Not in this step

- The game board, the pause menu, and the message for a player who was removed.
- The small "Are you sure?" question.
- Chat in quick match while it searches.
- Other requests on the list: the board that jumps between turns, the Quick match window that jumps, the
  emoji tray in a game, the text on the wheel, the daily bonus window that flashes back, and no ads
  in the first five games.

## Approaches

**Chat in the waiting room**

- **A. The chat of the game, without the turn clock (picked).** One chat to look after. Blocking,
  reporting and "not sent" work from the first day.
- **B. A small chat of its own.** Simpler to draw, but every fix would be needed twice.

**The typing dots**

- **A. The app tells the server, and the server tells the room (picked).** The server knows who is
  asking, so nobody can type under another name. It needs a small server change.
- **B. Phones tell each other.** No server code, but phones would have to be allowed to send to
  the room again. That was closed because a player could pretend to be someone else.

**Building**

- **A. Three steps, each good enough to go out alone (picked).** The waiting room with its chat,
  then the typing dots, then the results. Each is shown before the next begins.
- **B. All at once.** One large review, and a mistake holds up everything.

## How

**Seats** (`lib/roomTable.ts`, new, pure and tested). From the people in the room, the size and the
bots switch, it says who sits in which corner, in which colour, and what the keys say. The colours
are the ones the game will deal (`seatColors`), and the board is turned so that the player's own
colour is bottom left, as in a game. A table for three is seated differently from a table for two.
So when a third person joins, the second player slides to another corner.

**The table** (`RoomTable`, new). Uses the board and the seats of the Friends page. Quick match uses
it too. A player whose phone is not connected is dimmed and says "Away". A seat whose face has not
arrived yet shows none. Blitz and Frenzy rooms show their badge above the table.

**Who pays what.** The host reads it on the Start key. Everyone who has no Start key reads
"Everyone pays 1,000 when the game starts" below the table.

**Invitations** (`InviteFriendsSheet`, in a raised window). Same sending, same errors, same "Try
again". "Invited" stays for a minute when the window is closed and opened again. "Add a new friend"
opens the window of the Friends page on top.

**Chat** (`ChatSheet`, `ChatBar`, `ReactionBar`). The header shows "Chat" when there is no turn to
show. The raised look also goes to the chat in a game, where its place, its size and the turn clock
stay as they are. The quick texts of the waiting room are a list of their own. The list in the game
does not change. They travel in English and are shown in the reader's language; an older app shows the
new ones in English. The bar appears with a second person, and stays while there are messages to read.
The half-typed message moves to the store, so that it survives the start of the game.

**Typing** (`typing` in `functions/game/chat.ts`, new).

- The server checks the same things as for a message: a seat in the room, and not having left. It
  has a limit of its own, 900 an hour, so typing never uses up the messages. It stores nothing.
- The app sends it while a player types, at most once every 4 seconds, and only when another person
  is in the room. Quick texts and emojis never send it.
- The dots go after 6 seconds without news, when the message arrives, or when the player leaves.
  Blocked players never show them.
- If it fails, nothing is shown and nobody is told. Older apps ignore it.
- The dots also show beside the players in a game.

**Finishing** (`WinnerCelebration`, `FinishedPrompt`). One card for both (`PlaceCard`, new). The
fireworks and the confetti stay, and the moments they appear at stay. The coins come from
`payoutSplit`, which the results use already.

**Results** (`ResultsOverlay`, `ComeBackTomorrow`). A friendly game shows how many pawns are home in
place of the coins. Players who left are dimmed and say "Left". In games on one phone there is no
vote and no plus. "Not enough players wanted a rematch" shows above the key.

**The ad in quick match** keeps its size, its place at the bottom and its distance from Cancel. The
table gets smaller where the ad needs the room.

**Pictures.** 7 new ones made by `scripts/home3d`: two chat bubbles, the link, the bot, two pawns
for the white key, the crown and the magnifying glass.

**Words.** Every new line in all seven languages. Nepali and Bengali use the digits 0 to 9.

**Sizes.** On an iPhone SE each screen fits without scrolling. With very large text or a phone on
its side, the middle scrolls and no word is cut. Tablets keep the column width and grow with the
usual scale.

**Movement.** A friend drops onto the seat, a message pops up, and the search runs. With reduced
motion things are simply in their new place.

**Screen readers.** Each seat says who sits there, the colour, and host, away or bot. A new message
is read out with its sender. The dots are not read out.

## Differences from the preview

- The second player slides to another corner when a third one joins.
- The invite window for players without friends.
- "Everyone pays 1,000" below the table for those without a Start key.
- The ad in quick match is not in the preview. It stays.
- The chat in a game gets the same raised look and the typing dots.
- The gold strip when a chest or a spin is waiting, and the card for the player who lost a
  two-player game.

Each of these is shown to Bishal before it goes out.

## Checks before it ships

- Unit tests: seats and colours for one to four people, as host and as guest, with and without
  bots, and when someone leaves; what the keys say; the coins on each card for 2, 3 and 4 players;
  when the dots start and stop, also for blocked players; the half-typed message; every new line in
  all seven languages.
- Server tests: typing without a seat, after leaving, over the limit, and before the game is dealt.
- The full test suites of the app and the server, and the type check.
- Real screenshots beside the approved preview, shown to Bishal: small phone, large phone, tablet
  and Android; every state in the preview and in the list above; Nepali, Spanish, Hindi and Urdu;
  very large text.
- Against the pretend server: two phones in one room, chatting, typing, inviting, leaving, blocking
  and starting while one of them types; an invitation that fails; a lost connection; a rematch that
  is accepted, refused and runs out.
- The chat in a game before and after, with the keyboard open and closed.
- How long each screen takes to open, before and after, on an iPhone simulator and a slow Android
  emulator. A run on real phones only if it gets slower.

## Shipping

Three pull requests: the waiting room with its chat, the typing dots, the results. The server change
for the dots goes live before the app update. Without it, everything else still works.

Each merge, the server change and the update each wait for Bishal's OK. The other open sessions are
told before each of them.
