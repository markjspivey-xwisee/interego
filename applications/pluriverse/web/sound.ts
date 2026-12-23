/** Wind, water, footsteps and bells, made from noise and a few oscillators. Silent until somebody asks for it. */
export type SoundName = 'step' | 'deed' | 'bell' | 'vouch' | 'cross' | 'settle' | 'refuse' | 'fire' | 'write' | 'end';
export interface Sound {
  /** Call it from a touch or a key: no browser lets a page be heard before one. */
  wake(): void;
  /** wind in thousandths, as a place's dials have it. Moves there over a few seconds. */
  place(o: { readonly wind: number; readonly sea: boolean; readonly weather: string }): void;
  /** `how` for a vouch: how many voices now stand behind the thing, one note each. For a step: the word for the ground. For what is written: how many seconds it takes. */
  play(what: SoundName, how?: number | string): void;
  mute(on: boolean): void;
  readonly muted: boolean;
}

const REMEMBER = 'plv.quiet';
const recall = (): boolean => { try { return localStorage.getItem(REMEMBER) !== '0'; } catch { return true; } };
const remember = (on: boolean): void => { try { localStorage.setItem(REMEMBER, on ? '1' : '0'); } catch { /* A page that may keep nothing starts silent each time. */ } };

/** Ground words to [pitch of the thud, how much thud, pitch of the scuff, how much scuff, seconds]. */
const TREAD: Readonly<Record<string, readonly [number, number, number, number, number]>> = {
  grass: [95, 0.35, 1500, 0.32, 0.13], sand: [80, 0.25, 900, 0.5, 0.17], snow: [120, 0.12, 2600, 0.5, 0.2], peat: [70, 0.55, 500, 0.3, 0.17],
  stone: [170, 0.6, 3400, 0.22, 0.06], salt: [150, 0.3, 4200, 0.5, 0.1], wood: [135, 0.95, 1100, 0.14, 0.11], tile: [210, 0.5, 3900, 0.2, 0.05], water: [90, 0.2, 700, 0.8, 0.26], ash: [80, 0.25, 1200, 0.4, 0.16],
};
/** An open chord with nothing in it that quarrels: each voice adds the next of these over one low note. */
const CHORD = [1, 3 / 2, 2, 5 / 2, 3, 15 / 4, 9 / 2, 5, 6] as const;

export function makeSound(): Sound {
  let ctx: AudioContext | null = null, out: GainNode, room: GainNode, grain: AudioBuffer;
  let muted = recall(), here = { wind: 250, sea: false, weather: 'clear' };
  let air: { wind: GainNode; tone: BiquadFilterNode; whistle: GainNode; sea: GainNode; rain: GainNode } | null = null;

  const noise = (c: BaseAudioContext, seconds: number, dark: number): AudioBuffer => {
    const n = Math.floor(c.sampleRate * seconds), tail = Math.floor(n * 0.2), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0), raw = new Float32Array(n + tail);
    let last = 0, top = 0;
    for (let i = 0; i < raw.length; i++) { last += (Math.random() * 2 - 1 - last) * dark; raw[i] = last; }
    // The end runs into the beginning, so that a loop has no seam.
    for (let i = 0; i < n; i++) { const k = i < tail ? i / tail : 1; d[i] = raw[i]! * Math.sqrt(k) + (i < tail ? raw[n + i]! * Math.sqrt(1 - k) : 0); top = Math.max(top, Math.abs(d[i]!)); }
    for (let i = 0; i < n; i++) d[i] = d[i]! / (top || 1);
    return b;
  };
  const gain = (c: BaseAudioContext, v: number, to: AudioNode): GainNode => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (c: BaseAudioContext, type: BiquadFilterType, f: number, q: number, to: AudioNode): BiquadFilterNode => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  /** Something that never ends, breathing slowly round its level. Waves whose periods do not divide each other never settle into a beat. */
  const breathe = (c: BaseAudioContext, p: AudioParam, sizes: readonly (readonly [hz: number, by: number])[]): void => { for (const [hz, by] of sizes) { const o = c.createOscillator(); o.frequency.value = hz; const g = c.createGain(); g.gain.value = by; o.connect(g); g.connect(p); o.start(); } };
  const loop = (c: BaseAudioContext, b: AudioBuffer, to: AudioNode): void => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(to); s.start(); };

  const settle = (fast = false): void => {
    if (!ctx || !air) return;
    const t = ctx.currentTime, slow = fast ? 0.4 : 1.8, w = Math.max(0, Math.min(1.2, here.wind / 1000));
    const hush = here.weather === 'snow' || here.weather === 'mist' || here.weather === 'ash' ? 0.55 : 1;
    const to = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, t, slow); };
    to(air.wind.gain, (0.05 + 0.3 * w) * hush); to(air.tone.frequency, 240 + 520 * w); to(air.whistle.gain, Math.max(0, w - 0.35) * 0.05 * hush);
    to(air.sea.gain, here.sea ? (0.2 + 0.16 * w) * hush : 0); to(air.rain.gain, here.weather === 'rain' ? 0.11 : 0);
  };
  const start = (): void => {
    const Make = globalThis.AudioContext as typeof AudioContext | undefined; if (!Make) return;
    const c = ctx = new Make();
    const press = c.createDynamicsCompressor(); press.threshold.value = -16; press.ratio.value = 5; press.connect(c.destination);
    out = gain(c, 0, press); out.gain.value = muted ? 0 : 0.8;
    // A little of everything comes back late and dull: a room with no walls.
    room = c.createGain(); const late = c.createDelay(1), again = gain(c, 0.32, late); late.delayTime.value = 0.19; room.connect(late); const dull = filter(c, 'lowpass', 1700, 0.5, gain(c, 0.4, out)); late.connect(dull); dull.connect(again);
    grain = noise(c, 1.5, 1);
    const dark = noise(c, 7, 0.06), mid = noise(c, 5, 0.35);
    const wind = gain(c, 0, out), tone = filter(c, 'lowpass', 400, 0.6, wind), gust = gain(c, 0.7, tone); loop(c, mid, gust); breathe(c, gust.gain, [[0.071, 0.24], [0.113, 0.16], [0.31, 0.07]]);
    const whistle = gain(c, 0, out), reed = filter(c, 'bandpass', 720, 14, whistle); loop(c, mid, reed); breathe(c, reed.frequency, [[0.053, 130], [0.17, 60]]);
    const sea = gain(c, 0, out), swell = gain(c, 0.55, sea), deep = filter(c, 'lowpass', 420, 0.4, swell); loop(c, dark, deep); breathe(c, swell.gain, [[0.083, 0.3], [0.127, 0.17]]);
    const foam = gain(c, 0.06, sea), hiss = filter(c, 'highpass', 2200, 0.3, foam); loop(c, grain, hiss); breathe(c, foam.gain, [[0.083, 0.045], [0.127, 0.02]]);
    const rain = gain(c, 0, out); loop(c, grain, filter(c, 'bandpass', 3800, 0.4, rain));
    air = { wind, tone, whistle, sea, rain }; settle(true);
  };

  /** One note that comes and goes. */
  const note = (c: BaseAudioContext, hz: number, at: number, o: { type?: OscillatorType; loud: number; rise: number; fall: number; to?: number; bright?: number }): OscillatorNode => {
    const g = c.createGain(), osc = c.createOscillator(), end = at + o.rise + o.fall; g.connect(out); g.connect(room);
    osc.type = o.type ?? 'sine'; osc.frequency.setValueAtTime(hz, at); if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, end);
    if (o.bright) osc.connect(filter(c, 'lowpass', o.bright, 0.4, g)); else osc.connect(g);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(o.loud, at + o.rise); g.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.start(at); osc.stop(end + 0.02); return osc;
  };
  /** One breath of noise. */
  const puff = (c: BaseAudioContext, at: number, o: { type?: BiquadFilterType; hz: number; to?: number; q?: number; loud: number; rise?: number; fall: number }): void => {
    const g = c.createGain(), s = c.createBufferSource(), f = filter(c, o.type ?? 'bandpass', o.hz, o.q ?? 0.8, g), rise = o.rise ?? 0.004, end = at + rise + o.fall; g.connect(out); g.connect(room);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, end);
    s.buffer = grain; s.connect(f); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(o.loud, at + rise); g.gain.exponentialRampToValueAtTime(0.0001, end);
    s.start(at, Math.random()); s.stop(end + 0.02);
  };
  let foot = 0;
  const say: Readonly<Record<SoundName, (c: BaseAudioContext, t: number, how?: number | string) => void>> = {
    step(c, t, how) {
      const [thud, much, scuff, dust, long] = TREAD[String(how ?? 'grass')] ?? TREAD['grass']!, wob = 0.92 + Math.random() * 0.16, side = foot === 0 ? 1 : 0.93; foot = 1 - foot;
      note(c, thud * wob * side, t, { loud: 0.8 * much, rise: 0.004, fall: 0.07, to: thud * 0.6 }); puff(c, t + 0.008, { hz: scuff * wob, q: 0.7, loud: 0.75 * dust * (0.8 + Math.random() * 0.4), rise: 0.012, fall: long });
    },
    deed(c, t) { note(c, 196, t, { type: 'triangle', loud: 0.16, rise: 0.005, fall: 0.22, bright: 1400 }); note(c, 294, t + 0.085, { type: 'triangle', loud: 0.15, rise: 0.005, fall: 0.42, bright: 1600 }); puff(c, t, { hz: 1800, loud: 0.05, fall: 0.05 }); },
    /** A cast bell: partials that are not multiples of one another, the high ones gone first. */
    bell(c, t) { for (const [k, loud, fall] of [[0.5, 0.1, 6], [1, 0.14, 4.6], [1.19, 0.08, 3.4], [1.5, 0.05, 2.6], [2, 0.09, 2.1], [2.51, 0.035, 1.2], [2.66, 0.03, 1], [4.1, 0.02, 0.5]] as const) note(c, 311 * k, t, { loud, rise: 0.004, fall }); puff(c, t, { hz: 2400, loud: 0.06, fall: 0.03 }); },
    /** One note a voice: the ones already there first and quietly, the new one last. */
    vouch(c, t, how) {
      const n = Math.max(1, Math.min(CHORD.length, Math.round(Number(how ?? 1)) || 1)), base = 146.83, long = 3.6 + n * 0.25;
      for (let i = 0; i < n; i++) {
        const hz = base * CHORD[i]!, at = t + i * 0.13, loud = (i === n - 1 ? 0.13 : 0.075) / Math.sqrt(1 + i * 0.22);
        for (const cents of [-5, 4]) note(c, hz * 2 ** (cents / 1200), at, { type: 'triangle', loud, rise: 0.12, fall: long - i * 0.13, bright: 500 + hz * 1.8 });
        note(c, hz, at, { loud: loud * 0.7, rise: 0.05, fall: long });
      }
    },
    /** Going through: the air is drawn out of one place and let into another. */
    cross(c, t) { puff(c, t, { hz: 260, to: 3200, q: 2.2, loud: 0.2, rise: 0.75, fall: 0.35 }); puff(c, t + 0.95, { type: 'lowpass', hz: 2600, to: 180, q: 0.5, loud: 0.26, rise: 0.05, fall: 1.5 }); note(c, 110, t, { loud: 0.14, rise: 0.8, fall: 1.3, to: 164.8 }); note(c, 329.6, t + 0.95, { loud: 0.06, rise: 0.2, fall: 2 }); },
    /** Two notes beating against each other until they are one. */
    settle(c, t) { note(c, 220, t, { type: 'triangle', loud: 0.13, rise: 0.08, fall: 2.9, bright: 900 }); const o = note(c, 233, t, { type: 'triangle', loud: 0.13, rise: 0.08, fall: 2.9, bright: 900 }); o.frequency.exponentialRampToValueAtTime(220, t + 1.6); note(c, 330, t + 1.5, { loud: 0.07, rise: 0.25, fall: 1.9 }); },
    /** A knock on something shut. */
    refuse(c, t) { for (const d of [0, 0.13]) { note(c, 132, t + d, { type: 'triangle', loud: 0.22, rise: 0.003, fall: 0.11, to: 84, bright: 600 }); puff(c, t + d, { hz: 520, q: 1.4, loud: 0.12, fall: 0.035 }); } },
    /** Words burnt into something, a stroke at a time, over a low hiss. */
    write(c, t, how) {
      const long = Math.max(0.6, Math.min(4, Number(how ?? 1.5) || 1.5)); puff(c, t, { type: 'highpass', hz: 3000, q: 0.3, loud: 0.035, rise: 0.2, fall: long });
      for (let at = 0.05; at < long; at += 0.09 + Math.random() * 0.15) { const hz = 1500 + Math.random() * 1500; puff(c, t + at, { hz, to: hz * (0.6 + Math.random() * 0.9), q: 2.4, loud: 0.09 + Math.random() * 0.09, rise: 0.02, fall: 0.06 + Math.random() * 0.1 }); }
    },
    /** Three notes that come to rest. */
    end(c, t) { for (const [hz, at, fall] of [[293.66, 0, 2.6], [220, 0.55, 3.2], [146.83, 1.2, 5]] as const) { note(c, hz, t + at, { type: 'triangle', loud: 0.11, rise: 0.06, fall, bright: 1100 }); note(c, hz * 1.5, t + at + 0.03, { loud: 0.035, rise: 0.2, fall }); } },
    fire(c, t) { puff(c, t, { type: 'lowpass', hz: 500, loud: 0.3, rise: 0.15, fall: 0.9 }); for (let i = 0; i < 9; i++) puff(c, t + Math.random() * 0.95, { hz: 1400 + Math.random() * 3600, q: 3, loud: 0.12 + Math.random() * 0.3, rise: 0.001, fall: 0.012 + Math.random() * 0.03 }); },
  };

  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) void ctx.suspend(); else if (!muted) void ctx.resume(); });
  return {
    wake() { if (muted) return; if (!ctx) start(); if (ctx?.state === 'suspended') void ctx.resume(); },
    place(o) { here = { ...o }; settle(); },
    play(what, how) { if (ctx && !muted && !document.hidden) say[what](ctx, ctx.currentTime + 0.01, how); },
    mute(on) {
      muted = on; remember(on);
      if (!on) { this.wake(); if (ctx) out.gain.setTargetAtTime(0.8, ctx.currentTime, 0.2); } else if (ctx) { const c = ctx; out.gain.setTargetAtTime(0, c.currentTime, 0.08); setTimeout(() => { if (muted) void c.suspend(); }, 500); }
    },
    get muted() { return muted; },
  };
}
