# Credits

What is seen and heard in the trailer, whose it is, and on what terms.

## The line at the end of the film

The CC BY licences ask for it, so it stands on the last black, where the sound is:

> Sound made from recordings by Ircam (TinySOL), VocalSet, Alexander Holm and Chisato Yamauchi (Salamander piano), and the St. Nicholas Chapel room responses of Zerwas and Kayku. CC BY 4.0 and 3.0; altered.

## Picture

- Every picture is drawn by the engine of Pluriverse, or painted by [`painter/`](painter) out of what the engine says, from its own three packs. No model, texture, photograph or outside picture is used. The looks, the grain and the darkened corners are made from numbers by [`painter/grade/make.py`](painter/grade/make.py).
- Shot 04 is the real page of Pluriverse, with the letters it falls back on. On the machine where the film was made these are Liberation Serif 2.1.5 (https://github.com/liberationfonts/liberation-fonts) and Inter 4.0 (https://rsms.me/inter), both under the SIL Open Font License 1.1, and for two signs DejaVu Sans Mono 2.37 (Bitstream Vera licence). On another machine the page may take other letters. The fingertip is drawn with a gradient.
- The words on screen and the title: EB Garamond, regular and italic, weights 400 and 500. Copyright 2017 The EB Garamond Project Authors (https://github.com/octaviopardo/EBGaramond12). SIL Open Font License 1.1. From the npm package `@fontsource/eb-garamond` 5.3.1; the files and the licence are in [`type/fonts`](type/fonts). The letters of the title are filled with brush strokes by [`film/words.py`](film/words.py).

## Sound

The music was written for this film and is played by programs written here, out of the recordings below. All of them are altered: cut, retuned, layered, filtered and placed in a room. No tune is quoted on purpose; nobody has checked the theme against a register of melodies. The files are not kept in the repository; [`sound/recordings.txt`](sound/recordings.txt) names each one, with its address and checksum.

- **VSCO 2 Community Edition**, by Versilian Studios. CC0 1.0. https://versilian-studios.com/vsco-community/ (archive VSCO-2.1-XRNI-20170216.zip). String sections, horns, trombones, trumpets, tuba, organ, kettle drums, bass drum, tubular bells, glockenspiel.
- **TinySOL**, by Carmine Emanuele Cella, Daniele Ghisi, Vincent Lostanlen, Fabien Lévy, Joshua Fineberg and Yan Maresz (Ircam). CC BY 4.0. https://zenodo.org/records/3685367. Solo cello, violin, horn and flute.
- **VocalSet**, by Julia Wilkins, Prem Seetharaman, Alison Wahl and Bryan Pardo. CC BY 4.0. https://zenodo.org/records/10200775. The singers, alone and as a choir, and the breaths. The person who sings alone at the start and the end is `f3_scales_straight_o`, moved in pitch and time.
- **Salamander Grand Piano**, by Alexander Holm, in the version Accurate-Salamander by Chisato Yamauchi. CC BY 3.0. https://huggingface.co/datasets/EinWWW/Accurate-Salamander-Grand-Piano-Yamaha-C5. The piano.
- **University of Iowa Musical Instrument Samples**, by Lawrence Fritts, Electronic Music Studios. Terms on the page: "may be downloaded and used for any projects, without restrictions". https://theremin.music.uiowa.edu/MIS.html. Bowed vibraphone, crotales, a tam-tam bowed and struck; the struck orchestra cymbals `17orchcrash.medheavy.ff`, `18orchcrash.french.ff`, `18orchcrash.germanic.ff` and `18orchcrash.viennese.ff`; the rolls on a cymbal `17crash.mallet.roll`, `18crash.mallet.roll` and `20crash.mallet.roll`; and the wood, paper and books in the effects.
- **St. Nicholas Chapel, Aachen Cathedral, room responses**, by Zerwas and Kayku (2026), doi 10.1051/aacus/2026136. CC BY 4.0. https://zenodo.org/records/23312556. The room.
- **The sounds of the page itself** are this project's own ([`web/sound.ts`](../web/sound.ts)), rendered as they are and quoted.
- **Boots, water, gulls, fire, snow and falling wood**: single recordings from Freesound, each given to the public domain by its maker (CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/), taken from the collection FSD50K (Fonseca, Favory, Pons, Font and Serra; https://zenodo.org/records/4060432; mirror https://huggingface.co/datasets/Fhrozen/FSD50k):

| Freesound | Title | By | Licence |
|---|---|---|---|
| [48248](https://freesound.org/s/48248/) | footstepswetgrass.WAV | stomachache | CC0 1.0 |
| [73497](https://freesound.org/s/73497/) | Gull.wav | nigelcoop | CC0 1.0 |
| [75195](https://freesound.org/s/75195/) | Seagull trill and whine.wav | nigelcoop | CC0 1.0 |
| [180328](https://freesound.org/s/180328/) | Soft Wind Blowing.mp3 | Aeonemi | CC0 1.0 |
| [183453](https://freesound.org/s/183453/) | Wood Crack 1 | corkscr3w | CC0 1.0 |
| [192766](https://freesound.org/s/192766/) | Tall Grass and Seagulls | jemtman | CC0 1.0 |
| [243519](https://freesound.org/s/243519/) | water splash | audiosmedia | CC0 1.0 |
| [273409](https://freesound.org/s/273409/) | wood_18c_trekkingboots_run.wav | sturmankin | CC0 1.0 |
| [275252](https://freesound.org/s/275252/) | footsteps wooden dock low boomy.wav | lwdickens | CC0 1.0 |
| [332658](https://freesound.org/s/332658/) | Bubbles.wav | vjoe1985 | CC0 1.0 |
| [346694](https://freesound.org/s/346694/) | Body fall_02.wav | Adam_N | CC0 1.0 |
| [349264](https://freesound.org/s/349264/) | Clatter wood_03.wav | Adam_N | CC0 1.0 |
| [349271](https://freesound.org/s/349271/) | Clatter wood_10.wav | Adam_N | CC0 1.0 |
| [349273](https://freesound.org/s/349273/) | Clatter wood_11.wav | Adam_N | CC0 1.0 |
| [353799](https://freesound.org/s/353799/) | Footsteps_6_Dirt_shoe.wav | monte32 | CC0 1.0 |
| [360449](https://freesound.org/s/360449/) | Lagoon Bath.wav | jordir | CC0 1.0 |
| [378639](https://freesound.org/s/378639/) | fire_short.wav | 13FPanska_Kolar_Jan | CC0 1.0 |
| [379212](https://freesound.org/s/379212/) | walking in the deep snow | 13F_Panska_Petruzelova_Anna | CC0 1.0 |
| [399577](https://freesound.org/s/399577/) | Splash into water | WolffVisuals | CC0 1.0 |
| [409741](https://freesound.org/s/409741/) | 24.Fuego2.wav | las98 | CC0 1.0 |
| [410404](https://freesound.org/s/410404/) | Fire.000924_0418.wav | AlexanderChe | CC0 1.0 |

One more was chosen with these and is not played in the film, so it is not fetched: [406665](https://freesound.org/s/406665/), Head dunk into bathtub_big water splash.wav, by tlcolbe, CC0 1.0.

## Tools

Used to make the film and neither seen nor heard in it: ispc 1.22.0 (Intel Implicit SPMD Program Compiler, BSD-3-Clause), a C++ compiler, ffmpeg, Node, esbuild, Playwright and Chromium, and the Python packages in [`requirements.txt`](requirements.txt).
