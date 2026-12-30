# Friends, account and settings in 3D

Approved by Bishal on 2026-12-30. He picked the looks that day from Chrome previews: "Your table" for friends, "Player
card" for account, "Control panel" for settings. He asked for two changes: Delete account
moves from Account to Settings, and Account shows the last games as a list, as in design A.

The approved preview is the reference for every size, colour and distance:
`Ludo previews/Friends, account and settings.html`.

## Why

Home, the game windows, the daily bonus and the shop are raised 3D pieces now. Friends and
Account sit in the same bottom bar and are still long columns of dark cards. Settings opens
with its longest text. Playing with two friends means opening a room with one of them, then
inviting the other from inside it.

## What is wrong today

1. **A failed account deletion says nothing.** If the server can't be reached, the window
   closes and the account is still there. The player believes it is gone.
2. **The website sends guests to the wrong place.** It asks for "the username and friend code
   shown on your Account screen". The friend code is on Friends.
3. **Many lines are English in every language,** such as "You're playing as a guest" and
   "No matches yet".
4. **A new password needs 8 characters, but the box says 6.**

## What players get

### Friends

- **A board with four seats.** The player sits bottom left. Tapping a friend in the list
  sits them down, up to three. Tapping again stands them up.
- **One white key:** "Play with Maya and Arjun". It opens a free room and invites everyone
  seated.
- **Already in a room:** the people in it hold their seats, and the key says "Invite Arjun,
  to your room QK7P". When no seat is free, tapping a friend says so.
- **A face at the table opens the player's window:** games online and wins, Play or Invite,
  Remove friend, Block. Holding a face in the list opens it too.
- **Requests** come first, on a gold row with Accept and Ignore. Requests the player sent
  are below the list, with Cancel.
- **Add a friend** is a window: the player's code, Copy, Share, finding someone by name or
  code, and people they just played with.
- **Bring a friend** is a violet card at the end, with each friend's progress.
- **No friends yet:** the empty seats and the white key both open Add a friend.

### Account

- **A blue player card:** face, name, games and wins, and the player's face, board and die.
  Tapping one opens "Change your look" with the things they own. This window replaces the
  Customize page, also from the face on Home.
- **Four doors:** Save your account (gold for a guest, "Your account is safe" when signed
  in), Your games, Your name, Settings.
- **Last played:** the last four games. "See all" opens Your games, with totals and up to 30
  games, as now.

### Settings

- **Sound effects and Music:** a key that lights blue when on, with its slider.
- **Six keys:** Vibration, Animations, Invites, Daily bonus, My flag, Help improve. Help
  improve opens a window first, because it needs explaining.
- **3D or 2D dice,** then Language, How to play and Feedback.
- **Delete account** in red at the bottom, then the version.

What things do, their limits and their prices stay as they are.

## Not in this step

- The waiting room and the results.
- The language list, the feedback letter, How to play and the small "Are you sure?" question
  keep today's look.
- Anything on the server.

## Approaches

**The player's page and Add a friend**

- **A. Windows over Friends (picked).** The table stays in sight, and closing always leads
  back to it.
- **B. Pages of their own, as now.** Less to change, but every look at a friend leaves the
  table and comes back.

**Inviting several friends**

- **A. The app opens the room, then sends the invitations (picked).** It does this for one
  friend today. The server allows it, so nothing has to go live there.
- **B. One new server action for both.** One request fewer, but a server change that
  players would not notice.

**Building**

- **A. Three steps, each one good enough to go out alone (picked).** Settings, then Account,
  then Friends. Each is shown before the next begins.
- **B. All at once.** One review, but a large one, and a mistake holds up everything.

## How

**Seats** (`lib/friendTable.ts`, new, pure and tested). From the people in the room, the
friends tapped and the friends list, it says who sits where, how many seats are free and what
the key says. People in the room come first. A friend who is removed or blocked leaves the
seat. The seats are forgotten when Friends closes.

**Playing** (`FriendsScreen`). One press makes one room, however often the key is pressed. If an
invitation fails, the room still opens, and its own Invite key works. If the room can't be opened,
the message shows above the key and everyone stays seated. While a game is being connected or
played, tapping a friend opens their window instead.

**Player's window** (`PlayerWindow`, replaces `PlayerProfileScreen`). Same actions, questions and rules.
The record shows wins and never losses, and only from five online games.

**Add a friend** (`AddFriendWindow`, replaces `AddFriendScreen`). Same search and reward note. A
friend's link opens Friends with this window on top and the code already looked up. During a
game it waits, as now.

**The invite card** (`InviteCard`). Same rules: it shows only when the reward is switched on,
with the server's amounts and the last day of a promotion.

**Change your look** (`LookWindow`, replaces `ProfileScreen` and `CosmeticsBrowser`). It uses the
rules the shop uses (`useCosmetics`). Only the open tab is mounted. "Shop for more" opens the
shop on the same tab.

**Saving the account** (`AccountSheet`). Same steps and messages, in the raised window with the
safe on top. Apple shows only on iPhone, and first. Email and password come after "Use my email",
which is one press more than today. The question on Home uses the same window and
keeps its own wording.

**The account door.** Until the app knows whether the player is a guest, the door is grey. It
never offers to save an account that is already saved. If that can't be read, it says so and
offers to try again.

**Your name** (`NameWindow`). Same rules: the first name is free, then one change, after a
question. "Already taken" shows only for a name the player typed. After the change has been used, the window
says so and has no field.

**Your games** (`StatsContent`). Totals and list as now, six games at a time. The numbers count
games on this phone, and Pass and play has no wins, as now.

**Settings keys** (`PanelKey`). The explaining lines of today are read out by screen readers and no
longer shown. A slider stays in its place, dimmed, when its sound is off. My flag is grey until
the server has answered, and goes away if it can't. It shows the player's own flag. Help improve keeps
its text, its error and its Try again. "Ad privacy choices" sits beside Feedback where the
law asks for it. Holding the version still shows the ad report.

**Deleting the account** (`DeleteAccountWindow`). The rules of today (`deleteGuard`): a guest sees what
they lose, is offered to save the account, and is asked twice. New: if it fails, the window
stays open and says so. If the answer got lost, the app first asks whether the account still exists. When it works, the player lands on Home as a
new guest. Until step 2 is in, Delete account is in both places.

**Pictures.** 20 new ones made by `scripts/home3d`: the keys, the doors, the seats. About 390 KB
in all, before they are made smaller.

**Words.** Everything on these pages in all seven languages, including the lines that are English
today. Names of players and items stay as they are.

**Sizes.** On an iPhone SE the table, the key and the first row of friends show without
scrolling, and so does all of Settings on a normal phone. Tablets keep the column width and
grow with the usual scale. Very large text makes the pages longer and never cuts a word.

**Movement.** A friend drops onto the seat, a key sinks and lights up. With reduced motion things
are simply in their new place. Nothing moves by itself.

**Screen readers.** A friend's face says the name, whether they are online and whether they are
seated, and offers "See player". Each seat says who sits there. Each key says On or Off.

## Three things that differ from the preview

- The flat die's key says "2D", not "Flat". It is what the app says today, in every language.
- Holding a face in the list opens the player's window. Without it, a fourth friend could
  only be removed after freeing a seat.
- After a deletion the player lands on Home. The preview stops before that point.

## The website

Two pages tell players where to delete their account: the deletion page and the privacy policy.
Google Play links to the first. They change before step 2 goes out, and name both places:

> Tap the gear on the home screen, then Delete account at the bottom. In older versions it is
> at the bottom of Account.

The line for guests becomes "the username on your Account screen and the friend code on your
Friends screen". The website is its own project, with its own pull request.

## Checks before it ships

- Unit tests: the seats with zero to three friends, with one to four people in the room, and
  after a friend is removed; what the key says; window sizes on the usual screens; a deletion
  that fails; every new line in all seven languages.
- The app's full test suite and type check.
- Real screenshots beside the approved preview, shown to Bishal: small phone, large phone,
  tablet, Android; every state in the preview; Spanish, Hindi and Urdu; very large text.
- Against the pretend server: playing with one, two and three friends; an invitation that
  fails; a room that can't be opened; a full room; a friend's link from Home, from Friends and
  during a game; accept, ignore, cancel, remove and block; a taken name; saving, signing in
  and signing out; deleting as a guest and signed in, and when it fails.
- The shop, the daily bonus and the four game windows, before and after, pixel by pixel.
- How long each page takes to open, before and after, on an iPhone simulator and a slow
  Android emulator. A run on real phones only if it gets slower.

## Shipping

Three pull requests in the app: Settings, Account, Friends. One for the website, live before
the Account one goes out. They go to players as one update to the installed apps.

Each merge, the website change and the update each wait for Bishal's OK.
