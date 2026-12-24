// The website lives in docs/applications/eddymoor/about, where GitHub Pages serves it. The page and its
// styles are written there by hand. Everything under moor/ is made by this script, so the site always
// runs the same engine and draws with the same hand as the game.
//
//   node site/build.mjs            copy the engine, the drawing code and the fonts, and make the scene
//   node site/build.mjs --moment   also save the three live valleys as they are now, for when they cannot be reached

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { begin, step, stateHash } from '../engine/world.mjs';

const APP = fileURLToPath(new URL('../', import.meta.url));
export const SITE = fileURLToPath(new URL('../../../docs/applications/eddymoor/about/', import.meta.url));
export const COPIES = [
  ...['world', 'land', 'hearts', 'tongue', 'cauldron', 'num', 'hash'].map(f => `engine/${f}.mjs`),
  ...['chart', 'creatures', 'palette', 'sound'].map(f => `client/${f}.mjs`),
  ...['alegreya-latin-wght-italic.woff2', 'alegreya-sans-latin-400-normal.woff2', 'alegreya-sans-latin-400-italic.woff2', 'alegreya-sans-latin-700-normal.woff2', 'OFL.txt'].map(f => `client/fonts/${f}`),
  'client/icon.svg',
];

/** Thirteen creatures at Echo Bottom, out of step, who do not manage a marvel alone for some minutes and do with a beat. */
export const SCENE = { seed: 'beat167', tick: 1120, place: 8 };
export function scene() {
  const S = begin({ v: 1, name: 'Echo Bottom', seed: SCENE.seed });
  while (S.tick < SCENE.tick) step(S);
  return `// Made by applications/eddymoor/site/build.mjs. Do not edit.\nexport const PLACE = ${SCENE.place};\nexport const SCENE = ${JSON.stringify(S)};\n`;
}

/** Every made file, as [path under moor/, contents]. */
export const made = () => [...COPIES.map(f => [f, fs.readFileSync(APP + f)]), ['scene.mjs', Buffer.from(scene())]];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [f, b] of made()) { const to = `${SITE}moor/${f}`; fs.mkdirSync(to.slice(0, to.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(to, b); }
  if (process.argv.includes('--moment')) {
    const base = 'https://moor-production.up.railway.app', got = {};
    for (const { slug } of (await (await fetch(`${base}/reaches`)).json()).reaches) {
      const r = await (await fetch(`${base}/r/${slug}/now`)).json();
      if (stateHash(r.S) !== r.hash) throw new Error(`${slug} does not match its own hash`);
      // Only the valley is kept. Who has visited, and what the creatures remember of them, stays on the host.
      r.S.stills = {}; for (const b of r.S.beings) { b.trust = {}; b.heard = []; b.by = null; } for (const m of r.S.marvels) m.w = m.w.map((_, i) => `witness ${i + 1}`);
      const text = JSON.stringify(r.S).replace(/did:key:\w+/g, 'someone');
      got[slug] = { name: r.reach.name, S: JSON.parse(text) };
    }
    fs.writeFileSync(`${SITE}moor/moment.mjs`, `// The live valleys as they were at this time, saved by applications/eddymoor/site/build.mjs --moment.\nexport const SAVED = ${JSON.stringify(new Date().toISOString().slice(0, 16) + 'Z')};\nexport const MOMENT = ${JSON.stringify(got)};\n`);
  }
  process.stdout.write(`made ${SITE}\n`);
}
