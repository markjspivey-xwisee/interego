## 2026-12-24 — A relay for Pluriverse that strangers can share, not yet reachable

`applications/pluriverse/relay/server.ts`: rooms, each under a 32-digit number nobody can guess. What one end of a room sends goes to the others there and nowhere else. It carries only sealed letters: whoever sends one that can be read is cut off. It keeps nothing, and logs only how many ends and rooms there are.

Anybody can call it, so everything it does has a bound: 8 ends to a room, 16 from one address, 800 in all, 60 calls a minute from one address; 256 KB a second from one end after a burst of 4 MB, past which it is read more slowly; 5 GB sent on in a day, 1 GB of it for one address. The bounds that need a reason end the call with a number that says which it was.

`deploy/Dockerfile.pluriverse-relay` and a row in `deploy/images.json` build it as `interego-pluriverse-relay`. Nothing in the game calls it yet. That comes once it answers.
