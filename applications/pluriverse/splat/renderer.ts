/**
 * A splat renderer in WebGL2 with no dependencies. All splats are in one sorted order and go out in one instanced draw, or in a few where a thing drawn by itself stands
 * among them.
 *
 * Every splat is 32 bytes in a texture. The order they are drawn in is the only thing sent again when the eye moves, and it is worked
 * out in a worker. What belongs to one object (where it is, how settled it is, how much of it is here) sits in a second texture, so
 * moving a person or letting a tower come into focus touches a few numbers and no splats.
 */
import { LN_MAX, LN_MIN, TEXELS, WORDS, cross, dot, makeSorter, mix3, pack, unit } from './cloud.js';
import type { Cloud, SortInput, Sorter, Vec3 } from './cloud.js';
import { Refusal } from '../src/multiverse.js';

/** A field left out keeps what it had. A new object is where it was painted, whole, crisp and unlit. */
export interface ObjectState {
  /** Row-major 3x4 affine, metres. */
  readonly m?: readonly number[];
  /** 0 here, 1 gone. Splats leave one by one, so two bodies in one place at .5 each interleave. */
  readonly dissolve?: number;
  readonly alpha?: number;
  readonly glow?: number;
  readonly highlight?: number;
  /** 1 crisp, 0 lost: spreads, softens and scatters the splats of an object. This is how doubt looks. */
  readonly focus?: number;
  /**
   * 0 solid, 1 a drawing with hardly a wash in it: most of the narrow marks stay, which are its edges and timbers, and most of the broad ones between them are not there,
   * so that one sees through from as far off as one sees it at all. This is how a thing looks that is clear enough but not yet firm. As it firms its strokes come one by one.
   */
  readonly thin?: number;
  /**
   * It belongs to a doorway: whatever of it is within this many metres of the middle of a window is not cut by that window, and near it takes the light of both
   * sides. For the stones of a rift, whose size will do, and for whoever is walking through one, while they do. 0, as at first: windows cut it like anything else.
   */
  readonly door?: number;
  /**
   * It is put in order as if it stood this many metres nearer the eye. Ground is painted in strokes metres long, and one that lies a step in front of somebody would
   * otherwise be laid over their feet, or over the boards of a bridge. For whoever is walked, about one; for others less, or they would show through what they stand behind.
   */
  readonly fore?: number;
}
/** With `obj`, `at` is in that object's own frame: the lamp goes where the object goes, and dims as it dissolves. */
export interface Lamp { readonly at: Vec3; readonly radius: number; readonly colour: Vec3; readonly obj?: number }
/** Colours are 0..1 and may go above it. wind: 0 still, 1 a gale. fogK: share of light lost per metre. */
export interface Light { readonly sun: Vec3; readonly sunColour: Vec3; readonly sky: Vec3; readonly ground: Vec3; readonly fog: Vec3; readonly fogK: number; readonly skyHigh: Vec3; readonly skyLow: Vec3; readonly wind: number; readonly lamps: readonly Lamp[]; /** How bright whatever shines of itself is: a flame, a window with somebody behind it. Absent: 1. */ readonly own?: number; /** In a place between two worlds: the light of its east side, where x is above 0. Its sun stands where the other does. */ readonly beyond?: Light }
/** An upright opening that one universe is seen through from another. It works from both faces. */
export interface Through {
  /** Its middle, metres. */
  readonly at: Vec3;
  /** Radians, as in a Pose: 0 faces north. A Site's turn is in 1024ths of a circle. */
  readonly turn: number;
  /** Half its width and half its height, metres. */
  readonly half: readonly [number, number];
  /** As mouthOf gives it. Absent: square. */
  readonly shape?: 'lens' | 'arch';
  /** The light over there, its sky, its air and its lamps. Absent: the same as here. */
  readonly light?: Light;
}
/** What the air is full of. `kind` is a place's own word for its weather; clear, or a word not known here, is nothing. */
export interface Weather {
  readonly kind: string;
  /** 1 is ordinary. Less is also cheaper. */
  readonly amount?: number;
  /** Height of the ground under the eye: nothing falls below it. */
  readonly floor?: number;
  /** What keeps it off: the middle of each roof at its eaves, which way it faces, half its width and half its depth. The nearest eight count. */
  readonly roofs?: readonly { readonly at: Vec3; readonly turn: number; readonly half: readonly [number, number] }[];
}
export interface Camera { readonly eye: Vec3; readonly at: Vec3; /** Radians, vertical. */ readonly fov: number }
/** ms: time from the last frame to this one, smoothed; 0 after a pause. scale: drawn pixels to a CSS pixel. */
export interface Stats { readonly splats: number; readonly drawn: number; readonly ms: number; readonly sortMs: number; readonly scale: number }

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const bright = (c: Vec3): number => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
/**
 * A body coming out of mist, k from 0 (nothing) to 1 (there, as settled as `focus`): first a few loose marks in the air, then more of them, drawing
 * together. Give it to setObject each frame for a second or two. Backwards, it goes the same way.
 */
export function condense(k: number, focus = 1): ObjectState { return { dissolve: 1 - smooth(0, 0.7, k), focus: focus * smooth(0.12, 1, k), glow: 0.25 * smooth(0, 0.3, k) * (1 - smooth(0.4, 1, k)) }; }
/** The light with this many metres of water over the eye. At 0 or less it is the light as it was, and it turns within a hand's breadth, so a wave over the eye does not flash. */
export function underwater(l: Light, deep: number, water: Vec3): Light {
  if (deep <= 0) return l;
  if (l.beyond) { const { beyond, ...west } = l; return { ...underwater(west, deep, water), beyond: underwater(beyond, deep, water) }; }
  const k = smooth(0, 0.3, deep), lit = (0.55 * bright(l.sky) + 0.5 * bright(l.sunColour)) * Math.exp(-0.1 * deep), body: Vec3 = [water[0] * 1.5 * lit, water[1] * 1.7 * lit, water[2] * 1.7 * lit], tinged = (c: Vec3): Vec3 => mix3(c, [c[0] * 0.35, c[1] * 0.85, c[2] * 0.95], k);
  return { ...l, sunColour: tinged(l.sunColour), sky: tinged(l.sky), ground: tinged(l.ground), fog: mix3(l.fog, body, k), fogK: l.fogK + (0.13 - l.fogK) * k, skyLow: mix3(l.skyLow, body, k), skyHigh: mix3(l.skyHigh, mix3(body, [lit, lit, lit], 0.3), k) };
}
/**
 * The light as it is to eyes that have grown used to the dark. By day it is the light as it was. As the light goes, what is left of it counts for more, so that a
 * phone held in the sun still shows the shape of the land; the air pales behind what stands in it; and lamps reach farther and lit windows burn, as they do by night.
 */
export function nightEyes(l: Light): Light {
  // Each half of a place between two worlds is seen by the light it has.
  if (l.beyond) { const { beyond, ...west } = l; return { ...nightEyes(west), beyond: nightEyes(beyond) }; }
  const k = 1 - smooth(0.38, 0.72, bright(l.sky) + 0.45 * bright(l.sunColour)), air = 1 - smooth(0.13, 0.5, bright(l.skyLow)); if (k <= 0 && air <= 0) return l;
  const up = (c: Vec3, n: number): Vec3 => [c[0] * n, c[1] * n, c[2] * n], plain = (c: Vec3): Vec3 => { const g = bright(c); return mix3(c, [g, g, g], 0.3 * k); };
  return {
    ...l, sunColour: up(plain(l.sunColour), 1 + k), sky: up(plain(l.sky), 1 + 0.65 * k), ground: up(l.ground, 1 + 0.5 * k), fog: up(l.fog, 1 + 1.1 * air), skyLow: up(l.skyLow, 1 + air), skyHigh: up(l.skyHigh, 1 + 0.55 * air), own: 1 + 0.7 * k,
    lamps: l.lamps.map((o) => ({ ...o, radius: o.radius * (1 + 0.45 * k), colour: up(o.colour, 1 + 0.5 * k) })),
  };
}

// ── shaders ─────────────────────────────────────────────────────────────────────────────

const LAMPS = 6, DOORS = 4, ROOFS = 8, OBJECTS_WIDE = 128, OBJECT_FLOATS = 32;
const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;\n';
/**
 * Windows. uDoor takes a way of looking, from the eye, to where it meets the plane of the window: (across, up) / z, with 1 at its edge, and z the distance beyond
 * the eye along its normal. It is linear, so it can be worked out at the corners of a splat and be exact in every pixel of it.
 * mouth: how far out that is, 1 at the rim. shape: 1 a lens, 2 to 4 an arch that springs from shape-3, 5 square.
 */
const MOUTH = `
float mouth(vec2 q,float shape){ if(shape<1.5) return abs(q.x)+q.y*q.y; if(shape>4.5) return max(abs(q.x),abs(q.y));
  float y=shape-3.; return q.y>y?length(vec2(q.x,(q.y-y)/(1.-y))):max(abs(q.x),-q.y); }
`;
const RIM = 0.94;
const WINDOWS = MOUTH + `uniform mat3 uDoor[${DOORS}]; uniform vec4 uDoorIs[${DOORS}];   // its light, how far off its plane is, its shape (0: no window), 1/its smaller half
`;
/** Strong light rolls off instead of clipping, and slowly, so that two strokes that both lie in the sun can still be told apart. */
const ROLL = 'float roll(vec3 c){ float m=max(c.r,max(c.g,c.b)); return m<.8?1.:(1.-.2*exp(-2.6*(m-.8)))/m; }\n';
const VERTEX = ROLL + `
#ifdef DOORS
${WINDOWS}
#ifdef HALVES
#define LIGHTS ${DOORS + 2}
#else
#define LIGHTS ${DOORS + 1}
#endif
uniform vec3 uDoorAt[${DOORS}];                 // its middle, from the eye
uniform ivec2 uWay[16];                      // for each universe: 1 + the window it is seen through, 0 here, -1 out of sight; and whose light it has
out vec4 vDoor;                              // as uDoor gives it, but 1 is the plane; its shape, less than 0 for what is hidden inside it, 0 for what no window cuts
#else
#define LIGHTS 1
#endif
layout(location=0) in vec2 aCorner;
layout(location=1) in uint aIndex;           // farthest first
uniform usampler2D uSplat;                   // two texels a splat, see pack()
uniform sampler2D uObject;                   // eight texels an object: three rows of a 3x4, (dissolve, alpha, glow, highlight), (focus, door)
uniform mat4 uView, uProj;
uniform vec2 uSize;                          // drawn pixels
uniform vec3 uSun[LIGHTS], uSunColour[LIGHTS], uSky[LIGHTS], uGround[LIGHTS], uFog[LIGHTS], uSkyHigh[LIGHTS], uSkyLow[LIGHTS];
uniform float uFogK[LIGHTS], uWind[LIGHTS], uOwn[LIGHTS], uTime, uClip;
uniform vec4 uUniverse[16];                  // tint, and how much of it there is
uniform vec4 uLamp[${LAMPS}], uLampColour[${LAMPS}]; // place and reach; colour, and whose light it is part of
out vec4 vColour;
out vec4 vUv;                                // place in the splat, place in the noise
out vec4 vShape;                             // (opaque core, bristle, looseness, how much it hides). Not flat: that is slow on older phones
#ifdef PICK
flat out uvec2 vId; out float vDeep;
#endif
const float CUT = 2.8284271;                 // sigmas from the middle to the edge of a quad
vec4 bytes(uint v){ return vec4(uvec4(v,v>>8,v>>16,v>>24)&255u)/255.; }
vec4 turn(uint v){ vec3 c=(vec3(uvec3(v>>20,v>>10,v)&1023u)/1023.-.5)*1.41421356; float m=sqrt(max(0.,1.-dot(c,c))); uint k=v>>30;
  return k==0u?vec4(m,c):k==1u?vec4(c.x,m,c.yz):k==2u?vec4(c.xy,m,c.z):vec4(c,m); }
mat3 matrix(vec4 q){ vec3 a=q.xyz+q.xyz, b=q.xyz*a, w=q.w*a; float xy=q.x*a.y, xz=q.x*a.z, yz=q.y*a.z;
  return mat3(1.-b.y-b.z,xy+w.z,xz-w.y, xy-w.z,1.-b.x-b.z,yz+w.x, xz+w.y,yz-w.x,1.-b.x-b.y); }
void main(){
  gl_Position=vec4(0.,0.,2.,1.);             // off the screen unless we get to the end
  int i=int(aIndex); ivec2 at=ivec2((i&${TEXELS / 2 - 1})<<1,i>>${Math.log2(TEXELS / 2)});
  uvec4 a=texelFetch(uSplat,at,0), b=texelFetch(uSplat,at+ivec2(1,0),0);
  int obj=int(a.w&0xffffu); ivec2 row=ivec2((obj%${OBJECTS_WIDE})<<3,obj/${OBJECTS_WIDE});
  vec4 r0=texelFetch(uObject,row,0), r1=texelFetch(uObject,row+ivec2(1,0),0), r2=texelFetch(uObject,row+ivec2(2,0),0), fx=texelFetch(uObject,row+ivec2(3,0),0);
  vec3 more=texelFetch(uObject,row+ivec2(4,0),0).xyz; float focus=more.x; int uni=int((a.w>>24)&15u);
#ifdef DOORS
  int gate=uWay[uni].x, l=uWay[uni].y; if(gate<0) return;
#else
  const int l=0;
#endif
  float rnd=(float((a.w>>16)&255u)+.5)/256.; vec4 U=uUniverse[uni];
  // Being here is a matter of number: a splat is present while its own dice are under the weight. What is left spreads a little and thins, so two bodies in one place show through each other.
  float here=U.a*(1.-fx.x), life=clamp((here*1.085-rnd)*12.,0.,1.);
  vec4 rgba=bytes(b.x); float body=rgba.a; rgba.a*=fx.y;
  if(life<=0.||rgba.a<.004) return;
  uint kind=b.z>>30; vec4 ex=bytes(b.w); uint edge=(b.w>>24)&15u; float hard=float(edge)/15., sunlit=float(b.w>>28)/15.;
  bool stroke=kind==2u, wet=stroke&&edge==0u, haze=kind==0u, light=kind==3u;
#ifdef PICK
  if(haze||(light&&ex.y>0.)) return;         // a finger goes through haze and drifting sparks
#endif
  vec3 s=exp(vec3(uvec3(b.z,b.z>>10,b.z>>20)&1023u)*(${(LN_MAX - LN_MIN).toFixed(1)}/1023.)+${LN_MIN.toFixed(1)})*life*(1.+.6*here*(1.-here));
  float big=max(s.x,s.y);
  uint h=a.x*0x8da6b343u^a.y*0xd8163841u^a.z*0xcb1ab31fu; h=(h^(h>>13))*0x5bd1e995u; h^=h>>15; vec4 die=bytes(h), arc=die*6.2831853;

  // Focus. Each stroke settles in its own time, so a thing half agreed on is a wash with a few sure marks already in it.
  float sure=clamp(focus*2.2-1.2*die.x,0.,1.), loose=1.-sure, lost=1.-smoothstep(.03,.27,focus);
  if(die.w<loose*.2) return;
  float bare=min(more.z*2.2,1.3);            // Thin: of the broad strokes most are not there at all and the rest are a wash, and of the narrow ones few are missing. They come one after another as it firms.
  if(bare>0.){ if(light||haze) rgba.a*=1.-more.z*(light?.4:.8); else { float broad=smoothstep(.03,.12,min(s.x,s.y)); rgba.a*=smoothstep(-.14,0.,die.w-bare*mix(.2,.72,broad))*(1.-min(bare,1.)*mix(.1,.45,broad)); if(rgba.a<.004) return; } }
  s*=vec3(1.+.15*loose,1.+.7*loose,1.+.4*loose)*(1.+.8*lost);

  vec3 p=uintBitsToFloat(a.xyz), sun=uSun[l], sunColour=uSunColour[l], sky=uSky[l], ground=uGround[l], fog=uFog[l]; float blow=uWind[l], fogK=uFogK[l], both=0.; int l2=l;
  mat3 M=transpose(mat3(r0.xyz,r1.xyz,r2.xyz)); p=M*p+vec3(r0.w,r1.w,r2.w);
  mat3 R=M*matrix(turn(b.y)); vec3 N=normalize(R[2]);
  float gust=.55+.45*sin(uTime*.6-p.x*.09-p.z*.06);
  if(haze) p+=ex.y*big*(.5+blow)*vec3(sin(uTime*.07+arc.x),.18*sin(uTime*.09+arc.y),cos(uTime*.05+arc.z));
  else if(light) p+=ex.y*ex.y*vec3(sin(uTime*.7+arc.x)+.4*sin(uTime*1.9+arc.y),.8*sin(uTime*.5+arc.z),cos(uTime*.6+arc.y))*.6;
  else if(!wet) p+=ex.y*((.02+.42*blow)*gust*vec3(.8,-.12,.5)+(.03+.16*blow)*vec3(sin(uTime*2.1+p.x*.7+p.z*.4+rnd*2.),.4*sin(uTime*2.7+arc.y),cos(uTime*1.7+p.z*.8+rnd*2.)));
  else {                                     // water: two swells and a chop
    float x=p.x*.5+uTime*.9, z=p.z*.62-uTime*.7+p.x*.2, rise=.03+.07*blow;
    p.y+=rise*(sin(x)+sin(z)); N=normalize(vec3(-rise*(.5*cos(x)+.2*cos(z))-(die.y-.5)*.13*sin(uTime*1.6+arc.x),1.,-rise*.62*cos(z)-(die.z-.5)*.13*cos(uTime*1.3+arc.y)));
  }
  vec3 way=normalize(die.yzw-.498);
  p+=big*loose*(.42*way+.24*vec3(sin(uTime*.31+arc.x),.7*sin(uTime*.23+arc.y),cos(uTime*.27+arc.z)));
  p+=big*lost*(1.1*way+vec3(0.,.8+.8*sin(uTime*.19+arc.x),0.));
  p.y+=(1.-life)*(1.-life)*rnd*(.25+4.*big); // what is leaving lifts off
  vec3 skyHigh=uSkyHigh[l], skyLow=uSkyLow[l];
#ifdef HALVES
  const int E=${DOORS + 1};                    // the light of the east side, which this passes into over a few steps
  if(l==0){ float e=smoothstep(-2.5,2.5,p.x); sunColour=mix(sunColour,uSunColour[E],e); sky=mix(sky,uSky[E],e); ground=mix(ground,uGround[E],e); fog=mix(fog,uFog[E],e); fogK=mix(fogK,uFogK[E],e); skyHigh=mix(skyHigh,uSkyHigh[E],e); skyLow=mix(skyLow,uSkyLow[E],e); }
#endif

  vec3 v=(uView*vec4(p,1.)).xyz; float far=length(v); if(v.z>-.05) return;
  vec4 clip=uProj*vec4(v,1.); if(any(greaterThan(abs(clip.xy),vec2(1.3*clip.w)+3.*big))) return;
  float edgeOn=0.;
  if(stroke&&!wet){ edgeOn=dot(mat3(uView)*N,v)/far; if(edgeOn>.1) return; s.x*=.5+.5*smoothstep(-.02,.25,-edgeOn); }  // strokes are seen from the front, and drawn in where they turn away, or outlines grow dark spikes

  vec3 eye=v*mat3(uView);                    // from the eye to here, in the world
#ifdef DOORS
  // What is seen through a window lies beyond it and inside it; what is here is hidden where it lies beyond and inside. Most splats are wholly one or the other. Only those
  // that cross a rim or the plane itself are cut by the pixel, and at the plane both sides are cut alike: that is why stepping through shows nothing.
  mat3 door=mat3(1.); int held=-1; float cut=0., first=2., G=1., size=CUT*max(s.x,s.y), wide=1.4*size*far;
  if(more.y>0.) for(int k=0;k!=${DOORS};k++) if(uDoorIs[k].z>0.&&distance(eye,uDoorAt[k])<more.y){ held=k; if(gate==k+1) gate=0; }
  if(held>=0){ l2=int(uDoorIs[held].x); if(l==l2) l2=0;                        // halfway between the two at the plane, from either side
#ifdef HALVES
    if(l2==0&&p.x-eye.x+uDoorAt[held].x>0.) l2=E;
#endif
    both=.5-.5*smoothstep(0.,2.5,uDoorIs[held].y); sun=normalize(mix(sun,uSun[l2],both)); sunColour=mix(sunColour,uSunColour[l2],both); sky=mix(sky,uSky[l2],both); ground=mix(ground,uGround[l2],both); fog=mix(fog,uFog[l2],both); fogK=mix(fogK,uFogK[l2],both); }
  if(gate>0){ vec4 is=uDoorIs[gate-1]; vec3 h=uDoor[gate-1]*eye; if(h.z+size*(1.-smoothstep(.6,2.,is.y))<=is.y) return;   // from afar, one that only leans over the sill would be drawn over the ground before it
    first=is.y/max(h.z,is.y); float d=2., r=2.; if(h.z-size>is.y){ d=mouth(h.xy/h.z,is.z); r=wide*first/h.z*is.w; if(d-r>1.) return; } if(d+r>${RIM}){ door=uDoor[gate-1]; cut=is.z; G=is.y; } }
  for(int k=0;k!=${DOORS};k++){ vec4 is=uDoorIs[k]; if(is.z<=0.||k==gate-1||k==held) continue; vec3 h=uDoor[k]*eye; if(h.z+size<=is.y||(gate>0&&is.y>=first*h.z)) continue;
    if(h.z-size<=is.y){ if(cut==0.){ door=uDoor[k]; cut=-is.z; G=is.y; } continue; }
    float d=mouth(h.xy/h.z,is.z), r=wide*is.y/(h.z*h.z)*is.w; if(d+r<${RIM}) return; if(d-r<1.&&cut<=0.){ door=uDoor[k]; cut=-is.z; G=is.y; } }
#endif

  // Light, once a splat.
  float n=dot(N,sun), wrap=stroke?max(0.,n):max(0.,n*.6+.4);
  vec3 L=mix(ground,sky,N.y*.5+.5)*ex.z+sunColour*(wrap*sunlit), near=vec3(0.);
  for(int k=0;k!=${LAMPS};k++){ int of=int(uLampColour[k].w); if(uLamp[k].w<=0.||(of!=l&&of!=l2)) continue; vec3 d=uLamp[k].xyz-p; float q=dot(d,d)/(uLamp[k].w*uLamp[k].w); if(q<1.) near+=uLampColour[k].rgb*(l==l2?1.:of==l?1.-both:both)*((1.-q)*(1.-q)/(1.+6.*q)*(.55+.45*dot(N,normalize(d)))); }
  L+=near*(.4+.6*ex.z);
  // What stands square to a low sun, or close by a lamp, is lit so strongly that its folds would all go one bright colour. The strongest of it is held back, and goes paler and not only brighter.
  float strong=max(L.r,max(L.g,L.b)), rein=max(1.-smoothstep(.2,.5,sun.y),min(1.,2.*max(near.r,near.g)));
  if(strong>.75&&rein>0.){ vec3 each=mix(L,1.17-.42*exp((.75-L)/.42),step(.75,L)); L=mix(L,mix(each,L*max(each.r,max(each.g,each.b))/strong,.5),rein); }
  float own=clamp(ex.x+fx.z,0.,1.); if(light) own*=1.-ex.y*.45*(.5+.5*sin(uTime*(7.+5.*die.x)+arc.y)*sin(uTime*3.1+arc.z));
  // A little light of its own is only air and cloud passing on the sky's, so it goes down with the sky. What truly shines does not wait for the hour.
  float airy=light?1.:mix(smoothstep(.27,.55,dot(skyLow,vec3(.33))),1.,smoothstep(.39,.5,ex.x+fx.z));
  vec3 c=rgba.rgb*mix(L,vec3(1.35*uOwn[l]*airy),own), dusky=mix(skyLow,skyHigh,.4);
  c=mix(dusky*(.55+.8*dot(rgba.rgb,vec3(.33))),c,mix(1.,.3+.7*airy,smoothstep(.2,.26,ex.x)));  // a cloud at night is a paler or a darker piece of the night, never a white one
  if(wet){ vec3 e=eye/far, m=reflect(e,N); float f=.05+.75*pow(1.-clamp(-dot(e,N),0.,1.),3.5);
    c=mix(c,mix(skyLow,skyHigh,clamp(m.y*1.3,0.,1.)),f*.75); float g=max(0.,dot(m,sun)); c+=sunColour*(.9*pow(g,260.)+.10*pow(g,18.)); }
  c*=U.rgb;
  float lum=dot(c,vec3(.3,.59,.11)), day=clamp(dot(L,vec3(.33)),0.,1.15);
  c=mix(c,vec3(.97,.94,.87)*max(day,lum),.20*loose*(1.-own));                  // thin paint lets the paper through
  vec3 air=mix(fog,sunColour*.8+fog*.35,.35*pow(max(0.,dot(eye/far,sun)),10.));
  c=mix(c,air,clamp((1.-exp(-fogK*far))*(1.-.6*ex.x),0.,1.)); c=mix(c,air*1.03,lost*.6*(1.-own));
  c=mix(c,vec3(1.,.9,.6)*max(.75,day),fx.w*.45);
  c=max(c,0.); if(uClip>.5) c*=roll(c);

  rgba.a*=(1.-2.4*here*(1.-here))*mix(1.,.74,loose)*mix(1.,.24,lost)*smoothstep(.05,.9,-v.z);
#ifdef PICK
  rgba.a=light?min(1.,body*4.):body;         // light is laid on thin, so a steady one is given weight or no finger would ever find it
#endif
  float k=loose>0.?CUT:min(CUT,sqrt(max(.5,2.*log(255.*rgba.a+1.))));          // a faint splat gets a small quad: nothing is drawn past 1/255
  vec2 uv=aCorner*k; vec2 f=.5*uSize*vec2(uProj[0][0],uProj[1][1])/-v.z;
  vUv=vec4(uv,uv*mix(stroke?vec2(.012,.1):vec2(.05),vec2(.055),loose)+die.xy);
  vShape=vec4(hard*.75*sure,stroke?(wet?.45:1.)*sure:0.,haze||light?0.:loose*(1.-lost),light?0.:1.);
  if(stroke){                                // flat, in true perspective, so its bristles stay put
    float px=s.y*f.y; if(px<.55){ rgba.a*=max(.25,px/.55); s.y*=.55/px; }
    rgba.a*=1.-smoothstep(-.03,.1,edgeOn);
    gl_Position=uProj*uView*vec4(p+R[0]*(s.x*uv.x)+R[1]*(s.y*uv.y),1.);
  } else {                                   // an ellipse: the three axes as the screen sees them
    mat3 C=mat3(uView)*mat3(R[0]*s.x,R[1]*s.y,R[2]*s.z); vec2 w=v.xy/-v.z;
    vec2 a0=f*(C[0].xy+w*C[0].z), a1=f*(C[1].xy+w*C[1].z), a2=f*(C[2].xy+w*C[2].z);
    float xx=a0.x*a0.x+a1.x*a1.x+a2.x*a2.x, yy=a0.y*a0.y+a1.y*a1.y+a2.y*a2.y, xy=a0.x*a0.y+a1.x*a1.y+a2.x*a2.y, d0=xx*yy-xy*xy;
    xx+=.3; yy+=.3; float d1=xx*yy-xy*xy; if(d0<1.) rgba.a*=sqrt(max(0.,d0/d1)); // smaller than a pixel: fainter, not flickering
    float mid=.5*(xx+yy), rad=length(vec2(.5*(xx-yy),xy)), l1=mid+rad, l2=max(.1,mid-rad), top=.5*min(uSize.x,uSize.y)/k;
    vec2 e=abs(xy)<1e-6?(xx>=yy?vec2(1.,0.):vec2(0.,1.)):normalize(vec2(xy,l1-xx));
    gl_Position=vec4(clip.xy+(uv.x*min(sqrt(l1),top)*e+uv.y*min(sqrt(l2),top)*vec2(e.y,-e.x))*(2./uSize)*clip.w,clip.zw);
  }
  if(rgba.a<.004) { gl_Position=vec4(0.,0.,2.,1.); return; }
  vColour=vec4(c,rgba.a);
#ifdef DOORS
  vDoor=cut==0.?vec4(0.,0.,1.,0.):vec4(door*(vec3(gl_Position.x/uProj[0][0],gl_Position.y/uProj[1][1],-gl_Position.w)*mat3(uView))/max(G,1e-4),cut);
#endif
#ifdef PICK
  vId=uvec2(aIndex+1u,a.w&0xff00ffffu); vDeep=gl_Position.w;
#endif
}`;
const PAINT = `
uniform sampler2D uNoise;
in vec4 vColour; in vec4 vUv; in vec4 vShape;
float paint(inout vec3 rgb){
  float n=texture(uNoise,vUv.zw).r, r=length(vUv.xy)*.35355339; if(r>1.) return 0.;
  float s=max(0.,r-vShape.x)/(1.-vShape.x), g=(exp(-4.*s*s)-.01831564)*1.01865736;       // an opaque heart and a soft edge, exactly 0 at the rim
  float dry=smoothstep(.02,.32,g-n*.6*smoothstep(.12,.95,abs(vUv.x)*.35355339));          // bristles run along it and leave its ends ragged
  g=mix(g,dry,vShape.y); rgb*=1.+vShape.y*(.32*n-.16);
  if(vShape.z>0.){                                                                        // a wash: flat, with the colour gathered at its wandering edge
    float q=r+(n-.5)*.6, wash=(1.-smoothstep(.70,.84,q))*(1.-smoothstep(.86,1.,r)), rim=smoothstep(.42,.72,q);
    g=mix(g,wash*(.6+.4*rim),vShape.z); rgb*=1.-vShape.z*(.24*rim-.05+.3*(n-.5)); }
  return g; }
#ifdef DOORS
${MOUTH}
in vec4 vDoor;
float open(){ float w=fwidth(vDoor.z); if(vDoor.w==0.) return 1.;
  float e=clamp((vDoor.z-1.)/w+.5,0.,1.); if(e>0.) e*=1.-smoothstep(${RIM},1.,mouth(vDoor.xy/vDoor.z,abs(vDoor.w))); return vDoor.w>0.?e:1.-e; }
#else
#define open() 1.
#endif
`;
const FRAGMENT = PAINT + `out vec4 o;
void main(){ vec3 c=vColour.rgb; float a=vColour.a*open()*paint(c); if(a<.0039) discard; o=vec4(c*a,a*vShape.w); }`;   // light has colour and no alpha: it adds, in the same sorted draw
const FRAGMENT_PICK = PAINT + `flat in uvec2 vId; in float vDeep; layout(location=0) out uvec4 o;
void main(){ vec3 c=vColour.rgb; if(vColour.a*open()*paint(c)<.28) discard; o=uvec4(vId,floatBitsToUint(vDeep),1u); }`;
const SCREEN = 'void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,1.,1.); }';
const SKY = MOUTH + ROLL + `
uniform mat3 uDoor; uniform float uShape;                                                 // the sky of another place, seen through a window
uniform mat3 uRay; uniform vec2 uSize; uniform vec3 uSun,uSunColour,uSkyHigh,uSkyLow,uFog; uniform float uTime,uWind,uClip; uniform sampler2D uNoise; out vec4 o;
uniform float uHalves; uniform vec3 uEast[4];                                             // 1 where the east half is another sky: its sun's colour, high, low, and air
void main(){
  vec3 d=normalize(uRay*vec3(gl_FragCoord.xy/uSize*2.-1.,1.)); float open=1.;
  if(uShape>0.){ vec3 h=uDoor*d; open=h.z>0.?1.-smoothstep(${RIM},1.,mouth(h.xy/h.z,uShape)):0.; if(open<=0.) discard; }
  float up=max(d.y,0.), s=max(0.,dot(d,uSun)), low=1.-smoothstep(0.,.3,up), seam=0.; vec3 sunColour=uSunColour, skyHigh=uSkyHigh, skyLow=uSkyLow, fog=uFog;
  if(uHalves>.5){                                                                         // two skies, torn along the line and not ruled, with a bright thread where they meet
    float tear=textureLod(uNoise,vec2(d.y*.31+uTime*.0006,d.z*.23),0.).r-.5, off=d.x+tear*(.05+.10*up), e=smoothstep(-.035,.035,off); seam=exp(-off*off*2600.)*(.35+.65*smoothstep(.02,.25,up));
    sunColour=mix(sunColour,uEast[0],e); skyHigh=mix(skyHigh,uEast[1],e); skyLow=mix(skyLow,uEast[2],e); fog=mix(fog,uEast[3],e); }
  vec3 c=mix(skyLow,skyHigh,pow(up,.6)); vec2 q=d.xz/(up+.32);
  float t=uTime*(.0006+.004*uWind), a=textureLod(uNoise,q*vec2(.04,.055)+vec2(t,t*.4),0.).r, b=textureLod(uNoise,q*vec2(.13,.19)+vec2(t*2.3,0.),0.).r, k=textureLod(uNoise,vec2(d.x*.12+a*.02,d.y*1.1),0.).r;
  c*=1.+(k-.5)*.10*(1.-low);                                                              // the grain of a wide brush
  float cloud=smoothstep(.46,.74,a*.68+b*.32+(k-.5)*.12)*smoothstep(.03,.3,up);
  vec3 lit=mix(skyLow*1.04+.05*sunColour,sunColour*.62+skyLow*.42,clamp(.35+.65*s*s-(a-.55)*1.6,0.,1.));
  c=mix(c,lit,cloud*.7);
  float dark=1.-smoothstep(.04,.30,dot(skyHigh,vec3(.33)));
  if(dark>0.){ vec3 g=d*150.; vec3 f=fract(g)-.5, z=floor(g); float h=fract(sin(dot(z,vec3(127.1,311.7,74.7)))*43758.5453); c+=dark*(1.-cloud)*(1.-low)*step(.988,h)*smoothstep(.3,.0,length(f))*(.6+.4*sin(uTime*2.+h*900.))*vec3(.85,.9,1.); }
  c+=seam*(.10+.35*mix(skyLow,sunColour,.5));
  c+=sunColour*(.10*pow(s,5.)+.20*pow(s,60.)+1.1*smoothstep(.99935,.9997,s)*(1.-cloud*.7));
  c=mix(c,mix(fog,sunColour*.8+fog*.35,.35*pow(s,10.)),(1.-smoothstep(-.01,.20,d.y))*.82);
  if(uClip>.5) c*=roll(c);
  o=vec4(c*open,open); }`;
/**
 * Weather is made here and never stored: the number of a flake gives its place in a block of air that repeats, and the block goes with the eye. Three blocks, one
 * inside the other, are drawn in among the splats, each at its own distance, so that a wall hides the rain behind it.
 */
const AIR = `
#ifdef DOORS
${WINDOWS}
uniform ivec2 uWay;                                                                       // 1 + the window it is seen through, or 0
#endif
layout(location=0) in vec2 aCorner;
uniform mat4 uView,uProj; uniform vec2 uSize; uniform vec3 uShift,uCentre,uFall,uColour; uniform float uTime,uHalf,uFloor; uniform int uKind;   // 0 rain, 1 snow, 2 ash, 3 embers, 4 mist
uniform vec4 uRoof[${ROOFS}], uRoofIs[${ROOFS}];                                                // place and 1 if it is there; which way it faces, its halves
out vec4 vColour; out vec4 vUv;
vec4 dice(uint n){ n=n*747796405u+2891336453u; n=((n>>((n>>28)+4u))^n)*277803737u; n=(n>>22)^n; return vec4(uvec4(n,n>>8,n>>16,n>>24)&255u)/255.; }
void main(){
  gl_Position=vec4(0.,0.,2.,1.); vec4 a=dice(uint(gl_InstanceID)*2u+1u), b=dice(uint(gl_InstanceID)*2u+2u), w=b*6.2831853; float side=2.*uHalf;
  vec3 from=(a.xyz+vec3(b.x,b.y,b.z)/256.)*side;
  if(uKind!=0) from+=vec3(sin(uTime*.9+w.x)+.5*sin(uTime*2.3+w.y),.3*sin(uTime*1.3+w.z),cos(uTime*.8+w.y))*(uKind==4?.8:.11);
  vec3 q=mod(from+uShift,side)-uHalf, p=q+uCentre; float out1=length(q)/uHalf, far=length(p), alpha=1.-smoothstep(.72,1.,out1);
  if(alpha<=0.||far<.25||p.y<uFloor) return;
  if(uKind!=4) for(int k=0;k!=${ROOFS};k++){ if(uRoof[k].w==0.) break; vec3 d=p-uRoof[k].xyz; vec4 r=uRoofIs[k]; if(d.y<0.&&abs(d.x*r.x+d.z*r.y)<r.z&&abs(d.x*r.y-d.z*r.x)<r.w) return; }
#ifdef DOORS
  if(uWay.x>0){ vec4 is=uDoorIs[uWay.x-1]; vec3 h=uDoor[uWay.x-1]*p; if(h.z<=is.y||mouth(h.xy/h.z,is.z)>.97) return; }
  else for(int k=0;k!=${DOORS};k++){ vec4 is=uDoorIs[k]; if(is.z<=0.) continue; vec3 h=uDoor[k]*p; if(h.z>is.y&&mouth(h.xy/h.z,is.z)<.97) return; }
#endif
  vec3 X=vec3(uView[0].x,uView[1].x,uView[2].x), Y=vec3(uView[0].y,uView[1].y,uView[2].y); float px=2.*far/(uSize.y*uProj[1][1]), wide, tall; vec3 c=uColour;
  if(uKind==0){ Y=normalize(uFall); X=normalize(cross(Y,p)); wide=.0035; tall=.13+.12*b.w; alpha*=.5; }
  else { float t=uKind==4?w.w:w.w+uTime*(b.x-.5)*(uKind==2?5.:1.5); vec3 x=X*cos(t)+Y*sin(t), y=Y*cos(t)-X*sin(t); X=x; Y=y;
    if(uKind==1){ wide=tall=.011+.013*b.y*b.y; alpha*=.92; }
    else if(uKind==2){ wide=.013+.017*b.y; tall=wide*(.25+.7*abs(sin(uTime*2.1+w.x))); alpha*=.85; c*=b.z<.55?1.:.38; }
    else if(uKind==3){ wide=tall=(.014+.016*b.y)*2.; alpha*=.65+.35*sin(uTime*(5.+6.*b.x)+w.y); c=mix(c,vec3(1.5,1.15,.55),b.z*.5); }
    else { wide=uHalf*(.55+.3*b.x); tall=wide*.5; X=vec3(uView[0].x,0.,uView[2].x); Y=vec3(0.,1.,0.); alpha*=.42*smoothstep(wide*.4,wide*1.2,far); } }
  float thin=uKind==0?.55:.9; if(wide<px*thin){ alpha*=max(.3,wide/(px*thin)); wide=px*thin; tall=max(tall,wide); }     // thinner than a pixel: fainter
  gl_Position=uProj*vec4(mat3(uView)*(p+X*(aCorner.x*wide)+Y*(aCorner.y*tall)),1.);
  vColour=vec4(c,alpha); vUv=vec4(aCorner,b.xy+aCorner*(uKind==4?vec2(.16,.07):vec2(.02))); }`;
const AIR_PAINT = `
uniform sampler2D uNoise; uniform int uKind; in vec4 vColour; in vec4 vUv; out vec4 o;
void main(){ vec2 q=vUv.xy*vUv.xy; float r=q.x+q.y, g;
  if(uKind==0) g=(1.-q.x)*(1.-q.y);
  else { if(r>1.) discard; g=1.-r; if(uKind==4) g*=g*smoothstep(.25,.8,texture(uNoise,vUv.zw).r); else if(uKind==3) g=g*g*g*1.6; else g=min(1.,g*(uKind==1?2.2:3.5-3.*texture(uNoise,vUv.zw*3.).r)); }
  float a=min(1.,vColour.a*g); o=vec4(vColour.rgb*a,uKind==3?0.:a); }`;
/** A light standing on a spot: a shaft, and a ring on the ground at its foot. */
const MARK = `
layout(location=0) in vec2 aCorner; uniform mat4 uView,uProj; uniform vec2 uSize; uniform vec3 uFoot; uniform float uTall; uniform bool uRing; out vec3 vUv;
void main(){ vec3 p=uFoot; bool ring=uRing; float far=length(p), px=2.*far/(uSize.y*uProj[1][1]);
  if(ring) p+=vec3(aCorner.x,.03,aCorner.y)*max(.8,4.*px); else p+=normalize(vec3(-p.z,0.,p.x))*(aCorner.x*max(.3,5.*px))+vec3(0.,(aCorner.y*.5+.5)*uTall,0.);
  vec3 v=mat3(uView)*p; gl_Position=uProj*vec4(v,1.); vUv=vec3(aCorner,ring?1.:0.); }`;
const MARK_PAINT = `
uniform sampler2D uNoise; uniform vec4 uColour; uniform float uTime; in vec3 vUv; out vec4 o;
void main(){ float a, core, x=vUv.x;
  if(vUv.z>.5){ float r=length(vUv.xy), beat=fract(uTime*.4); if(r>1.) discard; a=(r-.45)*14.; x=(r-beat)*11.; core=exp(-a*a); a=.7*core+.5*exp(-x*x)*(1.-beat)*(1.-r)+.22*(1.-r); }
  else { float y=vUv.y*.5+.5, n=texture(uNoise,vec2(x*.05,y*.5-uTime*.03)).r; core=exp(-x*x*90.); a=(core*.75+.3*exp(-x*x*9.))*(1.-smoothstep(.3,1.,y))*(.75+.5*n)*(1.-x*x); }
  a=min(1.,a*uColour.a); o=vec4(mix(uColour.rgb,vec3(1.),.35*core)*a*1.2,a*.6); }`;
/** Bright parts, a quarter of the size. */
const BRIGHT = 'uniform sampler2D uFrom; uniform vec2 uStep; uniform float uClip; out vec4 o; void main(){ vec2 p=(floor(gl_FragCoord.xy)*4.+2.)*uStep; vec3 c=(texture(uFrom,p+uStep*vec2(-1.,-1.)).rgb+texture(uFrom,p+uStep*vec2(1.,-1.)).rgb+texture(uFrom,p+uStep*vec2(-1.,1.)).rgb+texture(uFrom,p+uStep).rgb)*.25; float l=max(c.r,max(c.g,c.b)); o=vec4(min(c,vec3(4.))*smoothstep(.72,1.05,l),1.); }';
const BLUR = 'uniform sampler2D uFrom; uniform vec2 uStep; out vec4 o; void main(){ vec2 s=1./vec2(textureSize(uFrom,0)), p=gl_FragCoord.xy*s, d=uStep*s; o=texture(uFrom,p)*.204+(texture(uFrom,p+d*1.407)+texture(uFrom,p-d*1.407))*.304+(texture(uFrom,p+d*3.294)+texture(uFrom,p-d*3.294))*.094; }';
const FINISH = ROLL + 'uniform sampler2D uFrom,uBloom; uniform vec2 uSize; uniform float uClip,uGlow; out vec4 o; void main(){ vec3 c=texelFetch(uFrom,ivec2(gl_FragCoord.xy),0).rgb; vec2 p=gl_FragCoord.xy/uSize; if(uGlow>0.) c+=texture(uBloom,p).rgb*uGlow; if(uClip<.5) c*=roll(c); p-=.5; o=vec4(c*(1.-.28*dot(p,p)),1.); }';

// ── GPU things that are lost and made again together ────────────────────────────────────

interface Program { readonly p: WebGLProgram; readonly u: Readonly<Record<string, WebGLUniformLocation>> }
interface Target { readonly f: WebGLFramebuffer; readonly t: WebGLTexture; readonly w: number; readonly h: number }
interface Gpu {
  readonly paint: Program; readonly pick: Program; readonly sky: Program;
  /** The same with windows, weather and a mark: asked for only when there is one, so a place without them pays nothing. */
  readonly doors: () => Program; /** For a place that is half of one world and half of another. */ readonly halves: () => Program; readonly air: () => Program; readonly airDoors: () => Program; readonly mark: () => Program;
  readonly bright: Program | null; readonly blur: Program | null; readonly finish: Program | null;
  readonly quad: WebGLVertexArrayObject; readonly none: WebGLVertexArrayObject; readonly order: WebGLBuffer;
  readonly splats: WebGLTexture; readonly objects: WebGLTexture; readonly noise: WebGLTexture;
  readonly picked: Target;
  screen: Target | null; half1: Target | null; half2: Target | null;
  rows: number; objectRows: number;
}
const PICK = 15;
/** The same as mouth() above, for what is asked on this side. */
const mouth = (x: number, y: number, shape: number): number => { if (shape < 1.5) return Math.abs(x) + y * y; if (shape > 4.5) return Math.max(Math.abs(x), Math.abs(y)); const s = shape - 3; return y > s ? Math.hypot(x, (y - s) / (1 - s)) : Math.max(Math.abs(x), -y); };
const shapeOf = (w: Through): number => (w.shape === 'lens' ? 1 : w.shape === 'arch' ? 3 + Math.max(-0.95, Math.min(0.95, 1 - (1.15 * w.half[0]) / w.half[1])) : 5);
/** Kinds of weather: which it is to the shader, metres a second downward, how far a full wind carries it, its colour, how many flakes in each block of air. */
const AIRS: Readonly<Record<string, readonly [kind: number, fall: number, blown: number, colour: Vec3, many: readonly [number, number, number]]>> = {
  rain: [0, 10, 5, [0.86, 0.92, 1], [950, 560, 100]], snow: [1, 0.9, 2.2, [1, 1, 1], [900, 420, 60]], ash: [2, 0.5, 1.6, [0.62, 0.6, 0.6], [650, 320, 40]],
  embers: [3, -0.75, 1.8, [1.7, 0.62, 0.16], [260, 130, 14]], mist: [4, 0, 1.4, [1, 1, 1], [18, 7, 0]],
};
/** The blocks of air, farthest first: how far ahead of the eye the middle is, half a side, and the distance at which it is drawn in among the splats. */
const BLOCKS = [[8.6, 6.2, 7], [3.7, 2.9, 3], [1.4, 1.15, 1]] as const;
interface Doors { readonly n: number; readonly m: Float32Array; readonly is: Float32Array; readonly mid: Float32Array; readonly way: Int32Array; readonly lights: readonly Light[]; /** Which windows have a light of their own. */ readonly skies: readonly { readonly k: number; readonly w: Through }[] }

/** Noise that repeats without a seam, 256 across, with its contrast spread out. */
function noiseTile(): Uint8Array {
  const N = 256, v = new Float32Array(N * N), out = new Uint8Array(N * N);
  let seed = 1;
  for (const [cells, weight] of [[32, 0.42], [64, 0.31], [128, 0.27]] as const) {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; g[i] = seed / 4294967296; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x * cells) / N, fy = (y * cells) / N, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), G = (p: number, q: number): number => g[(q % cells) * cells + (p % cells)]!;
      v[y * N + x]! += weight * ((G(i, j) * (1 - u) + G(i + 1, j) * u) * (1 - w) + (G(i, j + 1) * (1 - u) + G(i + 1, j + 1) * u) * w);
    }
  }
  for (let i = 0; i < v.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + (v[i]! - 0.5) * 1.7))));
  return out;
}
/** Hands the driver a program to work on, and gives back a way to have it when it is needed. */
function makeProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): () => Program {
  const p = gl.createProgram(), shaders: WebGLShader[] = []; let done: Program | null = null;
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type); if (!s) throw new Refusal('no-graphics', 'The graphics card stopped answering.', 'Close other heavy pages and load this one again.');
    gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); shaders.push(s);
  }
  gl.linkProgram(p);
  return () => done ??= readProgram(gl, p, shaders);
}
function readProgram(gl: WebGL2RenderingContext, p: WebGLProgram, shaders: readonly WebGLShader[]): Program {
  for (const s of shaders) {
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Refusal('shader', 'This graphics driver would not take the paint program: ' + (gl.getShaderInfoLog(s) ?? ''), 'Update the browser or the graphics driver. The Codex works without it.');
    gl.deleteShader(s);
  }
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Refusal('shader', 'This graphics driver would not link the paint program: ' + (gl.getProgramInfoLog(p) ?? ''), 'Update the browser or the graphics driver. The Codex works without it.');
  const u: Record<string, WebGLUniformLocation> = {};
  for (let i = 0, n = Number(gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0); i < n; i++) { const name = gl.getActiveUniform(p, i)?.name.replace('[0]', ''); const at = name && gl.getUniformLocation(p, name); if (name && at) u[name] = at; }
  return { p, u };
}
function makeTexture(gl: WebGL2RenderingContext, filter: number, wrap: number): WebGLTexture {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}
function makeTarget(gl: WebGL2RenderingContext, w: number, h: number, half: boolean): Target {
  const t = makeTexture(gl, gl.LINEAR, gl.CLAMP_TO_EDGE), f = gl.createFramebuffer();
  gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return { f, t, w, h };
}
/** Where things are kept: 0 splats, 1 objects, 2 noise, 3 and 4 screens. */
const UNIT: Readonly<Record<string, number>> = { uSplat: 0, uObject: 1, uNoise: 2, uFrom: 3, uBloom: 4 };

export class SplatRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly canvas: HTMLCanvasElement;
  private readonly bloom: boolean;
  private half: boolean;
  private gpu: Gpu | null = null;
  private lost = false;
  private readonly onLost = (e: Event): void => { e.preventDefault(); this.lost = true; this.gpu = null; };
  private readonly onBack = (): void => { this.lost = false; this.build(); };
  /** The browser has taken the picture away, and nothing can be drawn until it gives it back. That may be in a moment, or never. */
  get blank(): boolean { return this.lost || this.gpu === null; }

  private cloud: Cloud | null = null;
  /** The packed copy: what the GPU has, or is about to be given. */
  private words = new Uint32Array(0);
  private packedTo = 0;
  private editsSeen = 0;
  /** What has not reached the GPU yet, by splat. */
  private dirty: [number, number] = [0, 0];

  private objects = new Float32Array(0);
  private xf = new Float32Array(0);
  private hide = new Uint8Array(0);
  private objectsDirty: [number, number] = [0, 0];
  private readonly universes = new Float32Array(64).fill(1);
  private readonly gone = new Uint8Array(16);
  /** Universes whose window is out of view, or whose weight is nothing: neither put in order nor drawn. */
  private readonly away = new Uint8Array(16);
  /** Objects that are put in order nearer than they are, and by how much. */
  private fore = new Float32Array(0);
  private readonly windows = new Map<number, Through>();
  private readonly airs = new Map<number, Weather>();
  private spot: { readonly at: Vec3; readonly colour: Vec3; readonly strength: number; readonly tall: number } | null = null;

  private readonly sorter: Sorter = makeSorter();
  private worker: Worker | null = null;
  private asked = 0;
  private stale = true;
  private sortedAt: Vec3 = [Infinity, 0, 0];
  private epoch = 0;
  private order: Uint32Array | null = null;
  /** The order the GPU has, farthest first: read to find where among the splats a thing drawn by itself belongs. */
  private inHand: Uint32Array = new Uint32Array(0);
  private drawn = 0;
  private sortMs = 0;

  private css: [number, number];
  private scale = 1;
  private last = 0;
  private ms = 0;
  private view = { eye: [0, 0, 0] as Vec3, x: [1, 0, 0] as Vec3, y: [0, 1, 0] as Vec3, z: [0, 0, 1] as Vec3, sx: 1, sy: 1, ready: false };

  constructor(canvas: HTMLCanvasElement, opts: { readonly bloom?: boolean; readonly half?: boolean; readonly preserve?: boolean } = {}) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: opts.preserve ?? false });
    if (!gl) throw new Refusal('no-graphics', 'This browser cannot draw the world: it has no WebGL 2.', 'Turn on hardware acceleration or use a newer browser. The Codex works without it.');
    this.gl = gl; this.canvas = canvas; this.bloom = opts.bloom ?? false;
    this.half = (opts.half ?? false) && (gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float')) !== null;
    this.css = [canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height];
    canvas.addEventListener('webglcontextlost', this.onLost); canvas.addEventListener('webglcontextrestored', this.onBack);
    this.roomFor(255);
    this.build();
    this.hire();
  }

  // ── what is drawn ──

  /**
   * Shows a cloud. Call it again whenever the same cloud has grown or been changed: only what is new is sent.
   * A different cloud starts every object afresh, so set objects after this.
   */
  setCloud(c: Cloud): void {
    if (c !== this.cloud) {
      this.cloud = c; this.packedTo = 0; this.editsSeen = c.edits.length; this.epoch++; this.order = null; this.drawn = 0; this.sortedAt = [Infinity, 0, 0];
      this.objects = new Float32Array(0); this.xf = new Float32Array(0); this.hide = new Uint8Array(0); this.fore = new Float32Array(0); this.roomFor(255);
      this.words = new Uint32Array(0); this.dirty = [0, 0]; if (this.gpu) { this.gpu.rows = 0; this.gpu.objectRows = 0; }
    }
    const need = Math.ceil(c.n / (TEXELS / 2)) * TEXELS * 4;
    if (this.words.length < need) {
      const rows = Math.ceil((c.n * 1.5) / (TEXELS / 2)), w = new Uint32Array(rows * TEXELS * 4);
      w.set(this.words); this.words = w; if (this.gpu) this.gpu.rows = 0;
    }
    let from = c.n, to = 0;
    if (this.packedTo < c.n) { from = this.packedTo; to = c.n; }
    for (; this.editsSeen < c.edits.length; this.editsSeen++) { const e = c.edits[this.editsSeen]!; from = Math.min(from, e.from); to = Math.max(to, Math.min(e.to, c.n)); }
    if (to <= from) return;
    pack(c, this.words, from, to);
    let top = 0; for (let i = from; i < to; i++) if (c.obj[i]! > top) top = c.obj[i]!;
    this.roomFor(top);
    this.dirty = this.dirty[1] > this.dirty[0] ? [Math.min(this.dirty[0], from), Math.max(this.dirty[1], to)] : [from, to];
    this.packedTo = c.n; this.stale = true;
    this.worker?.postMessage({ from, pos: c.pos.slice(from * 3, to * 3), obj: c.obj.slice(from, to), uni: c.uni.slice(from, to) });
  }
  setObject(obj: number, s: ObjectState): void {
    this.roomFor(obj);
    const o = obj * OBJECT_FLOATS, d = this.objects;
    if (s.m) for (let i = 0; i < 12; i++) { const v = s.m[i] ?? 0; if (Math.abs(v - this.xf[obj * 12 + i]!) > 1e-4) this.stale = true; this.xf[obj * 12 + i] = v; d[o + i] = v; }
    if (s.dissolve !== undefined) d[o + 12] = s.dissolve;
    if (s.alpha !== undefined) d[o + 13] = s.alpha;
    if (s.glow !== undefined) d[o + 14] = s.glow;
    if (s.highlight !== undefined) d[o + 15] = s.highlight;
    if (s.focus !== undefined) d[o + 16] = s.focus;
    if (s.door !== undefined) d[o + 17] = s.door;
    if (s.thin !== undefined) d[o + 18] = s.thin;
    if (s.fore !== undefined && Math.abs(s.fore - this.fore[obj]!) > 1e-4) { this.fore[obj] = s.fore; this.stale = true; }
    const hidden = d[o + 12]! >= 1 || d[o + 13]! <= 0.004 ? 1 : 0;
    if (hidden !== this.hide[obj]) { this.hide[obj] = hidden; this.stale = true; }
    this.objectsDirty = this.objectsDirty[1] > this.objectsDirty[0] ? [Math.min(this.objectsDirty[0], obj), Math.max(this.objectsDirty[1], obj + 1)] : [obj, obj + 1];
  }
  /**
   * Up to 16 universes share the scene; weight 0..1 is how much of each exists.
   *
   * With `through`, universe i is seen only through that window: beyond it, and inside its rim. Every universe that has no window is here, and is hidden where it lies
   * directly behind one. Left out, the window stays as it was; null takes it away. The four nearest are drawn. mouthOf says where the opening of a rift is.
   *
   * To walk through: call crossed() each frame with where the eye was and is. When it names a universe, give the one you were in the same window with its own light,
   * take the window from the one it named, and render with that one's light. The two pictures are the same, so nothing is seen to change and nothing is sorted again.
   */
  setUniverse(i: number, weight: number, tint: Vec3 = [1, 1, 1], through?: Through | null): void {
    const k = i & 15; this.universes.set([tint[0], tint[1], tint[2], weight], k * 4);
    if (through) this.windows.set(k, through); else if (through === null) this.windows.delete(k);
    const g = weight <= 0 ? 1 : 0; if (g !== this.gone[k]) { this.gone[k] = g; this.stale = true; }
  }
  /** The universe whose window the eye went through on its way from one point to the other, or null. */
  crossed(before: Vec3, now: Vec3): number | null {
    let first = 2, into: number | null = null;
    for (const [i, w] of this.windows) {
      if (this.gone[i]) continue;
      const s = Math.sin(w.turn), c = Math.cos(w.turn), side = (e: Vec3): number => (e[0] - w.at[0]) * s - (e[2] - w.at[2]) * c, a = side(before), b = side(now); if (a > 0 === b > 0) continue;
      const t = a / (a - b), at = (n: 0 | 1 | 2): number => before[n] + (now[n] - before[n]) * t - w.at[n];
      if (t < first && mouth((at(0) * c + at(2) * s) / w.half[0], at(1) / w.half[1], shapeOf(w)) < 1) { first = t; into = i; }
    }
    return into;
  }
  /** What falls or drifts in the air round the eye, in universe i: drawn only where that universe is. Null, or clear: nothing. It costs the same wherever the eye goes and never asks for a sort. */
  setWeather(w: Weather | null, i = 0): void { if (w && AIRS[w.kind]) this.airs.set(i & 15, w); else this.airs.delete(i & 15); }
  /** A light standing on a spot, to say: there. One at a time; null puts it out. It is hidden by what stands in front of it. */
  setMark(at: Vec3 | null, o: { readonly colour?: Vec3; readonly strength?: number; readonly tall?: number } = {}): void { this.spot = at ? { at, colour: o.colour ?? [1, 0.84, 0.5], strength: o.strength ?? 1, tall: o.tall ?? 14 } : null; }
  /**
   * Sets the drawing size, from the next frame on: a canvas is wiped as its size is changed, so it is changed only when the picture is about to be drawn again.
   * Asks for more than two pixels to a CSS pixel, or more than about two and a half million in all, are cut down.
   */
  resize(cssW: number, cssH: number, pixelRatio: number): void { this.wanted = [cssW, cssH, pixelRatio]; if (this.last === 0) this.fit(); }
  private wanted: readonly [cssW: number, cssH: number, pixelRatio: number] | null = null;
  private fit(): void {
    if (!this.wanted) return; const [cssW, cssH, pixelRatio] = this.wanted; this.wanted = null;
    const w = Math.max(1, cssW), h = Math.max(1, cssH);
    this.css = [w, h]; this.scale = Math.max(0.25, Math.min(pixelRatio, 2, Math.sqrt(2.5e6 / (w * h))));
    const W = Math.max(1, Math.round(w * this.scale)), H = Math.max(1, Math.round(h * this.scale));
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
  }

  // ── a frame ──

  render(cam: Camera, light: Light, seconds: number): Stats {
    const now = performance.now(), gap = now - this.last; this.last = now;
    this.ms = gap > 400 ? 0 : this.ms ? this.ms * 0.9 + gap * 0.1 : gap;
    this.fit(); this.look(cam);
    const { gl, gpu } = this, stats = (): Stats => ({ splats: this.packedTo, drawn: this.drawn, ms: this.ms, sortMs: this.sortMs, scale: this.scale });
    if (!gpu || this.lost) return stats();
    this.glance(cam); this.sort(cam.eye); this.send(gpu);
    const doors = this.through(cam.eye, light);
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, off = this.bloom || this.half, clip = this.half ? 0 : 1;
    if (off && (gpu.screen?.w !== w || gpu.screen.h !== h)) {
      for (const t of [gpu.screen, gpu.half1, gpu.half2]) if (t) { gl.deleteFramebuffer(t.f); gl.deleteTexture(t.t); }
      gl.activeTexture(gl.TEXTURE3);
      gpu.screen = makeTarget(gl, w, h, this.half);
      const W = Math.max(1, w >> 2), H = Math.max(1, h >> 2);
      if (this.bloom) { gpu.half1 = makeTarget(gl, W, H, this.half); gpu.half2 = makeTarget(gl, W, H, this.half); }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && this.half) { this.half = false; gpu.screen = null; return this.render(cam, light, seconds); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, off && gpu.screen ? gpu.screen.f : null); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    // sky
    const { x, y, z, sx, sy } = this.view;
    this.use(gpu.sky); gl.bindVertexArray(gpu.none);
    gl.uniformMatrix3fv(gpu.sky.u.uRay ?? null, false, [x[0] / sx, x[1] / sx, x[2] / sx, y[0] / sy, y[1] / sy, y[2] / sy, -z[0], -z[1], -z[2]]);
    this.lightUp(gpu.sky, [light], seconds, clip, w, h); gl.uniform1f(gpu.sky.u.uShape ?? null, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // The sky of each place that has one of its own, inside its window.
    for (const { k, w: window } of doors.skies) {
      const box = this.frameOf(window, w, h); if (!box) continue;
      gl.enable(gl.SCISSOR_TEST); gl.scissor(...box); this.lightUp(gpu.sky, [doors.lights[k + 1]!], seconds, clip, w, h);
      gl.uniformMatrix3fv(gpu.sky.u.uDoor ?? null, false, doors.m, k * 9, 9); gl.uniform1f(gpu.sky.u.uShape ?? null, doors.is[k * 4 + 2]!); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
    }
    // Splats, farthest first, stopping where something drawn by itself belongs among them.
    const among = this.among(gpu, cam.eye, light, doors, seconds, w, h), p = light.beyond ? gpu.halves() : doors.n > 0 ? gpu.doors() : gpu.paint; let from = 0;
    const splats = (to: number): void => {
      if (to <= from) return;
      this.use(p); gl.bindVertexArray(gpu.quad); gl.bindBuffer(gl.ARRAY_BUFFER, gpu.order); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, from * 4);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from); from = to;
    };
    this.use(p); this.aim(p, light, doors, seconds, clip, w, h);
    for (const a of among) { splats(this.beyond(cam.eye, a.far)); gl.bindVertexArray(gpu.quad); a.draw(); }
    splats(this.drawn);
    if (from > 0) { gl.bindVertexArray(gpu.quad); gl.bindBuffer(gl.ARRAY_BUFFER, gpu.order); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0); }
    gl.disable(gl.BLEND);
    if (off && gpu.screen && gpu.finish) {
      gl.bindVertexArray(gpu.none);
      if (gpu.bright && gpu.blur && gpu.half1 && gpu.half2) {
        const { half1: a, half2: b } = gpu; gl.viewport(0, 0, a.w, a.h);
        const pass = (p: Program, from: Target, to: Target, stepX: number, stepY: number): void => { this.use(p); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, from.t); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.uniform2f(p.u.uStep ?? null, stepX, stepY); gl.drawArrays(gl.TRIANGLES, 0, 3); };
        pass(gpu.bright, gpu.screen, a, 1 / w, 1 / h);
        for (const r of [1, 2]) { pass(gpu.blur, a, b, r, 0); pass(gpu.blur, b, a, 0, r); }
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, a.t);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); this.use(gpu.finish); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, gpu.screen.t);
      gl.uniform2f(gpu.finish.u.uSize ?? null, w, h); gl.uniform1f(gpu.finish.u.uClip ?? null, clip); gl.uniform1f(gpu.finish.u.uGlow ?? null, gpu.half1 ? 0.42 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);
    }
    this.lastLight = { light, doors, seconds };
    return stats();
  }
  private lastLight: { readonly light: Light; readonly doors: Doors; readonly seconds: number } | null = null;

  // ── asking the picture ──

  /** What is under a CSS pixel, or the nearest thing within a finger's breadth of it, or null. Haze and drifting sparks do not count. */
  pick(x: number, y: number): { readonly obj: number; readonly uni: number; readonly at: Vec3 } | null {
    const { gl, gpu, lastLight } = this;
    if (!gpu || this.lost || !lastLight || !this.drawn) return null;
    this.send(gpu);
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, k = w / this.css[0], px = Math.floor(x * k), py = h - 1 - Math.floor(y * (h / this.css[1])), mid = PICK >> 1;
    // A small window onto the same picture, so nothing the size of the screen has to be kept for this.
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.picked.f); gl.viewport(mid - px, mid - py, w, h); gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.clearBufferuiv(gl.COLOR, 0, new Uint32Array(4)); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    this.use(gpu.pick); this.aim(gpu.pick, lastLight.light, lastLight.doors, lastLight.seconds, 1, w, h); gl.bindVertexArray(gpu.quad);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.drawn); gl.disable(gl.DEPTH_TEST);
    const out = new Uint32Array(PICK * PICK * 4), deep = new Float32Array(out.buffer); gl.readPixels(0, 0, PICK, PICK, gl.RGBA_INTEGER, gl.UNSIGNED_INT, out); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let best = -1, nearest = Infinity;
    for (let i = 0; i < PICK * PICK; i++) { const d = ((i % PICK) - mid) ** 2 + (Math.floor(i / PICK) - mid) ** 2; if (out[i * 4] && d < nearest) { nearest = d; best = i; } }
    if (best < 0) return null;
    const id = out[best * 4 + 1]!, d = deep[best * 4 + 2]!, v = this.view, ax = ((((px + (best % PICK) - mid + 0.5) / w) * 2 - 1) * d) / v.sx, ay = ((((py + Math.floor(best / PICK) - mid + 0.5) / h) * 2 - 1) * d) / v.sy;
    const to = (i: 0 | 1 | 2): number => v.eye[i] + v.x[i] * ax + v.y[i] * ay - v.z[i] * d;
    return { obj: id & 0xffff, uni: id >>> 24, at: [to(0), to(1), to(2)] };
  }
  /** CSS pixel of a point, and whether it is in front of the eye. */
  project(p: Vec3): { readonly x: number; readonly y: number; readonly shown: boolean } {
    const v = this.view, d: Vec3 = [p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]], z = -dot(d, v.z), k = Math.max(z, 1e-3);
    return { x: ((dot(d, v.x) * v.sx) / k * 0.5 + 0.5) * this.css[0], y: (0.5 - (dot(d, v.y) * v.sy) / k * 0.5) * this.css[1], shown: v.ready && z > 0.05 };
  }
  dispose(): void {
    const { gl, gpu } = this;
    this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onBack);
    this.worker?.terminate(); this.worker = null; this.gpu = null; this.cloud = null; this.words = new Uint32Array(0); this.drawn = 0;
    if (!gpu) return;
    for (const p of [gpu.paint, gpu.pick, gpu.sky, gpu.bright, gpu.blur, gpu.finish, gpu.doors(), gpu.air(), gpu.airDoors(), gpu.mark()]) if (p) gl.deleteProgram(p.p);
    for (const t of [gpu.picked, gpu.screen, gpu.half1, gpu.half2]) if (t) { gl.deleteFramebuffer(t.f); gl.deleteTexture(t.t); }
    for (const t of [gpu.splats, gpu.objects, gpu.noise]) gl.deleteTexture(t);
    gl.deleteBuffer(gpu.order); gl.deleteVertexArray(gpu.quad); gl.deleteVertexArray(gpu.none);
  }

  // ── inside ──

  private roomFor(obj: number): void {
    const have = this.hide.length; if (obj < have) return;
    const rows = Math.ceil(Math.max(obj + 1, have * 2) / OBJECTS_WIDE), n = rows * OBJECTS_WIDE, d = new Float32Array(n * OBJECT_FLOATS), x = new Float32Array(n * 12), h = new Uint8Array(n), f = new Float32Array(n);
    d.set(this.objects); x.set(this.xf); h.set(this.hide); f.set(this.fore);
    for (let i = have; i < n; i++) { const o = i * OBJECT_FLOATS; d[o] = d[o + 5] = d[o + 10] = d[o + 13] = d[o + 16] = 1; x[i * 12] = x[i * 12 + 5] = x[i * 12 + 10] = 1; }
    this.objects = d; this.xf = x; this.hide = h; this.fore = f; if (this.gpu) this.gpu.objectRows = 0;
  }
  /** Makes everything the GPU holds: at the start, and again if the browser takes the card away and gives it back. */
  private build(): void {
    const { gl } = this, post = this.bloom || this.half;
    if (gl.isContextLost()) { this.lost = true; return; }
    if (this.half) { gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); }
    const quad = gl.createVertexArray(), none = gl.createVertexArray(), corners = gl.createBuffer(), order = gl.createBuffer();
    gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, order); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0); const splats = makeTexture(gl, gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE1); const objects = makeTexture(gl, gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE2); const noise = makeTexture(gl, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, noiseTile()); gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE3);
    const t = makeTexture(gl, gl.NEAREST, gl.CLAMP_TO_EDGE), f = gl.createFramebuffer(), depth = gl.createRenderbuffer();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, PICK, PICK, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, PICK, PICK); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
    // All are begun before any is waited for, so a driver that can work on several at once does.
    const door = HEAD + '#define DOORS\n', make = (v: string, f: string, head = HEAD): (() => Program) => makeProgram(gl, head + v, head + f), later = (begin: () => () => Program): (() => Program) => { let p: (() => Program) | null = null; return () => (p ??= begin())(); };
    const paint = make(VERTEX, FRAGMENT), sky = make(SCREEN, SKY), bright = this.bloom ? make(SCREEN, BRIGHT) : null, blur = this.bloom ? make(SCREEN, BLUR) : null, finish = post ? make(SCREEN, FINISH) : null, pick = make(VERTEX, FRAGMENT_PICK, door + '#define PICK\n');
    this.gpu = {
      doors: make(VERTEX, FRAGMENT, door), halves: later(() => make(VERTEX, FRAGMENT, door + '#define HALVES\n')), air: make(AIR, AIR_PAINT), airDoors: make(AIR, AIR_PAINT, door), mark: make(MARK, MARK_PAINT),
      paint: paint(), pick: pick(), sky: sky(), bright: bright?.() ?? null, blur: blur?.() ?? null, finish: finish?.() ?? null,
      quad, none, order, splats, objects, noise, picked: { f, t, w: PICK, h: PICK }, screen: null, half1: null, half2: null, rows: 0, objectRows: 0,
    };
    this.drawn = 0; this.stale = true; this.sortedAt = [Infinity, 0, 0];
  }
  private use(p: Program): void {
    this.gl.useProgram(p.p);
    for (const [name, n] of Object.entries(UNIT)) { const at = p.u[name]; if (at) this.gl.uniform1i(at, n); }
  }
  /** Where the windows are for an eye here, and what light each universe has. */
  private through(eye: Vec3, light: Light): Doors {
    const m = new Float32Array(DOORS * 9), is = new Float32Array(DOORS * 4), mid = new Float32Array(DOORS * 3), way = new Int32Array(32), lights: Light[] = [light, light, light, light, light], skies: { readonly k: number; readonly w: Through }[] = [];
    const near = [...this.windows].filter(([i]) => !this.away[i]).map(([i, w]) => ({ i, w, d: Math.hypot(w.at[0] - eye[0], w.at[1] - eye[1], w.at[2] - eye[2]) })).sort((a, b) => a.d - b.d);
    // One that is out of view hides all that is beyond it, until an order has come without them.
    let out = 0; for (const i of this.windows.keys()) if (!this.gone[i] && this.away[i]) { way[i * 2] = -1; out = 1; }
    near.forEach(({ i, w }, k) => {
      if (k >= DOORS) { way[i * 2] = -1; return; }
      const a: Vec3 = [w.at[0] - eye[0], w.at[1] - eye[1], w.at[2] - eye[2]], c = Math.cos(w.turn), s = Math.sin(w.turn), off = a[0] * s - a[2] * c, face = off < 0 ? -1 : 1, G = Math.abs(off), n: Vec3 = [s * face, 0, -c * face], across = a[0] * c + a[2] * s, [hw, hh] = w.half;
      m.set([(c * G - across * n[0]) / hw, (-a[1] * n[0]) / hh, n[0], 0, G / hh, 0, (s * G - across * n[2]) / hw, (-a[1] * n[2]) / hh, n[2]], k * 9);
      is.set([w.light ? k + 1 : 0, G, shapeOf(w), 1 / Math.min(hw, hh)], k * 4); mid.set(a, k * 3); way[i * 2] = k + 1;
      if (w.light) { lights[k + 1] = w.light; way[i * 2 + 1] = k + 1; skies.push({ k, w }); }
    });
    return { n: Math.min(DOORS, near.length + out), m, is, mid, way, lights, skies: skies.reverse() };
  }
  /**
   * Notes which windows are behind the eye, so that nothing beyond them is put in order or drawn. A window comes back half a radian before it could be seen, which is
   * longer than a new order takes however fast the eye is turned. One that is being stepped through is never away.
   */
  private glance(cam: Camera): void {
    const v = this.view, wide = Math.atan(Math.hypot(1 / v.sx, 1 / v.sy)) + 0.5, least = Math.cos(Math.min(3, wide));
    for (let i = 0; i < 16; i++) {
      const w = this.windows.get(i); let away = this.gone[i]!;
      if (!away && w) {
        const d: Vec3 = [w.at[0] - cam.eye[0], w.at[1] - cam.eye[1], w.at[2] - cam.eye[2]], far = Math.hypot(...d), size = Math.hypot(...w.half);
        // The whole of it is at least so far round: the bearing of its middle, less half of what it fills.
        if (far > size * 1.6 + 1 && Math.acos(Math.max(-1, Math.min(1, -dot(d, v.z) / far))) - Math.asin(size / far) > Math.acos(least)) away = 1;
      }
      if (away !== this.away[i]) { this.away[i] = away; this.stale = true; }
    }
  }
  /** The part of the screen a window may fill, or null when it is out of view. */
  private frameOf(o: Through, w: number, h: number): [number, number, number, number] | null {
    const v = this.view, { at, turn, half } = o, c = Math.cos(turn), s = Math.sin(turn); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = 0;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const d: Vec3 = [at[0] + c * a * half[0] - v.eye[0], at[1] + b * half[1] - v.eye[1], at[2] + s * a * half[0] - v.eye[2]], z = -dot(d, v.z); if (z < 0.02) { behind++; continue; }
      const x = ((dot(d, v.x) * v.sx) / z * 0.5 + 0.5) * w, y = ((dot(d, v.y) * v.sy) / z * 0.5 + 0.5) * h; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (behind === 4) return null; if (behind > 0) return [0, 0, w, h];
    const L = Math.max(0, Math.floor(x0)), B = Math.max(0, Math.floor(y0)), R = Math.min(w, Math.ceil(x1)), T = Math.min(h, Math.ceil(y1)); return R > L && T > B ? [L, B, R - L, T - B] : null;
  }
  private lightUp(p: Program, all: readonly Light[], seconds: number, clip: number, w: number, h: number): void {
    const { gl } = this, three = (name: string, of: (l: Light) => Vec3): void => { const at = p.u[name]; if (at) gl.uniform3fv(at, all.flatMap(of)); }, one = (name: string, of: (l: Light) => number): void => { const at = p.u[name]; if (at) gl.uniform1fv(at, all.map(of)); };
    three('uSun', (l) => unit(l.sun)); three('uSunColour', (l) => l.sunColour); three('uFog', (l) => l.fog); three('uSkyHigh', (l) => l.skyHigh); three('uSkyLow', (l) => l.skyLow); three('uSky', (l) => l.sky); three('uGround', (l) => l.ground);
    one('uWind', (l) => l.wind); one('uFogK', (l) => l.fogK); one('uOwn', (l) => l.own ?? 1);
    if (p.u.uHalves) { const e = all[0]?.beyond; gl.uniform1f(p.u.uHalves, e ? 1 : 0); if (e) gl.uniform3fv(p.u.uEast ?? null, [e.sunColour, e.skyHigh, e.skyLow, e.fog].flat()); }
    // Time is wrapped where every slow wave above has turned many times, so a page left open for days keeps its precision.
    gl.uniform1f(p.u.uTime ?? null, seconds % 7200); gl.uniform1f(p.u.uClip ?? null, clip); gl.uniform2f(p.u.uSize ?? null, w, h);
  }
  private stand(p: Program): void {
    const { gl } = this, { eye, x, y, z, sx, sy } = this.view, near = 0.05, far = 2000;
    gl.uniformMatrix4fv(p.u.uView ?? null, false, [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
    gl.uniformMatrix4fv(p.u.uProj ?? null, false, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
  }
  private aim(p: Program, l: Light, doors: Doors, seconds: number, clip: number, w: number, h: number): void {
    const { gl } = this, { eye } = this.view, cut = p.u.uDoor !== undefined;
    this.lightUp(p, cut ? (l.beyond ? [...doors.lights, l.beyond] : doors.lights) : [l], seconds, clip, w, h); this.stand(p);
    gl.uniform4fv(p.u.uUniverse ?? null, this.universes);
    if (cut) { gl.uniformMatrix3fv(p.u.uDoor!, false, doors.m); gl.uniform4fv(p.u.uDoorIs ?? null, doors.is); gl.uniform3fv(p.u.uDoorAt ?? null, doors.mid); gl.uniform2iv(p.u.uWay ?? null, doors.way); }
    // The lamps that matter most from here. The last of them fades as the next one gains on it, so none switches on or off. By day a lamp is lost in the light.
    const at = new Float32Array(LAMPS * 4), colour = new Float32Array(LAMPS * 4), near2 = [l, ...doors.skies.map(({ k }) => doors.lights[k + 1]!)].flatMap((from, n) => {
      const slot = n === 0 ? 0 : doors.skies[n - 1]!.k + 1, dim = 1 - 0.6 * smooth(0.45, 1.3, bright(from.sky) + 0.6 * bright(from.sunColour));
      return from.lamps.flatMap((o) => { const on = this.lit(o); return on ? [{ at: on.at, k: on.k * dim, o, slot, d: Math.hypot(on.at[0] - eye[0], on.at[1] - eye[1], on.at[2] - eye[2]) - o.radius }] : []; });
    }).sort((a, b) => a.d - b.d), next = near2[LAMPS]?.d ?? Infinity;
    near2.slice(0, LAMPS).forEach(({ at: on, k: own, o, slot, d }, i) => { const k = own * Math.min(1, (next - d) / 3); at.set([on[0], on[1], on[2], o.radius], i * 4); colour.set([o.colour[0] * k, o.colour[1] * k, o.colour[2] * k, slot], i * 4); });
    gl.uniform4fv(p.u.uLamp ?? null, at); gl.uniform4fv(p.u.uLampColour ?? null, colour);
  }
  /** Where a lamp is now and how much of it is left: one that belongs to an object follows it. */
  private lit(o: Lamp): { readonly at: Vec3; readonly k: number } | null {
    if (o.obj === undefined) return { at: o.at, k: 1 };
    if (o.obj >= this.hide.length || this.hide[o.obj]) return null;
    const x = this.xf, i = o.obj * 12, d = o.obj * OBJECT_FLOATS, on = (r: number): number => x[i + r]! * o.at[0] + x[i + r + 1]! * o.at[1] + x[i + r + 2]! * o.at[2] + x[i + r + 3]!;
    return { at: [on(0), on(4), on(8)], k: Math.max(0, 1 - this.objects[d + 12]!) * Math.min(1, this.objects[d + 13]!) };
  }
  /** What is drawn by itself, farthest first, and how far off each belongs. */
  private among(gpu: Gpu, eye: Vec3, here: Light, doors: Doors, seconds: number, w: number, h: number): { readonly far: number; readonly draw: () => void }[] {
    const { gl, spot } = this, out: { far: number; draw: () => void }[] = [];
    if (spot && spot.strength > 0) {
      const d: Vec3 = [spot.at[0] - eye[0], spot.at[1] - eye[1], spot.at[2] - eye[2]];
      // It stands on ground that is painted in strokes metres long, so it goes in a little nearer than it is, or they would cover its foot.
      const put = (ring: 0 | 1, far: number): void => { out.push({ far, draw: () => { const p = gpu.mark(); this.use(p); this.stand(p); gl.uniform2f(p.u.uSize ?? null, w, h); gl.uniform1f(p.u.uTime ?? null, seconds % 7200); gl.uniform3f(p.u.uFoot ?? null, ...d); gl.uniform1f(p.u.uTall ?? null, spot.tall); gl.uniform1i(p.u.uRing ?? null, ring); gl.uniform4f(p.u.uColour ?? null, ...spot.colour, spot.strength); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1); } }); };
      put(1, Math.max(0.3, Math.hypot(...d) - 3)); put(0, Math.max(0.3, Math.hypot(...d) - 2.5));
    }
    for (const [i, air] of this.airs) {
      const kind = AIRS[air.kind], much = air.amount ?? 1, way = doors.way[i * 2]!, l = doors.lights[doors.way[i * 2 + 1]!] ?? here, there = this.universes[i * 4 + 3]!; if (!kind || way < 0 || there <= 0 || much <= 0) continue;
      const [type, down, blown, own, many] = kind, z = this.view.z, day = bright(l.sky) + 0.45 * bright(l.sunColour), tone: Vec3 = type === 4 ? mix3(l.fog, [1, 1, 1], 0.12) : type === 3 ? own : [own[0] * (l.sky[0] + 0.4 * l.sunColour[0]), own[1] * (l.sky[1] + 0.4 * l.sunColour[1]), own[2] * (l.sky[2] + 0.4 * l.sunColour[2])];
      const fall: Vec3 = [0.8 * blown * l.wind + 0.05, -down, 0.5 * blown * l.wind + 0.03], roofs = type === 4 ? [] : [...(air.roofs ?? [])].sort((a, b) => Math.hypot(a.at[0] - eye[0], a.at[2] - eye[2]) - Math.hypot(b.at[0] - eye[0], b.at[2] - eye[2])).slice(0, ROOFS), roof = new Float32Array(ROOFS * 4), roofIs = new Float32Array(ROOFS * 4);
      roofs.forEach((r, k) => { roof.set([r.at[0] - eye[0], r.at[1] - eye[1], r.at[2] - eye[2], 1], k * 4); roofIs.set([Math.cos(r.turn), Math.sin(r.turn), r.half[0], r.half[1]], k * 4); });
      BLOCKS.forEach(([ahead, half, far], b) => {
        const n = Math.round(many[b]! * much * there); if (n === 0) return;
        // Whole blocks gone by are left out here, where numbers are long, so an hour of rain is as steady as a minute.
        const c: Vec3 = [-z[0] * ahead, -z[1] * ahead, -z[2] * ahead], rate = seconds * (1 + 0.13 * (b - 1)), wrap = (k: 0 | 1 | 2): number => { const v = (fall[k] * rate - eye[k] - c[k] + half) % (2 * half); return v < 0 ? v + 2 * half : v; };
        out.push({ far, draw: () => {
          const p = doors.n > 0 ? gpu.airDoors() : gpu.air(); this.use(p); this.stand(p);
          gl.uniform2f(p.u.uSize ?? null, w, h); gl.uniform1f(p.u.uTime ?? null, seconds % 7200); gl.uniform3f(p.u.uShift ?? null, wrap(0), wrap(1), wrap(2)); gl.uniform3f(p.u.uCentre ?? null, ...c); gl.uniform3f(p.u.uFall ?? null, ...fall); gl.uniform1f(p.u.uHalf ?? null, half);
          gl.uniform3f(p.u.uColour ?? null, ...(type === 1 && day < 0.5 ? mix3(tone, [0.5, 0.55, 0.65], 0.2) : tone)); gl.uniform1f(p.u.uFloor ?? null, (air.floor ?? -1e6) - eye[1]); gl.uniform1i(p.u.uKind ?? null, type); gl.uniform4fv(p.u.uRoof ?? null, roof); gl.uniform4fv(p.u.uRoofIs ?? null, roofIs);
          if (doors.n > 0) { gl.uniformMatrix3fv(p.u.uDoor ?? null, false, doors.m); gl.uniform4fv(p.u.uDoorIs ?? null, doors.is); gl.uniform2i(p.u.uWay ?? null, way, 0); }
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        } });
      });
    }
    return out.sort((a, b) => b.far - a.far);
  }
  /** How many of the splats, in the order they are drawn, are farther from the eye than this. */
  private beyond(eye: Vec3, far: number): number {
    const c = this.cloud, o = this.inHand; let a = 0, b = Math.min(this.drawn, o.length); if (!c) return 0;
    while (a < b) {
      const m = (a + b) >> 1, i = o[m]! * 3, k = c.obj[o[m]!]! * 12, x = this.xf, at = (r: number): number => x[k + r]! * c.pos[i]! + x[k + r + 1]! * c.pos[i + 1]! + x[k + r + 2]! * c.pos[i + 2]! + x[k + r + 3]!;
      if (Math.hypot(at(0) - eye[0], at(4) - eye[1], at(8) - eye[2]) > far) a = m + 1; else b = m;
    }
    return a;
  }
  private look(cam: Camera): void {
    const z = unit([cam.eye[0] - cam.at[0], cam.eye[1] - cam.at[1], cam.eye[2] - cam.at[2]]), x = unit(cross(Math.abs(z[1]) > 0.9999 ? [0, 0, -1] : [0, 1, 0], z)), sy = 1 / Math.tan(cam.fov / 2);
    this.view = { eye: cam.eye, x, y: cross(z, x), z, sx: (sy * this.canvas.height) / this.canvas.width, sy, ready: true };
  }
  /** Sends what has changed since the last frame, in whole rows. */
  private send(gpu: Gpu): void {
    const { gl } = this, per = TEXELS / 2, rows = this.words.length / (TEXELS * 4);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (rows > 0 && gpu.rows !== rows) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gpu.splats); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, TEXELS, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, this.words); gpu.rows = rows; }
    else if (this.dirty[1] > this.dirty[0]) {
      const a = Math.floor(this.dirty[0] / per), b = Math.ceil(this.dirty[1] / per);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gpu.splats); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a, TEXELS, b - a, gl.RGBA_INTEGER, gl.UNSIGNED_INT, this.words.subarray(a * per * WORDS, b * per * WORDS));
    }
    this.dirty = [0, 0];
    const wide = OBJECTS_WIDE * 8, tall = this.hide.length / OBJECTS_WIDE;
    if (gpu.objectRows !== tall) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gpu.objects); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, tall, 0, gl.RGBA, gl.FLOAT, this.objects); gpu.objectRows = tall; }
    else if (this.objectsDirty[1] > this.objectsDirty[0]) {
      const a = Math.floor(this.objectsDirty[0] / OBJECTS_WIDE), b = Math.ceil(this.objectsDirty[1] / OBJECTS_WIDE), row = OBJECTS_WIDE * OBJECT_FLOATS;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gpu.objects); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a, wide, b - a, gl.RGBA, gl.FLOAT, this.objects.subarray(a * row, b * row));
    }
    this.objectsDirty = [0, 0];
    if (this.order) { gl.bindBuffer(gl.ARRAY_BUFFER, gpu.order); gl.bufferData(gl.ARRAY_BUFFER, this.order, gl.DYNAMIC_DRAW); this.drawn = this.order.length; this.inHand = this.order; this.order = null; }
  }

  // ── order ──

  /** Asks for a new order when the eye or anything else has moved. A jump, or no worker, is sorted here and now. */
  private sort(eye: Vec3): void {
    const c = this.cloud; if (!c || !this.packedTo) return;
    const [x, y, z] = eye, moved = Math.hypot(x - this.sortedAt[0], y - this.sortedAt[1], z - this.sortedAt[2]);
    if (!this.stale && moved < 0.03) return;
    const jump = !(moved < 4) || (!this.drawn && !this.order);
    if (this.asked && performance.now() - this.asked > 2000) this.dismiss();   // it was blocked, or it died
    if (this.worker && !jump) {
      if (this.asked) return;
      this.asked = performance.now();
      this.worker.postMessage({ n: this.packedTo, x, y, z, xf: this.xf, hide: this.hide, gone: this.away, fore: this.fore, epoch: this.epoch });
    } else {
      const t = performance.now(), input: SortInput = { pos: c.pos, obj: c.obj, uni: c.uni, n: this.packedTo, xf: this.xf, hide: this.hide, gone: this.away, fore: this.fore, x, y, z };
      this.order = this.sorter(input); this.sortMs = performance.now() - t;
      if (this.asked) this.epoch++;                                            // whatever the worker is about to say is older than this
    }
    this.sortedAt = eye; this.stale = false;
  }
  private dismiss(): void { this.worker?.terminate(); this.worker = null; this.asked = 0; }
  /** Starts the worker from text. Some hosts forbid that; then sorting stays on this thread. */
  private hire(): void {
    const text = 'const __name=(f)=>f;const sort=(' + makeSorter.toString() + ')();let P=new Float32Array(0),O=new Uint16Array(0),U=new Uint8Array(0);'
      + 'const room=(a,n)=>{if(a.length>=n)return a;const b=new a.constructor(Math.ceil(n*1.5));b.set(a);return b;};'
      + 'onmessage=(e)=>{const m=e.data;if(m.pos){P=room(P,m.from*3+m.pos.length);O=room(O,m.from+m.obj.length);U=room(U,m.from+m.uni.length);P.set(m.pos,m.from*3);O.set(m.obj,m.from);U.set(m.uni,m.from);return;}'
      + 'const t=performance.now(),r=sort({pos:P,obj:O,uni:U,n:m.n,xf:m.xf,hide:m.hide,gone:m.gone,fore:m.fore,x:m.x,y:m.y,z:m.z}).slice();postMessage({order:r,ms:performance.now()-t,epoch:m.epoch},[r.buffer]);};';
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' })), w = new Worker(url);
      w.onmessage = (e: MessageEvent<{ readonly order: Uint32Array; readonly ms: number; readonly epoch: number }>): void => {
        URL.revokeObjectURL(url);
        this.asked = 0; if (e.data.epoch === this.epoch) { this.order = e.data.order; this.sortMs = e.data.ms; } else this.stale = true;
      };
      w.onerror = (e): void => { e.preventDefault(); this.dismiss(); this.stale = true; };
      this.worker = w;
    } catch { this.worker = null; }
  }
}
