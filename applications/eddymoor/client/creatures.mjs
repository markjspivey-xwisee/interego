// The beings, drawn by rule. Nothing here is a stored picture: each one is made from its kind,
// its own id, and what its heart and rhythm are doing now. The way it moves is its real phase.
//
// Units: 1 is one pace of ground. The origin is where it stands.

const TAU = Math.PI * 2;
const rand = (id, k) => { let h = 2166136261 ^ (k * 7919); for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export const TINT = {
  wickerwight: ['#c9a24a', '#d9b765'], lull: ['#f3f1ea', '#dfe7ee'], thrumble: ['#7f6b86', '#a08aa8'],
  quillet: ['#c65b36', '#e08158'], cairnback: ['#8d9490', '#a9b0ab'], mirrel: ['#3d7f8c', '#bfe0e2'],
};

const DRAW = {
  // A bundle of bent reeds, split at the top, with something alight where a chest would be.
  wickerwight(c, b, p, P) {
    const n = 7, sway = Math.sin(p) * 0.1;
    c.lineWidth = 0.085; c.strokeStyle = P.ink;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5, r = rand(b.id, i), top = -1.75 - r * 0.45;
      c.beginPath(); c.moveTo(u * 0.5, 0);
      c.bezierCurveTo(u * 1.35, -0.55, u * 0.25 + sway * 0.5, -0.95, u * (0.5 + r) + sway, -1.25);
      c.quadraticCurveTo(u * (1.2 + r) + sway * 1.6, -1.5, u * (1.9 + r * 1.3) + sway * 2.4, top);
      c.lineWidth = pass ? 0.075 : 0.17; c.strokeStyle = pass ? (i % 2 ? P.t[0] : P.t[1]) : P.ink; c.stroke();
    }
    c.strokeStyle = P.ink; c.lineWidth = 0.06;
    for (const y of [-0.28, -0.98]) { c.beginPath(); c.ellipse(sway * -y * 0.5, y, 0.34 + y * 0.09, 0.09, 0, 0, TAU); c.stroke(); }
    const g = 0.16 + 0.05 * Math.sin(p);
    c.fillStyle = P.glow; c.beginPath(); c.ellipse(sway * 0.3, -0.64, g, g * 1.25, 0, 0, TAU); c.fill();
    c.strokeStyle = P.rust; c.lineWidth = 0.05; c.stroke();
    eyes(c, sway * 1.1, -1.2, 0.11, 0.05, P);
  },
  // Long sleeves and a hood with no one plain inside it. It never quite touches the ground.
  lull(c, b, p, P) {
    const y = -0.22 - Math.sin(p) * 0.12, s = Math.sin(p - 0.9) * 0.2, w = 0.42 + rand(b.id, 1) * 0.1;
    c.lineWidth = 0.08; c.strokeStyle = P.ink; c.fillStyle = P.t[0];
    for (const d of [-1, 1]) {
      c.beginPath(); c.moveTo(d * 0.2, y - 1.05);
      c.bezierCurveTo(d * 0.95, y - 1.05, d * (1.0 + s * d), y - 0.5, d * 0.95 + s, y - 0.02);
      c.bezierCurveTo(d * 0.86 + s, y + 0.12, d * 0.68 + s, y + 0.02, d * 0.66 + s * 0.6, y - 0.12);
      c.bezierCurveTo(d * 0.6, y - 0.5, d * 0.5, y - 0.7, d * 0.18, y - 0.72); c.closePath(); c.fill(); c.stroke();
    }
    c.beginPath(); c.moveTo(-w * 0.75, y - 0.1);
    c.bezierCurveTo(-w * 1.05, y - 0.9, -w * 1.1, y - 1.72, 0.05 + s * 0.4, y - 1.86);
    c.bezierCurveTo(w * 1.15, y - 1.7, w, y - 0.9, w * 0.75, y - 0.1);
    for (let i = 2; i >= -2; i--) c.quadraticCurveTo(w * 0.3 * i + 0.07 + s * 0.4, y + (i % 2 ? 0.16 : 0.06), w * 0.3 * (i - 0.5) + s * 0.2, y - 0.02);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = P.t[1]; c.strokeStyle = P.ink; c.lineWidth = 0.05;
    c.beginPath(); c.ellipse(0.02 + s * 0.2, y - 1.34, 0.23, 0.29, 0, 0, TAU); c.fill(); c.stroke();
    eyes(c, 0.02 + s * 0.2, y - 1.36, 0.1, 0.045, P, true);
  },
  // Low, heavy, and always sounding. The rings are its hum leaving it.
  thrumble(c, b, p, P) {
    const k = 1 + 0.05 * Math.sin(p), w = 0.92 + rand(b.id, 1) * 0.14, h = 0.98 * k;
    c.lineWidth = 0.05; c.strokeStyle = P.ink;
    for (let i = 0; i < 3; i++) { const f = ((p / TAU + i / 3) % 1 + 1) % 1; c.globalAlpha *= 1; c.save(); c.globalAlpha = 0.5 * (1 - f); c.beginPath(); c.arc(0, -0.45, 0.95 + f * 0.95, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); c.restore(); }
    c.lineWidth = 0.09; c.fillStyle = P.t[0];
    c.beginPath(); c.moveTo(-w, -0.02); c.bezierCurveTo(-w * 1.12, -h * 1.02, -w * 0.45, -h * 1.22, 0, -h * 1.2); c.bezierCurveTo(w * 0.45, -h * 1.22, w * 1.12, -h * 1.02, w, -0.02); c.quadraticCurveTo(0, 0.12, -w, -0.02); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = P.t[1]; c.lineWidth = 0.07;
    for (let i = 1; i <= 3; i++) { c.beginPath(); c.ellipse(0, -0.05, w * (0.9 - i * 0.02), h * (1.12 - i * 0.24), 0, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); }
    c.fillStyle = P.ink; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(d * 0.55, 0.0, 0.2, 0.09, 0, 0, TAU); c.fill(); }
    eyes(c, 0, -0.42, 0.2, 0.055, P);
    c.strokeStyle = P.ink; c.lineWidth = 0.05; c.beginPath(); c.moveTo(-0.13, -0.22); c.quadraticCurveTo(0, -0.17 + 0.05 * Math.sin(p), 0.13, -0.22); c.stroke();
  },
  // Small, quick, all feather and beak. The fan opens on the beat.
  quillet(c, b, p, P) {
    const hop = Math.max(0, Math.sin(p)) * 0.16, face = b.face || 1, open = 0.75 + 0.2 * Math.sin(p);
    c.scale(face, 1); c.translate(0, -hop);
    c.lineWidth = 0.055; c.strokeStyle = P.ink;
    const n = 7 + Math.floor(rand(b.id, 2) * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.PI + 0.1 + (i / (n - 1)) * open * 1.35, L = 0.92 + 0.22 * rand(b.id, i + 5), x = -0.18 + Math.cos(a) * L, y = -0.42 + Math.sin(a) * L;
      c.beginPath(); c.moveTo(-0.15, -0.42); c.quadraticCurveTo(-0.18 + Math.cos(a + 0.18) * L * 0.6, -0.42 + Math.sin(a + 0.18) * L * 0.6, x, y); c.stroke();
      c.fillStyle = i % 2 ? P.t[0] : P.t[1]; c.beginPath(); c.ellipse(x, y, 0.15, 0.075, a, 0, TAU); c.fill(); c.stroke();
    }
    c.lineWidth = 0.05; for (const d of [-0.06, 0.12]) { c.beginPath(); c.moveTo(d, -0.2); c.lineTo(d + 0.02, hop + 0.0); c.lineTo(d + 0.12, hop + 0.02); c.stroke(); }
    c.lineWidth = 0.075; c.fillStyle = P.t[0]; c.beginPath(); c.ellipse(0, -0.44, 0.38, 0.3, -0.2, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.arc(0.27, -0.76, 0.2, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = P.glow; c.beginPath(); c.moveTo(0.44, -0.83); c.lineTo(0.86, -0.71); c.lineTo(0.44, -0.68); c.closePath(); c.fill(); c.lineWidth = 0.045; c.stroke();
    c.fillStyle = P.ink; c.beginPath(); c.arc(0.32, -0.8, 0.045, 0, TAU); c.fill();
  },
  // A stack of stones that walks. Each stone settles a little after the one below.
  cairnback(c, b, p, P) {
    const n = 4 + Math.floor(rand(b.id, 1) * 2); let y = -0.24;
    c.lineWidth = 0.08; c.strokeStyle = P.ink; c.fillStyle = P.ink;
    for (const d of [-0.55, -0.2, 0.2, 0.55]) { c.beginPath(); c.moveTo(d, -0.3); c.lineTo(d * 1.12, 0); c.lineWidth = 0.13; c.stroke(); }
    c.lineWidth = 0.08; c.fillStyle = P.t[1];
    c.beginPath(); c.ellipse(0.86, -0.34, 0.24, 0.17, 0.15, 0, TAU); c.fill(); c.stroke(); eyes(c, 0.93, -0.38, 0.055, 0.035, P);
    for (let i = 0; i < n; i++) {
      const w = 0.86 * (1 - i / (n + 1.1)), h = 0.36 - i * 0.03, x = (rand(b.id, i + 9) - 0.5) * 0.18 + 0.035 * Math.sin(p - i * 0.7), tilt = (rand(b.id, i + 3) - 0.5) * 0.24;
      c.save(); c.translate(x, y - h / 2); c.rotate(tilt); c.fillStyle = i % 2 ? P.t[1] : P.t[0];
      c.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, q = 0.86 + 0.2 * rand(b.id, i * 10 + k); c[k ? 'lineTo' : 'moveTo'](Math.cos(a) * w * q, Math.sin(a) * h * 0.62 * q); } c.closePath(); c.fill(); c.stroke();
      c.restore(); y -= h * 0.88;
    }
    c.strokeStyle = P.iso; c.lineWidth = 0.05; for (let i = 0; i < 3; i++) { const x = -0.12 + i * 0.12; c.beginPath(); c.moveTo(x, y + 0.02); c.quadraticCurveTo(x - 0.04, y - 0.15, x + 0.05 + 0.04 * Math.sin(p + i), y - 0.24); c.stroke(); }
  },
  // A long water-thing that goes through ground as easily as through a pool.
  mirrel(c, b, p, P) {
    const face = b.face || 1; c.scale(face, 1);
    const pts = []; for (let i = 0; i <= 16; i++) { const u = i / 16; pts.push([-1.15 + u * 2.0, -0.32 - Math.sin(u * 7.2 - p) * 0.27 * (0.45 + u * 0.55) - u * u * 0.62]); }
    const line = () => { c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); };
    c.lineCap = c.lineJoin = 'round';
    line(); c.lineWidth = 0.5; c.strokeStyle = P.ink; c.stroke(); line(); c.lineWidth = 0.35; c.strokeStyle = P.t[0]; c.stroke();
    c.save(); c.translate(0, 0.09); line(); c.lineWidth = 0.1; c.strokeStyle = P.t[1]; c.stroke(); c.restore();
    const [hx, hy] = pts[16];
    c.lineWidth = 0.075; c.strokeStyle = P.ink; c.fillStyle = P.t[0]; c.beginPath(); c.ellipse(hx + 0.12, hy - 0.05, 0.32, 0.23, -0.15, 0, TAU); c.fill(); c.stroke();
    c.lineWidth = 0.045; for (const d of [-0.05, 0.05, 0.14]) { c.beginPath(); c.moveTo(hx + 0.36, hy + 0.02); c.quadraticCurveTo(hx + 0.55, hy + d, hx + 0.68, hy + d * 1.8 - 0.02 * Math.sin(p)); c.stroke(); }
    c.fillStyle = P.glow; c.beginPath(); c.arc(hx + 0.2, hy - 0.1, 0.075, 0, TAU); c.fill(); c.lineWidth = 0.035; c.stroke(); c.fillStyle = P.ink; c.beginPath(); c.arc(hx + 0.22, hy - 0.1, 0.035, 0, TAU); c.fill();
    const [mx, my] = pts[9]; c.fillStyle = P.t[1]; c.lineWidth = 0.05; c.beginPath(); c.moveTo(mx - 0.1, my - 0.16); c.quadraticCurveTo(mx - 0.22, my - 0.46, mx - 0.38, my - 0.44 + 0.06 * Math.sin(p)); c.quadraticCurveTo(mx - 0.24, my - 0.24, mx - 0.26, my - 0.14); c.closePath(); c.fill(); c.stroke();
  },
};
function eyes(c, x, y, gap, r, P, soft) {
  c.fillStyle = P.eye;
  for (const d of [-1, 1]) { c.beginPath(); if (soft) c.ellipse(x + d * gap, y, r, r * 1.5, 0, 0, TAU); else c.arc(x + d * gap, y, r, 0, TAU); c.fill(); }
}

/** Draw a being standing at the origin. `ph` is its phase in turns. */
export function drawBeing(c, b, ph, pal, { alpha = 1 } = {}) {
  c.save(); c.lineJoin = c.lineCap = 'round'; c.globalAlpha = alpha;
  // Creatures keep their own colours by night, with a pale edge so they stay readable.
  const P = { ...pal, t: TINT[b.kind], ink: pal.dark ? '#0b1a17' : pal.ink, eye: '#0f201c', iso: pal.dark ? '#7fc7a5' : pal.iso };
  c.fillStyle = pal.dark ? '#00000055' : '#15302a26'; c.beginPath(); c.ellipse(0, 0.04, b.kind === 'quillet' ? 0.45 : 0.8, 0.16, 0, 0, TAU); c.fill();
  DRAW[b.kind](c, b, ph * TAU, P);
  c.restore();
}

/** A Still: a coat, a hat, a shadow. They do not sway, which is how you tell them. */
export function drawStill(c, s, pal, mine) {
  const col = mine ? pal.mag : pal.ink;
  c.save(); c.lineJoin = c.lineCap = 'round';
  c.fillStyle = pal.dark ? '#00000055' : '#15302a26'; c.beginPath(); c.ellipse(0, 0.04, 0.5, 0.13, 0, 0, TAU); c.fill();
  c.strokeStyle = pal.paper; c.lineWidth = 0.22; body(c); c.stroke();
  c.fillStyle = col; body(c); c.fill();
  c.fillStyle = pal.body; c.beginPath(); c.arc(0, -1.2, 0.19, 0, TAU); c.fill(); c.strokeStyle = col; c.lineWidth = 0.07; c.stroke();
  c.fillStyle = col; c.beginPath(); c.ellipse(0, -1.33, 0.36, 0.085, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-0.19, -1.33); c.quadraticCurveTo(-0.17, -1.62, 0, -1.6); c.quadraticCurveTo(0.17, -1.62, 0.19, -1.33); c.fill();
  c.restore();
}
function body(c) { c.beginPath(); c.moveTo(-0.17, -1.04); c.quadraticCurveTo(-0.32, -0.5, -0.38, -0.06); c.lineTo(-0.06, -0.06); c.lineTo(0, -0.2); c.lineTo(0.06, -0.06); c.lineTo(0.38, -0.06); c.quadraticCurveTo(0.32, -0.5, 0.17, -1.04); c.closePath(); }

const MARVEL = {
  lantern(c, P) { line(c, [[0, 0], [0, -1.5], [0.42, -1.72]]); line(c, [[0.42, -1.72], [0.42, -1.52]]); c.fillStyle = P.glow; c.beginPath(); c.ellipse(0.42, -1.28, 0.2, 0.26, 0, 0, TAU); c.fill(); c.stroke(); for (const d of [-0.2, 0, 0.2]) line(c, [[d, 0], [d * 0.2, -0.25]]); },
  pool(c, P, t) { c.fillStyle = P.water; c.beginPath(); c.ellipse(0, -0.12, 1.05, 0.42, 0, 0, TAU); c.fill(); c.stroke(); c.lineWidth = 0.045; for (let i = 0; i < 2; i++) { const f = (t * 0.25 + i / 2) % 1; c.save(); c.globalAlpha *= 1 - f; c.beginPath(); c.ellipse(0.1, -0.12, 0.8 * f, 0.3 * f, 0, 0, TAU); c.stroke(); c.restore(); } },
  bell(c, P, t) { line(c, [[-0.62, 0], [-0.5, -1.7], [0.5, -1.7], [0.62, 0]]); c.save(); c.translate(0, -1.66); c.rotate(Math.sin(t * TAU / 4) * 0.35); c.fillStyle = P.stone; c.beginPath(); c.moveTo(-0.13, 0.12); c.quadraticCurveTo(-0.16, 0.6, -0.36, 0.78); c.lineTo(0.36, 0.78); c.quadraticCurveTo(0.16, 0.6, 0.13, 0.12); c.closePath(); c.fill(); c.stroke(); c.fillStyle = P.ink; c.beginPath(); c.arc(0, 0.86, 0.075, 0, TAU); c.fill(); c.restore(); },
  well(c, P) { c.fillStyle = P.stone; c.beginPath(); c.ellipse(0, -0.42, 0.62, 0.2, 0, 0, TAU); c.moveTo(-0.62, -0.42); c.lineTo(-0.56, 0); c.quadraticCurveTo(0, 0.2, 0.56, 0); c.lineTo(0.62, -0.42); c.fill(); c.stroke(); c.fillStyle = P.water; c.beginPath(); c.ellipse(0, -0.42, 0.42, 0.12, 0, 0, TAU); c.fill(); c.stroke(); line(c, [[-0.5, -0.45], [-0.5, -1.4], [0, -1.75], [0.5, -1.4], [0.5, -0.45]]); },
  cairn(c, P) { let y = 0; for (const [w, h, x] of [[0.7, 0.36, 0], [0.52, 0.32, 0.06], [0.38, 0.3, -0.05], [0.24, 0.3, 0.02]]) { c.fillStyle = P.stone; c.beginPath(); c.ellipse(x, y - h / 2, w, h / 1.7, 0.04, 0, TAU); c.fill(); c.stroke(); y -= h * 0.92; } },
  gate(c, P, t) { c.fillStyle = P.stone; for (const d of [-1, 1]) { c.beginPath(); c.moveTo(d * 0.78, 0); c.lineTo(d * 0.42, 0); c.lineTo(d * 0.3, -1.62); c.lineTo(d * 0.62, -1.75); c.closePath(); c.fill(); c.stroke(); } c.save(); c.globalAlpha *= 0.55 + 0.25 * Math.sin(t); c.fillStyle = P.mag; c.beginPath(); c.moveTo(-0.36, 0); c.lineTo(-0.27, -1.5); c.lineTo(0.27, -1.5); c.lineTo(0.36, 0); c.closePath(); c.globalAlpha *= 0.35; c.fill(); c.restore(); },
};
const line = (c, p) => { c.beginPath(); p.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); c.stroke(); };
/** A marvel no one has witnessed is only half here: dashed, thin, coming and going. */
export function drawMarvel(c, m, t, pal) {
  c.save(); c.lineJoin = c.lineCap = 'round'; c.strokeStyle = pal.ink; c.lineWidth = 0.08;
  const sure = m.st === 'Asserted';
  if (!sure) { c.setLineDash([0.16, 0.14]); c.lineDashOffset = -t * 0.3; c.globalAlpha = 0.55 + 0.2 * Math.sin(t * 1.7); }
  MARVEL[m.k](c, { ...pal, stone: pal.dark ? '#4b6d63' : '#b9c7bd' }, sure ? t : t * 0.4);
  c.restore();
}
