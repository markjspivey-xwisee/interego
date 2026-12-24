# The Pluriverse trailer

96.75 seconds, 24 frames a second, in two films: wide, 1920 x 1080 with a picture of 1920 x 804 in it, and vertical, 1080 x 1920. Everything they were made with is here, so they can be changed and made again. The finished videos lie with the page about it, `docs/applications/pluriverse/about/media/trailer.mp4` and `trailer-tall.mp4`.

## What is in it

- **46 pieces of film out of Pluriverse's own three packs.** What stands where, who moves how, what happens when somebody vouches, the faces, the ground, the colours and the light all come from the engine in the folder above. `film/shots.py` says, for each shot, where the camera is, what hour it is and what is done.
- **One shot of the real page** (04), filmed in a browser. The fingertip on it is drawn.
- **A score**, written to the cut in `sound/score/` and played by programs from recordings of real instruments and singers. Feet, water, fire and wood are recordings too. The page's own sounds are quoted.
- **Words.** What leans is said or written in the worlds, letter for letter. What stands upright is said by the film.

[`SCRIPT.md`](SCRIPT.md) goes through it shot by shot: what is seen, what is heard, where the words come from, and what must be true of the engine for the film to be honest. [`CREDITS.md`](CREDITS.md) says whose recordings and letters these are.

### What in it is not the engine's own doing

- **All shots but 04 are painted by `painter/`, not by the page.** It is a second painter, written after the engine's `splat/renderer.ts` and `web/walk.ts`, that runs on the processor and draws the same strokes. Held against the engine's own renderer in seven views, it came to a mean difference of .11 to .27 in steps of 255, with 99.3 to 99.9 % of all values within 4 steps.
- **It has a film camera, which the page has not**: several moments to a frame while the shutter is open, more strokes than the page draws, a grade, grain and darkened corners. What is very near the lens is left out.
- **Some things were set by hand for one shot**, such as finer strokes for a face, legs kept behind a skirt, or a second telling of a person left out.
- **The second person is moved by the painter**, in one universe on one machine. In shots 23 to 27 two people meet on a bridge that one of them put up. The same was done afterwards on the page, once, in two browsers over a relay, all on one machine: one put the bridge up and fell through it, the other came and gave the second name, and both walked over. On two machines nobody has tried it.

The whole list is in `SCRIPT.md`, under "Where the picture is ours and not the engine's".

### What nobody has done

Nobody has heard the sound, and nobody has watched the film at speed. The picture was judged from single frames, and the sound was only measured. Before it is published somebody should watch it once with headphones and once on a telephone.

The address on the last picture, `markjspivey-xwisee.github.io/interego/applications/pluriverse`, opened on 23 December 2026. If the page moves, change it, or use `--no-address`.

## Make it

You need Node 22, Python 3.13, `ffmpeg`, a C++ compiler, the Node headers that come with Node, and [ispc](https://github.com/ispc/ispc/releases) 1.22. For the disk: 4 GB for the picture, and about 10 GB for the sound.

```bash
(cd ../../.. && npm ci && npm run build && npx playwright install chromium)
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
./fetch.sh
./make.sh
./make.sh picture cut --vertical
```

The packages of the repository have to be built, because the engine is bundled with them. If `ispc` is not in the path, say where it is: `ISPC=/path/to/ispc ./make.sh`.

`./fetch.sh` downloads 1371 recordings from the public places named in `CREDITS.md`, about 2.2 GB, and checks each against the sum in `sound/recordings.txt`. `./fetch.sh --check` only checks what is there.

Everything that is made goes to `build/`, which git leaves alone: `build/film.mp4`, `build/film-tall.mp4` and `build/score/score.wav`. A run that was stopped goes on where it was when it is started again.

| Part | What it makes | Time |
|---|---|---|
| `./make.sh sound` | the score | 5 to 9 minutes, and longer the first time, when the instruments are made ready |
| `./make.sh picture cut` | the wide film | 1 hour on four cores, with `WORKERS=4` |
| `./make.sh picture cut --vertical` | the vertical film | 55 minutes, likewise |
| `./make.sh picture cut --small` | small frames and few strokes, to look at the cut | about 40 minutes |

The machine had other work to do meanwhile; the times of the sound and of the small film are from two of its cores. `WORKERS=4` paints with four programs at once, one to a core. It is 3 if nothing is said.

## Change it

| To change | Do this |
|---|---|
| A shot: camera, hour, what is done | Edit it in `film/shots.py`. Look at single frames with `python film/shots.py && node painter/shoot.mjs 05 --draft --stills 0,40` (the painter has to be built: `sh painter/native/build.sh`, once). Then `./make.sh picture cut`: only what has changed is filmed again. |
| Where a camera could stand | `node painter/scout.mjs 05 '[{"eye": [25, 4.7, 20.4], "aim": [4, 2.9, 20.9], "mm": 28}]' --sheet build/look.png` takes small stills from other places. The vertical camera is the second one of each shot and has to be looked at by itself (`--vertical`). |
| A word on the screen | Edit its `say(...)` in `film/edit.py`: the shot, the voice, the first and last frame, the words, then the place in the wide picture and in the vertical one. Then `./make.sh cut` and `python check/contrast.py --full`. In the vertical film no word may stand in the top 220 points, under 1540, or right of 950, where a telephone lays its own signs. |
| The address, or the line for the sound | `WHERE` and the `credit` line in `film/edit.py`. The licences ask for the credit. It is shown only when there is a score. |
| Order and length of the shots | `SHOTS` in `film/edit.py`, in steps of six frames. The music is written for these lengths, and the program stops if they no longer hold. Then `LENGTHS` in `sound/score/falls.py`, `OFF` in `sound/score/score.py` and `RIDES` in `sound/score/levels.py` have to follow. |
| Light and colour | `stops` and `levels` of the shot in `film/edit.py`. The looks themselves are in `painter/grade/make.py`. |
| How loud something is | `sound/score/levels.py`: `TRIM` for the whole film, `LIFT` for one scene. Then `./make.sh sound cut`. |
| The music | `sound/score/score.py`, then `./make.sh sound cut`. |
| When a sound falls | The moments and the steps are taken from the shots each time. To set one by hand, write `sound/score/marks.json`, for example `{"PRESS": 206}`, in frames of the film. `build/score/work/marks.log` says where each came from. |
| An instrument that is not played so far | Name its recordings in `sound/recordings.txt` (`python sound/fetch.py --add source member path` reads one and writes its line), add it to `library` in `make.sh`, and delete `build/sound/lib/ready`. A piano note that is not played so far needs its line too: `python sound/fetch.py --add piano '<member>' 'sal/<member>'`. |
| The page in 04 | It is filmed from `docs/applications/pluriverse/index.html`. `PAGE` and the crops are in `film/edit.py`, what the finger does in `film/shots.py`. `node painter/hands.mjs 04 --look --stills 0` lists the buttons that are there. |

`PLV_ENGINE` and `PLV_PAGE` name another engine folder or another page.

### When the engine has changed

Both programs need the lists and the painter, which `./make.sh` makes. Without a run of it: `python film/shots.py && python film/edit.py && sh painter/native/build.sh`.

- **`node film/told.mjs`** runs the world of every shot without drawing it and compares what happens with `film/told.json`: who is there, what falls in which moment, how high the sea stands. It names the shots that go otherwise. Change those in `film/shots.py`, and when all is as wanted, `node film/told.mjs --save` keeps the new state.
- **`node check/signs.mjs`** says whether the engine's shaders are still the ones the painter was written after. If they are not, `make.sh` stops. Carry the change of `splat/renderer.ts` into `painter/native/film.ispc.txt` and `film.cc.txt`, build with `sh painter/native/build.sh`, run `node painter/check/same.mjs`, and only then write the new signs in `CARRIED` in `painter/src/paper.ts`. `PLV_ANYWAY=1` paints in spite of it, for a quick look and not for the film.
- **`node painter/check/page.mjs`** compares how the page and the painter pose and order things. It is for changes in `web/walk.ts`, which stop nothing by themselves.

New figures, houses, colours and grounds need none of this. The painter reads them from the engine each time.

The sources of the native part end in `.txt` because the repository keeps a list of the kinds of file it holds and these are not on it. `painter/native/build.sh` copies them to `build/` under their own names and compiles them there.

## Check it

Run these from this folder. The first two need the film, the next two the clips it was joined from.

- `python check/film.py build/film.mp4`: frames, cuts where the list has them, frames that stand still, flashes (no more than three in a second), and the level of the sound.
- `python check/film.py build/film-tall.mp4`: the same for the vertical film.
- `python check/contrast.py --full`: whether every word can be read, 4 to 1 or better, and whether a telephone covers one. About 5 minutes for both films.
- `python check/wall.py --full`: the same for the words on the wall in 14.
- `check/frames.sh wide 05 24a`: four finished frames of each shot, to look at.
- `build/score/work/check.log`: the level (-16 LUFS), the peaks (under -1 dBFS), the silences, and every named moment beside its frame.
- `node painter/check/same.mjs`: the painter against the engine's renderer, in seven views.

Making it again gives the same painted pictures and the same grain, bit for bit. What a browser makes differs a little from one run to the next: the frames of the page in 04, and the page's own sounds in the score, there by no more than two steps in 24 bits.
