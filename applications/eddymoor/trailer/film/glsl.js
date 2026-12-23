// Shared shader code: the moor's light, mist and ground.
export const NOISE = `
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm2(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=mat2(.8,.6,-.6,.8)*p*2.03;a*=.5;}return s;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*n3(p);p=p*2.07+7.1;a*=.5;}return s;}
`;
export const COMMON = `
precision highp float; precision highp sampler3D;
uniform float uT,uPass,uFlip,uWL,uFogD,uGlow,uWind;
uniform vec3 uEye0,uMoonDir,uMoonCol,uSkyTop,uSkyHor,uAmbS,uAmbG,uLineC,uFwd;
uniform sampler2D uH; uniform sampler2D uShadow; uniform mat4 uShM; uniform float uShOn;
uniform int uLN; uniform vec4 uL[8]; uniform vec3 uLC[8];
uniform sampler2D uSurge; uniform float uSurgeT,uSurgeG,uSurgeW; uniform vec3 uSurgeC;
vec4 hAt(vec2 p){return textureLod(uH,p/512.+.5,0.);}
vec3 skyCol(vec3 d){float h=max(d.y,0.);vec3 c=mix(uSkyHor,uSkyTop,pow(h,.42));float m=max(dot(d,uMoonDir),0.);return c+uMoonCol*(pow(m,5.)*.035+pow(m,40.)*.12);}
float surgeAt(vec2 p){vec2 q=vec2((p.x/4.+32.)/64.,(p.y/4.+20.)/40.);if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return 0.;float d=uSurgeT-textureLod(uSurge,q,0.).r;return d<0.?exp(d*1.2):exp(-d/uSurgeW);}
`;
export const LIT = `
float shadowAt(vec3 P){ if(uShOn<.5)return 1.; vec4 s=uShM*vec4(P,1.); vec3 q=s.xyz*.5+.5; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return 1.;
 float r=0.; vec2 px=vec2(1./1536.); float a=h12(gl_FragCoord.xy)*6.28; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
 for(int i=0;i<5;i++){vec2 o=i==0?vec2(0.):R*vec2(cos(float(i)*1.57),sin(float(i)*1.57))*2.2; float d=textureLod(uShadow,q.xy+o*px,0.).r; r+=(d==0.||q.z*100.-.10<d)?1.:0.;}
 return r/5.; }
vec3 lit(vec3 a,vec3 N,vec3 P,float spec,float gloss,float fuzz,float sss,float ao){
 vec3 V=normalize(uEye0-P),L=uMoonDir; float sh=shadowAt(P), nl=dot(N,L), nv=max(dot(N,V),0.), bk=pow(max(dot(-V,L),0.),3.);
 vec3 c=a*mix(uAmbG,uAmbS,N.y*.5+.5)*ao; c+=a*uMoonCol*max(0.,(nl+.12)/1.12)*sh;
 float fr=pow(1.-nv,3.); c+=uMoonCol*fr*fuzz*(.10+.9*bk+.35*max(nl,0.))*(.35+.65*sh)*(.25+a); c+=a*uMoonCol*sss*(bk*.9+.12)*sh;
 vec3 Hh=normalize(L+V); c+=uMoonCol*spec*pow(max(dot(N,Hh),0.),gloss)*sh; c+=skyCol(reflect(-V,N))*spec*fr*.9;
 for(int i=0;i<uLN;i++){vec3 d=uL[i].xyz-P;float r2=dot(d,d);float at=1./(.35+r2)*smoothstep(uL[i].w,0.,sqrt(r2));if(at<.0005)continue;vec3 l=d/sqrt(r2+1e-4);
  c+=a*uLC[i]*at*max(0.,(dot(N,l)+.25)/1.25); c+=uLC[i]*at*spec*pow(max(dot(N,normalize(l+V)),0.),gloss)*.6; c+=a*uLC[i]*at*sss*.5*max(0.,-dot(N,l));}
 return c; }
vec3 fogIt(vec3 c,vec3 P){vec3 d=P-uEye0;float s=length(d);d/=s;float f=1.-exp(-pow(s*uFogD,1.35));vec3 fc=skyCol(normalize(vec3(d.x,max(d.y,0.)*.5+.015,d.z)));return mix(c,fc,f);}
`;
export const OUT = `
uniform float uClip;
void put(vec3 c,vec3 P){ if(uFlip>.5&&P.y<uWL-.02)discard; gl_FragColor=vec4(min(c,vec3(60.)),max(.01,dot(P-uEye0,uFwd))); }
`;
