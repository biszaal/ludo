# Store listing & answer-engine copy

Paste-ready metadata for App Store Connect, Play Console, and a web landing
page. Counts verified against each field's limit.

Constraint that shapes all of it: every claim must survive a reviewer opening
the app for one minute. v1.0 (9) was rejected under Guideline 1.1.6 for ad-free
claims — see [app-store-1.1.6-fix.md](app-store-1.1.6-fix.md). The app serves
banner, interstitial and rewarded ads.

## The sentence everything else repeats

> Ludo is a free classic Ludo board game for iPhone, iPad and Android where 2–4
> players race four pawns home — playable offline against AI, pass-and-play on
> one device, or online by quick match or a private room code.

It names entity, category, platforms, player count and all four modes in one
liftable sentence, and recurs near-identically in the store description, the
meta description and the schema. That cross-surface repetition is the AEO
mechanism; divergent copy reads as two different apps.

## App Store Connect

| Field | Limit | Used |
| --- | --- | --- |
| App name | 30 | 30 |
| Subtitle | 30 | 27 |
| Keywords | 100 | 96 |
| Promotional text | 170 | 167 |
| Description | 4000 | 2908 |

**App name** — live in App Store Connect (checked on the public listing 12 Dec
2026). This file used to say "Ludo: Classic Board Game"; the store has carried
the name below since an earlier release.

```
Ludo Classic Offline & Friends
```

**Subtitle** — live, same check.

```
Offline vs AI, with friends
```

**Keywords** — no spaces, no plurals, no word already in the name or subtitle.
From 1.3.5 (keywords change only with a new version). Apple combines words
across name, subtitle and keywords. Already covered by the live name and
subtitle: `ludo`, `classic`, `offline`, `friends`, `vs`, `ai`, `with` — so `ai`
and `friend` from the earlier draft are wasted here. `board` and `game` are NOT
in the live name and need to be keywords. `wifi`+`no` add "ludo no wifi",
`computer` adds "ludo vs computer", `dice` adds "ludo dice game". Dropped for
room: bot, race, table, fun, quick, party.

```
board,game,dice,online,pachisi,multiplayer,family,private,room,match,computer,wifi,no,player,2,4
```

**Promotional text** — not indexed, editable without review.

```
Roll, race, and knock rivals back to the yard. Quick match in seconds, private rooms with a 4-character code, or a full game offline vs AI. Classic rules, 2-4 players.
```

**Description** — see [Description body](#description-body) below; identical on
both stores.

**What's New in 1.3.7** — the same text on both stores (461 of Google
Play's 500 characters; draft of 2 Jan 2027, waiting for approval). It replaces
the spin-wheel text, which has been live since 1.3.4.

```
A fresh new look, all in 3D!
- New Home, shop, friends and settings
- A 3D reward wheel, and a daily bonus road to follow
- 18 new avatars, from a free frog to a lion with a crown
- New pawns and dice, with effects for captures and sixes
- 18 moving emojis with sound
- Read and answer the chat without leaving the game
- Menus and game messages now fully in Hindi, Nepali, Bengali, Urdu, Spanish and Portuguese
- Friend rooms hold up better on weak connections
```

**Live description: two lines to change.** They give fixed counts from an old
version, on both stores (checked 29 Dec 2026). There are 22 boards, 30 dice and
45 avatars on sale now, and the numbers will change again, so leave them out.

| Live now | Change to |
| --- | --- |
| `- 5 board themes and 14 dice designs to unlock` | `- Board themes and dice designs to unlock` |
| `- 15 avatars for your profile` | `- A collection of 3D avatars for your profile` |

**Screenshots change with 1.3.7.** The live ones show the flat avatars, emojis and
die, a "Five boards" headline, and a Premium row the shop no longer has. The new
set was approved on 29 Dec 2026 (kept outside the repo) and is not uploaded yet.
Pictures 3, 5 and 6 were retaken on 2 Jan 2027 to show the new Home and shop, and
wait for approval. Picture 2 needs retaking once the new waiting room is in.
The set shows 1.3.7, so upload it with that version, in this order:

| # | Headline | Line below |
| --- | --- | --- |
| 1 | The Ludo you grew up with | 2 to 4 players, classic rules |
| 2 | Send a code, play your friends | A private room for up to four |
| 3 | No internet? Play anyway | Vs AI, or pass and play on one device |
| 4 | Laugh, cry or gloat | 18 moving emojis, all with sound |
| 5 | Be the king. Or the frog. | 3D avatars for every mood |
| 6 | Roll in gold, ice or jade | Dice change the look, never the roll |
| 7 | Same rules, new board | Boards to unlock as you play |
| 8 | Short on time? Play Blitz | First pawn home wins |

Sizes: iPhone 1320 × 2868, iPad 2064 × 2752, Play phone 1440 × 2560, Play tablet
1600 × 2560, and the Play feature graphic 1024 × 500.

**Note for App Review, 1.3.7** (App Review Information → Notes). The tracking
prompt used to open at launch, and a reviewer who does not see it there may
reject the build.

```
The App Tracking Transparency prompt appears on the Home screen after the welcome intro. On first launch tap Skip, then "Maybe later" on the name screen.
```

## Play Console

| Field | Limit | Used |
| --- | --- | --- |
| App title | 30 | 24 |
| Short description | 80 | 73 |
| Full description | 4000 | 2908 |

**App title**

```
Ludo: Classic Board Game
```

**Short description** — indexed, and the line most likely to be quoted whole.

```
Classic Ludo for 2-4 players. Play offline vs AI, pass & play, or online.
```

**Full description** — the same body as iOS.

## Description body

```
Ludo is the classic board game for 2 to 4 players, rebuilt for phones and tablets. Roll the die, race your four pawns around the track, send rivals back to their yard, and be the first to bring every pawn home.

Play it your way: offline against AI, pass and play with everyone on one device, or online in a quick match or a private room with friends.

FOUR WAYS TO PLAY
- Quick match: pick 2 or 4 seats; empty seats may be filled by labelled computer opponents
- Vs AI: a complete game offline, with no internet connection
- Pass and play: up to 4 people taking turns on one phone or tablet
- Friends room: open a private table and share a 4-character code

CLASSIC RULES, YOUR HOUSE RULES
Ludo the way you learned it: a six to leave the yard, an extra roll on a six, safe squares where you cannot be captured, an exact roll to finish. In local games you can switch six house rules on or off, including three sixes forfeit and pairs protect, so the table plays by your rules.

BUILT TO LOOK AND FEEL RIGHT
- A board drawn as a real object: pawns hop square by square, the die tumbles and settles
- Board themes and dice designs to unlock
- A collection of avatars for your profile
- Emoji reactions and chat with the players at your table
- A daily chest, a coin balance, and stats that keep your record

PLAY WITH PEOPLE YOU KNOW
Add friends, see who is online, and invite them straight into a room. Send a link or read out the code, they tap it and they are seated.

COMPUTER OPPONENTS AND ASSISTED DICE
Computer opponents are labelled BOT and do not send player chat. Online dice help humans and bots equally after consecutive turns with no legal move and no six: the next roll has about a 44% chance of six after 6 such turns, 72% after 7, and 100% after 8 or more. A legal move or a six resets the count. Purchases do not change these odds.

FAIR BY DESIGN
Coins and cosmetics buy access and appearance, never outcomes. A dice skin, a board theme, or a bigger coin balance will never change a roll, a rule, or a result. Coins are virtual, have no cash value, and cannot be exchanged for money.

QUESTIONS PLAYERS ASK

What is Ludo?
Ludo is a race board game for 2 to 4 players, descended from the Indian game Pachisi. Each player has four pawns and moves them around a cross-shaped track with a single die, trying to get all four home first.

Can I play Ludo offline?
Yes. Vs AI and pass and play run entirely on your device, with no internet connection.

How many players can play?
2, 3, or 4. An online quick match seats 2 or 4.

Can I play with my friends?
Yes. Open a Friends room and share the 4-character code, or invite someone from your friends list.

Is it free?
Ludo is free to download and play, and is supported by ads.

Do I need an account?
No. You can start playing straight away.

Is this real-money gambling?
No. Coins are an in-game currency with no cash value and no way to cash out.
```

Every claim maps to something reachable in one minute: the four modes to Home,
the house rules to the play-setup sheet, the fairness line to the Get coins
sheet, the bot/dice explanation to Quick match setup and How to Play, and the
cosmetic selections to the Shop. Avoid fixed catalog counts in public copy.

## Web page

**Meta title** (60 / 41)

```
Ludo - Classic Board Game for 2-4 Players
```

**Meta description** (155 / 147)

```
Play classic Ludo free on iPhone, iPad and Android. Offline vs AI, pass & play on one device, or online quick match and private rooms with friends.
```

**H1 and opening** — answer first, sell second.

```
H1: Ludo - the classic board game, rebuilt

Ludo is a free classic Ludo board game for iPhone, iPad and Android where 2 to 4 players race four pawns home. You can play offline against AI with no internet, pass and play on one device, or play online in a quick match or a private room with friends.
```

**Fit statement** — naming who it is *not* for is what earns a qualified
recommendation from an answer engine.

```
Best for: players who want classic Ludo rules with a fast online match, a private room for a group of friends, or a full game offline on a plane.

Less suited to: players looking for tournaments, large leagues, or voice chat - Ludo keeps to the board, a table chat and emoji reactions.
```

**Schema** — paste into the page head.

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "MobileApplication",
      "name": "Ludo: Classic Board Game",
      "operatingSystem": "iOS, Android",
      "applicationCategory": "GameApplication",
      "applicationSubCategory": "Board Game",
      "description": "Ludo is a free classic Ludo board game for iPhone, iPad and Android where 2 to 4 players race four pawns home, offline against AI, pass and play on one device, or online by quick match or private room code.",
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "USD" },
      "author": { "@type": "Organization", "name": "Biszaal Tech" }
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "What is Ludo?",
          "acceptedAnswer": { "@type": "Answer", "text": "Ludo is a race board game for 2 to 4 players, descended from the Indian game Pachisi. Each player has four pawns and moves them around a cross-shaped track with a single die, trying to get all four home first." }
        },
        {
          "@type": "Question",
          "name": "Can I play Ludo offline?",
          "acceptedAnswer": { "@type": "Answer", "text": "Yes. The Vs AI and pass-and-play modes run entirely on your device with no internet connection." }
        },
        {
          "@type": "Question",
          "name": "How do I play Ludo with friends?",
          "acceptedAnswer": { "@type": "Answer", "text": "Open a Friends room and share the 4-character room code, invite someone from your friends list, or hand one device around in pass and play." }
        },
        {
          "@type": "Question",
          "name": "How many players can play Ludo?",
          "acceptedAnswer": { "@type": "Answer", "text": "Two, three or four players. An online quick match seats either 2 or 4." }
        },
        {
          "@type": "Question",
          "name": "Is Ludo free?",
          "acceptedAnswer": { "@type": "Answer", "text": "Ludo is free to download and play, and is supported by ads." }
        },
        {
          "@type": "Question",
          "name": "Is Ludo real-money gambling?",
          "acceptedAnswer": { "@type": "Answer", "text": "No. Coins are an in-game currency with no cash value that cannot be cashed out, and they never affect a roll or a result." }
        }
      ]
    }
  ]
}
</script>
```

## Never use these again

`no ads` · `ad-free` · `no pop-ups` · `uninterrupted` · `no interruptions` ·
`completely free`

Also out, for a different reason: rival app names. "Ludo King" and "Ludo Star"
in a title, keyword field or description are a trademark takedown, and Apple
strips competitor terms from the keyword field anyway.

## What this copy can and cannot do

Metadata decides which searches you appear in. Installs, ratings and day-7
retention decide where you sit inside them. For a term as contested as "ludo",
this copy makes the app eligible to rank and quotable when an answer engine is
asked — it will not by itself outrank an app with a hundred million installs.

Where it can win outright is the long tail:

- **"ludo offline vs computer"** — genuinely offline AI, stated plainly, is a
  real differentiator.
- **"ludo with friends private room"** — the 4-character code is concrete and
  quotable.
- **"ludo game without ads interrupting"** — do not chase this. It is the trap
  that caused the rejection.
- **"is ludo app safe / is it gambling"** — the fairness and no-cash-value
  answers own this outright.

## Worth doing next

| Step | Why it moves the needle |
| --- | --- |
| Ship the one-page site with the schema | Gives answer engines a crawlable source. Store pages alone are rarely cited. |
| Localise title and keywords for Hindi, Nepali, Bengali, Urdu | Where Ludo search volume actually is. Localised metadata is indexed separately — close to free ranking surface. |
| Recapture screenshots from the current build | Still outstanding from the rejection: the live set shows a home screen that no longer exists. |
| Put the six FAQ answers in-app | Support pages get crawled and quoted, and they cut the same questions out of your reviews. |
