import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The page about Pluriverse, for people who have not opened it yet. It is written by hand. What it says somebody says, and what it counts, is held against the worlds here.

const ROOT = fileURLToPath(new URL('../', import.meta.url)), REPO = join(ROOT, '../..'), SITE = join(REPO, 'docs/applications/pluriverse/about');
const html = readFileSync(join(SITE, 'index.html'), 'utf8');
// What stands between the tags, as it is read: each sign that is written out is put back once, and the two kinds of apostrophe count as one.
const SIGNS: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"' };
const plain = (s: string): string => [...s.matchAll(/(?:^|>)([^<>]*)/g)].map((m) => m[1]!).join('').replace(/&(amp|lt|gt|quot);/g, (_, n: string) => SIGNS[n]!).replace(/’/g, "'").replace(/\s+/g, ' ').trim();
const read = plain(html.slice(html.indexOf('<body>'), html.indexOf('<script>')));
interface Universe { readonly id: string; readonly name: string; readonly why: string; readonly how: string; readonly from?: readonly string[] }
const packs = Object.fromEntries(['vouchsafe', 'latterlight', 'ashenmere'].map((id) => { const text = readFileSync(join(ROOT, `packs/${id}.json`), 'utf8'); return [id, { all: text, universes: (JSON.parse(text) as { universes: Universe[] }).universes }]; }));

describe('the page about it', () => {
  it('leans only on words that are in the worlds, letter for letter', () => {
    const said = [...html.matchAll(/<(\w+) class="said" data-pack="(\w+)">([\s\S]*?)<\/\1>/g)].map((m) => ({ pack: m[2]!, words: plain(m[3]!) }));
    expect(said.length).toBeGreaterThan(15);
    for (const s of said) expect(packs[s.pack]!.all.includes(JSON.stringify(s.words).slice(1, -1)), `${s.pack}: ${s.words}`).toBe(true);
    // No other words lean.
    expect([...html.matchAll(/<(?:i|em)\b(?! class="said" data-pack=)[^>]*>/g)].map((m) => m[0])).toEqual([]);
  });

  it('names every universe that comes with it, and says rightly how it came about', () => {
    const all = Object.values(packs).flatMap((p) => p.universes);
    expect(all).toHaveLength(15);
    expect(read.includes('fifteen in all')).toBe(true);
    for (const u of all) expect(read.includes(u.name), u.name).toBe(true);
    for (const m of html.matchAll(/<dt>([^<]+) <span class="note">([^<]+)<\/span><\/dt>/g)) { const u = all.find((x) => x.name === plain(m[1]!)); expect(m[2], m[1]).toBe(u?.how === 'converge' ? `joined from ${['two', 'three'][u.from!.length - 2]}` : 'split off'); }
  });

  it('takes nothing from anywhere else, because other pages of this address keep keys', () => {
    const markup = html.replace(/url\("data:[^"]*"\)/g, '');
    const loads = [...markup.matchAll(/(?:src|srcset|data-tall)="([^"]+)"|url\(([^)"]+)\)/g)].flatMap((m) => (m[1] ?? m[2]!).split(',').map((s) => s.trim().split(' ')[0]!));
    for (const m of markup.matchAll(/<link rel="(?!canonical)[^>]*href="(?!data:)([^"]+)"/g)) loads.push(m[1]!);
    for (const m of markup.matchAll(/<a [^>]*href="((?!https:|#)[^"]+)"/g)) loads.push(m[1]!);
    for (const f of loads) expect(existsSync(join(SITE, f)), f).toBe(true);
    // And nothing lies there that it does not show.
    const there = ['media', 'fonts'].flatMap((d) => readdirSync(join(SITE, d)).map((f) => `${d}/${f}`));
    expect(there.filter((f) => !html.includes(f))).toEqual([]);
    expect(/fetch\(|XMLHttpRequest|WebSocket|localStorage|indexedDB|<iframe|<form/.test(html)).toBe(false);
  });

  it('points only at what is there, and gives the credit that the sound asks for', () => {
    const tree = 'https://github.com/markjspivey-xwisee/interego/tree/master/', pages = 'https://markjspivey-xwisee.github.io/interego/';
    for (const m of html.matchAll(/(?:href|content)="(https:[^"#]+)/g)) {
      const u = m[1]!; expect(u.startsWith(tree) || u.startsWith(pages), u).toBe(true);
      const f = join(REPO, u.startsWith(tree) ? u.slice(tree.length) : `docs/${u.slice(pages.length)}`); expect(existsSync(u.endsWith('/') ? join(f, 'index.html') : f), u).toBe(true);
    }
    const line = /^> (Sound made from .*)$/m.exec(readFileSync(join(ROOT, 'trailer/CREDITS.md'), 'utf8'))![1]!;
    expect(read.includes(line), line).toBe(true);
  });
});
