import * as T from 'three';
import { NOISE, COMMON, LIT, OUT } from './glsl.js';
export { T };
export const VW = 1920, VH = 804;
export const q = new URLSearchParams(location.search), SC = +(q.get('s') || 1), RW = Math.round(VW * SC / 2) * 2, RH = Math.round(VH * SC / 2) * 2;
export const R = new T.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
R.setPixelRatio(1); R.setSize(RW, RH, false); R.autoClear = false; R.outputColorSpace = T.LinearSRGBColorSpace;
export const V2 = (x, y) => new T.Vector2(x, y), V3 = (x, y, z) => new T.Vector3(x, y, z), V4 = (x, y, z, w) => new T.Vector4(x, y, z, w);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); }, out3 = t => 1 - (1 - clamp(t)) ** 3, in3 = t => clamp(t) ** 3;
export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const wob = (t, k) => (Math.sin(t * 1.0 + k * 1.7) + Math.sin(t * 1.73 + k * 4.1) * .6 + Math.sin(t * 2.9 + k * 2.3) * .3) / 1.9;
export const hex = (h, g = 1) => { const c = new T.Color(h).convertSRGBToLinear(); return V3(c.r * g, c.g * g, c.b * g); };

export const land = await (await fetch('/film/land.json')).json();
export const cell = (cx, cy) => [(cx + .5 - 32) * 4, (cy + .5 - 20) * 4];

// ── uniforms everything shares ──
export const U = {
  uT: { value: 0 }, uPass: { value: 0 }, uFlip: { value: 0 }, uWL: { value: 1.2 }, uFogD: { value: .008 }, uGlow: { value: 1 }, uWind: { value: 1 }, uClip: { value: 0 },
  uEye0: { value: V3(0, 0, 0) }, uFwd: { value: V3(0, 0, -1) }, uMoonDir: { value: V3(.3, .3, -1).normalize() }, uMoonCol: { value: V3(1, 1, 1) }, uSkyTop: { value: V3(0, 0, 0) }, uSkyHor: { value: V3(0, 0, 0) }, uAmbS: { value: V3(0, 0, 0) }, uAmbG: { value: V3(0, 0, 0) }, uLineC: { value: hex('#6fc79f') },
  uH: { value: null }, uShadow: { value: null }, uShM: { value: new T.Matrix4() }, uShOn: { value: 0 },
  uLN: { value: 0 }, uL: { value: Array.from({ length: 8 }, () => V4(0, 0, 0, 1)) }, uLC: { value: Array.from({ length: 8 }, () => V3(0, 0, 0)) },
  uSurge: { value: null }, uSurgeT: { value: -99 }, uSurgeG: { value: 0 }, uSurgeW: { value: 6 }, uSurgeC: { value: hex('#8ff0c4') },
};
export const shader = (vs, fs, extra = {}, opt = {}) => new T.ShaderMaterial({ uniforms: { ...U, ...extra }, vertexShader: COMMON + NOISE + vs, fragmentShader: COMMON + NOISE + LIT + OUT + fs, side: T.DoubleSide, ...opt });

// ── full-screen passes ──
const fsCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new T.Scene(), fsMesh = new T.Mesh(new T.PlaneGeometry(2, 2)); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export const pass = (m, target) => { fsMesh.material = m; R.setRenderTarget(target); R.render(fsScene, fsCam); };
export const quad = (fs, uniforms, opt = {}) => new T.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'precision highp float;varying vec2 u;' + fs, depthTest: false, depthWrite: false, ...opt });
export const rt = (w, h, type = T.HalfFloatType, o = {}) => new T.WebGLRenderTarget(w, h, { type, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });

// ── the ground, baked once from Overfall's own land ──
const f32 = (a, w, h) => { const t = new T.DataTexture(Float32Array.from(a), w, h, T.RedFormat, T.FloatType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; };
const HS = 2048, blur = src => { let a = Float32Array.from(src), b = new Float32Array(a.length); for (let k = 0; k < 3; k++) { for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X > 63 || Y > 39) continue; const w = (dx ? 1 : 2) * (dy ? 1 : 2); s += a[Y * 64 + X] * w; n += w; } b[y * 64 + x] = s / n; } [a, b] = [b, a]; } return a; };
export const hRT = rt(HS, HS, T.FloatType);
pass(quad(NOISE + `uniform sampler2D a,b,c; float bs(sampler2D t,vec2 p){vec2 s=vec2(64.,40.);p=p*s-.5;vec2 i=floor(p),f=p-i;vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w2=(1.+3.*f+3.*f*f-3.*f*f*f)/6.,w3=f*f*f/6.;vec2 g0=w0+w1,g1=w2+w3;vec2 h0=(i-.5+w1/g0+0.)/s,h1=(i+1.5+w3/g1)/s;return g0.y*(g0.x*textureLod(t,vec2(h0.x,h0.y),0.).r+g1.x*textureLod(t,vec2(h1.x,h0.y),0.).r)+g1.y*(g0.x*textureLod(t,vec2(h0.x,h1.y),0.).r+g1.x*textureLod(t,vec2(h1.x,h1.y),0.).r);}
 void main(){vec2 p=(u-.5)*512.,l=vec2((p.x/4.+32.)/64.,(p.y/4.+20.)/40.);float h=bs(a,l),w=bs(b,l),c0=bs(c,l);
 vec2 o=max(vec2(0.),abs(p)-vec2(124.,76.));float dd=length(o),m=smoothstep(0.,60.,dd);
 float hin=pow(max(h,0.),1.25)*30.+(c0-1.6)*1.6;
 float hout=5.+fbm2(p*.018+3.)*34.*smoothstep(0.,130.,dd)+fbm2(p*.05)*8.+dd*.07;
 float s=mix(hin,hout,m); w*=1.-smoothstep(10.,60.,dd)*.0; w*=step(dd,30.)*(1.-smoothstep(10.,30.,dd));
 s=max(s,1.2+.45+.5*smoothstep(.2,.0,w)); s=mix(s,1.2-1.7,smoothstep(.2,.5,w));
 float dry=1.-smoothstep(.1,.3,w);
 float full=s+dry*((fbm2(p*.33)-.47)*1.5+(n2(p*1.3)-.5)*.22);
 gl_FragColor=vec4(full,s,w,mix(h,.4+.3*fbm2(p*.03),m));}`, { a: { value: f32(land.height, 64, 40) }, b: { value: f32(land.type.map(t => t === 4 ? 1 : t === 5 ? .5 : 0), 64, 40) }, c: { value: f32(blur(land.grain), 64, 40) } }), hRT);
export const HB = new Float32Array(HS * HS * 4); R.readRenderTargetPixels(hRT, 0, 0, HS, HS, HB); U.uH.value = hRT.texture;
export const ground = (x, z, ch = 0) => { const X = clamp((x / 512 + .5) * HS - .5, 0, HS - 1.01), Y = clamp((z / 512 + .5) * HS - .5, 0, HS - 1.01), i = X | 0, j = Y | 0, f = X - i, g = Y - j, k = (a, b) => HB[(b * HS + a) * 4 + ch]; return (k(i, j) * (1 - f) + k(i + 1, j) * f) * (1 - g) + (k(i, j + 1) * (1 - f) + k(i + 1, j + 1) * f) * g; };
// When each cell of ground went, in the engine's own waves. Cells that never went are far behind.
export const surgeTex = s => { const f = s.first.slice(), far = f.map(v => v < 0 ? 400 : v); for (let k = 0; k < 6; k++) for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) { const i = y * 64 + x; if (f[i] >= 0) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < 64 && Y < 40) far[i] = Math.min(far[i], far[Y * 64 + X] + 9); } } let a = Float32Array.from(far); for (let k = 0; k < 1; k++) { const b = a.slice(); for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) { let n = 0, t = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X > 63 || Y > 39) continue; const w = (dx ? 1 : 2) * (dy ? 1 : 2); n += w; t += a[Y * 64 + X] * w; } b[y * 64 + x] = t / n; } a = b; }
  const W = 256, H = 160, o = new Float32Array(W * H), c = (p0, p1, p2, p3, t) => p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))), g = (x, y) => a[clamp(y, 0, 39) * 64 + clamp(x, 0, 63)]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = (x + .5) / 4 - .5, Y = (y + .5) / 4 - .5, i = Math.floor(X), j = Math.floor(Y), r = [-1, 0, 1, 2].map(k => c(g(i - 1, j + k), g(i, j + k), g(i + 1, j + k), g(i + 2, j + k), X - i)); o[y * W + x] = c(...r, Y - j); } return f32(o, W, H); };
export const SURGE = surgeTex(land.surge), BREAK = surgeTex(land.unison); U.uSurge.value = SURGE;
