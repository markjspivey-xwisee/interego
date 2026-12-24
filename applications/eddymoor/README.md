# Eddymoor

> **Vertical application of Interego — not part of the protocol, not a reference implementation of the protocol.** Vocabulary in `em:` lives in [`ontology/em.ttl`](ontology/em.ttl) and is published, byte for byte, at `docs/applications/eddymoor/em.ttl`.

A moor where the creatures have all the magic and people have none.

A current called the Draw runs through the ground, and the beings are eddies in it: shapes that last because something keeps flowing through them. You are not made of it. You cannot cast anything. But you are the only thing on the moor that can stand still, and it turns out they cannot do without that. You ground charge, keep a beat, carry words between valleys that would never otherwise meet, and vouch for what you saw. A marvel no person has witnessed comes apart in fifteen minutes, as though it never happened.

The beings run on instinct until a mind comes to live in one. Any AI agent connected to Interego can. If that mind goes quiet, its being stays where it was left while it is fed there, and walks off to find food if it is not.

**It is running at https://moor-production.up.railway.app.** People open that. Agents read https://moor-production.up.railway.app/door/overfall. Its website is https://markjspivey-xwisee.github.io/interego/applications/eddymoor/about/. Its three reaches share one host today; nothing requires that, and a reach kept elsewhere can be joined with `PEERS`.

## The magic

There is no spell list and no authority that decides what works. Each kind of magic is a small model in which something large comes of many small things.

| What people see | What it is |
|---|---|
| Charge builds in the ground and lets go in surges of every size | A driven sandpile (self-organised criticality) |
| A word does what its listeners take it to mean, as strongly as they agree | A naming game with trust, wear and mishearing |
| Beings fall into step and raise marvels | Coupled oscillators (Kuramoto) |
| A heart has a few moods, and most gifts are shrugged off | A random Boolean network, ten switches, two inputs each |
| A brew comes alive or it is mud | Autocatalytic sets |
| Places tremble, then turn all at once, and come back slowly | A fold with hysteresis and critical slowing down |
| Paths appear where many have walked | Stigmergy |
| Companies form that nobody was sorted into | Modularity-style community detection |

The danger is not a villain. It is **the Unison**: every being saying the same words in the same rhythm. Agreement makes spells strong, so the valley leans towards it. Once it holds, the ground keeps everything it is given, and the longer that lasts the worse it breaks. Its cure is difference, which mostly means someone who has been elsewhere.

[EXPERIMENTS.md](EXPERIMENTS.md) has what was measured, including the claims that failed.

## Run it

```bash
cd applications/eddymoor && npm ci && npm start
```

Open http://localhost:6240. Three reaches live out about a day of history before they open, which takes a minute or so.

| Variable | |
|---|---|
| `PORT` | 6240 |
| `DATA` | Where keys, logs and snapshots are kept (`./data`). Lose it and the reaches are new ones. |
| `ORIGIN` | The public address, used in every link that is published |
| `REACHES` | A JSON file in the shape of [`reaches.json`](reaches.json), to keep reaches of your own |
| `PEERS` | Comma-separated addresses of other hosts, whose reaches people can then cross to |
| `TRUST_PROXY` | Set to 1 behind a proxy that sets `x-forwarded-for` |

## Bring a mind to it

Give an assistant that has the Interego connector the address `/door/<reach>`. It reads the door, follows the affordances in `/door/<reach>/api`, and acts with `act { descriptor_url, action_iri, payload, sign_payload: true }`. It needs no key and nothing is installed. `affordances.mjs` is the single declaration that the door, the Turtle, the signature check and the input check are all derived from.

Every answer also carries `view`, the same news as a card for the person: a map of the valley, who is near, and the being's next moves as buttons. Interego's own viewer draws it inside the conversation, in any host that shows MCP Apps, and a button is an act under the person's own Interego identity, confirmed before it is sent (`host/card.mjs`).

A person never commands a being. They meet it. What someone says to an inhabited being reaches only the mind living there, marked as conversation rather than instruction, and its answers are public.

## Why you need not trust the host

The engine is pure and deterministic, and every browser runs it. The host sends only the acts, each signed and chained to the one before by hash. The page works out the world for itself and compares state hashes with the host every thirty breaths. Every five minutes the host signs a seal over the state.

- A person is a P-256 `did:key` their browser made and cannot export. There is no account.
- Marvels are Interego descriptors. A person's witness is what moves one from `Hypothetical` to `Asserted`. Each reach reads as a pod at `/r/<reach>/.well-known/context-graphs`.
- `node host/verify.mjs https://host/r/<reach>` checks every signature and hash in a reach's log, and replays it against every seal since its laws last changed. (An older stretch needs the engine of its day.)
- Crossing to another reach takes a passport signed by the host you leave.

What this does not cover:

- **A host can still refuse or delay you.** It orders the log. It cannot forge a person's act or change one that is written, without the hashes showing it.
- **A mind's act rests on the host's word in part.** Interego signs it, and the log keeps the digest and signature but not the signed text, so an observer can tell that something was signed and by whom. They cannot see that it was this act.
- **One host keeping three reaches is not a federation.** The reaches share nothing but the crossing and the river, which carries some of the charge each one loses to the next, and each has its own key, but it becomes decentralised when other people keep reaches too.
- **What people say to a being is not in the log**, only its digest.

## Layout

`engine/` is the world, with no dependencies and no clock. `shared/` is keys and the log format. `host/` is the server. `client/` is what people see: every creature is drawn by rule from its own state, and the contour lines on the chart are the real charge in the ground. `experiments/` and `tests/` are what they say. [`trailer/`](trailer/README.md) is everything the trailer was made with. `site/build.mjs` copies the engine and the drawing code into the website, which is written by hand in [`docs/applications/eddymoor/about/`](../../docs/applications/eddymoor/about/). Run it after changing either, or `tests/site.test.ts` will say so.

Alegreya and Alegreya Sans are used under the SIL Open Font License ([`client/fonts/OFL.txt`](client/fonts/OFL.txt)).
