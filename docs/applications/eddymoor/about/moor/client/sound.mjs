// The rhythm of whoever is near, one soft note each time a being comes round. When they fall
// into step you hear it before you see it. Off until asked for.
const NOTE = { wickerwight: 392, lull: 587.3, thrumble: 98, quillet: 880, cairnback: 146.8, mirrel: 293.7 };
let ctx = null, out = null;
export const sound = {
  on: false,
  set(v) {
    this.on = v;
    if (v && !ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = 0.16; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; out.connect(lp).connect(ctx.destination); }
    if (ctx) ctx[v ? 'resume' : 'suspend']();
  },
  note(hz, vol, when = 0, len = 0.5, type = 'triangle') {
    if (!this.on || !ctx) return;
    const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  },
  /** Called each breath: whoever wraps past the top of their circle in the coming second sounds. */
  breath(S, you, gapOf) {
    if (!this.on || !you?.here) return;
    for (const b of S.beings) { const d = gapOf(b, you); if (d > 7) continue; const left = (1 - b.ph) / b.om; if (left <= 1) this.note(NOTE[b.kind] * (1 + ((parseInt(b.id.slice(1), 10) % 5) - 2) * 0.004), 0.5 / (1 + d * 0.35), left); }
  },
  tap() { this.note(196, 0.6, 0, 0.12, 'sine'); },
  surge(area) { this.note(48, Math.min(0.9, area / 1400), 0, 1.6, 'sine'); },
  cast(power) { this.note(523 + power * 40, 0.18, 0, 0.35, 'sine'); },
};
