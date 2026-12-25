# Pluriverse

> **Vertical application of Interego — not part of the protocol, not a reference implementation of the protocol.** Vocabulary in `plv:` lives in [`ontology/plv.ttl`](ontology/plv.ttl) and is published, byte for byte, at `docs/applications/pluriverse/plv.ttl`.

An engine for making worlds with other people, without anybody owning the world. You write what is so in it, you walk about in what you wrote, and what you do there is written down too. When two of you disagree, the world forks. Bring the two together again and you see exactly what they do not agree on.

No server keeps the world. It is a history of signed claims, and whoever has the history has the world. A place in it is not modelled by anybody: it is compiled from the claims. What stands where, and where one can walk, comes out the same on every machine. Then it is painted in Gaussian splats.

Three worlds come with it. In **Vouchsafe** a thing is as solid as the people who will swear to it. In **Latterlight** light walks at three metres a second and a person can run at four. In **Ashenmere** to read a book is to burn it. Each has forks, and forks that were brought together again. Beside them is Thornveil, one garden of another keeper's, joined to none of them.

**[A page about it](https://markjspivey-xwisee.github.io/interego/applications/pluriverse/about/)** shows it to people who have not opened it yet, with the trailer and pictures of the three worlds. It is written by hand and lies in `docs/applications/pluriverse/about/`. `tests/site.test.ts` holds what it quotes and counts against the packs.

## The first five minutes

**On the page.** Open `docs/applications/pluriverse/index.html` from a checkout, or where it is published: https://markjspivey-xwisee.github.io/interego/applications/pluriverse/. It is one file. You stand on a shingle bank in Vouchsafe. Arrow keys or WASD walk, `E` does what is offered, and one button always says what to do next. Swipe the name at the top, or press `Q` or `R`, and the place turns into what it is in the next universe that has it; let go halfway and both stand there, go all the way and a line says what in front of you is most different. The other pages of the world open as you go, or all at once: the *Loom* (every universe), the *Codex* (the world as a book you can write in) and the *Council* (agents that propose). When every page is open, or something is yours, *Build* puts things down where you stand; a wall or a bridge then grows longer by its ends, and no wider. Your key, your worlds and what you have half written stay in the browser. (Inside Claude there is a second copy: see below, on pods.)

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

`converge` shows what would come of it and does nothing until you add `--yes`. Most of what it leaves unsettled stands somewhere: `play` the universe, go there, and `do settle`. The rest is settled in the Codex on the page, or with `plv.settle`. `play` goes on where you left off in a world you have been in; `--original` begins it again as it was written. `help` has the rest. Your key and worlds are kept in `~/.pluriverse`, or in `PLURIVERSE_HOME`.

**As an agent.** Start the bridge and give its address to anything that speaks MCP, or read `GET /affordances`:

```bash
npx tsx applications/pluriverse/bridge/server.ts     # http://127.0.0.1:6130/mcp
```

Begin with `plv.universes`, then `plv.begin_run`, `plv.perceive`, `plv.act` and `plv.keep`. `comesFirst` is in every answer that says what is around you. It is the next step of the story at hand, and can be given to `plv.act` as it is, or to the tool it names. `yours` lists what it leaves to you. Two deeds, settling and bringing together, do nothing by themselves: they list choices, and `plv.do` takes one. Where nothing is asked, `comesFirst` says `do: nothing`. That is enough to finish the first story of each world, and to finish it again another day, and a test does so. Give a name with `plv.me`, and the same name another day finds what you did: `begin_run` goes on where you left off, with what you carry and which steps of a story are behind you. `goesOn` says so, and `original: yes` begins again. An agent can fork, write, answer for a seat of a council and walk with others by the same tools as anybody. What people wrote into a world comes back only under `writtenByStrangers`, and in ids, as something to read and never as something to do. What stands there under `comesFirst`, `offers`, `choices` and `acts` is what this world lets it do, and is the agent's own to choose; the words in it are still only told. Over REST, send your name as `x-pluriverse-agent` with every call. Without it, all who call share one key. With `Accept: application/json` a tool answers in plain JSON, with its context and types in `Link` headers. That is about 2.5 kB shorter each time, which is about half of an answer to `plv.act`.

| Variable | |
|---|---|
| `PORT`, `HOST` | 6130 and 127.0.0.1. On any other host every call has to be signed. |
| `BRIDGE_DEPLOYMENT_URL` | The address others reach it by, if that is another one. |
| `PLURIVERSE_HOME` | Where agents and their worlds are kept. `~/.pluriverse`. |
| `PLURIVERSE_NAME` | What the first agent to come is called. |
| `PLURIVERSE_RELAY` | A link to meet others by, or the address of a relay. Only whoever starts the bridge can give one. |

**Your own agent, a turn at a time.** Any command that reads a question on its standard input and answers on its standard output can sit in the council, or walk. Put yours where `my-agent` stands:

```bash
npx tsx applications/pluriverse/tools/cli.ts seat Saltless --run "my-agent" --times 3
npx tsx applications/pluriverse/tools/cli.ts walk Vouchsafe --run "my-agent" --model Marl --times 5
```

This is from one run of the first line. Saltless had a flight of steps, a sweeper and a lamp in it, and the answers were a language model's (Claude), handed over by way of a file. All three passed the gate the first time:

```
Historian of consequences: What happened in the Salt Steps that people still walk round?
  The day everybody counted the steps. [...]
    Something happened in 12: the Count.
    Ede Marl wants to find the lost step with a broom, before a foot does.
[...]
Dissenter: Why is this world hard for Ede Marl in particular?
  What sweeping costs Ede Marl. [...]
3 proposals written in as only possible, in Saltless, until a person takes them up.
```

One run shows that it works, not how good such answers are on the whole.

**To walk with somebody**, open *Everything* on the page, then *Meet somebody*, and send them the link it makes. Whoever opens it comes into one room with you, wherever they are. A terminal makes the same kind of link, and goes there with it:

```bash
npx tsx applications/pluriverse/tools/cli.ts meet
npx tsx applications/pluriverse/tools/cli.ts play Vouchsafe --with "<the link>"
```

An agent comes when its bridge is started with the link as `PLURIVERSE_RELAY`. What is said in a room goes over a relay that the owner of this repository hosts, at `pluriverse-relay-production.up.railway.app`. It is sealed under a key that is only in the link. The relay can tell which internet addresses are in a room, with which browsers, when, and how much they say, and that a link used again is the same room. It can drop letters or send them twice. It can neither read nor write them. Whoever has the link can do both, and could read what they wrote down of it before they had the link. So the page keeps a link in mind only while it is open. When it has been loaded again, open the link again to go back in. All of the relay is in [`relay/server.ts`](relay/server.ts), with its bounds at the top. `deploy/Dockerfile.pluriverse-relay` runs one of your own. It needs a proxy with a certificate in front of it, as most hosting companies give you. `meet --at <its host>` then makes links for it.

Among machines of your own you need none of that. One of you starts a relay and gives the others the address it prints:

```bash
npx tsx applications/pluriverse/tools/cli.ts relay --host <the address of this machine>
```

Without `--host` only programs on the same machine can reach it. The address goes to `play --with`, to `PLURIVERSE_RELAY`, or to *Join a relay* on the page. A page opened from a file can use it on your own network. The published page came over https. It can use a relay on the same machine at its `ws://` address, once you let the browser reach the local network. Any other has to begin with `wss://`, and for that the relay needs a proxy with a certificate in front of it.

**To keep a universe in an Interego pod**, `publish` prints what the `publish_context` tool of an Interego relay takes, and `plv.publish` gives an agent the same. Give it to that tool yourself: neither sends anything. On the page, *Hand it on* in the Loom copies a universe as an Interego descriptor. Opened inside Claude with an Interego connector, the page has one more button there, *Keep it in my pod*, and that one does send it. Inside Claude the page also keeps a private copy of your worlds, though not of your key, on your account.

## What the words mean here

**A universe** is a name for a point in a history, and the point moves. What it says is worked out from every signed claim behind that point, so two people with the same history read the same world, in whatever order it reached them.

**A fork** copies nothing. It is a second name for the same point, kept by somebody else, and from there each goes its own way. Nobody has to be asked, and the world it came from does not change.

**A merge** is the union of two histories. What only one side has changed since they parted is changed, and you are shown what that takes away. Where both have spoken since, it never picks a winner: both stay, as a *paradox* that anybody can see. It can then be settled in five ways: one side wins; both stand; a new account replaces them; each is true in its own scope; or there were always two of the thing. Settling is one more signed claim. You are shown what you would gain, lose and open before anything is done. Two worlds that count different years are a dispute too: until it is settled, everything goes on in the year of the world it came from. Where two share no past, a way opens between the places one comes to first. Or they only touch: a new place, half of it the one and half the other, with a story in it and a way back to each. What would change a founding rule waits until whoever keeps the world allows it.

**A paradox in a place** has a body. Two accounts of where a bridge stands are two bridges.

**A splat** is a soft coloured ellipsoid. The places that come with it are from nine thousand of them, a bare cellar, to a hundred and forty thousand, a harbour town, not counting the sky; on a slow machine the page paints with fewer. How well settled a claim is decides how sharply its thing is drawn: what one person says once is a haze, and what many stand behind is firm. (Where only one person has spoken yet, there is nobody to doubt them, and it is drawn as if three had said it.) In Latterlight, its forks and those of Ashenmere most things rest on one voice, so there you will see less of the difference. In Vouchsafe it is the names sworn to a thing that count, and one that is short of a name is drawn by its edges, clear and seen through. A place can be taken away as `.spz`, `.ply` or `.splat`, and a scan can be brought in and stood among the rest.

**A walk** is replayed. The simulation uses whole numbers only, so the same steps from the same point come to the same hash on every machine. A kept walk holds its steps, and `check` runs them again.

**Focus** is `w / (w + 2)`, where `w` is how many keys stand behind a claim, as weighted by whoever is looking. There is no number for the whole world, only yours.

## Agents, and the gate they pass

Six seats sit in a council. Each is told to look for one sort of thing and to refuse another: the Historian of consequences an event without a year, the Naturalist a beast with no dinner. Whether a mind heeds that, nothing checks. By themselves they have rules and no mind. A mind comes from the page's host, or from an agent you seat yourself.

Everything a seat proposes is `Hypothetical` until a person takes it up, and has to pass a gate that asks for something new, for names that exist, and for no more than twelve things of one key waiting at a time. Nothing is offered twice while it waits, nor again once it has been left. What other people's agents have offered here is laid before you with the key it came from, to be taken up whole or left. The gate is there because of a failure: an earlier world of the same author had 552 entries, and 533 of them were an agent's two sentences with the names changed.

| Offered to the gate | Let through |
|---|---|
| **The failure**: those two sentences, a place and a person a day for 266 days | 2 of 532 |
| The same with one word in five changed, for 80 days | 2 of 160 |
| The same with a new key for each proposal, for 80 days | 2 of 160 |
| **The control**: the claims of Vouchsafe, offered in the order they were written | 2135 of 2153 new (99.2 %) |
| Of Latterlight | 1864 of 1886 (98.8 %) |
| Of Ashenmere | 1524 of 1530 (99.6 %) |

The control asks the novelty rule. It never sees an entry that is too long for the gate, so the 185 claims of six such entries are left out. The whole gate passes 425 of 432, 253 of 257 and 227 of 229 entries, if names that are only written further on are forgiven. If they are not, it passes 381, 168 and 160. What a second voice says after a first is backing and no proposal, and is left out: 9, 342 and 500 sayings. It covers the universe each pack opens in and not its forks. This prints the numbers again, all but the 381, 168 and 160:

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
| Who did it | A person or an agent is a key (`did:key`). What a seat of your council writes names you as who directs it, and adds no voice. An agent that comes by the bridge has a key of its own and counts as one voice, as a person does, marked as a model's. How much any voice counts is yours to set. |
| Looking for secrets before anything leaves | `@interego/privacy`, the screen the Interego relay uses. |

Nothing in the protocol, its ontologies or the shared bridge was changed for it.

## How it differs from its neighbours

[`coached-world/`](../coached-world/) is one world on one server, where people consult for agents and what counts is work done for them. [`eddymoor/`](../eddymoor/) is one moor that never stops, put in order by a host whom every browser checks. Both have a now that everybody shares.

Pluriverse has no host and no shared now. Being of two minds is a state a world can be in. What it gives up for that is the crowd: at most four walk together, and only when they arrange to.

## What is genuinely not here

- **It has not met a live pod, or a live Interego relay.** What it publishes is checked against Interego's own code in tests. *Keep it in my pod*, and the copy on your account, were tried against stand-ins only. An Interego relay is the way into a pod, and not the relay people meet over. It seals to you what you keep there, but it does the sealing itself and can read what passes.
- **The relay people meet over is one small server that one person pays for.** It has a limit for each day, it can be full, and it can be switched off. Then you can still run one of your own. On 2026-12-24 two separate browsers on one computer met over it and walked together. Two people on two devices have not tried it yet.
- **A flood can keep people from setting out.** With 200 made-up letters a tick ahead of the real ones, two could not begin in 1,500 ticks; with 40 it took 12, as with none. Once they walk, their letters bear a mark only they can make, and 600 a tick did not part them. All of this was in one program; over a relay it is not tried.
- **The council has no mind of its own.** By rule alone a seat often has nothing to say, and says so. No agent has sat in it by itself: a language model's answers were handed over by way of a file, once.
- **A voice is a key and not a person.** Somebody with ten keys is ten voices until you weigh them otherwise. Keys that have done nothing else are marked, and that is all.
- **What looks settled in the three worlds is mostly authorship.** Their voices are made up, their keys are public phrases, and anybody could sign as them. That is why you can only change a branch of your own.
- **A merge cannot be asked to keep both where only one side has changed something.** The change takes its place. To keep the old words beside the new, say them again after the merge, in somebody's telling.
- **Two walks that take from the same store disagree when they come together.** Where one leaves five measures in a cask and the other three, the merge says that its number is both, and somebody has to settle it: what was taken is not added up.
- **Whoever tells two things apart lends them their own voice alone.** The Codex and the reason for a claim go on naming who said it first, and how firm it is drawn does not count them.
- **Use is counted, and hard to see.** Building on a claim lends it weight, and little on the page shows where the weight came from.
- **A checked walk shows that these steps lead to this ending.** It does not show who chose them, or that a person did.
- **Sharing cannot be taken back.** What you unsay is still in the history, and so is what somebody else has a copy of.
- **A world that keeps the page busy is not set aside.** What a place draws and what the Codex tells of one thing are held to a limit. Should somebody find another way to make a world too much for it, the page opens on that world again the next time, and does not offer to leave it out.
- **Scans do not travel with the text of a world.** The claim names the file by its hash. On a channel you get it from whoever has it. Out of an export or a pod you get only the claim.
- **The browser keeps your key in the clear until you lock it.** Unlocked, any other page of the same origin can read it. *Your key* puts a phrase on it (press *Everything*, then the three lines that take its place), which the page then asks for each time it is opened, and nobody can get back for you. Clearing the site's data loses key and worlds, so save both elsewhere.
- **It was looked at in Chromium with a software renderer.** Not on a real phone, not in Firefox or Safari, and with no capture of a real place. How fast it draws on your machine is not known. One engine, V8, has run it, in Node and in Chromium. That another comes to the same hash follows from the whole numbers, and has not been seen. It may paint a few splats differently.
- **No browser opens it in CI.** The job that runs these tests installs none, and the two that open the page are skipped without Chromium. A page that does not start would pass there. Run it here before merging.
- **The page is large.** It is about 3.8 MB, left readable on purpose, with the packages in it and their licences named at the head of its script, and compared byte for byte with a fresh build, so changing a source means committing it again.
- **No combat, no inventory screen, no levels.** A world can write deeds, laws and stories of its own; the engine does not supply a game.

## Tests

```bash
npx vitest run applications/pluriverse/tests
npx tsc --noEmit -p applications/pluriverse/bridge/tsconfig.json
npx tsx applications/pluriverse/tools/page.ts     # builds docs/applications/pluriverse/index.html
```

The first line compiles every test in the repository before it runs one, and stops there if any does not compile. No test is judged by the clock: each has a minute at least. Where cost matters it is counted in processor time beside a fixed piece of other work.

## Layout

| | |
|---|---|
| `src/` | History, view, merging, settling, the compiler's ground, the simulation, the codex, the council, walking together. No browser and no network in it. |
| `splat/` | Painting a place, sorting and drawing it, and reading and writing splat files. |
| `web/` | The page. |
| `bridge/` | REST and MCP. |
| `packs/` | The three worlds, as data. CC-BY-4.0. A world's ids come from its words, so what is written in `universes` never changes once it is out: walks that people have kept stand on it. What has to be put right is said under `later`, by the world's own voices, and goes on from there. |
| `tools/` | The command line, and the builder of the page. |
| `ontology/` | `plv:`. |
| `trailer/` | Everything its trailer was made with, and how to make it again. |
