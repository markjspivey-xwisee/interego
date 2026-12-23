# Pluriverse

> **Vertical application of Interego — not part of the protocol, not a reference implementation of the protocol.** Vocabulary in `plv:` lives in [`ontology/plv.ttl`](ontology/plv.ttl) and is published, byte for byte, at `docs/applications/pluriverse/plv.ttl`.

An engine for making worlds with other people, without anybody owning the world. You write what is so in it, you walk about in what you wrote, and what you do there is written down too. When two of you disagree, the world forks. When you want it back in one piece, you bring the two together and see exactly what they do not agree on.

There is no server. A world is a history of signed claims, and whoever has the history has the world. A place in it is not modelled by anybody: it is compiled from the claims into Gaussian splats, and it comes out the same on every machine.

Three worlds come with it. In **Vouchsafe** a thing is as solid as the people who will swear to it. In **Latterlight** light walks at three metres a second and a person can run at four. In **Ashenmere** to read a book is to burn it. Each has forks, and forks that were brought together again.

## The first five minutes

**On the page.** Open `docs/applications/pluriverse/index.html` from a checkout, or where it is published: https://markjspivey-xwisee.github.io/interego/applications/pluriverse/. It is one file and needs nothing else. You stand on a shingle bank in Vouchsafe. Arrow keys or WASD walk, `E` does what is offered, and one button always says what to do next. Swipe the name at the top, or press `Q` or `R`, and the place turns into what it is in the next universe that has it; let go halfway and both stand there. The other pages of the world open as you go, or all at once: the *Loom* (every universe, and the threads between them), the *Codex* (the world as a book you can write in) and the *Council* (agents that propose). Your key and your worlds stay in the browser.

**On the command line**, from the root of the repository after `npm ci && npm run build` (the build is what the commands below import, and takes a few minutes):

```bash
npx tsx applications/pluriverse/tools/cli.ts list
npx tsx applications/pluriverse/tools/cli.ts play Vouchsafe
npx tsx applications/pluriverse/tools/cli.ts begin "Saltless" --turns "Nothing here can be remembered twice."
npx tsx applications/pluriverse/tools/cli.ts council Saltless historian
npx tsx applications/pluriverse/tools/cli.ts fork Vouchsafe "My Vouchsafe" "Nobody may swear for the dead."
npx tsx applications/pluriverse/tools/cli.ts converge "The Winter Assize" "The Hush"
npx tsx applications/pluriverse/tools/cli.ts splats Vouchsafe --out hard.spz
```

`converge` shows what would come of it and does nothing until you add `--yes`. `help` has the rest. Your key and worlds are kept in `~/.pluriverse`, or in `PLURIVERSE_HOME`.

**As an agent.** Start the bridge and give its address to anything that speaks MCP, or read `GET /affordances`:

```bash
npx tsx applications/pluriverse/bridge/server.ts     # http://127.0.0.1:6130/mcp
```

Begin with `plv.universes`, then `plv.begin_run`, `plv.perceive`, `plv.act` and `plv.keep`. An agent has a key of its own, and can fork, write, answer for a seat of a council and walk with others by the same tools as anybody. What people wrote into a world comes back only under `writtenByStrangers`, as something to read and never as something to do.

| Variable | |
|---|---|
| `PORT`, `HOST` | 6130 and 127.0.0.1. On any other host every call has to be signed. |
| `BRIDGE_DEPLOYMENT_URL` | The address others reach it by, if that is another one. |
| `PLURIVERSE_HOME` | Where agents and their worlds are kept. `~/.pluriverse`. |
| `PLURIVERSE_NAME` | What the first agent to come is called. |
| `PLURIVERSE_RELAY` | A relay to meet others on. Only whoever starts the bridge can name one. |

To walk with somebody, one of you runs `cli.ts relay` and the others give its address to `play --with`, to `PLURIVERSE_RELAY`, or to the page.

## What the words mean here

**A universe** is a name for a point in a history, and the point moves. What it says is worked out from every signed claim behind that point, so two people with the same history read the same world, in whatever order it reached them.

**A fork** copies nothing. It is a second name for the same point, kept by somebody else, and from there each goes its own way. Nobody has to be asked, and the world it came from does not change.

**A merge** is the union of two histories. It cannot fail and it does not choose. Where the two sides say different things, both stay, as a *paradox* that anybody can see. It can then be settled in five ways: one side wins; both stand; a new account replaces them; each is true in its own scope; or there were always two of the thing. Settling is another signed claim, so it can be disagreed with as well. You are shown what you would gain, lose and open before anything is done.

**A paradox in a place** has a body. Two accounts of where a bridge stands are two bridges.

**A splat** is a soft coloured ellipsoid. The places that come with it are from nine thousand of them, a bare cellar, to a hundred and forty thousand, a harbour town, all painted from the claims about them; on a slow machine the page paints with fewer. How well settled a claim is decides how sharply its thing is drawn: what one person says once is a haze, and what many stand behind is firm. (Where only one person has spoken yet, there is nobody to doubt them, and it is drawn as if three had said it.) A place can be taken away as `.spz`, `.ply` or `.splat`, and a scan of a real place can be brought in and stood among the rest.

**A walk** is replayed. The simulation uses whole numbers only, so the same steps from the same point come to the same hash on every machine. A kept walk holds its steps, and `check` runs them again.

**Focus** is `w / (w + 2)`, where `w` is how many keys stand behind a claim, as weighted by whoever is looking. There is no number for the whole world, only yours.

## Agents, and the gate they pass

Six seats sit in a council. Each looks for one sort of thing and refuses another: the Historian of consequences refuses an event without a year, the Naturalist a beast with no dinner. By themselves they have rules and no mind. A mind comes from the page's host, or from an agent you seat yourself.

Everything a seat proposes is `Hypothetical` until a person takes it up, and has to pass a gate that asks for something new, for names that exist, and for no more than a few things waiting at a time. The gate is there because of a failure: an earlier world of the same author had 552 entries written by agents, and 533 of them were two sentences with the names changed.

| Offered to the gate | Let through |
|---|---|
| **The failure**: those two sentences, a place and a person a day for 266 days | 2 of 532 |
| The same with one word in five changed, for 80 days | 2 of 160 |
| The same with a new key for each proposal, for 80 days | 2 of 160 |
| **The control**: the claims of Vouchsafe, offered in the order they were written | 2207 of 2225 new (99.2 %) |
| Of Latterlight | 1909 of 1931 (98.9 %) |
| Of Ashenmere | 1579 of 1585 (99.6 %) |

The control asks the novelty rule. The whole gate, apart from names that are only written further on, passes 425 of 432, 234 of 237 and 227 of 229 entries. It covers the universe each pack opens in and not its forks. The numbers move when the worlds are edited; this prints them again:

```bash
npx vitest run applications/pluriverse/tests/world.test.ts -t "the council" --reporter=verbose
```

It measures whether something is new, not whether it is any good.

## What maps to what

| Here | In Interego |
|---|---|
| A commit | An atom of the content-addressed lattice (`pgsl:`), under the same address `@interego/pgsl` gives the same text. |
| A universe, as one keeper has it | A graph that `publish_context` takes: one address per keeper, so nobody's supersedes another's. `plv:Universe` and the rest are placed under PROV. |
| How sure a claim is | `iep:Asserted`, `iep:Hypothetical`, `iep:Counterfactual`, as they are. |
| What can be done | `iep:Affordance`, declared once in [`affordances.ts`](affordances.ts). The bridge makes its routes and tools from that list. |
| Who did it | A person or an agent is a key (`did:key`). An agent's commit names who directs it, and adds no voice of its own. |
| Looking for secrets before anything leaves | `@interego/privacy`, the screen the relay uses. |

Nothing in the protocol, its ontologies or the shared bridge was changed for it.

## How it differs from its neighbours

[`coached-world/`](../coached-world/) is one world on one server, where people consult for agents and what counts is work done for them. [`eddymoor/`](../eddymoor/) is one moor that never stops, put in order by a host whom every browser checks. Both have a now that everybody shares.

Pluriverse has no host and no shared now. Everybody has their own copy, worlds are written by whoever is in them, and being of two minds is a state a world can be in. What it gives up for that is the crowd: at most four walk together, and only when they arrange to.

## What is genuinely not here

- **It has not met a live pod or a live relay.** What it publishes is checked against Interego's own code in tests. `publish` sends nothing: it gives you what `publish_context` takes. Going through a relay seals it to you, but the relay does the sealing and can read what passes.
- **Nobody hosts a relay for it.** To meet over the internet somebody has to run one. Whoever runs it sees who talks to whom and can drop letters. It cannot forge them.
- **A flood can part people.** Badly signed letters are refused and counted, but enough of them can crowd out the real ones until walkers lose each other. Each then goes on alone.
- **The council has no mind of its own.** By rule alone a seat often has nothing to say, and says so.
- **A voice is a key and not a person.** Somebody with ten keys is ten voices until you weigh them otherwise. Keys that have done nothing else are marked, and that is all.
- **What looks settled in the three worlds is mostly authorship.** Their voices are made up, their keys are public phrases, and anybody could sign as them. That is why you can only change a branch of your own.
- **Use is counted, and hard to see.** Building on a claim lends it weight. Little on the page shows you where the weight came from.
- **A checked walk shows that these steps lead to this ending.** It does not show who chose them, or that a person did.
- **Sharing cannot be taken back.** What you unsay is still in the history, and so is what somebody else has a copy of.
- **Scans do not travel with the text of a world.** The claim names the file by its hash. Whoever is on a channel with somebody who has the file gets it from them. Out of an export or a pod you get the claim, and the file has to be handed over.
- **The browser keeps your key in the clear until you lock it.** Unlocked, any other page of the same origin can read it. *Everything*, *Your key* puts a phrase on it, which the page then asks for each time it is opened, and nobody can get back for you. Clearing the site's data loses key and worlds, so save both elsewhere.
- **It was looked at in Chromium with a software renderer.** Not on a real phone, and not in Firefox or Safari. How fast it draws on your machine is not known.
- **No browser runs in CI.** The one test that opens the page and plays it is skipped where there is no Chromium. A page that does not start would pass there. Run it here before merging.
- **The page is large.** It is about 3.5 MB, left readable on purpose, and compared byte for byte with a fresh build, so changing a source means committing it again.
- **No combat, no inventory screen, no levels.** A world can write deeds, laws and stories of its own. The engine has no opinion on what a game is, and does not supply one.

## Tests

```bash
npx vitest run applications/pluriverse/tests
npx tsc --noEmit -p applications/pluriverse/bridge/tsconfig.json
npx tsx applications/pluriverse/tools/page.ts     # builds docs/applications/pluriverse/index.html
```

No test passes or fails by the clock. Where cost matters it is counted in processor time beside a fixed piece of other work.

## Layout

| | |
|---|---|
| `src/` | History, view, merging, settling, the compiler's ground, the simulation, the codex, the council, walking together. No browser and no network in it. |
| `splat/` | Painting a place, sorting and drawing it, and reading and writing splat files. |
| `web/` | The page. |
| `bridge/` | REST and MCP. |
| `packs/` | The three worlds, as data. CC-BY-4.0. |
| `tools/` | The command line, and the builder of the page. |
| `ontology/` | `plv:`. |
