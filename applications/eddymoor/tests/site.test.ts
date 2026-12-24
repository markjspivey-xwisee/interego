// The website runs the game's own engine. These hold it to that, and to what it says on the page.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const load = (f: string) => import(new URL(f, import.meta.url).href);
const { made, SITE, COPIES } = await load('../site/build.mjs');

const page = fs.readFileSync(`${SITE}index.html`, 'utf8');

describe('the Eddymoor website', () => {
  it('runs the same engine, drawings and scene as the game', () => {
    for (const [file, bytes] of made()) {
      const there = fs.existsSync(`${SITE}moor/${file}`) && fs.readFileSync(`${SITE}moor/${file}`);
      expect(there && bytes.equals(there), `moor/${file} is out of date. Run: node applications/eddymoor/site/build.mjs`).toBe(true);
    }
    expect(COPIES.length).toBeGreaterThan(10);
  });

  it('starts from a scene that needs a beat, and answers one', async () => {
    const { SCENE, PLACE } = await load(`${SITE}moor/scene.mjs`), { step, act } = await load(`${SITE}moor/engine/world.mjs`), { makeLand, gap } = await load(`${SITE}moor/engine/land.mjs`);
    const land = makeLand(SCENE.seed), p = land.places[PLACE];
    // How long after the first beat a marvel comes, tapping at this tempo and steadiness from this moment.
    const raised = (period: number, steady: number, from: number) => {
      const S = structuredClone(SCENE); act(S, land, { k: 'arrive', did: 'you', name: 'You' }); Object.assign(S.stills.you, { x: p.x + 4, y: p.y + 2 });
      for (let n = 0; n < from + 100; n++) {
        if (period && n >= from && (n - from) % 4 === 0) act(S, land, { k: 'beat', did: 'you', period, steady });
        if (step(S).notes.some((e: { k: string; p: number }) => e.k === 'raised' && e.p === PLACE)) return n - from;
      }
      return Infinity;
    };
    expect(SCENE.beings.filter((b: { x: number; y: number }) => gap(b, p) <= 5).length).toBeGreaterThanOrEqual(8);
    expect(raised(0, 0, 100)).toBe(Infinity); // nothing comes of just watching
    for (const period of [3.6, 4, 4.4, 4.8]) for (const from of [8, 40, 90]) expect(raised(period, 85, from), `tempo ${period} from ${from}`).toBeLessThan(80); // twenty seconds on the page
  });

  it('names no file it does not have', () => {
    const files = [...page.matchAll(/(?:src|href|srcset|poster|data-large|data-small)="([^"#:]+)"/g)].map(m => m[1]);
    expect(files.length).toBeGreaterThan(15);
    for (const f of files) expect(fs.existsSync(SITE + f), f).toBe(true);
  });

  it('says about the game only what was measured', () => {
    const found = fs.readFileSync(new URL('../EXPERIMENTS.md', import.meta.url), 'utf8');
    for (const [said, measured] of [['18,651 surges', '18,651 surges'], ['88% of the time with a beat, 13% without', '13% of the time alone, 88% with a beat'], ['97% of the time, any other 12%', '97% of the time, any other 12%'], ['a fifth as often', '201 surges reached the place in 50 minutes alone, 38 with'], ['31 minutes', '31 minutes with strangers'], ['About ten times the power', 'Mean power 5.33 when most understand, 0.49 when few do'], ['a quarter of the load', 'sour at a load of 0.260 and sweeten only below 0.064'], ['four times in five', '11%, 32%, 56% and 80%']]) {
      expect(page, said).toContain(said); expect(found, measured).toContain(measured);
    }
  });

  it('keeps visitors out of the saved valleys', async () => {
    expect(fs.readFileSync(`${SITE}moor/moment.mjs`, 'utf8')).not.toMatch(/did:key/);
    const { MOMENT } = await load(`${SITE}moor/moment.mjs`);
    expect(Object.keys(MOMENT)).toEqual(['overfall', 'longslack', 'backwater']);
    for (const m of Object.values(MOMENT) as { S: { stills: object } }[]) expect(m.S.stills).toEqual({});
  });
});
