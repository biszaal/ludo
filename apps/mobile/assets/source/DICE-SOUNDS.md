# Dice sounds: where each one comes from

`scripts/mix-dice-sounds.py` cuts single knocks out of the recordings below and
lays them out as a roll: `assets/audio/dice/<material>-rattle.wav`, and two
landings, `-land1.wav` and `-land2.wav`. It reads them from
`assets/source/raw-dice/`, which is gitignored: fetch a recording from its page
and save it there as `<Freesound id>.mp3`.

Only CC0 / public-domain recordings are used, so the app owes no credit. Each
page's licence was checked on 30 December 2026.

| Material | Sound | Recordings (all CC0) |
|---|---|---|
| Wood | Solid wood block | [Single Rock hitting wood 2.wav](https://freesound.org/s/319228/) by worthahep88, [Single rock hitting wood.wav](https://freesound.org/s/319226/) by worthahep88 |
| Metal | Heavy metal cube | [Clink2.wav](https://freesound.org/s/96135/) by BMacZero, [small metal object fall](https://freesound.org/s/259553/) by nicktermer, [Single Rock hitting wood 2.wav](https://freesound.org/s/319228/) by worthahep88 |
| Glass and crystal | Crystal, soft ring | [Ice cube falling in glass 1](https://freesound.org/s/837690/) by Valerie-Vivegnis, [Ice cube falling in glass 3](https://freesound.org/s/837692/) by Valerie-Vivegnis, [Ice cube falling in glass 5](https://freesound.org/s/837694/) by Valerie-Vivegnis, [Single Rock hitting wood 2.wav](https://freesound.org/s/319228/) by worthahep88 |
| Stone and ceramic | River stone | [Rock Dropped on Stone 1_2](https://freesound.org/s/504389/) by Joao_Janz, [Stone hit](https://freesound.org/s/431019/) by CamoMano |
| Plastic and resin | Real resin die, single roll | [Rolling Plastic 20 Sided Die; Single.wav](https://freesound.org/s/661935/) by Crovic |

Which skin is which material is in `src/lib/diceSound.ts`.
