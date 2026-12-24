# The shooting script

The trailer of Pluriverse, shot by shot: what is seen, what is heard, and what must be true of the engine. 2322 frames at 24 a second: **96.75 seconds, 46 pieces of film.** Wide 1920 x 804 (2.39:1) inside 1920 x 1080, and a vertical film of the same length, 1080 x 1920.

**To change the film change [`film/shots.py`](film/shots.py) (what is filmed) and [`film/edit.py`](film/edit.py) (order, length, light, words), and then this text.** The numbers below are those of the two files. How it is made is in [`README.md`](README.md).

**In one line.** A bridge lets somebody fall because only one person will swear to it; by the end there are three bridges, two of them were a quarrel, and nobody had to be wrong.

## The arc

1. **They fall, they learn why, they cross** (01 to 06). The rule broken, told, touched and mended with one bridge in 17 seconds.
2. **What else is like that** (07 to 18). Somebody who is there only if two people say so. Light that is late. A child who is not, where there was no war. A thing that speaks when it is burnt. One spot, five universes; then ten places in four seconds.
3. **Nobody has to be wrong, and nobody can do it alone** (20 to 27). Two bridges that were a quarrel both stand; a third is said, and lets its maker through; somebody comes; both run.
4. **How big it is, and whose turn it is** (28 to 31).

## The rules of the film

- Filmed at 2560 across, eight moments to a frame, and scaled down. Three looks, one to a world, and one for the map (`painter/grade/make.py`); shots that share a frame share a light to the last number: 07, 08; 11, 12; 20a, 20b, 20c. The page has no look and no grain.
- Every cut lies on a multiple of six frames: 80 beats a minute, felt in threes, 18 frames to a beat.
- One face, EB Garamond. **Upright is the film speaking; leaning is said or written in the worlds, letter for letter.** Words come from thin to full and leave the same way, like a thing getting its names.
- Without sound the film says the same.
- In Vouchsafe a person has one name to give at a time. That is why others stand behind the two old bridges.
- A key in a shot file that has to stand still gets the third item `"stop"`, or the painter's curve overshoots.

## The shots

Metres in the place: x east, y up, z south. `eye` is where the lens is, `aim` what it looks at; mm are of a picture 36 mm wide, and in the vertical 36 mm high. "Tick": twenty to a second of the world.

### 01a. They run

**Frames 0 to 42** (42 frames, 1.75 s; 0:00+00 to 0:01+18); look `vouchsafe`
- **Seen:** Somebody in a red hooded cloak runs at us down the middle of a plank bridge, whole, with a face, the posts going by. It is the angle of 25d: at the start one runs at us alone, at the end two do.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 680; they stand at [11.4, 21].
- **How the engine gets there:** Before the shot: vouch for sworn-bridge by traveller 4330. Also there: voice:traveller 4330 at [-19.6, 21.5]. In it: tick 0 walk to [-10, 21]; tick 61 unvouch sworn-bridge (voice:traveller 4330). Filmed from tick 33. Account of `sworn-bridge`, side in: 1.
- **Camera, wide:** eye [-0.77, 3.7, 20.75] @0s -> [-5.13, 3.8, 20.75] @1.75s; aim [6.83, 4.35, 21] @0s -> [-0.13, 4.35, 21] @1.75s; 28 mm
- **Camera, vertical:** eye [-0.77, 3.9, 20.75] @0s -> [-5.13, 4.0, 20.75] @1.75s; aim [6.83, 4.35, 21] @0s -> [-0.13, 4.45, 21] @1.75s; 33 mm
- **Heard:** Boots on wood; one singer, alone, on the first line of the theme.
- **Watch:** The sun must be on the face. It is another hour than 01b (680 and not 290). No dark disc on the white apron: `hem` keeps the legs behind it.

### 01b. The bridge goes, and nobody is there

**Frames 42 to 114** (72 frames, 3.00 s; 0:01+18 to 0:04+18); look `vouchsafe`, -0.35 stops
- **Seen:** One take. From the water, looking up: the timbers turn to loose strokes one can see the sky through, the person hangs a moment, drops, falls into the water and is gone. The camera goes on. A ghost of a bridge over empty water. Then the words.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 290; they stand at [11.4, 21].
- **How the engine gets there:** Before the shot: vouch for sworn-bridge by traveller 4330. Also there: voice:traveller 4330 at [-19.6, 21.5]. In it: tick 0 walk to [-10, 21]; tick 61 unvouch sworn-bridge (voice:traveller 4330). Filmed from tick 69. Pace 0.9 @0s stop -> 0.1 @0.08s stop -> 0.1 @0.62s stop -> 0.5 @0.8s stop. Account of `sworn-bridge`, side in: 1 @0s stop -> 0 @0.45s stop. `walker` comes: 1 @0.92s -> 0 @1.1s.
- **Camera, wide:** eye [-6.1, 2.0, 26.6] @0s -> [-5.8, 1.75, 26.3] @1.25s -> [-5.3, 1.35, 25.4] @3s; aim [-2.3, 3.0, 21] @0s -> [-2.3, 1.7, 21] @1.25s -> [-2.1, 1.6, 20.6] @3s; 32 mm
- **Camera, vertical:** eye [-5.9, 1.9, 27.4] @0s -> [-5.9, 1.9, 27.4] @1.25s -> [-5.6, 1.6, 26.6] @3s; aim [-2.3, 3.1, 21] @0s -> [-2.3, 2.2, 21] @1.25s -> [-2.3, 2.0, 21] @3s; 38 mm
- **Words:** "Two people swore to it. / Now one does." (ours, frames 69 to 114, 1.9 s).
- **Heard:** The wood cracks on the cut. A small plunge as the feet touch, frame 54; the singer is cut off in a vowel as the water closes, frame 65. From there the sound is under the water, and stays there until the cut to 03.
- **Watch:** The words begin at frame 27 of the shot, when the last of the cloak is gone, and not before. The engine lets them float where they fell; the shot lets go of them between .92 and 1.1 s (`gather` on 'walker'). The world runs at a tenth of its speed from .08 to .62 s and at half from .8 s. The keys of `pace` and `account` need the third item "stop", or the curve between them overshoots and they fall early.

### 03. Two on the bank

**Frames 114 to 174** (60 frames, 2.50 s; 0:04+18 to 0:07+06); look `vouchsafe`, -0.1 stops
- **Seen:** Wren in the straw hat, the red cloak, and the bridge as a sketch one can see the far bank through.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 290; they stand at [21.4, 20.8].
- **How the engine gets there:** Also there: wren at [19.7, 23.75]. In it: tick 2 walk to [20.9, 22.95] (wren). Filmed from tick 56. Account of `sworn-bridge`, side out: 0.45.
- **Camera, wide:** eye [26.3, 5.0, 21.95] @0s -> [25.2, 4.85, 21.8] @2.5s; aim [8, 3.2, 20.9]; 30 mm
- **Camera, vertical:** eye [26.6, 5.1, 22.1] @0s -> [25.8, 5.05, 22] @2.5s; aim [10, 3.4, 21.45]; 28 mm
- **Words:** *"That bridge has / one name on it. / It needs two."* (world, frames 115 to 174, 2.5 s).
- **Heard:** Air, gulls. A flute, more breath than tone, says the line in the rhythm of its words.
- **Watch:** The bridge is leaned toward the other account of it (`account`, side out, .45), as the page does when one looks at a thing as the other side has it. Left quite alone it breathes, and at the end of the shot looks nearly as whole as in 05.

### 04a. The hand

**Frames 174 to 210** (36 frames, 1.50 s; 0:07+06 to 0:08+18)
- **Seen:** The page itself. Left, water and a bridge that is hardly there. Right, in the page's own words: "Marrable Quenn stands behind it: 1 name of 2. It will not hold you." A finger comes and presses "Stand behind the sworn bridge".
- **How the page gets there:** `hands.mjs` opens the page at 960 x 560 (x2.6667), takes up Vouchsafe, presses the first button until "Stand behind the sworn bridge" can be seen (however many cards there are), walks to [24.5, 18.8], then [15.4, 22.8] (vertical [24.5, 18.8], then [20.3, 20.6]), waits, and touches the button at 1.125 s. One filming, `04.json`, 132 frames; this piece begins at frame 0. Wide: 1600 x 670 of it from x 900, y 350. Vertical: `04v.json`, the whole page of a phone, 134 frames, from frame 0.
- **Heard:** The room goes still for half a second. The touch at frame 201, one voice, one D.
- **Watch:** Nothing of ours is laid over it: no look, no grain, no words. It is enlarged about 1.2 times in the wide, so that the button can be read. The finger comes in along the button and lies on it for nine frames; the page acts when it lifts.

### 04b. The answer

**Frames 210 to 258** (48 frames, 2.00 s; 0:08+18 to 0:10+18)
- **Seen:** The same page, taken up again a second later (two in the vertical): they stand before a bridge that holds, and the page says "It has 2 of 2 names. It will bear you now."
- **How the page gets there:** `hands.mjs` opens the page at 960 x 560 (x2.6667), takes up Vouchsafe, presses the first button until "Stand behind the sworn bridge" can be seen (however many cards there are), walks to [24.5, 18.8], then [15.4, 22.8] (vertical [24.5, 18.8], then [20.3, 20.6]), waits, and touches the button at 1.125 s. One filming, `04.json`, 132 frames; this piece begins at frame 63. Wide: 2484 x 1040 of it from x 76, y 200. Vertical: `04v.json`, the whole page of a phone, 134 frames, from frame 86.
- **Heard:** The voice goes on through it.
- **Watch:** The jump is at the stoop. The sentence stands whole for 44 frames and more. In the vertical nobody may stand before the lens.

### 05. It holds

**Frames 258 to 336** (78 frames, 3.25 s; 0:10+18 to 0:14+00); look `vouchsafe`, -0.28 stops
- **Seen:** From behind them. The bridge stands, every plank of it, and the person runs out onto it. Wren looks after them.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 290; they stand at [20.2, 20.9].
- **How the engine gets there:** Also there: wren at [20.5, 22.9]. In it: tick 4 vouch sworn-bridge; tick 64 walk to [-10, 21]. Filmed from tick 36.
- **Camera, wide:** eye [25.6, 4.75, 20.4] @0s -> [23.7, 4.45, 20.5] @3.25s; aim [4, 2.9, 20.9]; 28 mm
- **Camera, vertical:** eye [25.2, 5.0, 21.6] @0s -> [23.5, 4.7, 21.4] @3.25s; aim [2, 2.9, 19.25]; 32 mm
- **Words:** *"A thing is as solid / as the people who / will swear to it."* (world, frames 259 to 336, 3.2 s).
- **Heard:** The second voice, a fifth above the first. A knock as they set off, at frame 294, and the theme is carried for the first time.
- **Watch:** The name is given before the shot begins (tick 4 of the run, the shot starts at tick 36). In the vertical Wren is out of the picture.

### 06. They run

**Frames 336 to 402** (66 frames, 2.75 s; 0:14+00 to 0:16+18); look `vouchsafe`, +0.15 stops
- **Seen:** Beside and behind them, over the water, the rail flying past in front.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 290; they stand at [20, 21].
- **How the engine gets there:** Before the shot: vouch for sworn-bridge. In it: tick 0 walk to [-14, 21]. Filmed from tick 44. Account of `sworn-bridge`, side in: 1.
- **Camera, wide:** eye [14.2, 4.6, 24.1] @0s -> [2.1, 4.1, 23.8] @2.75s; aim [9.6, 3.9, 20.8] @0s -> [-1.6, 3.9, 20.8] @2.75s; 30 mm
- **Camera, vertical:** eye [14.6, 4.9, 23.0] @0s -> [3.7, 4.6, 23.2] @2.75s; aim [9.1, 4.0, 20.3] @0s -> [-1.8, 4.0, 20.2] @2.75s; 34 mm
- **Heard:** Horns, low strings, boots on wood.
- **Watch:** The sun stands in the south-east. From the front they would be a dark shape.

### 07. Wren

**Frames 402 to 474** (72 frames, 3.00 s; 0:16+18 to 0:19+18); look `vouchsafe`, -0.1 stops
- **Seen:** Wren on the shore, three quarters to us, with a face; a red sail beside them.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 295.
- **How the engine gets there:** Before the shot: 1 people of that universe swear to wren. Also there: wren at [24.1, 32.3]. In it: tick 2 walk to [24.8, 31.3] (wren). Filmed from tick 40.
- **Camera, wide:** eye [28.65, 4.5, 27.75] @0s -> [28.1, 4.45, 28.0] @2.95s stop; aim [24.0, 4.27, 30.95] @0s -> [24.28, 4.3, 30.8] @2.95s stop; 70 mm
- **Camera, vertical:** eye [29.2, 4.56, 29.85] @0s -> [28.57, 4.48, 30.02] @2.95s stop; aim [24.6, 4.15, 30.88]; 50 mm
- **Words:** *"I want two people to say / that they have met me."* (world, frames 403 to 474, 3.0 s).
- **Heard:** The flute, plain, and one plank a beat.
- **Watch:** Low morning sun, hour 295, so that it comes in under the brim. They have come a step from the north-west, and so have their face to us. One person has sworn to Wren already, or the engine draws the face in crumbs. The picture has the same place and lens as 08, to the last number.

### 08. Nobody

**Frames 474 to 516** (42 frames, 1.75 s; 0:19+18 to 0:21+12); look `vouchsafe`, -0.1 stops
- **Seen:** The same place, the same boat, in a universe where nobody swore to Wren. No Wren.
- **Where:** vouchsafe, universe `hush`, place `hard`, hour 299.
- **Camera, wide:** eye [28.1, 4.45, 28.0]; aim [24.28, 4.3, 30.8]; 70 mm
- **Camera, vertical:** eye [28.57, 4.48, 30.02]; aim [24.6, 4.15, 30.88]; 50 mm
- **Words:** "Elsewhere, nobody did." (ours, frames 478 to 515, 1.5 s).
- **Heard:** Nothing but a little sea air at about -50 dBFS.
- **Watch:** The same lens to the last number.

### 09a. Light is slow

**Frames 516 to 546** (30 frames, 1.25 s; 0:21+12 to 0:22+18); look `latterlight`
- **Seen:** Night, snow. They stand by an hourglass and run off to the right, close by the lens; and when they are nearly out of the picture they are still standing by the hourglass, in late golden light.
- **Where:** latterlight, universe `trunk`, place `strand`, hour 835; they stand at [-43.2, 6.6].
- **How the engine gets there:** In it: tick 10 walk to [-26.6, 5.9]; tick 94 walk to [-27.2, 6.0]. Filmed from tick 8.
- **Camera, wide:** eye [-38.4, 2.9, 8.3]; aim [-43.0, 3.1, 6.4]; 32 mm
- **Camera, vertical:** eye [-38.4, 2.9, 8.3]; aim [-43.0, 3.4, 6.4]; 40 mm
- **Heard:** A piano note, and the same note again a beat later from the back of the church.
- **Watch:** The late light comes at about frame 18 and stands to the cut, while the red one goes out at the right: this is where it is understood. If it comes later, `from` higher. `hem` is 'bare' here: seen from the side the shins would stand out behind the cloak.

### 09b. One sees oneself still there

**Frames 546 to 618** (72 frames, 3.00 s; 0:22+18 to 0:25+18); look `latterlight`
- **Seen:** Through a long lens. They come toward us with their face to us, stop, and turn round. Behind them, between the house and the hourglass, stands their own late light, the same hood and the same cloak, touched with gold; then it goes too.
- **Where:** latterlight, universe `trunk`, place `strand`, hour 835; they stand at [-43.2, 6.6].
- **How the engine gets there:** In it: tick 10 walk to [-26.6, 5.9]; tick 94 walk to [-27.2, 6.0]. Filmed from tick 78. Pace 1 @0s stop -> 1 @0.85s stop -> 0.45 @1.05s stop.
- **Camera, wide:** eye [-11.5, 4.6, 2.6] @0s -> [-12.3, 4.5, 2.8] @3s; aim [-43.2, 2.6, 7.4]; 80 mm
- **Camera, vertical:** eye [-22.6, 3.7, 4.7] @0s -> [-23.4, 3.6, 5.0] @3s; aim [-43.2, 3.2, 7.2] @0s -> [-43.2, 3.2, 7.85] @1.2s; 50 mm
- **Words:** "Light is slow here." (ours, frames 550 to 614, 2.7 s).
- **Heard:** Each step comes back twice.
- **Watch:** One sees one's own late light only with `seen: walker`: what one's own eyes would be shown.

### 10. Three years

**Frames 618 to 702** (84 frames, 3.50 s; 0:25+18 to 0:29+06); look `latterlight`
- **Seen:** A man in a brown cloak, near. We draw back; he gets smaller; the posts of a gate slide in, and at last a woman in yellow with her back to us, looking.
- **Where:** latterlight, universe `trunk`, place `strand`, hour 850.
- **How the engine gets there:** Before the shot: 8 people of that universe swear to linnet. Also there: linnet at [-13.6, -47.6]. Filmed from tick 170. Account of `last-of-rafe`, side out: 1.
- **Camera, wide:** eye [-15.7, 5.3, -51.4] @-0.5s -> [-14.3, 5.75, -43.2] @3.5s; aim [-16.0, 5.15, -55.4] @-0.5s -> [-15.6, 5.2, -55.4] @3.5s; 36 mm
- **Camera, vertical:** eye [-15.7, 5.3, -51.2] @-0.5s -> [-14.5, 5.9, -42.6] @3.5s; aim [-16.0, 5.3, -55.4] @-0.5s -> [-13.9, 5.7, -55.4] @3.5s; 40 mm
- **Words:** *"He has been dead three years. / He is getting farther off."* (world, frames 622 to 702, 3.3 s).
- **Heard:** One cello, one line, the end of it heard only in the room.
- **Watch:** **It is the camera that goes away, not he.** His light goes from her by about a centimetre a day in the engine, which no shot can show. The words are the pack's own.

### 11. Her parents

**Frames 702 to 738** (36 frames, 1.50 s; 0:29+06 to 0:30+18); look `latterlight`
- **Seen:** Snow. A child with red-brown hair and a red cloak before the heap at the post.
- **Where:** latterlight, universe `trunk`, place `fifth-post`, hour 455.
- **How the engine gets there:** Filmed from tick 10.
- **Camera, wide:** eye [6.4, 1.7, -3.2] @0s -> [7.0, 1.75, -5.1] @1.45s stop; aim [2.2, 1.55, 0.0] @0s -> [2.4, 1.6, 0.1] @1.45s stop; 35 mm
- **Camera, vertical:** eye [6.3, 1.7, -3.0] @0s -> [6.8, 1.75, -4.8] @1.45s stop; aim [2.7, 1.95, 0]; 40 mm
- **Words:** "Her parents met in the war." (ours, frames 704 to 737, 1.4 s).
- **Heard:** A small bell, struck on the cut, frame 702.
- **Watch:** Pim's father was a prisoner and her mother his nurse. In the vertical the words are dark, because they stand on snow.

### 12. No war

**Frames 738 to 792** (54 frames, 2.25 s; 0:30+18 to 0:33+00); look `latterlight`
- **Seen:** The same frame in the universe where there was no war. No heap. She stands there grey, because there she is not so.
- **Where:** latterlight, universe `bells`, place `fifth-post`, hour 455.
- **How the engine gets there:** Filmed from tick 52.
- **Camera, wide:** eye [7.0, 1.75, -5.1]; aim [2.4, 1.6, 0.1]; 35 mm
- **Camera, vertical:** eye [6.8, 1.75, -4.8]; aim [2.7, 1.95, 0]; 40 mm
- **Words:** "Here, there was no war." (ours, frames 742 to 790, 2.0 s).
- **Heard:** The same bell's ring, and nobody to strike it.
- **Watch:** The same lens to the last number.

### 13. A thing is burnt

**Frames 792 to 858** (66 frames, 2.75 s; 0:33+00 to 0:35+18); look `ashenmere`, +0.1 stops
- **Seen:** Low red light, the fire at the left, both people whole. Over the shoulder of Isel Tarrow, in green, who has come this far and will come no nearer: they have her wooden spoon in the hand and go down to the fire with it.
- **Where:** ashenmere, universe `ashenmere`, place `x:lib-l3`; they stand at [-8, -9.4].
- **How the engine gets there:** In it: tick 4 take a:spoon; tick 66 burning a:spoon. Filmed from tick 34.
- **Camera, wide:** eye [-1.2, 3.5, -6.65] @0s -> [-1.6, 3.45, -6.75] @2.75s; aim [-7.9, 3.0, -9.15]; 43 mm
- **Camera, vertical:** eye [-1.2, 3.75, -6.7] @0s -> [-1.6, 3.7, -6.6] @2.75s; aim [-7.9, 3.1, -9.45]; 32 mm
- **Words:** "Here you burn a spoon / to hear what it knew." (ours, frames 793 to 858, 2.7 s).
- **Heard:** Ash.
- **Watch:** Isel stands where the world puts her and is moved by nobody. She says in the world: "You do it. It is on the bench. I will only stand here." The lens is long, so that the green fire beside the red one stays out of the picture.

### 14. What it knew

**Frames 858 to 930** (72 frames, 3.00 s; 0:35+18 to 0:38+18); look `ashenmere`
- **Seen:** From behind Isel, who looks on from the left (from the right in the vertical). The spoon goes in, they get up, and what it knew stands on the wall behind the fire.
- **Where:** ashenmere, universe `ashenmere`, place `x:lib-l3`; they stand at [-8, -9.4].
- **How the engine gets there:** In it: tick 4 take a:spoon; tick 66 burning a:spoon. Filmed from tick 122.
- **Camera, wide:** eye [0.9, 3.6, -9.8] @0s -> [0.1, 3.6, -9.75] @3s; aim [-13, 4.05, -9.15]; 42 mm
- **Camera, vertical:** eye [-0.8, 4.1, -6.95] @0s -> [-1.15, 4.12, -6.9] @3s; aim [-13, 4.75, -9.85]; 34 mm
- **Words:** *"He said her name / into the bowl of me / to see if it would hold."* (wall, frames 864 to 930, 2.8 s).
- **Heard:** The fire takes a breath and the spoon catches, frame 862; then one low man's voice, two notes.
- **Watch:** The words lie on the wall in three dimensions (`wall` in `film/edit.py`). If the camera moves they go with it; if the wall has moved they must be fitted again.

### 15. Turn the world

**Frames 930 to 1098** (168 frames, 7.00 s; 0:38+18 to 0:45+18); look `ashenmere`
- **Seen:** One person, one spot, in the middle of the picture before the lit house of the ship. The penguins, the fires, the second ship, the towers stay or go as the universe behind them is changed four times: orange dusk, white noon, green, night, pink.
- **Where:** ashenmere, universe `ashenmere`, place `x:lib-l1`; they stand at [-0.4, 12.2].
- **How the engine gets there:** Turned to quarantine, fracture, contact, reforged: 0 @1.4s stop -> 1 @2.1s stop -> 1 @3.05s stop -> 2 @3.7s stop -> 2 @4.47s stop -> 3 @5.03s stop -> 3 @5.6s stop -> 4 @6.1s stop.
- **Camera, wide:** eye [-0.4, 4.5, 17.6] @0s -> [-0.4, 4.5, 16.7] @7s; aim [-0.4, 6.6, -8]; 22 mm
- **Camera, vertical:** eye [-0.4, 5.4, 18.0] @0s -> [-0.4, 5.4, 17.0] @7s; aim [-0.4, 8.6, -8]; 28 mm
- **Words:** "Turn the world." (ours, frames 934 to 974, 1.7 s).
- **Heard:** Five low notes, one left behind by each place. The pulse doubles.
- **Watch:** The universes are turned as the page turns them. Keys at 1.4-2.1, 3.05-3.7, 4.47-5.03 and 5.6-6.1 s, each with "stop". The words are gone before the sky turns white. Nothing is hidden: the white stone is out because the camera stands elsewhere.

### 16a. Ten places

**Frames 1098 to 1116** (18 frames, 0.75 s; 0:45+18 to 0:46+12); look `ashenmere`
- **Seen:** Crystals at night. The burst begins: ten places in three worlds, dark to light, 18 frames, 12, 12, 12, 12 and then five of 6.
- **Where:** ashenmere, universe `contact`, place `x:catalog-vault`.
- **Camera, wide:** eye [0.6, 3.6, 19.5] @0s -> [0.2, 3.3, 11.5] @0.75s; aim [-0.4, 2.7, -14] @0s -> [-0.4, 2.7, -14] @0.75s; 24 mm
- **Camera, vertical:** eye [0.55, 3.6, 18.3] @0s -> [0.2, 3.3, 11.5] @0.75s; aim [-0.4, 2.7, -14] @0s -> [-0.4, 2.7, -14] @0.75s; 30 mm
- **Heard:** Under every cut one deep stroke, over every cut a glass, always higher.

### 16b. A lit door

**Frames 1116 to 1128** (12 frames, 0.50 s; 0:46+12 to 0:47+00); look `latterlight`
- **Seen:** A house alone at night, its door alight, the dishes on the plain.
- **Where:** latterlight, universe `quiet`, place `the-wait`, hour 880.
- **Camera, wide:** eye [5.4, 8.1, 5.6] @0s -> [3.0, 8.0, 4.6] @0.5s; aim [-10, 8.9, 1.3] @0s -> [-10, 8.9, 1.3] @0.5s; 28 mm
- **Camera, vertical:** eye [5.4, 8.1, 5.6] @0s -> [3.0, 8.0, 4.6] @0.5s; aim [-10, 9.4, 4.4] @0s -> [-10, 9.4, 4.4] @0.5s; 34 mm
- **Watch:** It has a camera of its own in the vertical, or the edge cuts the house.

### 16c. A door in the dark

**Frames 1128 to 1140** (12 frames, 0.50 s; 0:47+00 to 0:47+12); look `ashenmere`
- **Seen:** A blue door in a tear.
- **Where:** ashenmere, universe `contact`, place `x:catalog-vault`.
- **Camera, wide:** eye [5.4, 4.3, -5.6] @0s -> [8.8, 4.5, -7.2] @0.5s; aim [13.2, 4.7, -8.2] @0s -> [13.2, 4.7, -8.2] @0.5s; 26 mm
- **Camera, vertical:** eye [5.4, 4.3, -5.6] @0s -> [8.8, 4.5, -7.2] @0.5s; aim [13.2, 4.7, -8.2] @0s -> [13.2, 4.7, -8.2] @0.5s; 32 mm

### 17a. Thorns

**Frames 1140 to 1152** (12 frames, 0.50 s; 0:47+12 to 0:48+00); look `ashenmere`
- **Seen:** A garden of thorns.
- **Where:** ashenmere, universe `thornveil`, place `thorn:v4`.
- **Camera, wide:** eye [9.6, 3.0, 16] @0s -> [6.4, 3.0, 14.4] @0.5s; aim [-2.5, 3.2, -4] @0s -> [-2.5, 3.2, -4] @0.5s; 26 mm
- **Camera, vertical:** eye [9.6, 3.0, 16] @0s -> [6.4, 3.0, 14.4] @0.5s; aim [-2.5, 3.2, -4] @0s -> [-2.5, 3.2, -4] @0.5s; 32 mm

### 17b. The dish

**Frames 1152 to 1164** (12 frames, 0.50 s; 0:48+00 to 0:48+12); look `latterlight`
- **Seen:** The great dish from below.
- **Where:** latterlight, universe `trunk`, place `the-wait`, hour 740.
- **Camera, wide:** eye [10.5, 8.0, 13] @0s -> [8.6, 11.0, 10.5] @0.5s; aim [0, 11.5, -9] @0s -> [0, 11.5, -9] @0.5s; 24 mm
- **Camera, vertical:** eye [10.5, 8.0, 13] @0s -> [8.6, 11.0, 10.5] @0.5s; aim [0, 11.5, -9] @0s -> [0, 11.5, -9] @0.5s; 30 mm

### 18a. A market

**Frames 1164 to 1170** (6 frames, 0.25 s; 0:48+12 to 0:48+18); look `vouchsafe`
- **Seen:** A red and white stall.
- **Where:** vouchsafe, universe `winter-assize`, place `harbour`, hour 340.
- **Camera, wide:** eye [19, 7.2, 6.4] @0s -> [17.2, 6.8, 4.4] @0.25s; aim [10, 5.4, -8] @0s -> [10, 5.4, -8] @0.25s; 26 mm
- **Camera, vertical:** eye [19, 7.2, 6.4] @0s -> [17.2, 6.8, 4.4] @0.25s; aim [10, 5.4, -8] @0s -> [10, 5.4, -8] @0.25s; 32 mm

### 18b. The same door, another world

**Frames 1170 to 1176** (6 frames, 0.25 s; 0:48+18 to 0:49+00); look `vouchsafe`
- **Seen:** The blue door among books.
- **Where:** vouchsafe, universe `two-doors`, place `list-hall`, hour 340.
- **Camera, wide:** eye [-6.5, 3.0, -8.6] @0s -> [-8.7, 2.9, -9.6] @0.25s; aim [-15.2, 2.7, -11.1] @0s -> [-15.2, 2.7, -11.1] @0.25s; 26 mm
- **Camera, vertical:** eye [-6.5, 3.0, -8.6] @0s -> [-8.7, 2.9, -9.6] @0.25s; aim [-15.2, 2.7, -11.1] @0s -> [-15.2, 2.7, -11.1] @0.25s; 32 mm

### 18c. The glass house

**Frames 1176 to 1182** (6 frames, 0.25 s; 0:49+00 to 0:49+06); look `latterlight`
- **Seen:** A dome of glass under an amber sky.
- **Where:** latterlight, universe `early`, place `strand`, hour 420.
- **Camera, wide:** eye [9, 7.0, -4] @0s -> [7, 6.8, -7.5] @0.25s; aim [0, 8, -21] @0s -> [0, 8, -21] @0.25s; 24 mm
- **Camera, vertical:** eye [9, 7.0, -4] @0s -> [7, 6.8, -7.5] @0.25s; aim [0, 8, -21] @0s -> [0, 8, -21] @0.25s; 30 mm
- **Heard:** The ground is taken away here, one beat before 20. Only the glass goes on, three steps upward.

### 18d. The post

**Frames 1182 to 1188** (6 frames, 0.25 s; 0:49+06 to 0:49+12); look `latterlight`
- **Seen:** The post in snow.
- **Where:** latterlight, universe `quiet`, place `fifth-post`, hour 420.
- **Camera, wide:** eye [16, 5, 16] @0s -> [14, 4.8, 13.6] @0.25s; aim [0, 3, 0] @0s -> [0, 3, 0] @0.25s; 24 mm
- **Camera, vertical:** eye [16, 5, 16] @0s -> [14, 4.8, 13.6] @0.25s; aim [0, 3, 0] @0s -> [0, 3, 0] @0.25s; 30 mm

### 18e. White

**Frames 1188 to 1194** (6 frames, 0.25 s; 0:49+12 to 0:49+18); look `ashenmere`
- **Seen:** Evenwater, nearly white.
- **Where:** ashenmere, universe `glassdeep`, place `a:evenwater`.
- **Camera, wide:** eye [2.2, 3.4, 15] @0s -> [1.8, 3.2, 12.4] @0.25s; aim [0.5, 3.0, -7] @0s -> [0.5, 3.0, -7] @0.25s; 26 mm
- **Camera, vertical:** eye [2.2, 3.4, 15] @0s -> [1.8, 3.2, 12.4] @0.25s; aim [0.5, 3.0, -7] @0s -> [0.5, 3.0, -7] @0.25s; 32 mm

### 20a. One bridge

**Frames 1194 to 1230** (36 frames, 1.50 s; 0:49+18 to 0:51+06); look `vouchsafe`, -0.2 stops, black and white points [0.09, 0.9]
- **Seen:** The strait from above, and a slow push toward it that goes on through 20b and 20c. On the left a bridge, whole, with five people at its foot.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 372.
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the low side 2; vouch for sworn-bridge by somebody of the low side 3; vouch for sworn-bridge by somebody of the low side 4; vouch for sworn-bridge by somebody of the low side 5; vouch for sworn-bridge by somebody of the high side 1 in held; vouch for sworn-bridge by somebody of the high side 2 in held; vouch for sworn-bridge by somebody of the high side 3 in held; vouch for sworn-bridge by somebody of the high side 4 in held; vouch for sworn-bridge by somebody of the high side 5 in held. Also there: voice:somebody of the low side 1 at [20.5, 19.6], voice:somebody of the low side 2 at [21.6, 21.0], voice:somebody of the low side 3 at [20.8, 22.6], voice:somebody of the low side 4 at [22.9, 22.2], voice:somebody of the low side 5 at [22.6, 19.9]. Account of `sworn-bridge`, side in: 1.
- **Camera, wide:** eye [45.0, 18.5, 0.3] @0.0s -> [44.81, 18.4, 0.3] @0.5s -> [44.27, 18.11, 0.3] @1.0s -> [43.44, 17.67, 0.3] @1.5s; aim [-6.0, 0.0, 0.3] @0.0s -> [-6.05, 0.03, 0.3] @0.5s -> [-6.19, 0.11, 0.3] @1.0s -> [-6.42, 0.23, 0.3] @1.5s; 20 mm
- **Camera, vertical:** eye [26.0, 55.0, 0.3] @0.0s -> [25.89, 54.94, 0.3] @0.5s -> [25.56, 54.76, 0.3] @1.0s -> [25.06, 54.48, 0.3] @1.5s; aim [-13.0, 3.0, 0.3] @0.0s -> [-13.05, 3.0, 0.3] @0.5s -> [-13.19, 3.0, 0.3] @1.0s -> [-13.42, 3.0, 0.3] @1.5s; 21.5 mm
- **Words:** *"Low bridge."* (world, frames 1196 to 1229, 1.4 s).
- **Heard:** One chord, D minor, on the left.
- **Watch:** 20a, 20b and 20c are three pieces of one move of the camera (`push` in `film/shots.py`), so both cuts match. In the vertical the lens is over the bank and the strait fills the middle and the lower half.

### 20b. The other bridge

**Frames 1230 to 1278** (48 frames, 2.00 s; 0:51+06 to 0:53+06); look `vouchsafe`, -0.2 stops, black and white points [0.09, 0.9]
- **Seen:** The same move in the universe they split off into: on the right a bridge, whole, with five others at its foot. The left one is not there.
- **Where:** vouchsafe, universe `held`, place `hard`, hour 372.
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1 in vouchsafe; vouch for sworn-bridge by somebody of the low side 2 in vouchsafe; vouch for sworn-bridge by somebody of the low side 3 in vouchsafe; vouch for sworn-bridge by somebody of the low side 4 in vouchsafe; vouch for sworn-bridge by somebody of the low side 5 in vouchsafe; vouch for sworn-bridge by somebody of the high side 1 in held; vouch for sworn-bridge by somebody of the high side 2 in held; vouch for sworn-bridge by somebody of the high side 3 in held; vouch for sworn-bridge by somebody of the high side 4 in held; vouch for sworn-bridge by somebody of the high side 5 in held. Also there: voice:somebody of the high side 1 at [20.0, -18.6], voice:somebody of the high side 2 at [21.2, -20.2], voice:somebody of the high side 3 at [20.4, -21.6], voice:somebody of the high side 4 at [22.6, -19.4], voice:somebody of the high side 5 at [22.2, -21.2]. Account of `sworn-bridge`, side in: 1.
- **Camera, wide:** eye [43.44, 17.67, 0.3] @0.0s -> [42.37, 17.1, 0.3] @0.5s -> [41.11, 16.43, 0.3] @1.0s -> [39.72, 15.68, 0.3] @1.5s -> [38.25, 14.9, 0.3] @2.0s; aim [-6.42, 0.23, 0.3] @0.0s -> [-6.7, 0.39, 0.3] @0.5s -> [-7.04, 0.57, 0.3] @1.0s -> [-7.41, 0.77, 0.3] @1.5s -> [-7.8, 0.99, 0.3] @2.0s; 20 mm
- **Camera, vertical:** eye [25.06, 54.48, 0.3] @0.0s -> [24.42, 54.12, 0.3] @0.5s -> [23.67, 53.7, 0.3] @1.0s -> [22.83, 53.24, 0.3] @1.5s -> [21.95, 52.75, 0.3] @2.0s; aim [-13.42, 3.0, 0.3] @0.0s -> [-13.7, 3.0, 0.3] @0.5s -> [-14.04, 3.0, 0.3] @1.0s -> [-14.41, 3.0, 0.3] @1.5s -> [-14.8, 3.0, 0.3] @2.0s; 21.5 mm
- **Words:** *"High bridge."* (world, frames 1232 to 1277, 1.9 s).
- **Heard:** Another chord, a semitone higher, on the right.
- **Watch:** This is the engine's own copy of the universe after the stone is set down (`universe: held`). Acts for it carry `in`.

### 20c. Both

**Frames 1278 to 1374** (96 frames, 4.00 s; 0:53+06 to 0:57+06); look `vouchsafe`, -0.2 stops, black and white points [0.09, 0.9]
- **Seen:** The two are brought together and it is settled so that both stand. The right one comes, and both stand, with empty water between them.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 372.
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the low side 2; vouch for sworn-bridge by somebody of the low side 3; vouch for sworn-bridge by somebody of the low side 4; vouch for sworn-bridge by somebody of the low side 5; vouch for sworn-bridge by somebody of the high side 1 in held; vouch for sworn-bridge by somebody of the high side 2 in held; vouch for sworn-bridge by somebody of the high side 3 in held; vouch for sworn-bridge by somebody of the high side 4 in held; vouch for sworn-bridge by somebody of the high side 5 in held. Also there: voice:somebody of the low side 1 at [20.5, 19.6], voice:somebody of the low side 2 at [21.6, 21.0], voice:somebody of the low side 3 at [20.8, 22.6], voice:somebody of the low side 4 at [22.9, 22.2], voice:somebody of the low side 5 at [22.6, 19.9], voice:somebody of the high side 1 at [20.0, -18.6], voice:somebody of the high side 2 at [21.2, -20.2], voice:somebody of the high side 3 at [20.4, -21.6], voice:somebody of the high side 4 at [22.6, -19.4], voice:somebody of the high side 5 at [22.2, -21.2]. In it: tick 4 bring held in; tick 17 settle aef85e588e5ca5f5 by braid. Account of `sworn-bridge`, side in: 1 @0s -> 1 @0.5s -> 0 @0.9s.
- **Camera, wide:** eye [38.25, 14.9, 0.3] @0.0s -> [36.75, 14.1, 0.3] @0.5s -> [35.28, 13.32, 0.3] @1.0s -> [33.89, 12.57, 0.3] @1.5s -> [32.63, 11.9, 0.3] @2.0s -> [31.56, 11.33, 0.3] @2.5s -> [30.73, 10.89, 0.3] @3.0s -> [30.19, 10.6, 0.3] @3.5s -> [30.0, 10.5, 0.3] @4.0s; aim [-7.8, 0.99, 0.3] @0.0s -> [-8.2, 1.21, 0.3] @0.5s -> [-8.59, 1.43, 0.3] @1.0s -> [-8.96, 1.63, 0.3] @1.5s -> [-9.3, 1.81, 0.3] @2.0s -> [-9.58, 1.97, 0.3] @2.5s -> [-9.81, 2.09, 0.3] @3.0s -> [-9.95, 2.17, 0.3] @3.5s -> [-10.0, 2.2, 0.3] @4.0s; 20 mm
- **Camera, vertical:** eye [21.95, 52.75, 0.3] @0.0s -> [21.05, 52.25, 0.3] @0.5s -> [20.17, 51.76, 0.3] @1.0s -> [19.33, 51.3, 0.3] @1.5s -> [18.58, 50.88, 0.3] @2.0s -> [17.94, 50.52, 0.3] @2.5s -> [17.44, 50.24, 0.3] @3.0s -> [17.11, 50.06, 0.3] @3.5s -> [17.0, 50.0, 0.3] @4.0s; aim [-14.8, 3.0, 0.3] @0.0s -> [-15.2, 3.0, 0.3] @0.5s -> [-15.59, 3.0, 0.3] @1.0s -> [-15.96, 3.0, 0.3] @1.5s -> [-16.3, 3.0, 0.3] @2.0s -> [-16.58, 3.0, 0.3] @2.5s -> [-16.81, 3.0, 0.3] @3.0s -> [-16.95, 3.0, 0.3] @3.5s -> [-17.0, 3.0, 0.3] @4.0s; 21.5 mm
- **Words:** *"There were always two bridges."* (world, frames 1326 to 1372, 1.9 s).
- **Heard:** Both chords at once, grinding; at frame 1324 one low E flat under them, both open out, and they are one chord.
- **Watch:** Brought together at tick 4, settled at tick 17. `keep` .6: the left bridge does not leave the picture while it is told anew; without it both go to mist at frame 34, as if both were lost. The red one is not in the picture. The words come at frame 48 of the shot, when both are there to be seen. No side is marked as having won.

### 21. Say there is a third

**Frames 1374 to 1458** (84 frames, 3.50 s; 0:57+06 to 1:00+18); look `vouchsafe`, -0.25 stops
- **Seen:** They kneel on the bank between the two old bridges and stand up; over the empty water a bridge comes as a sketch; they run onto it, and it lets them through. It is cut while they are still upright and only their feet are gone.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 368; they stand at [25.6, 0.9].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90. In it: tick 7 vouch bridge~aa11bb; tick 43 walk to [8, 0.3]. Pace 1 @0s stop -> 1 @2.95s stop -> 0.5 @3.05s stop. `bridge~aa11bb` comes: 0 @1.5s -> 0.45 @2.6s -> 0.56 @3.5s.
- **Camera, wide:** eye [30.2, 6.7, 1.85] @0s -> [28.2, 6.4, 1.7] @3.5s; aim [8, 3.1, 0.1]; 26 mm
- **Camera, vertical:** eye [30.6, 6.9, 1.3] @0s -> [28.6, 6.7, 1.2] @3.5s; aim [8, 4.0, 0.2]; 28 mm
- **Words:** "Say there is a third." (ours, frames 1382 to 1440, 2.4 s).
- **Heard:** Something very low as they kneel. Boots on earth, then planks as it comes, a crack at frame 1455. The thud and a gull fall over the first frames of 23.
- **Watch:** The bridge has been said before the shot, and what they give at tick 7 is the one name they have. `from` and that tick are set so that the last frame still shows them upright: a tick sooner, and one sees them fall. It never comes further than a sketch in this shot (`gather` ends at .56), because it has one name of two.

### 23. Alone, and then not

**Frames 1458 to 1554** (96 frames, 4.00 s; 1:00+18 to 1:04+18); look `vouchsafe`, +0.35 stops
- **Seen:** Dusk, from before them. They stand near, at the right, with their face to us. Somebody in a cream cloak comes over the hill behind them and stops beside them: two faces.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 755; they stand at [24.6, 1.1].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid. Also there: voice:traveller 4330 at [39.0, -4.0]. In it: tick 6 walk to [24.8, -0.7] (voice:traveller 4330). Filmed from tick 34.
- **Camera, wide:** eye [19.9, 4.95, 2.05] @0s -> [20.7, 5.0, 1.65] @4s; aim [25.2, 5.05, -0.46] @0s -> [25.2, 5.05, -0.5] @4s; 38 mm
- **Camera, vertical:** eye [19.2, 4.9, 1.2] @0s -> [20.0, 5.0, 0.9] @4s; aim [25.2, 5.9, -0.1] @0s -> [25.2, 5.9, 0.2] @4s; 34 mm
- **Words:** *"Ask somebody to stand / behind it with you."* (world, frames 1472 to 1546, 3.1 s).
- **Heard:** One violin, thin. Somebody else's steps, coming nearer.
- **Watch:** The bridge has not been said yet in this telling.

### 24a. Two names

**Frames 1554 to 1596** (42 frames, 1.75 s; 1:04+18 to 1:06+12); look `vouchsafe`
- **Seen:** From behind the two of them, the empty water before them: both go down on their hands together, and get up.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 292; they stand at [23.9, 0.75].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90. Also there: voice:traveller 4330 at [23.9, -0.75]. In it: tick 12 vouch bridge~aa11bb; tick 12 vouch bridge~aa11bb (voice:traveller 4330). `bridge~aa11bb` comes: 0 @1.5s -> 1 @3.0s.
- **Camera, wide:** eye [27.6, 6.3, 0.1] @0s -> [26.6, 6.15, 0.05] @3.5s; aim [8, 3.4, 0]; 26 mm
- **Camera, vertical:** eye [28.0, 6.3, 0.1] @0s -> [27.2, 6.1, 0.05] @3.5s; aim [10, 5.3, -0.5]; 26 mm
- **Heard:** Hands on the ground at frames 1574 and 1577; both names given at 1591. Two voices, a fifth apart; the pulse builds from nothing.
- **Watch:** Two visitors with two keys give their name at tick 12. 24a and 24b are one take, 84 frames, and there is no cut to be seen between them. From the front the kneeling is a fold in a cloak and nothing one can read.

### 24b. It comes

**Frames 1596 to 1638** (42 frames, 1.75 s; 1:06+12 to 1:08+06); look `vouchsafe`
- **Seen:** The take goes on. Between them the bridge comes, from wisps to planks.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 292; they stand at [23.9, 0.75].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90. Also there: voice:traveller 4330 at [23.9, -0.75]. In it: tick 12 vouch bridge~aa11bb; tick 12 vouch bridge~aa11bb (voice:traveller 4330). `bridge~aa11bb` comes: 0 @1.5s -> 1 @3.0s.
- **Camera, wide:** eye [27.6, 6.3, 0.1] @0s -> [26.6, 6.15, 0.05] @3.5s; aim [8, 3.4, 0]; 26 mm
- **Camera, vertical:** eye [28.0, 6.3, 0.1] @0s -> [27.2, 6.1, 0.05] @3.5s; aim [10, 5.3, -0.5]; 26 mm
- **Heard:** One voice more each time.
- **Watch:** The second half of 24a (`reel` in `film/edit.py`). The bridge shows from frame 5 and is firm at 18.

### 25a. Both run

**Frames 1638 to 1674** (36 frames, 1.50 s; 1:08+06 to 1:09+18); look `vouchsafe`, black and white points [0.05, 0.95]
- **Seen:** From under the bridge. Seven quick angles of the same run: this, their faces, low behind, their faces coming up to the lens, beside, the faces nearest, from behind.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 296; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330). Filmed from tick 14.
- **Camera, wide:** eye [19.96, 2.9, 7.6] @0s -> [13.99, 2.9, 7.6] @1.5s; aim [14.46, 5.0, 0] @0s -> [8.49, 5.0, 0] @1.5s; 32 mm
- **Camera, vertical:** eye [19.96, 2.9, 8.2] @0s -> [13.99, 2.9, 8.2] @1.5s; aim [15.56, 5.0, 0] @0s -> [9.59, 5.0, 0] @1.5s; 36 mm
- **Heard:** Everybody; and a second line six units behind the tune, which is the round of 29 and 30.
- **Watch:** All seven are one run by the engine; each shot is cut out of it at its own tick (`from`).

### 25b. Their faces

**Frames 1674 to 1692** (18 frames, 0.75 s; 1:09+18 to 1:10+12); look `vouchsafe`, black and white points [0.05, 0.95]
- **Seen:** From before them, both, chest and head, through a long lens.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 690; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330). Filmed from tick 32.
- **Camera, wide:** eye [7.08, 5.5, -0.4] @0s -> [4.49, 5.5, -0.4] @0.75s; aim [12.18, 6.25, 0.05] @0s -> [9.19, 6.25, 0.05] @0.75s; 74 mm
- **Camera, vertical:** eye [7.58, 5.45, 1.5] @0s -> [4.89, 5.45, 1.5] @0.75s; aim [12.78, 6.52, 0.06] @0s -> [9.79, 6.52, 0.06] @0.75s; 58 mm
- **Watch:** Hour 690, for the sun on the faces (25b, 25d, 25f). From behind (25a, 25c, 25e, 25g) it is 296, or the red cloak goes black. No fist may come into the wide picture: at the belt it is a black hole. The vertical shows them to the apron, and `hem` keeps the legs behind it.

### 25c. Behind them

**Frames 1692 to 1716** (24 frames, 1.00 s; 1:10+12 to 1:11+12); look `vouchsafe`, black and white points [0.05, 0.95]
- **Seen:** Low, behind the two.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 296; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330). Filmed from tick 40.
- **Camera, wide:** eye [16.29, 5.0, -0.1] @0s -> [11.21, 5.0, -0.1] @1.0s; aim [0.19, 5.8, -0.1] @0s -> [-3.79, 5.8, -0.1] @1.0s; 26 mm
- **Camera, vertical:** eye [15.19, 5.3, -0.15] @0s -> [10.71, 5.3, -0.15] @1.0s; aim [0.19, 6.9, -0.2] @0s -> [-3.79, 6.9, -0.2] @1.0s; 31 mm, shutter open 360 degrees

### 25d. Up to the lens

**Frames 1716 to 1740** (24 frames, 1.00 s; 1:11+12 to 1:12+12); look `vouchsafe`, black and white points [0.05, 0.95]
- **Seen:** From before them; they run up to the lens.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 690; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330). Filmed from tick 60.
- **Camera, wide:** eye [1.01, 5.0, -0.2] @0s -> [-1.37, 5.0, -0.2] @1.0s; aim [8.21, 5.6, 0] @0s -> [4.23, 5.6, 0] @1.0s; 28 mm
- **Camera, vertical:** eye [1.51, 4.8, -0.2] @0s -> [-1.67, 4.8, -0.2] @1.0s; aim [8.21, 6.7, 0.34] @0s -> [4.23, 6.7, 0.34] @1.0s; 40 mm

### 25e. Beside them

**Frames 1740 to 1758** (18 frames, 0.75 s; 1:12+12 to 1:13+06); look `vouchsafe`, black and white points [0.05, 0.95]
- **Seen:** Beside the red one, the rail between.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 296; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330). Filmed from tick 74.
- **Camera, wide:** eye [5.32, 5.75, 3.1] @0s -> [2.33, 5.75, 3.1] @0.75s; aim [2.22, 5.35, -0.2] @0s -> [-0.77, 5.35, -0.2] @0.75s; 30 mm
- **Camera, vertical:** eye [5.32, 5.75, 3.1] @0s -> [2.33, 5.75, 3.1] @0.75s; aim [2.22, 5.35, -0.2] @0s -> [-0.77, 5.35, -0.2] @0.75s; 40 mm

### 25f. The two faces

**Frames 1758 to 1770** (12 frames, 0.50 s; 1:13+06 to 1:13+18); look `vouchsafe`, black and white points [0.05, 0.95]
- **Seen:** The two faces once more, nearest, the ship and the sky behind them.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 690; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330). Filmed from tick 84.
- **Camera, wide:** eye [-2.77, 5.5, 0.8] @0s -> [-4.56, 5.5, 0.8] @0.5s; aim [2.43, 6.33, -0.15] @0s -> [0.44, 6.33, -0.15] @0.5s; 72 mm, shutter open 90 degrees
- **Camera, vertical:** eye [-1.97, 5.5, 1.6] @0s -> [-3.76, 5.5, 1.6] @0.5s; aim [2.43, 6.52, 0] @0s -> [0.44, 6.52, 0] @0.5s; 59 mm, shutter open 90 degrees
- **Watch:** The shutter is open a quarter of the time only, and the lens hardly comes nearer, or the faces blur.

### 25g. Only their feet

**Frames 1770 to 1794** (24 frames, 1.00 s; 1:13+18 to 1:14+18); look `vouchsafe`, black and white points [0.05, 0.95]
- **Seen:** From behind, over the planks, toward the far bank.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 296; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330). Filmed from tick 88.
- **Camera, wide:** eye [6.43, 6.1, -0.3] @0s -> [0.95, 6.25, -0.3] @1.0s; aim [-11.37, 5.2, -0.3] @0s -> [-15.35, 5.2, -0.3] @1.0s; 24 mm
- **Camera, vertical:** eye [5.93, 5.9, -0.25] @0s -> [1.25, 6.0, -0.25] @1.0s; aim [-11.37, 6.2, 0.1] @0s -> [-15.35, 6.2, 0.1] @1.0s; 35 mm
- **Heard:** In the last half beat everything stops but their feet.
- **Watch:** The hour of 25a, c and e. 27 goes on in nearly the same light.

### 27. Three bridges

**Frames 1794 to 1878** (84 frames, 3.50 s; 1:14+18 to 1:18+06); look `vouchsafe`, -0.1 stops, black and white points [0.09, 0.9]
- **Seen:** In one move from behind the two of them back and up over the whole strait: three bridges, side by side, a horizon, a clear green sea, and people on all three. The ten who quarrelled run on the two old ones.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 372; they stand at [17, 0.8].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [17.8, -0.8], voice:somebody of the low side 1 at [21, 20.4], voice:somebody of the low side 2 at [19, 21.6], voice:somebody of the low side 3 at [15, 20.4], voice:somebody of the low side 4 at [13, 21.6], voice:somebody of the low side 5 at [9, 20.4], voice:somebody of the high side 1 at [22, -20.6], voice:somebody of the high side 2 at [20, -19.4], voice:somebody of the high side 3 at [16, -20.6], voice:somebody of the high side 4 at [14, -19.4], voice:somebody of the high side 5 at [10, -20.6]. In it: tick 4 walk to [-10, 0.6]; tick 8 walk to [-10, -0.6] (voice:traveller 4330); tick 14 walk to [-10, 21] (voice:somebody of the low side 1); tick 16 walk to [-10, 21] (voice:somebody of the low side 2); tick 18 walk to [-10, 21] (voice:somebody of the low side 3); tick 20 walk to [-10, 21] (voice:somebody of the low side 4); tick 22 walk to [-10, 21] (voice:somebody of the low side 5); tick 15 walk to [-10, -20] (voice:somebody of the high side 1); tick 17 walk to [-10, -20] (voice:somebody of the high side 2); tick 19 walk to [-10, -20] (voice:somebody of the high side 3); tick 21 walk to [-10, -20] (voice:somebody of the high side 4); tick 23 walk to [-10, -20] (voice:somebody of the high side 5). Filmed from tick 22.
- **Camera, wide:** eye [19.2, 6.3, 0] @0s -> [27, 10, 0.3] @1.2s -> [42, 16.5, -0.6] @3.25s stop -> [42, 16.5, -0.6] @3.5s; aim [2, 5.0, 0] @0s -> [-4, 4.4, 0] @1.2s -> [-14, 4.6, 1.9] @3.25s stop -> [-14, 4.6, 1.9] @3.5s; 20 mm
- **Camera, vertical:** eye [19.2, 6.6, 0] @0s -> [27, 12, 0.3] @1.2s -> [40, 22, 0.3] @3.25s stop -> [40, 22, 0.3] @3.5s; aim [2, 5.6, 0] @0s -> [-3, 5.8, 0.1] @1.2s -> [-6, 6.5, 0.3] @3.25s stop -> [-6, 6.5, 0.3] @3.5s; 19.5 mm
- **Heard:** The deepest note, everybody; the first fifth of the theme three times, one voice for each bridge; a dead stop at frame 1872, the only one in the film.
- **Watch:** The biggest move in the film. It comes to rest at 3.25 s, with the sound. Hour 372, the light of 20c, so that two bridges visibly become three; at 690 the two cloaks go black on the cut, and the eye loses the two people in the largest shot.

### 28. How many

**Frames 1878 to 1968** (90 frames, 3.75 s; 1:18+06 to 1:22+00); look `loom`
- **Seen:** The map: islands hung on cords of light, one for every universe; at the end the one root they all grow from.
- **Where:** the map of all three, universe `vouchsafe`, place `hard`.
- **Camera, wide:** eye [-92, 64, -2] @0s -> [-172, 98, 18] @1.8s -> [-262, 126, 62] @3.75s; aim [-55.5, 54, -29] @0s -> [-39, 44, -29] @1.8s -> [2, 36, -32] @3.75s; 28 mm
- **Camera, vertical:** eye [-92, 64, -2] @0s -> [-240, 124, 66] @3.75s; aim [-52.2, 55, -20] @0s -> [2, 70, 0] @3.75s; 29 mm
- **Words:** "Go in / anywhere. / Say otherwise." (ours, frames 1892 to 1964, 3.0 s).
- **Heard:** After a second of nothing, the five low notes from 15, turned over, far off.
- **Watch:** The words stand clear of every cord.

### 29. Hello

**Frames 1968 to 2034** (66 frames, 2.75 s; 1:22+00 to 1:24+18); look `vouchsafe`, +0.05 stops
- **Seen:** Wren, at night, in the frame of 07.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 845.
- **How the engine gets there:** Before the shot: 2 people of that universe swear to wren. Also there: wren at [24.1, 32.3]. In it: tick 2 walk to [24.8, 31.3] (wren). Filmed from tick 40. Pace 0.8.
- **Camera, wide:** eye [28.1, 4.45, 28.0]; aim [24.28, 4.3, 30.8]; 70 mm
- **Camera, vertical:** eye [28.57, 4.48, 30.02]; aim [24.6, 4.15, 30.88]; 50 mm
- **Words:** *"Hello. We have met."* (world, frames 1976 to 2031, 2.3 s).
- **Heard:** The flute has the line from the start of the film, and a singer comes in under it: it was a round.
- **Watch:** Two people of this universe have sworn that they met Wren.

### 30. The name

**Frames 2034 to 2184** (150 frames, 6.25 s; 1:24+18 to 1:31+00); look `vouchsafe`, +0.5 stops
- **Seen:** Two people on the middle bridge at night. The title comes as loose strokes and is made whole. The land lies low in the picture, so that every line stands on plain sky.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 870; they stand at [8.4, 0.5].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90; vouch for bridge~aa11bb; vouch for bridge~aa11bb by traveller 4330. Also there: voice:traveller 4330 at [7.2, 0.5].
- **Camera, wide:** eye [14.6, 5.2, -5.4] @0s -> [16.6, 5.3, -7.0] @6.25s; aim [6.7, 7.2, 2.2] @0s -> [6.7, 7.9, 2.2] @5.5s stop; 30 mm
- **Camera, vertical:** eye [8.3, 5, 16] @0s -> [8.3, 5.1, 18] @6.25s; aim [7.8, 8.2, 0]; 36 mm
- **Words:** "PLURIVERSE" (name, frames 2058 to 2184, 5.2 s). "It opens in a browser." (under, frames 2082 to 2126, 1.8 s). "Bring somebody." (under, frames 2128 to 2184, 2.3 s). "markjspivey-xwisee.github.io/interego/applications/pluriverse" (where, frames 2129 to 2184, 2.3 s).
- **Heard:** The singer comes home on the note that was cut off at the start; at frame 2082 a second voice, alone for a second and a quarter.
- **Watch:** **The address was not live when this was written.** `./make.sh --no-address` leaves it out and moves nothing else.

### 31. Once more

**Frames 2184 to 2322** (138 frames, 5.75 s; 1:31+00 to 1:36+18); look `vouchsafe`, +0.35 stops
- **Seen:** Night, from the side. They run at the middle bridge, which nobody has sworn to and which is a sketch; they tip at frame 33 of the shot; black at 35, before they lie. Alone on the black the line; and then who made the sounds.
- **Where:** vouchsafe, universe `vouchsafe`, place `hard`, hour 885; they stand at [26, 0.6].
- **How the engine gets there:** Before the shot: set down the stone (held); vouch for sworn-bridge by somebody of the low side 1; vouch for sworn-bridge by somebody of the high side 1 in held; bring held in; settle aef85e588e5ca5f5 by braid; say the middle bridge: kind "site", form "bridge", name "the middle bridge", within {"ref": "hard"}, at [7, 0], size [3, 1.2, 32], turn 90. In it: tick 6 walk to [12, 0.3]. Filmed from tick 3. `bridge~aa11bb` comes: 0.6.
- **Camera, wide:** eye [27.0, 7.1, 7.2] @0s -> [24.0, 6.7, 6.0] @1.6s; aim [23.2, 5.2, 0.2] @0s -> [22.8, 5.1, 0.2] @0.45s -> [17.6, 4.3, 0] @1.6s; 25 mm
- **Camera, vertical:** eye [27.7, 7.8, 7.4] @0s -> [25.8, 7.4, 6.2] @1.6s; aim [23.6, 5.1, 0.2] @0s -> [23.3, 5.1, 0.2] @0.45s -> [18.6, 4.5, 0.1] @1.6s; 27 mm
- **Words:** *"No names, that's a view."* (world, frames 2227 to 2270, 1.8 s). "Sound made from recordings by Ircam (TinySOL), VocalSet, Alexander Holm and Chisato Yamauchi (Salamander piano), / and the St. Nicholas Chapel room responses of Zerwas and Kayku. CC BY 4.0 and 3.0; altered." (credit, frames 2272 to 2322, 2.1 s).
- **Heard:** They hum the first two notes. The crack is on the first black frame, 2219, the thud four and a half frames later; then a breath. Under the credit somebody else, far off, hums the same two notes.
- **Watch:** No words over the run: the line is the answer to it. The credit shows only when the score is laid in (`when: score`).

## Where the words are from

Leaning ones were found letter for letter in the three packs or in the engine: 03, 05, 07, 10, 14 (the third sentence of the spoon's own line, `a:spoon-1`), 20, 23, 29, 31. **20a and 20b are the first words of the two halves of the quarrel as its people put it**, in the pack of Vouchsafe. The upright ones are ours and say what the engine does: 01b (two names, now one), 08, 09, 11 (a nurse and a prisoner), 12, 13, 15, 21, 28, 30.

## What must be true of the engine

If one of these is not so, the shot goes or the engine is mended. The film is not to be made to look as if.

1. A bridge with one name of two lets a person through; with two it holds. (01, 05, 21, 24, 31)
2. Somebody can take their name off, and whoever is on the thing falls. (01)
3. The page says how many names a thing has and that it will not hold, has the button "Stand behind the sworn bridge", and says afterwards that it will bear one. (04)
4. A thing short of names, or contested, is drawn thinner, and one can lean toward the other account of it. (01, 03, 05, 20)
5. In The Hush there is no Wren; in Vouchsafe two names make Wren firm. (07, 08, 29)
6. In Latterlight one sees one's own late light, on the page and not only in the painter. (09)
7. In The Bell Line Kept there was no war, and Pim stands there pale. (12)
8. One can take the spoon and burn it at the red fire on that level; Isel stands by and looks on; it says those sentences. (13, 14)
9. One can turn on the spot from Ashenmere into Silent Flame, The Semiotic Fracture, Ash on Glass and Ashenmere Reforged. (15)
10. The ten places of the burst can be walked to in the universes they are filmed in. (16 to 18)
11. Two universes in which different people stand behind different bridges can be brought together, and settled so that both stand; no side is marked as having won anywhere on the page. (20)
12. **Anybody can put up a bridge of their own there, 3 m by 32 m, with what the page gives them,** and it needs two names. Done on the page, in a copy of Vouchsafe. It could not be left where the film has it: there its west end is inside the rocks called the Nose, and the page says so. Pushed east until its middle lay at 8.75 instead of 7, it could. (21, 24, 27)
13. **A second person, in another browser, arrives in the same universe, is seen walking there in clothes of their own, and can give the second name.** This is the promise of the film. Done on the page in two browsers over a relay, all on one machine: the bridge of 12 with one name let its maker through, the second name came from the other browser, and both walked over. One cannot build while one walks with somebody, so the bridge is put up before the other is asked, as in the film. On two machines it is not tried. (23 to 27)
14. The map shows all the universes and one can go in at any of them, and say otherwise without asking leave. (28)
15. It opens in a browser, with nothing to install and no account. (30)
16. The ids the shots ask for are still there: `sworn-bridge`, `wren`, `linnet`, `pim`, `a:spoon`, `x:lib-l1`, `x:lib-l3`, `x:catalog-vault`, `thorn:v4`, `the-wait`, `a:evenwater`; `hush`, `bells`, `quarantine`, `fracture`, `contact`, `reforged`, `thornveil`, `glassdeep`, `quiet`, `early`, `winter-assize`, `two-doors`; the paradox `aef85e588e5ca5f5`; and the two visitors' keys still give a red hooded cloak and a cream one.

## Where the picture is ours and not the engine's

Said here so that nobody has to find it out.

- **The pictures are not taken from the page's own renderer**, except 04. `painter/native` paints the engine's strokes on the processor, by a program written after the engine's shaders; what stands where, who moves how, faces, houses, ground, colours and light it reads from the engine. Drawn once each at the same moment and compared, seven views came to a mean difference of .11 to .27 in steps of 255, and 99.3 to 99.9 % of all values lie within 4 steps.
- **What is added is a camera**: eight moments to a frame while the shutter is open, 1.6 times as many strokes as the page has at its best (twice as many in 15), a grade, grain and darkened corners. What stands closer to the lens than a metre is not drawn (30 cm in 01a and in 25b to 25g, two metres in 15). A shot may also say how finely somebody is drawn (`detail`, `loosen`), how far forward they come (`ahead`), whether their legs stay behind the skirt (`hem`), whether a thing stands on while it is told anew (`keep`) and who is left out (`hide`).
- The bridge in 21 and 24 comes when the picture needs it and not in the tick in which it was said. How it comes, and how long it takes, is the engine's.
- **The third bridge as a sketch, in 21 and in 31, is set by the shot** (`gather`, .56 and .6). It has one name in 21 and none in 31, and the engine lets them through both times by its own rule; but left alone the engine draws it firmer than that.
- **Whoever falls is let go by the shot.** In 01b they float on the water where they fell, as they do on the page; the film takes them out of the picture in a fifth of a second.
- **How far people come forward in the order of painting** (`ahead`). The page paints the walker as if they stood two and a half metres nearer, so that no sand lies over their feet. In 01b, and on the bridge that does not hold in 21 and 31, the film has a quarter of a metre, so that the water and the loose planks may lie over them. Everywhere else it is the page's.
- The hour of the day is chosen for each picture and does not run on. 01a and 01b differ, 25 goes to and fro between two hours, 27 has that of 20c, 23 has its own.
- In 01b the world runs at a tenth of its speed for half a second and at half speed afterwards, in 09b at less than half, at the end of 21 at half, in 29 at four fifths.
- In 10 the camera goes away, not the man. And he is told two ways: as Linnet has him, at the gate, and as the universe has him, eight metres farther out. The engine shows both at once; the film leaves the farther one out (`hide`), because two of him would be read as two men.
- **In 20c the bridge that is told anew stands on for six tenths of a second as it was** (`keep`), until the new telling has come over it. In the engine the one goes while the other comes, and half-way both bridges are mist.
- **In 01a, 09a and 25d the legs of the one in red are kept behind the skirt** (`hem`): their thighs are left out and shins and feet put back, in 09a left out. In the engine the knee stays behind a long skirt, but where a foot comes down in front, a hand's breadth of shin shows on the apron.
- In 27 the ten people who quarrelled are placed on the two old bridges by us and told to walk over them. They walk by the engine's own steps.
- 23 is filmed before the third bridge is said, 24 after, in two tellings of the same history.
- The west end of the third bridge is inside the rocks on the bank. It is said to the engine as it stands in the shot, and the engine lets it be. The page would have it put a little farther east.
- In 07 Wren is drawn with finer strokes that lie closer (`detail` 10, `loosen` .15), and one person has sworn to them before the shot, by the engine's own act.
- The two people are two visitors with two keys whom the painter moves in one universe on one machine. That two browsers can do it was seen on the page (13 above).
- 04 is the real page, but cut short by a jump of one second (two in the vertical), and cropped; 04a is a little enlarged. The fingertip is drawn by us.
- The words on the wall in 14 are laid on by us; the engine shows the same sentence as text.
- Every shot has a light and a look of its own laid over the engine's picture; 01b, 03, 05, 07, 08, 20 and 21 are darkened so that words can be read on them, and under words lies a soft shade. 06, 13, 23, 29, 30 and 31 are brightened.
- The white stone of 15 is there; the camera does not look at it.

## What the film showed of the engine

- A bridge with one name of two breathes, and at the top of a breath it can be taken for whole. The bridge in 31 that nobody has sworn to looks firmer than one would think, unless the shot says otherwise.
- On the page of 04 the small line "4 voices, clear" stands beside "It will not hold you." A stranger reads it as the opposite.
- **The dead man's poncho (10)** lets a few dark strokes and a spot of red through at the chest when one is near.
- **Where the forward foot comes down, some of the shin shows on a long skirt**, in the colour of the stockings, and for a frame the sole. The page shows it too.
- Faces against the light are nearly black. A little light from the ground would let the film, and anybody, look at people in the morning.
