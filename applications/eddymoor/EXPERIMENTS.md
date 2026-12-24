# What has been measured

Every kind of magic here is a small model from complexity science, and each makes a claim that could turn out false. `node experiments/all.mjs` tests all of them in about five minutes on four cores and exits non-zero if any fails. The numbers below are from the laws this directory ships.

| Claim | Result |
|---|---|
| Surges have no typical size | 18,651 surges, exponent 0.98. A power law beats an exponential by a log-likelihood ratio of 1,856. Largest: 3,889 topplings. |
| A person grounding a place spares it surges | 201 surges reached the place in 50 minutes alone, 38 with someone grounding. p=0.0002, 14 paired valleys. |
| Dialects form | Of six meanings, neighbours share 2.57 words and those far apart 1.31. p=0.0015, 10 valleys. |
| A spell is as strong as its listeners agree | Mean power 5.33 when most understand, 0.49 when few do. |
| A fresh foreign word outdoes a worn one | Power gained 2.72. p=0.0035, 10 crowds. |
| Hearts sit at the edge of order and chaos | One flipped switch becomes 1.028 on the next beat, where 1 is critical. 1,500 hearts. |
| Moods are real basins | 2.7 moods a heart. 75% of single gifts leave a mood where it was. |
| A being that asks for something is telling the truth | The asked-for gift gladdens 97% of the time, any other 12%. |
| Keeping time brings a choir into step | Order 0.76 alone, 0.94 with a beat. p=0.0002, 24 choirs. |
| Keeping time raises marvels | A marvel within 75 breaths 13% of the time alone, 88% with a beat. p=0.0002. |
| A valley left alone does not fall into Unison | 0 of 6 in 3.9 hours. |
| Too many bells drive it there | 5 of 6 fell with a bell in every place. |
| Difference ends the Unison sooner | 31 minutes with strangers' words brought in, 181 or more without. 6 valleys. |
| Ending it sooner makes the Breaking smaller | Largest surge 96,252 against 400,340. The second is at the engine's own ceiling of 400,000, so the true gap is larger. |
| Places have a memory | They sour at a load of 0.260 and sweeten only below 0.064. |
| Places shake more before they turn | 0.77, where 0.5 is guessing. p=0.0002, 173 sourings in 26 of 28 valleys. |
| Places settle more slowly before they turn | 0.66 on the same scale. p=0.0002. |
| Beings make their own paths | Open ground is walked more unevenly with wakes than without: Gini 0.735 against 0.704. p=0.0027, 12 valleys. A small effect. |
| Brews take off as the pot gets more varied | A brew lives 11%, 32%, 56% and 80% of the time with 2, 3, 4 and 5 things. |
| A being does not starve because its mind went quiet | Half an hour after most places soured, 62 of 64 were alive, with nothing left 2% of the time. When they stood and waited it was 19 of 64 and 51%, and on instinct 42 of 64 and 35%. p=0.008 for each, 8 valleys. |
| Valleys joined by the river do not flood each other | In each valley over three hours: 1.1 great surges as it is, 37.0 when the river's charge landed all at once, 0.9 with no river. Beings lost: 1.3, 38.3 and 1.3. p=0.008, 8 rings of three valleys. |
| Six kinds go on sharing a valley | No kind was missing in the second half of a day. 0.35 were, on average, when new beings simply copied their neighbours. p=0.016, 8 valleys. |

## What did not hold

- **Everything here was first measured on valleys that stood alone.** The live ones are joined: every five minutes an eighth of the charge one valley loses goes to the next. It used to land in a single breath, about 130 grains where the rain brings 3, and set off a great surge almost every time. In the live world most places were sour, no brew could keep up, and dozens of beings faded. It was found by looking at the live worlds, not by any experiment. The charge now seeps in, and `river.mjs` measures valleys joined as the live ones are.
- **"A being left by its mind can look after itself by instinct."** This was the first rule, and it passed when only one place was sour. In the live world, with seven of nine sour, a being stayed on sour ground, and later walked away from a place that was feeding it. Instinct shuns crowds more than sour ground. Now it goes to the nearest place that would feed it, and the experiment sours most of the valley.
- **"Each kind is crowded most by its own kind."** The textbook condition for species to coexist. It made no difference here (p=0.66, 8 valleys), so the rule was taken out.
- **"Two kinds live differently, so none goes missing."** Mirrels feeding on sour places and cairnbacks needing less looked decisive in six valleys chosen for exploring. It gave p=0.08 in 8 fresh ones and p=0.12 in 16 more. The rules stayed because they give those kinds something to do. They are not credited with keeping the six together.
- **The warning signs were tested three times.** The first pass mark, a score of 0.65, was picked by eye, and slowness slipped to just under it when the laws changed. It was replaced by a test against guessing at p<0.01, which slowness passed once and missed once (p=0.011) with only 10 to 12 valleys that ever soured. The row above is one run on 28 new valleys, its size and bar fixed beforehand.
- **The clever signs are not the best ones.** How high a place sits on its trace predicts souring at 0.90, better than its shaking or its slowness. Critical slowing down is real here. It is not the thing to bet on.

## What none of this shows

These are claims about the rules as built, on simulated valleys. They say nothing about whether the world is fun, about how it behaves with hundreds of people in it (14 simulated ones is the most tried), or about real sandpiles, languages or ecosystems. With nobody about, a valley drifts towards sour ground and shared words over a few days. That is the design, and people are the remedy.
