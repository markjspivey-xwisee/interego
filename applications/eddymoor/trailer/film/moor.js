import { T, U, R, RW, RH, V2, V3, V4, shader, quad, pass, rt, clamp, rng, ground, hex } from './core.js';
export const scene = new T.Scene(), cam = new T.PerspectiveCamera(36, RW / RH, .08, 700);
export const M = { // knobs a shot can turn
  uLine: { value: 1 }, uFlow: { value: 1 }, uReveal: { value: V4(0, 0, 999, 10) }, uRn: { value: 0 }, uR: { value: Array.from({ length: 6 }, () => V4(0, 0, 0, 0)) }, uRC: { value: Array.from({ length: 6 }, () => V3(0, 0, 0)) },
  uBn: { value: 0 }, uB: { value: Array.from({ length: 14 }, () => V4(0, 0, 0, 0)) }, uMinor: { value: .8 }, uGround: { value: 1 }, uFlat: { value: 0 },
};
// ── terrain: a fan of ground that is finest under the lens ──
const NA = 380, NR = 330, tg = new T.BufferGeometry(); { const p = new Float32Array((NA + 1) * (NR + 1) * 3), ix = new Uint32Array(NA * NR * 6); let k = 0; for (let r = 0; r <= NR; r++) for (let a = 0; a <= NA; a++) { p[k++] = a / NA; p[k++] = r / NR; p[k++] = 0; } k = 0; for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) { const i = r * (NA + 1) + a; ix[k++] = i; ix[k++] = i + 1; ix[k++] = i + NA + 1; ix[k++] = i + 1; ix[k++] = i + NA + 2; ix[k++] = i + NA + 1; } tg.setAttribute('position', new T.BufferAttribute(p, 3)); tg.setIndex(new T.BufferAttribute(ix, 1)); }
export const fan = { uFan: { value: V4(0, 1.2, 0, 0) }, uFanC: { value: V3(0, 0, 0) } };
export const LINES = `
uniform float uLine,uFlow,uMinor; uniform vec4 uReveal; uniform int uRn; uniform vec4 uR[6]; uniform vec3 uRC[6];
vec3 lines(vec3 P,float hs,float fade){ float w=fwidth(hs)+1e-5; float a=hs/uMinor, b=a/5.;
 float da=abs(fract(a-.5)-.5)*uMinor/w, db=abs(fract(b-.5)-.5)*uMinor*5./w; float la=(1.-smoothstep(.35,1.35,da))*smoothstep(.5,.12,w/uMinor), lb=1.-smoothstep(.8,2.0,db); lb*=smoothstep(.5,.12,w/uMinor/5.);
 float ha=exp(-da*.22)*smoothstep(.5,.1,w/uMinor)*.10, fl=pow(n2(P.xz*.11+vec2(uT*.35,-uT*.22)*uFlow),3.)*3.2+.22+1.6*pow(n2(vec2(floor(a+.5)*7.3,atan(P.z,P.x)*9.-uT*.9*uFlow)),6.);
 float rv=1.-smoothstep(uReveal.z-uReveal.w,uReveal.z,length(P.xz-uReveal.xy)); float ed=exp(-pow((length(P.xz-uReveal.xy)-uReveal.z+uReveal.w)/uReveal.w*2.,2.))*step(uReveal.z,900.);
 return uLineC*(la*.62+lb*1.25+ha)*(fl+ed*3.)*rv*uLine*fade; }
vec3 rings(vec3 P){vec3 c=vec3(0.);for(int i=0;i<uRn;i++){float d=length(P.xz-uR[i].xy)-uR[i].z;float w=.05+uR[i].z*.035;c+=uRC[i]*uR[i].w*(exp(-d*d/(w*w))+.22*exp(-abs(d)*1.6)*step(d,0.));}return c;}
`;
export const terrain = new T.Mesh(tg, shader(`uniform vec4 uFan;uniform vec3 uFanC;varying vec3 vP;varying float vS;void main(){float r=uFan.z+(uFan.w-uFan.z)*pow(position.y,3.4);float a=uFan.x+(position.x-.5)*uFan.y;vec2 p=uFanC.xz+vec2(sin(a),-cos(a))*r;vec4 h=hAt(p);vP=vec3(p.x,h.r,p.y);vS=h.g;vec3 w=vP;if(uFlip>.5)w.y=2.*uWL-w.y;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
  LINES + `varying vec3 vP;varying float vS;uniform int uBn;uniform vec4 uB[14];uniform float uGround;
 void main(){ if(uPass>.5){gl_FragColor=vec4(gl_FragCoord.z*100.,0.,0.,1.);return;}
 vec2 p=vP.xz;float e=.3;vec4 h0=hAt(p);float hx=hAt(p+vec2(e,0.)).r-hAt(p-vec2(e,0.)).r,hz=hAt(p+vec2(0.,e)).r-hAt(p-vec2(0.,e)).r;
 float s=length(vP-uEye0),near=smoothstep(45.,4.,s);vec3 N=normalize(vec3(-hx/(2.*e),1.,-hz/(2.*e)));
 float a=n2(p*3.1),b=n2(p*9.7+4.),c=n2(p*27.);N=normalize(N+near*vec3(a-.5+.6*(b-.5)+.4*(c-.5),0.,n2(p*3.1+31.)-.5+.6*(n2(p*9.7+9.)-.5)+.4*(n2(p*27.+3.)-.5))*.9);
 float ty=h0.a,m=n2(p*.42)*.6+a*.4; vec3 grass=mix(vec3(.030,.058,.034),vec3(.075,.092,.040),m),ling=mix(vec3(.050,.030,.052),vec3(.115,.055,.095),b),peat=vec3(.020,.026,.020),rock=mix(vec3(.07,.078,.076),vec3(.16,.165,.155),b*c+.3*a);
 vec3 al=mix(grass,ling,smoothstep(.42,.55,ty+(a-.5)*.18)); al=mix(al,peat,smoothstep(.31,.2,ty+(a-.5)*.1)*.8); al=mix(al,rock,smoothstep(.60,.70,ty+(m-.5)*.35)*.85); al=mix(al,rock*.9,smoothstep(.82,.62,normalize(vec3(-hx/(2.*e),1.,-hz/(2.*e))).y));
 al=mix(al,vec3(.022,.026,.022),smoothstep(.05,.24,h0.b)); al*=.72+.56*mix(.5,c*b*2.,near);
 float ao=mix(1.,.62+.6*b,near); for(int i=0;i<uBn;i++){vec2 d=p-uB[i].xy;ao*=1.-uB[i].w*exp(-dot(d,d)/(uB[i].z*uB[i].z));}
 vec3 col=lit(al*uGround,N,vP,.04+.35*smoothstep(.06,.25,h0.b),18.,.35,.0,ao);
 float wet=smoothstep(.24,.12,h0.b); col+=lines(vP,vS,wet)*uGlow; col+=rings(vP);
 if(uSurgeG>0.){float g=surgeAt(p+vec2(a-.5,b-.5)*2.5);col+=uSurgeC*uSurgeG*g*(.35+1.3*a*b+.9*c*near);}
 put(fogIt(col,vP),vP);}`, { ...fan, ...M })); terrain.frustumCulled = false; terrain.renderOrder = 5; scene.add(terrain);

// ── water: a sheet with the shore echoed inwards, as on the chart ──
export const mirror = rt(RW >> 1, RH >> 1, T.HalfFloatType, { depthBuffer: true });
const wg = new T.PlaneGeometry(256, 220, 1, 1); wg.rotateX(-Math.PI / 2);
export const water = new T.Mesh(wg, shader(`varying vec3 vP;varying vec4 vC;void main(){vP=vec3(position.x,uWL,position.z);vC=projectionMatrix*viewMatrix*vec4(vP,1.);gl_Position=vC;}`,
  LINES + `varying vec3 vP;varying vec4 vC;uniform sampler2D uMir;uniform float uMirOn,uRipple;uniform vec4 uDrop;
 void main(){ if(uPass>.5)discard; vec4 h=hAt(vP.xz); if(h.r>uWL+.02)discard; vec2 p=vP.xz; float s=length(vP-uEye0),nr=smoothstep(90.,3.,s);
 vec2 q=p*1.1+vec2(uT*.22,uT*.13),q2=p*3.7-vec2(uT*.31,-uT*.4); vec2 g=(vec2(n2(q)-n2(q+vec2(.35,0.)),n2(q)-n2(q+vec2(0.,.35)))*.6+vec2(n2(q2)-n2(q2+vec2(.3,0.)),n2(q2)-n2(q2+vec2(0.,.3)))*.32)*uRipple*nr;
 if(uDrop.w>0.){vec2 d=p-uDrop.xy;float r=length(d)+1e-3;float k=sin((r-uDrop.z)*7.)*exp(-pow((r-uDrop.z*.62)/(uDrop.z*.4+.3),2.))*uDrop.w;g+=d/r*k*.30;}
 vec3 N=normalize(vec3(g.x,1.,g.y)),V=normalize(uEye0-vP);float f=.03+.97*pow(1.-max(dot(N,V),0.),4.);
 vec3 r=reflect(-V,N);r.y=abs(r.y);vec3 rc=skyCol(r)*1.15; if(uMirOn>.5){vec2 sc=vC.xy/vC.w*.5+.5+N.xz*vec2(.35,.22);vec4 m=textureLod(uMir,clamp(sc,.001,.999),0.);rc=m.rgb;}
 vec3 L=uMoonDir;float sp=pow(max(dot(normalize(L+V),N),0.),260.)*7.+pow(max(dot(normalize(L+V),N),0.),40.)*.25;
 vec3 c=mix(vec3(.004,.014,.018),rc,clamp(f*1.05,0.,1.))+uMoonCol*sp; for(int i=0;i<uLN;i++){vec3 d=uL[i].xyz-vP;float r2=dot(d,d);vec3 l=d/sqrt(r2);float at=1./(.5+r2)*smoothstep(uL[i].w,0.,sqrt(r2));c+=uLC[i]*at*(.10+3.5*pow(max(dot(normalize(l+V),N),0.),70.));}
 float dd=uWL-h.g,w=fwidth(dd)+1e-4,k=abs(fract(dd/.42)-.5);float ln=0.;for(int i=0;i<4;i++){float lv=.12+float(i)*.34;ln+=(1.-smoothstep(.6,1.8,abs(dd-lv+g.x*.25)/w))*(1.-float(i)*.21);}
 c+=uLineC*vec3(.8,1.05,1.15)*ln*.42*uLine*uGlow*(.4+1.4*n2(p*.5+uT*.3)); if(uSurgeG>0.)c+=uSurgeC*uSurgeG*surgeAt(p)*.25;
 put(fogIt(c,vP),vP);}`, { ...M, uMir: { value: mirror.texture }, uMirOn: { value: 0 }, uRipple: { value: 1 }, uDrop: { value: V4(0, 0, 0, 0) } })); water.frustumCulled = false; water.renderOrder = 6; scene.add(water);

// ── sky ──
export const sky = new T.Mesh(new T.PlaneGeometry(2, 2), shader(`varying vec3 vD;uniform mat4 uInv;void main(){vec4 p=uInv*vec4(position.xy,1.,1.);vD=p.xyz/p.w-uEye0;if(uFlip>.5)vD.y=-vD.y;gl_Position=vec4(position.xy,.99999,1.);}`,
  `varying vec3 vD;uniform float uStars,uMoonSz,uCloud;void main(){if(uPass>.5)discard;vec3 d=normalize(vD);if(uFlip>.5)d.y=abs(d.y);vec3 c=skyCol(d);float up=smoothstep(-.02,.2,d.y);
 vec2 cp=d.xz/(max(d.y,.0)+.16);float cl=fbm2(cp*1.25+vec2(uT*.012,uT*.004));cl=smoothstep(.42,.86,cl+.10*n2(cp*6.));float m=max(dot(d,uMoonDir),0.);
 vec3 s3=d*230.;vec3 id=floor(s3);float r=h13(id);vec3 o=fract(s3)-.5;float st=smoothstep(.9965,1.,r)*exp(-dot(o,o)*18.)*(.6+.4*sin(uT*2.+r*900.));c+=vec3(.75,.9,1.)*st*uStars*up*(1.-cl)*5.;
 float ang=acos(min(m,1.)),disc=smoothstep(uMoonSz,uMoonSz*.965,ang);vec3 t=normalize(cross(uMoonDir,vec3(0.,1.,0.)));vec2 mp=vec2(dot(d,t),dot(d,cross(t,uMoonDir)))/uMoonSz;float mar=fbm2(mp*1.9+5.);
 c=mix(c,uMoonCol*(1.35-.85*smoothstep(.35,.7,mar))*(1.-.35*dot(mp,mp))*1.6,disc*(1.-cl*.55)); vec3 cc=uSkyHor*.55+uMoonCol*(.03+.16*pow(m,7.)+.30*pow(m,60.));c=mix(c,cc,cl*.72*uCloud*up);
 gl_FragColor=vec4(c,600.);}`, { uInv: { value: new T.Matrix4() }, uStars: { value: 1 }, uMoonSz: { value: .035 }, uCloud: { value: 1 } }, { depthWrite: false, depthFunc: T.LessEqualDepth })); sky.frustumCulled = false; sky.renderOrder = 9; scene.add(sky);

// ── grass, cotton-grass and reeds: they stay where they grow while the lens moves over them ──
const NG = 70000, gg = new T.InstancedBufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, -.36, .5, 0, .36, .5, 0, 0, 1, 0]), 3)); gg.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]); { const a = new Float32Array(NG * 4), r = rng(5); for (let i = 0; i < NG * 4; i++) a[i] = r(); gg.setAttribute('aR', new T.InstancedBufferAttribute(a, 4)); }
export const grass = new T.Mesh(gg, shader(`attribute vec4 aR;uniform float uGR,uGH;uniform vec3 uGC;uniform vec4 uPush[4];varying vec3 vP,vN;varying vec4 vK;
 void main(){vec2 o=uGC.xz;vec2 p=mod(aR.xy*2.*uGR-o+uGR,2.*uGR)-uGR+o; vec4 h=hAt(p);float cl=n2(p*.55);float cot=step(.978,aR.w)*step(.40,cl)*step(h.b,.02)*step(.78,uGH);float H=(.16+.62*aR.z*aR.z*cl+.16*aR.z)*uGH*smoothstep(.72,.58,h.a+.1*(aR.w-.5));H=mix(H,.55+.3*aR.z,cot*.9);
 float d=length(p-uEye0.xz);H*=smoothstep(uGR,uGR*.72,length(p-o))*step(h.b,.16)*smoothstep(.12,.9,length(p-uEye0.xz)); float a=aR.w*6.283; vec3 P=position; float t=P.y;
 float w=(.012+.012*aR.z)*(1.+d*.055); if(cot>.5)w=mix(.010+d*.0016,.055,smoothstep(.62,.72,t)); vec2 dir=vec2(cos(a),sin(a));
 float g=n2(p*.16+vec2(uT*.55,uT*.2)*sign(uWind));vec2 wd=vec2(.9,.35)*uWind*(.12+.55*g*g+.05*sin(uT*3.1+aR.x*40.+p.x)); vec2 b=(dir*(.12+.25*aR.y)+wd)*t*t*H; 
 for(int i=0;i<4;i++){vec2 q=p-uPush[i].xy;float r=length(q);b+=q/(r+.01)*uPush[i].w*exp(-pow((r-uPush[i].z)/1.4,2.))*t*H;}
 vec3 W=vec3(p.x+b.x+dir.y*P.x*w*2.,h.r-.02+t*H*(1.-.35*dot(b,b)/(H*H+.01)),p.y+b.y-dir.x*P.x*w*2.); vN=normalize(vec3(dir.x*.6+b.x,.75,dir.y*.6+b.y)); vP=W; vK=vec4(t,cot,aR.w,h.a); if(uFlip>.5)W.y=2.*uWL-W.y; gl_Position=H<.02?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(W,1.);}`,
  `varying vec3 vP,vN;varying vec4 vK;uniform float uGround;void main(){if(uPass>.5)discard;float t=vK.x;vec3 a=mix(vec3(.026,.045,.024),mix(vec3(.10,.125,.050),vec3(.155,.130,.062),vK.z),t);a=mix(a,mix(vec3(.05,.03,.05),vec3(.20,.085,.155),t),smoothstep(.44,.56,vK.w)*step(.35,fract(vK.z*17.)));a=mix(a,mix(a,vec3(.85,.86,.80),smoothstep(.6,.72,t)),vK.y);
 vec3 N=normalize(vN);vec3 c=lit(a*uGround,N,vP,.03,14.,.35,1.35*t,.28+.8*t); if(uSurgeG>0.)c+=uSurgeC*uSurgeG*surgeAt(vP.xz)*(.12+.5*t)*.6; put(fogIt(c,vP),vP);}`, { ...M, uGR: { value: 16 }, uGH: { value: 1 }, uGC: { value: V3(0, 0, 0) }, uPush: { value: Array.from({ length: 4 }, () => V4(0, 0, 0, 0)) } })); grass.frustumCulled = false; grass.renderOrder = 3; scene.add(grass);

// ── the Draw itself: motes carried by the current ──
const NP = 9000, pg = new T.InstancedBufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); pg.setIndex([0, 1, 2, 1, 3, 2]); { const a = new Float32Array(NP * 4), r = rng(9); for (let i = 0; i < NP * 4; i++) a[i] = r(); pg.setAttribute('aR', new T.InstancedBufferAttribute(a, 4)); }
export const motes = () => { const m = new T.Mesh(pg.clone(), shader(`attribute vec4 aR;uniform float uPT,uPS,uPB,uPH,uPV,uPA,uPK,uPL;uniform vec3 uPC;uniform vec2 uPF;uniform float uPR;uniform int uPM;varying vec2 vQ;varying float vB;varying float vW;
 vec3 at(float T0){float T=T0*(.35+.9*aR.z);
  if(uPM==0){vec2 p=aR.xy*2.*uPR+uPF*T;p+=1.5*vec2(sin(p.y*.23+T*.5+aR.w*6.),cos(p.x*.21-T*.4+aR.z*9.));p=mod(p-uPC.xz+uPR,2.*uPR)-uPR+uPC.xz;vec2 q=p-uPC.xz;p+=q*uPA/(dot(q,q)+.5);float h=max(hAt(p).r,uWL);return vec3(p.x,h+.06+uPH*aR.w*aR.w*aR.w+.12*sin(T*1.3+aR.x*20.),p.y);}
  if(uPM==1){float r=mix(uPR*(.15+aR.x),.10+.42*aR.y*aR.y,uPV);float a=aR.w*6.283+T0*(.8+1.9/(r+.45))+uPV*4.;float y=mix(aR.z*aR.z*.5,aR.z*uPH,uPV);return vec3(uPC.x+cos(a)*r,0.,uPC.z+sin(a)*r)+vec3(0.,mix(hAt(uPC.xz+vec2(cos(a),sin(a))*r).r,uPC.y,uPV)+y+.05,0.);}
  float l=fract(aR.x+T0*(.10+.12*aR.z));float r=uPR*sqrt(aR.y)*(1.+l*uPV);float a=aR.w*6.283+l*2.;return vec3(uPC.x+cos(a)*r+uPF.x*l*4.,uPC.y+l*uPH,uPC.z+sin(a)*r+uPF.y*l*4.);}
 void main(){if(aR.y*.999+fract(aR.w*91.)*.001>uPK&&uPM!=2||(uPM==2&&aR.z>uPK)){gl_Position=vec4(2.,2.,2.,1.);return;}vec3 A=at(uPT),B=at(uPT+.05*uPL);if(distance(A,B)>1.5)B=A;if(uFlip>.5){A.y=2.*uWL-A.y;B.y=2.*uWL-B.y;}
 vec4 a=projectionMatrix*viewMatrix*vec4(A,1.),b=projectionMatrix*viewMatrix*vec4(B,1.);if(a.w<.12){gl_Position=vec4(2.,2.,2.,1.);return;}vec2 asp=vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.);vec2 d=(b.xy/max(b.w,.1)-a.xy/a.w)*asp;float L=min(length(d),.35);vec2 n=L>1e-5?d/length(d):vec2(1.,0.);
 float sz=uPS*(.5+aR.z)*projectionMatrix[1][1]/a.w,mn=1.4/402.,s=max(sz,mn);vec2 o=n*(position.x*(s+L*.5))+vec2(-n.y,n.x)*position.y*s;vQ=position.xy;vW=a.w;float tw=.55+.45*sin(uT*(1.+3.*aR.x)+aR.w*50.);float fd=smoothstep(.12,.9,a.w)*exp(-a.w*uFogD*1.1);
 if(uPM==2){float l=fract(aR.x+uPT*(.10+.12*aR.z));fd*=smoothstep(0.,.12,l)*smoothstep(1.,.5,l);} vB=uPB*tw*fd*min(1.,pow(sz/mn,2.))*s/(s+L*.35); gl_Position=vec4(a.xy+o/asp*a.w,a.z,a.w);}`,
  `varying vec2 vQ;varying float vB;varying float vW;uniform vec3 uPCol;void main(){if(uPass>.5)discard;float r=dot(vQ,vQ);if(r>1.)discard;float g=exp(-r*4.)-.018;gl_FragColor=vec4(uPCol*vB*g+vec3(1.)*vB*exp(-r*14.)*.5,0.);}`,
  { uPT: { value: 0 }, uPS: { value: .022 }, uPB: { value: 1 }, uPH: { value: 2 }, uPV: { value: 0 }, uPA: { value: 0 }, uPK: { value: 1 }, uPL: { value: 1 }, uPC: { value: V3(0, 0, 0) }, uPF: { value: V2(1, .3) }, uPR: { value: 20 }, uPM: { value: 0 }, uPCol: { value: hex('#7fe0b4') } },
  { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor })); m.frustumCulled = false; m.renderOrder = 20; scene.add(m); m.P = Object.fromEntries(Object.entries(m.material.uniforms).filter(([k]) => k.startsWith('uP') && k !== 'uPass')); return m; };

// ── the camera, shadow, exposure of several instants, then the lens ──
const colRT = rt(RW, RH, T.HalfFloatType, { depthBuffer: true }), acc = rt(RW, RH, T.FloatType), shRT = rt(1536, 1536, T.FloatType, { depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), shCam = new T.OrthographicCamera(-20, 20, 20, -20, .1, 160);
const noSh = new T.DataTexture(new Float32Array([0]), 1, 1, T.RedFormat, T.FloatType); noSh.needsUpdate = true; U.uShadow.value = shRT.texture;
export const lens = { focus: 8, ap: 0, expo: 1, sat: 1.06, tint: V3(1, 1, 1), lift: V3(0, 0, 0), con: 1.45, bloom: .55, fogA: .02, fogH: 1.6, fogC: V3(.5, .8, .8), fogG: 1, rays: 0, fade: 1, white: 0, vig: 1, grain: .75, ca: 1, flash: V3(0, 0, 0), shR: 16, shC: V3(0, 0, 0), sub: 3, shutter: .5, streak: .12, title: 0, titleA: 0, mir: false };
const addM = quad('uniform sampler2D a;uniform float k;void main(){gl_FragColor=textureLod(a,u,0.)*k;}', { a: { value: colRT.texture }, k: { value: 1 } }, { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneFactor });
export function setCam(p, at, fov = 36, roll = 0) { cam.position.copy(p); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.fov = fov; cam.lookAt(at); if (roll) { cam.up.set(0, 1, 0); cam.lookAt(at); cam.rotateZ(roll); } cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
function aim(jx, jy) {
  cam.setViewOffset(RW, RH, jx, jy, RW, RH); cam.updateMatrixWorld(); U.uEye0.value.copy(cam.position); const f = V3(0, 0, -1).applyQuaternion(cam.quaternion); U.uFwd.value.copy(f);
  const up = Math.abs(f.y) > .8 ? V3(0, 1, 0).applyQuaternion(cam.quaternion) : f, yaw = Math.atan2(up.x, -up.z), hw = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect), hi = Math.max(0, cam.position.y - ground(cam.position.x, cam.position.z)), steep = Math.abs(f.y);
  const wide = steep > .55 || hi > 60, w = wide ? Math.PI * 2 : (hw * 2 + .5 + steep * 2.2); fan.uFan.value.set(yaw, Math.min(w, Math.PI * 2), .02, wide ? Math.max(260, hi * 2.4) : 330); fan.uFanC.value.copy(cam.position);
  sky.material.uniforms.uInv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
}
function shadow() { const r = lens.shR, c = lens.shC, L = U.uMoonDir.value; Object.assign(shCam, { left: -r, right: r, top: r, bottom: -r, far: 100 }); shCam.position.copy(c).addScaledVector(L, 50); shCam.up.set(0, 1, 0); shCam.lookAt(c); shCam.updateProjectionMatrix(); shCam.updateMatrixWorld(); U.uShM.value.multiplyMatrices(shCam.projectionMatrix, shCam.matrixWorldInverse); U.uShOn.value = 0; U.uShadow.value = noSh; U.uPass.value = 1; const vis = [grass, water, sky].map(o => [o, o.visible]); vis.forEach(([o]) => { o.visible = false; }); const pm = []; scene.traverse(o => { if (o.renderOrder === 20 && o.visible) { pm.push(o); o.visible = false; } }); const sh = terrain.visible; terrain.visible = false; R.setRenderTarget(shRT); R.setClearColor(0, 0); R.clear(); R.render(scene, shCam); terrain.visible = sh; vis.forEach(([o, v]) => { o.visible = v; }); pm.forEach(o => { o.visible = true; }); U.uPass.value = 0; U.uShadow.value = shRT.texture; U.uShOn.value = r > 0 ? 1 : 0; }
const J = [[.12, -.31], [-.36, .08], [.33, .29], [-.11, -.06], [.02, .41]];
export function expose(at, t, dt) {
  const n = lens.sub; R.setRenderTarget(acc); R.setClearColor(0, 0); R.clear();
  for (let i = 0; i < n; i++) {
    at(t + dt * lens.shutter * (n > 1 ? i / n : 0)); aim(J[i % 5][0], J[i % 5][1]); if (lens.shR > 0 && (i === 0 || lens.shEvery)) shadow(); else if (lens.shR <= 0) U.uShOn.value = 0;
    const wu = water.material.uniforms; wu.uMirOn.value = 0; if (lens.mir) { U.uFlip.value = 1; const g = grass.visible, w = water.visible; water.visible = false; R.setRenderTarget(mirror); R.clear(); R.render(scene, cam); water.visible = w; grass.visible = g; U.uFlip.value = 0; wu.uMirOn.value = 1; }
    R.setRenderTarget(colRT); R.clear(); R.render(scene, cam); addM.uniforms.k.value = 1 / n; pass(addM, acc);
  }
  cam.clearViewOffset(); finish(t);
}

// ── mist you can see light through, focus, bloom, colour ──
const Q = 4, vol = rt(RW / Q | 0, RH / Q | 0), dofA = rt(RW >> 1, RH >> 1), full = rt(RW, RH), bl = Array.from({ length: 6 }, (_, i) => [rt(RW >> (i + 1), RH >> (i + 1)), rt(RW >> (i + 1), RH >> (i + 1))]), rays = rt(RW >> 2, RH >> 2), rays2 = rt(RW >> 2, RH >> 2);
const volM = quad(COMMONLESS() + `uniform sampler2D a;uniform mat4 inv;uniform float fa,fh,fr;uniform vec3 fc;uniform vec3 fwd;
 void main(){vec4 s=textureLod(a,u,0.);vec4 e=inv*vec4(u*2.-1.,1.,1.);vec3 d=normalize(e.xyz/e.w-uEye0);float z=min(s.a/max(dot(d,fwd),.05),90.);float T=1.;vec3 L=vec3(0.);const int N=18;float j=h12(gl_FragCoord.xy+fr*17.);float m=max(dot(d,uMoonDir),0.);vec3 mc=uMoonCol*(.055+.20*pow(m,4.)+.50*pow(m,24.));float p0=0.;
 for(int i=0;i<N;i++){float k=(float(i)+j)/float(N);float x=z*k*k;float dx=x-p0;p0=x;if(dx<=0.)continue;vec3 P=uEye0+d*x;float hh=max(hAt(P.xz).g,uWL);float y=P.y-hh;vec3 q=P*vec3(.16,.34,.16)+vec3(uT*.10,-uT*.02,uT*.05);float n=n3(q)*.65+n3(q*2.7+3.)*.35;float de=fa*exp(-max(y,0.)/fh)*smoothstep(.22,.72,n)*2.;vec3 li=fc*(uAmbS*1.6+mc);for(int l=0;l<uLN;l++){vec3 v=uL[l].xyz-P;float r2=dot(v,v);li+=uLC[l]*.42/(.5+r2)*smoothstep(uL[l].w*1.3,0.,sqrt(r2));}float a1=1.-exp(-de*dx);L+=T*a1*li;T*=1.-a1;}
 gl_FragColor=vec4(L,T);}`, { ...U, a: { value: acc.texture }, inv: { value: new T.Matrix4() }, fa: { value: 0 }, fh: { value: 1 }, fr: { value: 0 }, fc: { value: V3(1, 1, 1) }, fwd: U.uFwd });
function COMMONLESS() { return ''; }
import { NOISE, COMMON } from './glsl.js'; volM.fragmentShader = COMMON + NOISE + volM.fragmentShader.replace('precision highp float;varying vec2 u;', 'varying vec2 u;');
const volB = quad('uniform sampler2D a;uniform vec2 px;void main(){vec4 c=vec4(0.);float n=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){float w=exp(-float(x*x+y*y)*.28);c+=textureLod(a,u+vec2(x,y)*px,0.)*w;n+=w;}gl_FragColor=c/n;}', { a: { value: vol.texture }, px: { value: V2(Q / RW, Q / RH) } }), vol2 = rt(RW / Q | 0, RH / Q | 0);
const cocM = quad('uniform sampler2D a,v;uniform float fo,ap,ex;void main(){vec4 s=textureLod(a,u,0.),f=textureLod(v,u,0.);float c=clamp((s.a-fo)/max(s.a,.1)*ap,-1.,1.);vec3 x=s.rgb*f.a+f.rgb;x=min(x,vec3(40.));gl_FragColor=vec4(x,c);}', { a: { value: acc.texture }, v: { value: vol2.texture }, fo: { value: 8 }, ap: { value: 1 }, ex: { value: 1 } });
const dofM = quad(`uniform sampler2D a;uniform vec2 px;uniform float R0;void main(){vec4 c0=textureLod(a,u,0.);float A=abs(c0.a);vec3 s=c0.rgb;float n=1.;for(int i=1;i<44;i++){float fi=float(i),r=sqrt(fi/44.)*R0,th=fi*2.39996;vec2 o=vec2(cos(th),sin(th))*r;vec4 c=textureLod(a,u+o*px,0.);float cr=abs(c.a)*R0;if(c.a>c0.a)cr=min(cr,A*R0*1.6);float w=smoothstep(r-1.5,r+1.5,cr);float lu=max(c.r,max(c.g,c.b));w*=1.+min(lu,6.)*.35;s+=c.rgb*w;n+=w;}gl_FragColor=vec4(s/n,A);}`, { a: { value: full.texture }, px: { value: V2(1 / RW, 1 / RH) }, R0: { value: 22 * RH / 804 } });
const mixM = quad('uniform sampler2D a,b;void main(){vec4 s=textureLod(a,u,0.),d=textureLod(b,u,0.);float k=smoothstep(.04,.22,max(abs(s.a),d.a*.9));gl_FragColor=vec4(mix(s.rgb,d.rgb,k),1.);}', { a: { value: full.texture }, b: { value: dofA.texture } }), full2 = rt(RW, RH);
const rayM = quad('uniform sampler2D a,z;uniform vec2 c;uniform float g;void main(){vec2 p=u;vec2 d=(c-u)/26.;vec3 s=vec3(0.);float w=1.;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5);p+=d*j;for(int i=0;i<26;i++){float sk=step(400.,textureLod(z,p,0.).a);s+=min(textureLod(a,p,0.).rgb,vec3(4.))*sk*w;w*=.955;p+=d;}gl_FragColor=vec4(s/26.*g,1.);}', { a: { value: full.texture }, z: { value: acc.texture }, c: { value: V2(.5, .5) }, g: { value: 0 } });
const dnM = quad('uniform sampler2D a;uniform vec2 px;uniform float th;void main(){vec3 s=vec3(0.);float n=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 c=textureLod(a,u+vec2(x,y)*px,0.).rgb;float l=max(c.r,max(c.g,c.b));float w=(x==0?2.:1.)*(y==0?2.:1.)/(1.+l*.35);c*=th>0.?max(l-th,0.)/max(l,1e-4):1.;s+=min(c,vec3(24.))*w;n+=w;}gl_FragColor=vec4(s/n,1.);}', { a: { value: null }, px: { value: V2(0, 0) }, th: { value: 0 } });
const upM = quad('uniform sampler2D a,b;uniform vec2 px;uniform float k;void main(){vec3 s=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=textureLod(a,u+vec2(x,y)*px,0.).rgb*(x==0?2.:1.)*(y==0?2.:1.)/16.;gl_FragColor=vec4(textureLod(b,u,0.).rgb+s*k,1.);}', { a: { value: null }, b: { value: null }, px: { value: V2(0, 0) }, k: { value: 1 } });
const streakM = quad('uniform sampler2D a;uniform float px;void main(){vec3 s=vec3(0.);float n=0.;for(int i=-22;i<=22;i++){float f=float(i);float w=exp(-abs(f)*.13);s+=textureLod(a,u+vec2(f*px*2.2,0.),0.).rgb*w;n+=w;}gl_FragColor=vec4(s/n,1.);}', { a: { value: null }, px: { value: 0 } }), strk = rt(RW >> 3, RH >> 3);
export const overlay = { tex: null, a: 0, logo: null, k: 0, cx: 0, glow: 0 };
const blank = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true; const far = new T.DataTexture(new Float32Array([999]), 1, 1, T.RedFormat, T.FloatType); far.needsUpdate = true;
const preT = quad(NOISE + `uniform sampler2D a,sdf;uniform float k,lt,t;uniform vec3 lc;uniform vec2 asp;void main(){vec3 c=textureLod(a,u,0.).rgb;if(k>0.){float d=textureLod(sdf,u,0.).r;float n=fbm2(u*asp*3.+t*.02);float w=.55;vec3 g=vec3(0.);float D=d+ (n-.5)*.10*smoothstep(0.,.25,d);
 float rad=mix(1.6,0.,smoothstep(0.,.7,k));float st=.030+.055*smoothstep(0.,.5,d);float ph=log(1.+max(D,0.)*14.)*2.6-t*.10;float fw=fwidth(ph);float l=1.-smoothstep(0.,1.6,abs(fract(ph)-.5)/fw-.35);float vis=smoothstep(.62,.0,D)*smoothstep(0.,.35,k)*(1.-.55*smoothstep(.75,1.,k));float fl=.35+1.7*pow(n2(u*asp*4.+vec2(t*.22,-t*.13)),3.);
 g+=lc*l*vis*fl*.9*step(.002,D); float fw2=fwidth(d)+1e-5;float ins=smoothstep(fw2,-fw2,d);float fill=smoothstep(.35,.95,k+ (n-.5)*.5);vec3 ink=vec3(.93,1.,.95)*.92;c=mix(c,c*(1.-.75*smoothstep(.5,0.,d)*smoothstep(.2,.9,k)),1.);c=mix(c,ink,ins*fill);g+=lc*exp(-abs(d)*90.)*.9*smoothstep(.2,.6,k);g+=lc*exp(-max(d,0.)*16.)*.10*fill;c+=g;}
 gl_FragColor=vec4(c,1.);}`, { a: { value: full2.texture }, sdf: { value: far }, k: { value: 0 }, lt: { value: 0 }, t: U.uT, lc: { value: hex('#8ff0c4') }, asp: { value: V2(RW / RH, 1) } }), full3 = rt(RW, RH);
const finM = quad(NOISE + `uniform sampler2D a,b,r,s,o;uniform float ex,sa,con,bm,fa,wh,vi,gr,fr,ca,oa,sk;uniform vec3 ti,li,fl;uniform vec2 asp;
 vec3 aces(vec3 x){x*=.62;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
 void main(){vec2 d=(u-.5)*asp;float r2=dot(d,d);vec2 cd=(u-.5)*r2*.0032*ca;vec3 c=vec3(textureLod(a,u+cd,0.).r,textureLod(a,u,0.).g,textureLod(a,u-cd,0.).b);c+=textureLod(b,u,0.).rgb*bm+textureLod(r,u,0.).rgb+textureLod(s,u,0.).rgb*vec3(.55,.9,1.)*sk; c=c*ex*ti+li+fl; c*=mix(1.,1.-smoothstep(.22,1.5,r2)*.86,vi);
 c=aces(c);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sa);c=mix(c,c*c*(3.-2.*c),con-1.); c=mix(c,mix(vec3(.018,.050,.054),vec3(1.,.985,.95),c),.35*(1.-smoothstep(0.,.55,l))*.22);
 vec4 ov=textureLod(o,u,0.);c=mix(c,vec3(.93,.97,.94),ov.a*oa); c*=fa; c=mix(c,vec3(1.),wh);
 c=pow(max(c,0.),vec3(1./2.2)); float g=h12(gl_FragCoord.xy+fr*37.3)+h12(gl_FragCoord.xy*1.07+fr*71.9)-1.;c+=g*.021*gr*(1.-.6*l);gl_FragColor=vec4(c,1.);}`,
  { a: { value: full3.texture }, b: { value: bl[0][1].texture }, r: { value: rays2.texture }, s: { value: strk.texture }, o: { value: blank }, ex: { value: 1 }, sa: { value: 1 }, con: { value: 1 }, bm: { value: .5 }, fa: { value: 1 }, wh: { value: 0 }, vi: { value: 1 }, gr: { value: 1 }, fr: { value: 0 }, ca: { value: 1 }, oa: { value: 0 }, sk: { value: 0 }, ti: { value: V3(1, 1, 1) }, li: { value: V3(0, 0, 0) }, fl: { value: V3(0, 0, 0) }, asp: { value: V2(RW / RH, 1) } });
let fno = 0;
export function finish(t) {
  const v = volM.uniforms; v.inv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse); v.fa.value = lens.fogA; v.fh.value = lens.fogH; v.fr.value = (++fno) % 64; v.fc.value.copy(lens.fogC).multiplyScalar(lens.fogG); pass(volM, vol); pass(volB, vol2);
  const c = cocM.uniforms; c.fo.value = lens.focus; c.ap.value = lens.ap; pass(cocM, full);
  if (lens.ap > 0) { pass(dofM, dofA); pass(mixM, full2); preT.uniforms.a.value = full2.texture; } else preT.uniforms.a.value = full.texture;
  preT.uniforms.k.value = overlay.k; preT.uniforms.sdf.value = overlay.logo || far; pass(preT, full3);
  let src = full3.texture, w = RW, h = RH; for (let i = 0; i < 6; i++) { dnM.uniforms.a.value = src; dnM.uniforms.px.value.set(1 / w, 1 / h); dnM.uniforms.th.value = i ? 0 : .55; pass(dnM, bl[i][0]); src = bl[i][0].texture; w = RW >> (i + 1); h = RH >> (i + 1); }
  for (let i = 4; i >= 0; i--) { upM.uniforms.a.value = i === 4 ? bl[5][0].texture : bl[i + 1][1].texture; upM.uniforms.b.value = bl[i][0].texture; upM.uniforms.px.value.set(1 / (RW >> (i + 2)), 1 / (RH >> (i + 2))); upM.uniforms.k.value = .92; pass(upM, bl[i][1]); }
  streakM.uniforms.a.value = bl[2][0].texture; streakM.uniforms.px.value = 8 / RW; pass(streakM, strk);
  const m = U.uMoonDir.value.clone().multiplyScalar(500).add(cam.position).project(cam), f = V3(0, 0, -1).applyQuaternion(cam.quaternion).dot(U.uMoonDir.value); rayM.uniforms.a.value = full.texture; rayM.uniforms.c.value.set(m.x * .5 + .5, m.y * .5 + .5); rayM.uniforms.g.value = f > 0 ? lens.rays * clamp((f - .5) * 3) : 0; pass(rayM, rays); volB.uniforms.a.value = rays.texture; pass(volB, rays2); volB.uniforms.a.value = vol.texture;
  const u = finM.uniforms; u.ex.value = lens.expo; u.sa.value = lens.sat; u.con.value = lens.con; u.bm.value = lens.bloom; u.fa.value = lens.fade; u.wh.value = lens.white; u.vi.value = lens.vig; u.gr.value = lens.grain; u.fr.value = Math.round(t * 24) % 512; u.ca.value = lens.ca; u.sk.value = lens.streak; u.ti.value.copy(lens.tint); u.li.value.copy(lens.lift); u.fl.value.copy(lens.flash); u.o.value = overlay.tex || blank; u.oa.value = overlay.a; pass(finM, null);
}
