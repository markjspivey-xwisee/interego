// The trailer's parts agree with each other, and the land it is filmed on is the game's.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const at = (f: string) => new URL('../trailer/' + f, import.meta.url);
const read = (f: string) => readFileSync(at(f), 'utf8');
const { makeLand } = await import(new URL('../engine/land.mjs', import.meta.url).href);
const plan = JSON.parse(read('plan.json')) as { shots: [string | null, number][]; voice: { id: string; at: number; caption: string; say: string }[] };

/** The narration takes, by file name. */
function takes(): Map<string, Buffer> {
  const zip = readFileSync(at('takes.zip')), found = new Map<string, Buffer>();
  for (let i = 0; zip.readUInt32LE(i) === 0x04034b50;) {
    const packed = zip.readUInt16LE(i + 8) !== 0, size = zip.readUInt32LE(i + 18), name = i + 30, body = name + zip.readUInt16LE(i + 26) + zip.readUInt16LE(i + 28);
    const bytes = zip.subarray(body, body + size);
    found.set(zip.toString('utf8', name, name + zip.readUInt16LE(i + 26)), packed ? inflateRawSync(bytes) : bytes);
    i = body + size;
  }
  return found;
}

describe('the trailer', () => {
  it('has every shot in the plan, at the length the plan gives it', () => {
    const drawn = new Map([...read('film/shots.js').matchAll(/^ {2}(s\d+): \{[^]*?\bdur: ([\d.]+)/gm)].map(m => [m[1], Number(m[2])]));
    const cinematic = plan.shots.filter((s): s is [string, number] => s[0] !== null && s[0] !== 's14');
    expect(cinematic.length).toBe(23);
    for (const [name, length] of cinematic) expect(drawn.get(name), name).toBe(length);
    expect(existsSync(at('shoot/gameplay.mp4'))).toBe(true);
  });

  it('starts no line before the last one is over, and finishes before the picture does', () => {
    const end = plan.shots.reduce((sum, [, length]) => sum + length, 0), flac = takes();
    expect([...flac.keys()].sort()).toEqual(plan.voice.map(v => `${v.id}.flac`).sort());
    plan.voice.forEach((v, i) => {
      // A FLAC file gives its sample rate and length in its first block; the mix plays a take a little slower.
      const b = flac.get(`${v.id}.flac`)!, rate = b.readUIntBE(18, 3) >> 4, samples = (b.readUInt8(21) & 15) * 2 ** 32 + b.readUInt32BE(22);
      expect(b.toString('latin1', 0, 4)).toBe('fLaC');
      expect(v.at + samples / rate / 0.925, v.caption).toBeLessThanOrEqual(plan.voice[i + 1]?.at ?? end);
    });
  });

  it('is filmed on the land the game is played on', () => {
    const film = JSON.parse(read('film/land.json')), land = makeLand('overfall');
    expect(film.type).toEqual(Array.from(land.type));
    expect(film.height).toEqual(Array.from(land.height as Float64Array, v => +v.toFixed(4)));
  });

  it('keeps nobody\'s identity in the picture of the moor it was made from', () => {
    expect(read('film/land.json')).not.toMatch(/did:/);
  });
});
