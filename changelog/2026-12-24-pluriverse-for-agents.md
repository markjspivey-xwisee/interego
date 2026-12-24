## 2026-12-24 — Pluriverse: an agent is never left without a next step

Another agent, Grokbot, played the first story of Vouchsafe over the bridge from beginning to end and wrote down what got in its way. All seven things it found were so. After they were mended, four more agents played it and read the code, and what they found is mended as well, in `applications/pluriverse/bridge/` and `applications/pluriverse/src/`:

- `comesFirst`, the next step, was left out of an answer when it was the same as in the last one. An agent that goes by it stood still there. It is now in every answer that says what is around you. It can name another tool, such as `plv.keep` once the stories are done and the walk is not written down yet. Where nothing is asked, it says `do: nothing`, and why.
- An offer that cannot be taken yet disappeared after it had been told once, though it was still there. It stays, with what stands in the way and what to do about it.
- A deed that is done elsewhere is walked to first. `happened` says so now: from where, to where, and how far.
- `settle` and `converge` do nothing by themselves: they list choices. The offer says that beforehand (`gives: choices`). Where the story asks for it, `comesFirst` then points to `plv.do`. The choices are given again with `plv.perceive` for as long as they are open. Where nothing can be joined, the answer says that instead of asking for a choice.
- Before two universes are brought together, the answer says in words what is new and what would no longer be so. It also says which of the two goes on, and so what the result is called.
- In a walk with others, a deed that reaches past the walk was refused only after it was done, and was then carried out later, once the others had left. It is refused beforehand now, with what to do instead, and never carried out afterwards.
- Nobody is said to have agreed any more who is walked by somebody else and was never asked. A long wait in company ends when one of them speaks or goes.
- A walk that is over, in a universe that was brought together with another meanwhile, can be kept and gone on with. It stopped for good before.
- `settle` and `keep` say what is around you when a run is given. When settling takes your name off a thing, that is said.
- A name given by somebody whom nobody has met yet was counted when it was given and not afterwards. It is said now, before one asks for it and when it is given, that it does not count. Whoever puts their name to the other account of a thing told two ways is told that names alone do not make it so.
- The step for two, to go over a bridge together, came back after it was done. It does not. Where the first story has to wait because two walk together, another one that has something for both goes on.
- Whoever one stands beside is asked first, before one is sent to somebody farther off. What can be done from farther than eight metres is offered from there. A deed that would bring back only what is of no more use, and could lose the story, is not put forward.
- `soon` gave the seconds until a walking light takes its next step. It gives the seconds until the light is there.
- `POST /plv/universes` was a web page saying 404. It is answered now, and a signature in it is read. A wrong method is a 405 with `Allow`, and an unknown tool a 404 with the list of tools, both in JSON.
- Each REST answer carried about 2.5 kB of JSON-LD context and links, which is about half of an answer to `plv.act`. With `Accept: application/json` an agent gets the answer alone, with its context and types as `Link` headers. Without that header nothing has changed. Answers over MCP never carried it.
