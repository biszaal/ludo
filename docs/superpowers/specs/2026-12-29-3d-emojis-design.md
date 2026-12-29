# 3D emojis: 18 reactions that move and make a sound

Approved by Bishal on 2026-12-29. He picked the art and all 18 sounds the same day
from Chrome previews.

## Why

Bishal asked for more emojis (worried and others), each with a sound, and for all
of them to look more real and 3D. Today there are 8 flat ones, and Thumbs up only
makes the plain "pop" click.

## What players get

- **18 emojis**: the 8 there are now, made again in 3D, and 10 new ones.
- **The strip** shows all 18 as still pictures, in 3 rows of 6. The 8 old ones
  stay first, in the same order, so nobody has to look for them again.
- **The bubble** beside a player shows the emoji moving, at 76 points instead of
  40. It loops until the bubble goes, after 2.6 seconds as today.
  The bubble pops in a tenth past full size and settles in half a second; today it
  swells to half as big again and wobbles for two seconds.
- **Phones on reduced motion** (weak phones, or the setting) see the still picture
  at the same size. The sound plays as usual.

| Wire id | Emoji | Sound |
|---|---|---|
| `laugh` | Laughing | as today |
| `cry` | Crying | as today |
| `tease` | Teasing | as today (a new one was tried and dropped) |
| `angry` | Angry | as today |
| `shock` | Shocked | as today |
| `cheer` | Celebrating | new: "yaaay!" |
| `thumbs` | Thumbs up | new: "nice!" |
| `gg` | Good game | new: trumpets and clapping |
| `worried` | Worried | teeth chatter, "uh-oh" |
| `please` | Please | puppy whine |
| `six` | Lucky six | dice and "ta-da!" |
| `fire` | On fire | flames, "woo-hoo" |
| `cool` | Cool | finger snap, "oh yeah" |
| `sneaky` | Sneaky | villain chuckle |
| `eyeroll` | Oh, come on | annoyed sigh |
| `dizzy` | Dizzy | slide whistle and birds |
| `sleepy` | Sleepy | snore and whistle |
| `love` | Love it | "aww" and a kiss |

## Approaches

- **A. One picture sheet per emoji, played by the app (picked).** 30 frames in one
  image. The app shows one frame at a time, 20 a second. It needs nothing the
  installed apps don't already have, so it can go out as an update without a store
  release.
- **B. Animated picture files.** Less code of ours, but the installed apps have no
  player for them. It would have to wait for a store release.
- **C. Draw them with Skia, as the die is.** Also possible today, but it opens a
  drawing surface for every bubble. That is more work for weak phones, for the
  same picture.

## How

- **Registry** (`lib/emoji.ts`): each emoji gets a still, a sheet and a sound. The
  old unicode 🔥 now maps to `fire` instead of `cheer`.
- **Player** (a new small component used by `ChatBubble`): the sheet sits inside a
  clipped box and Reanimated moves it one whole cell at a time, on the UI thread.
  Cell sizes are rounded to real pixels so a neighbouring frame never shows at the
  edge. The still is shown until the sheet has loaded, so a bubble is never empty.
  On reduced motion the sheet is not loaded at all.
- **Strip** (`ReactionBar`): 6 per row, 52-point pictures. Each button is at least
  48 points wide on a 360-point phone.
- **Sounds** (`lib/sound.ts`): the 13 new files are MP3, the same files Bishal
  listened to. That is about 0.3 MB; as WAV they would be 1.7 MB.
- **Sound players**: opening the strip builds a native player for each of the 8
  voices today. With 18, a cheap Android phone would hold 10 more, and that is the
  thing that made sounds go missing before. So a voice is built when it is first
  needed (as a finger touches the emoji, or when one arrives), and at most 8 are
  kept; the one unused for longest goes first. A new voice is played without the
  usual rewind, so it starts by itself as soon as its file has loaded.
- **Art source**: the renderer moves into `apps/mobile/scripts/emoji3d/` so any
  emoji can be made again. `gen-emoji.mjs` and the 8 flat pictures are removed.
- **`REACTION-SOUNDS.md`** is brought up to date. Every recording used in the new
  sounds is public domain (CC0), with its author and link listed; the other new
  voices were made for this game.
- **Not known:** where 4 sounds that stay (laughing, crying, angry, shocked) first
  came from. They have been in the game since August and the repo has no source or
  licence for them. Bishal may know. If not, each has a CC0 option ready to swap in.

Download: about 2.1 MB, once per phone (sheets 1.7, stills 0.1, sounds 0.3).

## Players on older app versions

The server passes any emoji id through, so nothing changes there. An app without
the update shows a new emoji as its word: "worried", "please", "sleepy". The 8 old
ones look as they do today.

## Not in this change

- **Quick-match opponents** keep to the 8 old emojis. Teaching them the new ones is
  a server change for later, once most phones have the update; before that, people
  on older versions would see bare words from them.
- No paid or locked emojis, no favourites row, no change to the text chat.

## Checks before it ships

- Tests: every emoji has a still, a sheet of the right size and its own sound; the
  listed length of each new sound matches its file; at most 8 voices are kept; the
  frame arithmetic; ids from old versions still resolve.
- The app's real strip and bubble shown in Chrome, for Bishal to see first.
- iPhone simulator and Android emulator: all 18 sent, seen moving and heard, with
  the first tap after a fresh start checked on its own.
- A real cheap Android phone (Firebase Test Lab): frame times with bubbles from
  four players at once, against today's version.
- One online game between two devices, one of them on the version without the update.

## Release

One PR, then one app update (two publishes, as usual). No server or database
change. Merging and publishing each need Bishal's OK. To undo it, republish the
update before it.
