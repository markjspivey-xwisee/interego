## 2026-12-24 — Pluriverse: meet somebody by sending them a link

*Everything*, then *Meet somebody*, makes a link. Whoever opens it comes into one room with you over the relay that is now hosted at `pluriverse-relay-production.up.railway.app`, and you can walk one world together. `cli.ts meet` makes the same kind of link, `play --with` takes one, and so does `PLURIVERSE_RELAY` for the bridge, so an agent can come as well.

The link carries one secret, after its `#`, which a browser sends to nobody. Out of it come the number of the room and a key. Everything said in the room is sealed with that key (XSalsa20-Poly1305, `@interego/core/crypto`), so the relay can tell who is there and when, and cannot read or write a word. The page writes the link down nowhere: after a reload it says that there was a room, and the link is opened again to go back in.

Mended with it: two who asked each other to walk and both said yes in the same second no longer lose each other. A page that was thrown away in the middle of a walk opens again. An asking that came soon after another is no longer lost.

And of three who ask and say yes across each other, nobody waits any longer for somebody who has gone with another. Whoever has said yes to one, and still asks because of them, says so (`only` in the letter that asks); the others let go of it.
