// Sets every line of words as a big white-on-black picture (times S what the film needs), with Chromium's own typesetting: kerning, ligatures, true italics.
//   node masks.mjs words.json outdir      words.json: [{ id, lines: [..], face: 'normal'|'italic', weight, px, lead, track, pairs, align }]
// Writes <id>.png and <id>.json (where the first baseline's left end is in it, and each word's box). Nothing is set again that has not changed.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { chromium } from '../painter/engine.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), [, , list, out] = process.argv, items = JSON.parse(fs.readFileSync(list, 'utf8')); fs.mkdirSync(out, { recursive: true });
const self = fs.readFileSync(fileURLToPath(import.meta.url)), sign = (i) => crypto.createHash('sha256').update(self).update(JSON.stringify(i)).digest('hex').slice(0, 16);
const todo = items.filter((i) => { try { return JSON.parse(fs.readFileSync(path.join(out, i.id + '.json'), 'utf8')).sign !== sign(i); } catch { return true; } }); if (!todo.length) process.exit(0);
const b = await chromium();
try {
  const p = await b.newPage(); const faces = [[400, 'normal'], [500, 'normal'], [400, 'italic'], [500, 'italic']].map(([w, s]) => `@font-face{font-family:G;font-weight:${w};font-style:${s};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(here, `fonts/eb-garamond-latin-${w}-${s}.woff2`)).toString('base64')})}`).join('');
  await p.setContent(`<style>${faces}</style><p style="font-family:G">a<b style="font-weight:500">a</b><i>a<b style="font-weight:500">a</b></i></p>`); await p.evaluate(async () => { await Promise.all([...document.fonts].map((f) => f.load())); });
  for (const i of todo) {
    const r = await p.evaluate(async (i) => {
      const S = i.S ?? 4, px = i.px * S, lead = (i.lead ?? 1.22) * px, pad = Math.ceil(px * 0.7), font = `${i.face ?? 'normal'} ${i.weight ?? 500} ${px}px G`, c = document.createElement('canvas'); let g = c.getContext('2d');
      const set = () => { g.font = font; g.letterSpacing = `${(i.track ?? 0) * px}px`; g.fontKerning = 'normal'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; }; set();
      // The title is set letter by letter: what the face's own kerning gives, plus what the eye asked for.
      const by = i.pairs ? i.lines.map((l) => { let x = 0; const at = []; for (let k = 0; k < l.length; k++) { at.push(x); const two = k + 1 < l.length ? g.measureText(l.slice(k, k + 2)).width - g.measureText(l[k + 1]).width : g.measureText(l[k]).width; x += two + (i.pairs[k] ?? 0) * px; } return { at, wide: x - (i.track ?? 0) * px }; }) : null;
      const wide = i.lines.map((l, k) => by ? by[k].wide : g.measureText(l).width - (i.track ?? 0) * px), W = Math.max(...wide); c.width = Math.ceil(W + 2 * pad); c.height = Math.ceil(lead * (i.lines.length - 1) + px * 1.5 + pad); g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); set();
      const base = Math.round(px * 1.05), words = [];
      i.lines.forEach((l, k) => { const x = pad + (i.align === 'middle' ? (W - wide[k]) / 2 : i.align === 'right' ? W - wide[k] : 0), y = base + k * lead; if (by) [...l].forEach((ch, j) => g.fillText(ch, x + by[k].at[j], y)); else g.fillText(l, x, y); let from = 0; for (const w of l.split(' ')) { const a = l.indexOf(w, from); from = a + w.length; words.push([x + g.measureText(l.slice(0, a)).width, y - px, x + g.measureText(l.slice(0, from)).width, y + px * 0.35]); } });
      return { png: c.toDataURL('image/png').slice(22), S, left: pad, base, lead, wide: W, w: c.width, h: c.height, words };
    }, i);
    const { png, ...rest } = r; fs.writeFileSync(path.join(out, i.id + '.png'), Buffer.from(png, 'base64')); fs.writeFileSync(path.join(out, i.id + '.json'), JSON.stringify({ sign: sign(i), ...rest, item: i }));
  }
} finally { await b.close(); }
