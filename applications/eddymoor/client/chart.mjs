// The chart. It is a survey of something that will not keep still: the contour lines are the
// charge in the ground at this breath, the dotted paths are the beings' own wakes, and the
// ripples are surges as the engine computed them. Nothing is drawn that is not in the world.

import { W, H, N, WATER, FORD, MARSH, STONE, HEATH, GRASS, at, gap } from '../engine/land.mjs';
import { isUp, L } from '../engine/world.mjs';
import { drawBeing, drawStill, drawMarvel } from './creatures.mjs';
import { PAL, partOfDay } from './palette.mjs';

const TAU = Math.PI * 2, CELL = 40, EDGE = 3;
const hash = n => { n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, f) => a + (b - a) * f;
const FINE = 3;
const LEVELS = [1.35, 1.6, 1.85, 2.1, 2.35, 2.6, 3.2, 4, 5];

export function blur(src) {
  let a = Float32Array.from(src), b = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const i = Y * W + X, w = (dx ? 1 : 2) * (dy ? 1 : 2); s += a[i] * w; n += w; }
      b[y * W + x] = s / n;
    }
    [a, b] = [b, a];
  }
  return a;
}

/** The same field on a grid three times as fine, curved between the points rather than straight. */
function finer(f) {
  const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const g = (x, y) => f[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))], FW = W * FINE, mid = new Float32Array(FW * H), out = new Float32Array(FW * H * FINE);
  for (let y = 0; y < H; y++) for (let X = 0; X < FW; X++) { const u = (X + 0.5) / FINE - 0.5, x = Math.floor(u); mid[y * FW + X] = cub(g(x - 1, y), g(x, y), g(x + 1, y), g(x + 2, y), u - x); }
  const m = (X, y) => mid[Math.min(H - 1, Math.max(0, y)) * FW + X];
  for (let Y = 0; Y < H * FINE; Y++) { const v = (Y + 0.5) / FINE - 0.5, y = Math.floor(v); for (let X = 0; X < FW; X++) out[Y * FW + X] = cub(m(X, y - 1), m(X, y), m(X, y + 1), m(X, y + 2), v - y); }
  return out;
}

export class Chart {
  constructor(canvas) {
    this.c = canvas; this.x = canvas.getContext('2d'); this.cam = { x: W / 2, y: H / 2, z: 20 }; this.follow = true;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)'); this.pos = new Map(); this.surges = []; this.words = []; this.puffs = []; this.pick = null; this.goal = null;
    this.theme = 'day'; this.always = null; this.hits = [];
    new ResizeObserver(() => this.size()).observe(canvas); this.size();
  }
  size() {
    const r = this.c.getBoundingClientRect(); this.d = Math.min(2.5, devicePixelRatio || 1); this.w = r.width; this.h = r.height;
    this.c.width = Math.round(r.width * this.d); this.c.height = Math.round(r.height * this.d);
    this.minZ = Math.max(9, Math.min((this.w - 8) / (W + 2 * EDGE), (this.h - 8) / (H + 2 * EDGE)));
    if (!this.zoomed) this.cam.z = Math.max(this.minZ, Math.min(28, Math.max(this.w / 34, this.h / 34, this.w < 700 ? 19 : 0)));
  }
  get pal() { return PAL[this.theme]; }
  inset = { l: 0, r: 0, t: 0, b: 0 };
  /** Where the middle of the free part of the map is, once panels have taken their share. */
  mid() { const i = this.inset; return [(i.l + this.w - i.r) / 2, (i.t + this.h - i.b) / 2]; }
  toScreen(x, y) { const [mx, my] = this.mid(); return [(x - this.cam.x) * this.cam.z + mx, (y - this.cam.y) * this.cam.z + my]; }
  toLand(px, py) { const [mx, my] = this.mid(); return [(px - mx) / this.cam.z + this.cam.x, (py - my) / this.cam.z + this.cam.y]; }
  hold() {
    const c = this.cam, [mx, my] = this.mid(), z = c.z, i = this.inset;
    const lim = (v, half0, half1, len) => { const lo = half0 / z - EDGE, hi = len + EDGE - half1 / z; return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)); };
    c.x = lim(c.x, mx - i.l, this.w - i.r - mx, W); c.y = lim(c.y, my - i.t, this.h - i.b - my, H);
  }
  zoomAt(px, py, f) { const [a, b] = this.toLand(px, py); this.cam.z = Math.min(64, Math.max(this.minZ, this.cam.z * f)); this.zoomed = true; const [c, d] = this.toLand(px, py); this.cam.x += a - c; this.cam.y += b - d; this.hold(); }

  // ── the ground, drawn once per light ──
  ground(land, pal) {
    const key = land.seed + this.theme; if (this.gkey === key) return this.g; this.gkey = key;
    const g = document.createElement('canvas'), S = CELL, pad = EDGE * S; g.width = W * S + 2 * pad; g.height = H * S + 2 * pad;
    const c = g.getContext('2d'); c.lineCap = c.lineJoin = 'round';
    c.fillStyle = pal.paper; c.fillRect(pad, pad, W * S, H * S);
    c.translate(pad, pad);
    // A little of the lie of the land, as a wash.
    const lie = document.createElement('canvas'); lie.width = W; lie.height = H; const lx = lie.getContext('2d'), im = lx.createImageData(W, H);
    for (let i = 0; i < N; i++) { const h = land.height[i]; im.data.set(pal.dark ? [200, 235, 215, Math.max(0, (h - 0.35) * 70)] : h > 0.45 ? [255, 255, 240, (h - 0.45) * 230] : [30, 80, 70, (0.45 - h) * 120], i * 4); }
    lx.putImageData(im, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(lie, 0, 0, W * S, H * S);

    // Water, as one smooth shape, with the shore echoed inwards the way old charts do it.
    const wetF = new Float32Array(N); for (let i = 0; i < N; i++) wetF[i] = land.type[i] === WATER ? 1 : land.type[i] === FORD ? 0.62 : 0;
    const soft = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = Math.min(W - 1, Math.max(0, x + dx)), Y = Math.min(H - 1, Math.max(0, y + dy)), w = (dx ? 1 : 2) * (dy ? 1 : 2) * (dx || dy ? 1 : 2); s += wetF[Y * W + X] * w; n += w; } soft[y * W + x] = s / n; }
    const fine = 4, FW = W * fine, FH = H * fine, big = new Float32Array(FW * FH);
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) big[y * FW + x] = sample(soft, (x + 0.5) / fine - 0.5, (y + 0.5) / fine - 0.5);
    const wash = document.createElement('canvas'); wash.width = W * 10; wash.height = H * 10; const wx = wash.getContext('2d');
    wx.fillStyle = pal.water; wx.beginPath(); fillAbove(wx, big, FW, FH, 0.4, 10 / fine); wx.fill(); c.drawImage(wash, 0, 0, W * S, H * S);
    c.strokeStyle = pal.shore;
    for (const [lv, w, a] of [[0.4, 2.6, 0.95], [0.55, 1.2, 0.55], [0.7, 1, 0.4], [0.84, 0.9, 0.28]]) { c.globalAlpha = a; c.lineWidth = w; c.beginPath(); contour(c, big, FW, FH, lv, S / fine); c.stroke(); }
    c.globalAlpha = 1;
    for (const f of land.fords) { const [x, y] = [(f.x + 0.5) * S, (f.y + 0.5) * S]; c.fillStyle = pal.body; c.strokeStyle = pal.ink; c.lineWidth = 1.6; for (let k = -2; k <= 2; k++) { c.beginPath(); c.ellipse(x + k * S * 0.62, y + (hash(k + f.y * 31) - 0.5) * 12, 9, 6, 0, 0, TAU); c.fill(); c.stroke(); } }

    // Conventional signs: reed tufts, ling, stones, bent grass.
    c.strokeStyle = pal.ink; c.fillStyle = pal.ink;
    for (let i = 0; i < N; i++) {
      const t = land.type[i], x = (i % W + 0.2 + 0.6 * hash(i)) * S, y = (((i / W) | 0) + 0.2 + 0.6 * hash(i + 9999)) * S, r = hash(i * 3 + 5);
      if (soft[i] > 0.22 && t !== MARSH) continue;
      if (land.places.some(p => gap(p, { x: i % W, y: (i / W) | 0 }) <= 1)) continue;
      c.lineWidth = 1.5; c.globalAlpha = pal.dark ? 0.34 : 0.42;
      if (t === MARSH && r < 0.62) { c.beginPath(); c.moveTo(x - 13, y); c.lineTo(x + 13, y); c.moveTo(x - 7, y + 5); c.lineTo(x + 8, y + 5); for (const d of [-5, 0, 5]) { c.moveTo(x + d * 0.5, y); c.lineTo(x + d * 1.5, y - 10 + Math.abs(d)); } c.stroke(); }
      else if (t === STONE && r < 0.5) { const q = 5 + 5 * hash(i + 77); c.beginPath(); c.moveTo(x - q, y); c.lineTo(x - q * 0.5, y - q); c.lineTo(x + q * 0.5, y - q * 0.9); c.lineTo(x + q, y); c.moveTo(x + q * 0.5, y - q * 0.9); c.lineTo(x + q * 0.2, y - 1); c.stroke(); }
      else if (t === HEATH && r < 0.36) { c.beginPath(); for (const d of [-6, 0, 6]) { c.moveTo(x, y); c.quadraticCurveTo(x + d * 0.4, y - 6, x + d, y - 8 + Math.abs(d) * 0.4); } c.stroke(); }
      else if (t === GRASS && r < 0.1) { c.globalAlpha *= 0.8; c.beginPath(); c.moveTo(x - 5, y); c.lineTo(x - 7, y - 6); c.moveTo(x, y); c.lineTo(x, y - 8); c.moveTo(x + 5, y); c.lineTo(x + 7, y - 6); c.stroke(); }
    }
    c.globalAlpha = 1;
    // Neatline and graduated border.
    c.strokeStyle = pal.ink; c.lineWidth = 2.4; c.strokeRect(0, 0, W * S, H * S); c.lineWidth = 1.4; c.strokeRect(-14, -14, W * S + 28, H * S + 28);
    c.fillStyle = pal.ink;
    for (let x = 0; x < W; x += 4) if ((x / 4) % 2 === 0) { c.fillRect(x * S, -14, 4 * S, 7); c.fillRect(x * S, H * S + 7, 4 * S, 7); }
    for (let y = 0; y < H; y += 4) if ((y / 4) % 2 === 0) { c.fillRect(-14, y * S, 7, 4 * S); c.fillRect(W * S + 7, y * S, 7, 4 * S); }
    return (this.g = g);
  }

  tick(world, fx) {
    const S = world.S;
    this.f0 = this.f1; this.f1 = finer(blur(S.grain)); this.at = performance.now();
    for (const b of S.beings) { const p = this.pos.get(b.id) || { x: b.x, y: b.y, ph: b.ph }; if (b.x !== p.x) p.face = Math.sign(b.x - p.x); this.pos.set(b.id, { x0: p.x, y0: p.y, x: b.x, y: b.y, ph0: p.ph, ph: b.ph, face: p.face }); }
    for (const s of Object.values(S.stills)) if (s.here) { const p = this.pos.get(s.did) || { x: s.x, y: s.y }; this.pos.set(s.did, { x0: p.x, y0: p.y, x: s.x, y: s.y }); }
    if (S.tick % 60 === 0) for (const k of this.pos.keys()) if (!S.stills[k]?.here && !S.beings.some(b => b.id === k)) this.pos.delete(k);
    for (const s of fx?.surges || []) if (s.area > 14) this.surges.push({ waves: s.waves, area: s.area, at: this.at });
    const you = world.you;
    for (const c of fx?.casts || []) {
      const near = you?.here && gap(you, c) <= L.hear;
      this.words.push({ ...c, near, at: this.at });
    }
    const theme = this.always || partOfDay(S.tick);
    if (theme !== this.theme) { this.theme = theme; this.onTheme?.(this.pal, theme); }
  }

  draw(world, now) {
    const S = world.S; if (!S) return;
    const land = world.land, pal = this.pal, c = this.x, f = Math.max(0, Math.min(1, (now - this.at) / 1000)), t = now / 1000, calm = this.calm.matches;
    const you = world.you, z = this.cam.z;
    if (this.follow && you?.here) { const p = this.pos.get(you.did); if (p) { const k = calm ? 1 : 0.07; this.cam.x = mix(this.cam.x, mix(p.x0, p.x, f) + 0.5, k); this.cam.y = mix(this.cam.y, mix(p.y0, p.y, f) + 0.5, k); } }
    this.hold();
    c.setTransform(this.d, 0, 0, this.d, 0, 0); c.fillStyle = pal.desk; c.fillRect(0, 0, this.w, this.h);
    const [ox, oy] = this.toScreen(0, 0), g = this.ground(land, pal);
    c.imageSmoothingQuality = 'high'; c.drawImage(g, ox - EDGE * z, oy - EDGE * z, (W + 2 * EDGE) * z, (H + 2 * EDGE) * z);
    c.save(); c.beginPath(); c.rect(ox, oy, W * z, H * z); c.clip(); c.lineJoin = c.lineCap = 'round';

    // Charge: a wash where the ground is stiff, then the contour lines.
    if (this.f1) {
      const F = (this.F ||= new Float32Array(N * FINE * FINE)); for (let i = 0; i < F.length; i++) F[i] = this.f0 ? mix(this.f0[i], this.f1[i], f) : this.f1[i];
      this.wash ||= Object.assign(document.createElement('canvas'), { width: W, height: H });
      const wc = this.wash.getContext('2d'), im = wc.createImageData(W, H), rgb = hex(pal.stiff);
      for (let i = 0; i < N; i++) { im.data[i * 4] = rgb[0]; im.data[i * 4 + 1] = rgb[1]; im.data[i * 4 + 2] = rgb[2]; im.data[i * 4 + 3] = land.type[i] === WATER ? 0 : Math.max(0, Math.min(120, (F[(((i / W) | 0) * FINE + 1) * W * FINE + (i % W) * FINE + 1] - 2.05) * 95)); }
      wc.putImageData(im, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(this.wash, ox, oy, W * z, H * z);
      c.strokeStyle = pal.iso;
      LEVELS.forEach((lv, k) => { c.globalAlpha = 0.3 + k * 0.07; c.lineWidth = Math.max(0.6, z * (k % 2 ? 0.055 : 0.034)); c.save(); c.translate(ox, oy); c.beginPath(); contour(c, F, W * FINE, H * FINE, lv, z / FINE); c.stroke(); c.restore(); });
      c.globalAlpha = 1;
    }
    this.paths(c, S, land, pal, ox, oy, z);
    // Your way, if you are walking.
    if (you?.here && you.path.length) { c.strokeStyle = pal.mag; c.lineWidth = Math.max(1.5, z * 0.09); c.setLineDash([z * 0.18, z * 0.24]); c.beginPath(); const p = this.pos.get(you.did); c.moveTo(ox + (mix(p.x0, p.x, f) + 0.5) * z, oy + (mix(p.y0, p.y, f) + 0.5) * z); for (const i of you.path) c.lineTo(ox + (i % W + 0.5) * z, oy + (((i / W) | 0) + 0.5) * z); c.stroke(); c.setLineDash([]); const e = you.path.at(-1), X = ox + (e % W + 0.5) * z, Y = oy + (((e / W) | 0) + 0.5) * z, q = z * 0.26; c.beginPath(); c.moveTo(X - q, Y - q); c.lineTo(X + q, Y + q); c.moveTo(X + q, Y - q); c.lineTo(X - q, Y + q); c.stroke(); }
    this.ripples(c, pal, ox, oy, z, now, calm);
    this.hits = [];
    land.places.forEach((p, i) => this.place(c, S, p, i, pal, z, t, calm));
    this.landing(c, land, pal, z);
    if (you?.here) { const p = this.pos.get(you.did); if (p) { const [x, y] = this.toScreen(mix(p.x0, p.x, f) + 0.5, mix(p.y0, p.y, f) + 0.5); c.strokeStyle = pal.mag; c.lineWidth = 1.2; c.globalAlpha = 0.55; c.setLineDash([2, 5]); c.beginPath(); c.arc(x, y, (L.hear + 0.5) * z, 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; } }

    // Everything that stands up, back to front.
    const up = [];
    for (const m of S.marvels) if (isUp(S, m)) up.push([m.y, 'm', m, m.x, m.y]);
    for (const b of S.beings) { const p = this.pos.get(b.id); if (p) up.push([mix(p.y0, p.y, f), 'b', b, mix(p.x0, p.x, f), mix(p.y0, p.y, f), p]); }
    for (const s of Object.values(S.stills)) if (s.here) { const p = this.pos.get(s.did); if (p) up.push([mix(p.y0, p.y, f) + (s.did === you?.did ? 0.02 : 0.01), 's', s, mix(p.x0, p.x, f), mix(p.y0, p.y, f)]); }
    up.sort((a, b) => a[0] - b[0]);
    const names = [], crowd = new Map(), size = Math.max(z * 1.12, 19);
    for (const [, k, o, x, y, p] of up) {
      // Those standing on one spot are drawn a little apart, so each can be seen and touched.
      const cell = Math.round(x) + ',' + Math.round(y), self = k === 's' && o.did === you?.did, n = self ? 0 : (crowd.get(cell) || 0) + (you?.here && k !== 'm' && you.x === Math.round(x) && you.y === Math.round(y) ? 1 : 0); if (!self) crowd.set(cell, (crowd.get(cell) || 0) + 1);
      const a = n * 2.4 + (o.id ? hash(parseInt(o.id.slice(1), 10)) : 0), r = n ? 0.75 + 0.4 * Math.sqrt(n) : 0;
      const [sx, sy] = this.toScreen(x + 0.5 + Math.cos(a) * r, y + 0.75 + Math.sin(a) * r * 0.7);
      if (sx < -60 || sy < -80 || sx > this.w + 60 || sy > this.h + 90) continue;
      c.save(); c.translate(sx, sy);
      const on = this.pick && this.pick.id === (o.id || o.did);
      if (on) { c.strokeStyle = pal.mag; c.lineWidth = 2; c.beginPath(); c.ellipse(0, 0, size * 1.05, size * 0.42, 0, 0, TAU); c.stroke(); }
      c.scale(size * 0.86, size * 0.86);
      if (k === 'm') { c.scale(1.45, 1.45); drawMarvel(c, o, calm ? 0 : t, pal); }
      else if (k === 's') { c.scale(0.95, 0.95); drawStill(c, o, pal, o.did === you?.did); }
      else { let d = p.ph - p.ph0; if (d < -0.5) d += 1; if (d > 0.5) d -= 1; drawBeing(c, { ...o, face: p.face }, calm ? 0.1 : p.ph0 + d * f, pal, { alpha: o.fading ? 0.35 + 0.25 * Math.sin(t * 3) : 1 }); }
      c.restore();
      if (k === 'm') this.marvelMarks(c, S, o, sx, sy, size * 1.3, pal);
      if (k === 'b') { this.beingMarks(c, S, o, sx, sy, size, pal, you); if (on || (you?.here && gap(o, you) <= 5)) names.push([o.name, sx, sy + size * 0.45, on ? -1 : 1 + gap(o, you)]); }
      if (k === 's' && o.did !== you?.did) names.push([o.name, sx, sy - size * 1.7, 0]);
      this.hits.push({ k, id: o.id || o.did, x: sx, y: sy - size * 0.55, r: Math.max(22, size * 0.95) });
    }
    // Names go over everything, so a crowd never hides where it is standing, and give way to each other.
    const taken = land.places.map(p => { const [x, y] = this.toScreen(p.x + 0.5, p.y + 0.5); return [x, y + z * 1.75 + Math.max(13, z * 0.5), 62]; });
    for (const [t, x, y] of names.sort((a, b) => a[3] - b[3])) { const w = t.length * 3.6 + 3; if (taken.some(([X, Y, v]) => Math.abs(X - x) < v + w && Math.abs(Y - y) < 15)) continue; taken.push([x, y, w]); label(c, t, x, y, pal, 14); }
    land.places.forEach((p, i) => { const [x, y] = this.toScreen(p.x + 0.5, p.y + 0.5); label(c, p.name, x, y + z * 1.75 + Math.max(13, z * 0.5), pal, Math.max(14, Math.min(22, z * 0.72)), S.places[i].s >= L.sour ? pal.rust : null, true); });
    c.restore();
    this.speak(c, pal, z, now, calm);
  }

  paths(c, S, land, pal, ox, oy, z) {
    const w = S.wake, P = [new Path2D(), new Path2D(), new Path2D()], jx = i => ox + (i % W + 0.5 + (hash(i) - 0.5) * 0.5) * z, jy = i => oy + (((i / W) | 0) + 0.5 + (hash(i + 5e4) - 0.5) * 0.5) * z;
    for (let i = 0; i < N; i++) {
      if (w[i] < 28) continue;
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
        const x = i % W + dx, y = ((i / W) | 0) + dy; if (x < 0 || x >= W || y >= H) continue;
        const j = y * W + x, m = Math.min(w[i], w[j]); if (m < 28) continue;
        if (dx && dy && Math.min(w[at(i % W, y)], w[at(x, (i / W) | 0)]) > m) continue;
        const p = P[m > 240 ? 2 : m >= 120 ? 1 : 0]; p.moveTo(jx(i), jy(i)); p.lineTo(jx(j), jy(j));
      }
    }
    c.strokeStyle = pal.ink; c.globalAlpha = 0.42; c.lineWidth = Math.max(1, z * 0.055); c.setLineDash([z * 0.07, z * 0.27]); c.stroke(P[0]);
    c.globalAlpha = 0.62; c.lineWidth = Math.max(1.2, z * 0.075); c.setLineDash([z * 0.3, z * 0.2]); c.stroke(P[1]); c.setLineDash([]);
    c.globalAlpha = 0.6; c.lineWidth = Math.max(1.6, z * 0.12); c.stroke(P[2]); c.globalAlpha = 1;
  }
  ripples(c, pal, ox, oy, z, now, calm) {
    const live = [];
    for (const s of this.surges) {
      const n = s.waves.length, span = calm ? 500 : Math.min(2600, 420 + n * 26), a = Math.max(0, (now - s.at) / span); if (a >= 1.25) continue; live.push(s);
      const head = a * n;
      c.fillStyle = pal.stiff;
      for (let k = Math.max(0, Math.floor(head - n * 0.22 - 5)); k < Math.min(n, calm ? n : head); k++) {
        const fade = calm ? 0.35 * (1 - a / 1.25) : 1 - (head - k) / (n * 0.22 + 5); if (fade <= 0) continue;
        c.globalAlpha = 0.75 * fade * fade; const q = z * (0.16 + 0.26 * fade); c.beginPath();
        const wv = s.waves[k], skip = Math.max(1, Math.floor(wv.length / 260));
        for (let i = 0; i < wv.length; i += skip) { const n = wv[i], X = ox + (n % W + 0.5 + (hash(n) - 0.5) * 0.7) * z, Y = oy + (((n / W) | 0) + 0.5 + (hash(n + 7e4) - 0.5) * 0.7) * z; c.moveTo(X + q, Y); c.arc(X, Y, q, 0, TAU); }
        c.fill();
      }
    }
    c.globalAlpha = 1; this.surges = live.slice(-24);
  }
  place(c, S, p, i, pal, z, t, calm) {
    const s = S.places[i], sour = s.s >= L.sour, shake = !sour && s.s > 0.42 && !calm ? (s.s - 0.4) * z * 0.22 : 0;
    const [x, y] = this.toScreen(p.x + 0.5, p.y + 0.5), r = z * 1.75, jx = Math.sin(t * 17 + i) * shake, jy = Math.cos(t * 23 + i * 2) * shake;
    c.save(); c.translate(x + jx, y + jy);
    if (sour) { c.save(); c.beginPath(); c.arc(0, 0, r * 1.35, 0, TAU); c.clip(); c.fillStyle = pal.rust; c.globalAlpha = 0.2; c.fill(); c.globalAlpha = 0.75; c.strokeStyle = pal.rust; c.lineWidth = Math.max(1, z * 0.06); c.beginPath(); for (let k = -8; k <= 8; k++) { c.moveTo(k * r * 0.24 - r * 1.5, r * 1.5); c.lineTo(k * r * 0.24 + r * 1.5, -r * 1.5); } c.stroke(); c.restore(); }
    c.strokeStyle = sour ? pal.rust : pal.ink; c.lineWidth = Math.max(1.4, z * 0.08); c.globalAlpha = 0.85;
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
    if (!sour) { c.lineWidth = Math.max(2.4, z * 0.17); c.strokeStyle = s.s > 0.5 ? pal.rust : pal.iso; c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, s.s)); c.stroke(); }
    c.globalAlpha = 1; c.restore();
    this.hits.push({ k: 'p', id: i, x, y, r: Math.max(24, r), low: true });
  }
  landing(c, land, pal, z) {
    const [x, y] = this.toScreen(land.landing.x + 0.5, land.landing.y + 0.5), q = z * 0.55;
    c.strokeStyle = pal.mag; c.lineWidth = Math.max(1.4, z * 0.075); c.beginPath(); c.moveTo(x, y - q * 1.3); c.lineTo(x, y + q); c.moveTo(x - q * 0.55, y - q * 0.65); c.lineTo(x + q * 0.55, y - q * 0.65); c.moveTo(x - q, y + q * 0.25); c.quadraticCurveTo(x - q * 0.7, y + q, x, y + q); c.quadraticCurveTo(x + q * 0.7, y + q, x + q, y + q * 0.25); c.stroke();
    label(c, 'the landing', x, y + q + 15, pal, 14, pal.mag, true);
    this.hits.push({ k: 'l', id: 0, x, y, r: 22, low: true });
  }
  marvelMarks(c, S, m, x, y, z, pal) {
    if (m.st === 'Hypothetical') { const left = Math.max(0, (m.until - S.tick) / L.omenLife); c.strokeStyle = pal.mag; c.lineWidth = 3; c.beginPath(); c.arc(x, y - z * 0.7, z * 1.25, -Math.PI / 2, -Math.PI / 2 + TAU * left); c.stroke(); }
    else { c.fillStyle = pal.mag; const n = Math.min(7, m.w.length); for (let i = 0; i < n; i++) { c.beginPath(); c.arc(x + (i - (n - 1) / 2) * 7, y + z * 0.32, 2.4, 0, TAU); c.fill(); } }
  }
  beingMarks(c, S, b, x, y, z, pal, you) {
    if (b.by) { c.strokeStyle = pal.mag; c.lineWidth = 1.8; c.beginPath(); c.arc(x, y - z * 0.6, z * 1.12, 0, TAU); c.stroke(); }
    if (b.ask && you?.here && gap(b, you) <= 14) {
      const Y = y - z * (b.kind === 'wickerwight' || b.kind === 'lull' ? 2.0 : 1.55), q = Math.max(8, z * 0.36), urgent = b.ask.k === 'hold' || b.ask.k === 'witness';
      c.fillStyle = urgent ? pal.mag : pal.body; c.strokeStyle = pal.mag; c.lineWidth = 1.6; c.beginPath(); c.arc(x, Y, q, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = urgent ? pal.body : pal.mag; c.font = `700 ${q * 1.5}px "Alegreya Sans"`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(urgent ? '!' : '?', x, Y + 1);
    }
  }
  speak(c, pal, z, now, calm) {
    const live = [];
    for (const w of this.words) {
      const life = w.near ? 3200 : 1100, a = Math.max(0, (now - w.at) / life); if (a >= 1) continue; live.push(w);
      const [x, y] = this.toScreen(w.x + 0.5, w.y - 1.2), up = calm ? 0 : a * z * 1.3, off = w.meant !== w.meaning;
      if (!w.near) { c.globalAlpha = 0.6 * (1 - a); c.strokeStyle = pal.ink; c.lineWidth = 1.3; c.beginPath(); c.arc(x, y + z, z * (0.5 + a * 1.5 + w.power * 0.1), 0, TAU); c.stroke(); continue; }
      const [gx, gy] = this.toScreen(w.x + 0.5, w.y + 0.5); c.globalAlpha = 0.8 * (1 - a); c.lineWidth = 2;
      mark(c, w.meaning, gx, gy, z, a, w.power, pal);
      c.globalAlpha = a < 0.12 ? a / 0.12 : a > 0.7 ? (1 - a) / 0.3 : 1;
      const px = Math.min(44, 17 + w.power * 2.6); c.font = `italic 600 ${px}px Alegreya`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineWidth = 5; c.strokeStyle = pal.paper; c.fillStyle = off ? pal.rust : pal.ink; c.strokeText(w.word, x, y - up); c.fillText(w.word, x, y - up);
    }
    c.globalAlpha = 1; this.words = live.slice(-40);
  }
  /** What is under a finger: the nearest standing thing first, then places, then open ground. */
  find(px, py) {
    const near = low => this.hits.filter(h => !!h.low === low && Math.hypot(h.x - px, h.y - py) <= h.r).sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
    const h = near(false) || near(true); if (h) return h;
    const [x, y] = this.toLand(px, py); return x >= 0 && y >= 0 && x < W && y < H ? { k: 'g', x: Math.floor(x), y: Math.floor(y) } : null;
  }
}
// What each meaning does, as a mark on the ground.
function mark(c, m, x, y, z, a, power, pal) {
  const R = z * (1 + power * 0.45);
  c.strokeStyle = [pal.rust, pal.shore, pal.mag, pal.iso, pal.ink, pal.rust][m]; c.beginPath();
  if (m === 0) for (let i = 0; i < 9; i++) { const q = i / 9 * TAU; c.moveTo(x + Math.cos(q) * R * a, y + Math.sin(q) * R * a); c.lineTo(x + Math.cos(q) * R * (a + 0.25), y + Math.sin(q) * R * (a + 0.25)); }
  else if (m === 1) for (const k of [1, 0.6, 0.25]) { c.moveTo(x + R * k * (1 - a), y); c.arc(x, y, R * k * (1 - a), 0, TAU); }
  else if (m === 2) for (const k of [0, 0.3, 0.6]) { const q = R * 1.5 * ((a + k) % 1); for (const s of [0, Math.PI]) { c.moveTo(x + Math.cos(s - 0.5) * q, y + Math.sin(s - 0.5) * q); c.arc(x, y, q, s - 0.5, s + 0.5); } }
  else if (m === 3) for (let i = 0; i < 5; i++) { const q = -0.9 + i * 0.45; c.moveTo(x + q * z * 1.3 - 5, y - 4 + a * 10); c.lineTo(x + q * z * 1.3 + 5, y + 4 - a * 10); c.moveTo(x + q * z * 1.3 + 5, y - 4 + a * 10); c.lineTo(x + q * z * 1.3 - 5, y + 4 - a * 10); }
  else if (m === 4) for (let i = 0; i < 6; i++) { const q = i / 6 * TAU + 0.3; c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(q) * R * 0.5 * a, y + Math.sin(q + 0.6) * R * 0.5 * a, x + Math.cos(q) * R * a, y + Math.sin(q) * R * a * 0.7); }
  else for (let i = 0; i < 12; i++) { const q = hash(i * 7 + 1) * TAU, d = R * (0.3 + a) * hash(i + 3); c.moveTo(x + Math.cos(q) * d, y + Math.sin(q) * d); c.lineTo(x + Math.cos(q + 0.5) * d * 1.2, y + Math.sin(q + 0.5) * d * 1.2); }
  c.stroke();
}
export function label(c, text, x, y, pal, px, col, italic) {
  c.font = `${italic ? 'italic 600' : '700'} ${px}px ${italic ? 'Alegreya' : '"Alegreya Sans"'}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.lineWidth = px * 0.3; c.strokeStyle = pal.paper; c.globalAlpha = 0.85; c.strokeText(text, x, y); c.globalAlpha = 1; c.fillStyle = col || pal.ink; c.fillText(text, x, y);
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function sample(f, x, y) { x = Math.max(0, Math.min(W - 1.001, x)); y = Math.max(0, Math.min(H - 1.001, y)); const i = x | 0, j = y | 0, u = x - i, v = y - j, a = f[j * W + i], b = f[j * W + i + 1], c = f[(j + 1) * W + i], d = f[(j + 1) * W + i + 1]; return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v; }
/** Marching squares: the lines where a field crosses a level. */
function contour(c, f, w, h, lv, s) {
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const i = y * w + x, a = f[i], b = f[i + 1], d = f[i + w], e = f[i + w + 1], k = (a > lv ? 1 : 0) | (b > lv ? 2 : 0) | (e > lv ? 4 : 0) | (d > lv ? 8 : 0);
    if (k === 0 || k === 15) continue;
    const X = (x + 0.5) * s, Y = (y + 0.5) * s, T = [X + s * (lv - a) / (b - a), Y], R = [X + s, Y + s * (lv - b) / (e - b)], B = [X + s * (lv - d) / (e - d), Y + s], Lf = [X, Y + s * (lv - a) / (d - a)];
    const go = (p, q) => { c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); };
    if (k === 1 || k === 14) go(Lf, T); else if (k === 2 || k === 13) go(T, R); else if (k === 4 || k === 11) go(R, B); else if (k === 8 || k === 7) go(B, Lf);
    else if (k === 3 || k === 12) go(Lf, R); else if (k === 6 || k === 9) go(T, B); else if (k === 5) { go(Lf, B); go(T, R); } else { go(Lf, T); go(R, B); }
  }
}
function fillAbove(c, f, w, h, lv, s) { for (let y = 0; y < h; y++) { let from = -1; for (let x = 0; x <= w; x++) { const on = x < w && f[y * w + x] > lv; if (on && from < 0) from = x; if (!on && from >= 0) { c.rect(from * s, y * s, (x - from) * s, s + 0.4); from = -1; } } } }
