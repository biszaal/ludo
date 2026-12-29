# Reaction sounds: where each one comes from

`scripts/mix-reaction-sounds.mjs` cuts, layers and levels the recordings below
into `assets/audio/reactions/*.mp3`. It reads them from
`assets/source/raw-reactions/`, which is gitignored: fetch a recording from its
page and save it there as `<Freesound id>.mp3`.

Only CC0 / public-domain recordings are used, so the app owes no credit. Each
page's licence was checked on 29 December 2026. Anything under a share-alike or
attribution licence must not be added here without checking it against the store
listing.

## Mixed from recordings

| Sound | Emoji | Recordings (all CC0) |
|---|---|---|
| `please` | Please | [Chihuahua Puppy Whine](https://freesound.org/s/350593/) by AustinXYZ |
| `luckySix` | Lucky six | [Tada Fanfare A](https://freesound.org/s/397355/) by plasterbrain, over the game's own dice and hop |
| `fire` | On fire | [Fire Trap](https://freesound.org/s/739487/) by qubodup, [MaleVoiceWoohoo](https://freesound.org/s/557125/) by melisandepope |
| `cool` | Cool | [Single Finger Snap](https://freesound.org/s/332604/) by vckhaze, [OH YEAH LOW 4](https://freesound.org/s/345086/) by metrostock99 |
| `eyeroll` | Oh, come on | [Woman Exasperated Sigh, Breathe Out](https://freesound.org/s/663651/) by monsterthing |
| `dizzy` | Dizzy | [classic dizzy take slide whistle](https://freesound.org/s/403002/) by martian |
| `tease` | Teasing | [BLBLBL Sound](https://freesound.org/s/843436/) by qubodup |
| `gg` | Good game | [Success Fanfare Trumpets](https://freesound.org/s/456966/) by FunWithSound, [Group Applause](https://freesound.org/s/480686/) by craigsmith |

## Made for this game

`worried`, `sneaky`, `sleepy`, `love`, `thumbs` and `cheer` are voices generated
for Ludo, not recordings of anybody. The mix script reads them as
`worried.wav`, `sneaky.wav`, `sleepy.wav`, `love.wav`, `thumbs.wav` and
`voice.wav` (`cheer` is one line of that take). They cannot be fetched again:
keep a copy.

## Source not on record

`laugh.wav`, `crying.wav`, `angry.wav` and `shock.wav` came in as finished files
by August 2026, with no note of where they are from or under what licence.
`laugh.wav` is also what every other reaction is levelled to, so replacing it
means running the mix script again.
