import { drawBeing } from './moor/client/creatures.mjs';
import { PAL } from './moor/client/palette.mjs';

// ── the trailer, in place ──
const film = document.querySelector('#film'), video = film.querySelector('video');
for (const a of document.querySelectorAll('[data-film]')) a.addEventListener('click', e => {
  if (!film.showModal || e.metaKey || e.ctrlKey) return; // without a dialog the link opens the film itself
  e.preventDefault(); if (!video.src) video.src = matchMedia('(max-width: 900px)').matches ? video.dataset.small : video.dataset.large;
  film.showModal(); video.play().catch(() => {});
});
film.addEventListener('close', () => video.pause());
film.addEventListener('click', e => { if (e.target === film) film.close(); });
film.querySelector('[data-close]').addEventListener('click', () => film.close());

// ── each creature as the game draws it, breathing at its own pace ──
const calm = matchMedia('(prefers-reduced-motion: reduce)'), RATE = { wickerwight: 0.25, lull: 0.272, thrumble: 0.214, quillet: 0.294, cairnback: 0.23, mirrel: 0.26 };
const glyphs = [...document.querySelectorAll('canvas[data-being]')].map((c, i) => ({ c, x: c.getContext('2d'), kind: c.dataset.being, i }));
let near = false;
function draw(t) {
  for (const g of glyphs) {
    const { c, x, kind } = g, D = c.width; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, D, D); x.translate(D / 2, D * 0.86); x.scale(D * 0.3, D * 0.3); x.lineJoin = x.lineCap = 'round';
    try { drawBeing(x, { id: 'b' + (g.i + 3), kind, face: 1, e: 800, mood: 0, bits: 0 }, calm.matches ? 0.1 : (t / 1000 * RATE[kind] + g.i * 0.17) % 1, PAL.night, { alpha: 1 }); } catch { c.hidden = true; }
  }
  if (near && !calm.matches) requestAnimationFrame(draw);
}
draw(0);
if (glyphs.length) new IntersectionObserver(([e]) => { const was = near; near = e.isIntersecting; if (near && !was) requestAnimationFrame(draw); }).observe(document.querySelector('#creatures'));

// ── the address an assistant needs ──
const copy = document.querySelector('[data-copy]');
copy.addEventListener('click', async () => { const box = document.querySelector('#door'); try { await navigator.clipboard.writeText(box.value); copy.textContent = 'Copied'; } catch { box.focus(); box.select(); copy.textContent = 'Press copy'; } setTimeout(() => (copy.textContent = 'Copy'), 2500); });

// ── the two parts that run the engine wait until they are nearly in view ──
const soon = (id, file, fn) => { const el = document.querySelector(id); new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); import(file).then(m => { window.__site = { ...window.__site, [fn]: m[fn](el) }; el.classList.add('ready'); }, () => el.classList.add('cannot')); } }, { rootMargin: '600px' }).observe(el); };
soon('#beat', './toy.mjs', 'toy'); soon('#now', './valleys.mjs', 'valleys');
