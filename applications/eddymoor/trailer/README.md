# The Eddymoor trailer

One minute 46 seconds, 1080p, 24 frames a second. Everything it was made with is here, so it can be changed and made again. The finished video is not kept in the repository.

## What is in it

- **23 cinematic shots**, drawn by `film/` in a browser with three.js. The land, its charge and the two great surges are Overfall's own, worked out by the game's engine (`film/land.mjs` wrote `film/land.json`). The creatures are three-dimensional versions of the ones the game draws. This is not gameplay, and the trailer says so on screen.
- **4.5 seconds of gameplay** (`shoot/gameplay.mp4`), recorded from a real session on a local copy of the game, and labelled as gameplay.
- **A score** at 80 beats a minute, written to the cut in `sound/score.py` and played by recordings of real instruments and a sampled choir. The other sounds are made from noise and tones in `sound/sfx.py`.
- **Narration** by an AI voice. The takes used are in `takes.zip`.

`plan.json` is the one place that says how long each shot is, and what is said when. Only `film/shots.js` and the score need to agree with it, and a test checks the shots.

## Make it

You need Node 22, Python 3.12 or 3.13, `ffmpeg` with libass, and about 3 GB of disk.

```bash
npm ci && npx playwright install chromium
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt && pip install --no-deps tinysoundfont==0.3.7
./fetch.sh
./make.sh
```

`tinysoundfont` goes in without its dependencies because the only one is a sound card driver, which nothing here uses.

The result is `build/eddymoor-trailer-full-quality.mp4` and a lighter `build/eddymoor-trailer.mp4`. The pictures are the slow part: about 45 minutes with three browsers on a machine with no graphics card. Sound takes about one minute and the cut about five.

`./make.sh sound`, `./make.sh picture` and `./make.sh cut` do one part each.

## Change it

| To change | Do this |
|---|---|
| A shot | Edit it in `film/shots.js`. Try it small with `node shoot/render.mjs .5 3 s13`. Then delete its pieces, `build/shots/s13_*`, and run `./make.sh picture cut`. |
| The music or a sound | Edit `sound/score.py` or `sound/sfx.py`, then `./make.sh sound cut`. |
| A line of narration | Edit it in `plan.json`, run `python sound/narrate.py 05`, listen to `build/takes/05.flac`, put it in with `zip -j takes.zip build/takes/05.flac`, then `./make.sh sound cut`. |
| A caption | Edit it in `plan.json`, then `./make.sh cut`. |
| The gameplay | Start the game (`npm start` in the folder above) and record a session with `node shoot/play.mjs`. Draw the four clips from it with `node shoot/replay.mjs`, then join them with `python shoot/gameplay.py`. |
| The land | `node film/land.mjs` takes the live moor as it is now. The shots are staged on the land that is here, so expect to move cameras. |

The four gameplay clips were drawn like this. The times are seconds into the session that was recorded, so a new one needs its own:

```bash
node shoot/replay.mjs a 53.9 1.6 58 1.5 24 607,18,1313,549.8
node shoot/replay.mjs b 56 2.6 46 2.5 24 720,195,768,321.6
CURSOR=1 node shoot/replay.mjs k 62.55 0.85 58 2 24 980,10,940,393.6
node shoot/replay.mjs d 63.79 1.0 46 2.5 24 720,195,768,321.6
```

## Check it

Run these from this folder after `./make.sh`. `check/listen.py` also needs `./fetch.sh checks`.

- `python check/seams.py`: a jump where two separately drawn pieces of a shot meet.
- `python check/sync.py`: whether each sound lands on its moment, and whether anything clicks or clips.
- `python check/chroma.py`: which notes sound where, and how far out of tune they are.
- `python check/listen.py`: what a speech recogniser hears in the finished mix.
- `python check/peek.py out.jpg 4 640 2.5 47.3 98`: frames as they will look, captions included.

Making it again gives the same pictures and the same music. The whispers between 1:00 and 1:09 come out slightly different each time, because the AI voice that makes them does.

## Credits

| | |
|---|---|
| [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) | The orchestra. CC0. |
| [Florestan Ahh Choir](https://huggingface.co/datasets/NicolaDiSalvatore/florestan-ahh-choir-soundfont) | The choir. CC0. |
| [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M) | The narrator and the whispers. Apache-2.0. |
| [three.js](https://threejs.org) | Drawing. MIT. |
| Alegreya and Alegreya Sans | Titles and captions, from [`../client/fonts`](../client/fonts). SIL Open Font License. |

The recordings and the voice are fetched, not kept here.
