import * as THREE from 'three';
import { PPM } from '../core';

const dummy = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
dummy.needsUpdate = true;
export const dummyTexture = dummy;

/** Uniform objects shared by reference between every scene material. */
export const U = {
  uShadowPass: { value: 0 },
  uShadowMap: { value: dummy as THREE.Texture },
  uShadowMat: { value: new THREE.Matrix4() },
  uShadowOn: { value: 1 },
  uLightMap: { value: dummy as THREE.Texture },
  uLightRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uLit: { value: new THREE.Vector3(1, 1, 1) },
  uMid: { value: new THREE.Vector3(0.8, 0.8, 0.8) },
  uShade: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
  uNight: { value: 0 },
  uRes: { value: new THREE.Vector2(480, 270) },
  uOrtho: { value: 1 },
  uBillRight: { value: new THREE.Vector3(1, 0, 0) },
  uBillY: { value: Math.SQRT2 },
  uTime: { value: 0 },
  uXray: { value: new THREE.Vector4(0, 0, -1, 0) },
  uFogColor: { value: new THREE.Vector3(1, 1, 1) },
  uFog: { value: 0 },
  uCamPos: { value: new THREE.Vector3() },
  uWaterA: { value: new THREE.Vector3() },
  uWaterFar: { value: new THREE.Vector3() },
  uGlint: { value: new THREE.Vector3() },
  uAtlas: { value: null as THREE.Texture | null },
  uSigns: { value: null as THREE.Texture | null },
};

const COMMON = /* glsl */ `
precision highp float;
uniform float uShadowPass, uShadowOn, uNight, uOrtho, uTime, uFog;
uniform vec4 uLightRect, uXray;
uniform vec3 uSunDir, uLit, uMid, uShade, uFogColor, uCamPos;
uniform vec2 uRes;
`;

const FRAG_LIB = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2D uShadowMap, uLightMap;
uniform mat4 uShadowMat;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oId;
float bayer(vec2 p){
  ivec2 i=ivec2(p)&3;
  int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(m[i.y*4+i.x])+.5)/16.;
}
float shadowAt(vec3 w){
  if(uShadowOn<.5) return 1.;
  vec3 s=(uShadowMat*vec4(w,1.)).xyz*.5+.5;
  if(s.x<0.||s.y<0.||s.x>1.||s.y>1.) return 1.;
  return texture(uShadowMap,s.xy).r < s.z-.0009 ? 0. : 1.;
}
vec3 localLight(vec3 w){
  vec2 uv=(w.xz-uLightRect.xy)*uLightRect.zw;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return vec3(0.);
  vec3 l=texture(uLightMap,uv).rgb*(1.-smoothstep(2.9,6.6,w.y));
  float d=(bayer(gl_FragCoord.xy)-.5)*.6;
  return max(floor(l*6.+.5+d)/6.,0.);
}
vec3 applyFog(vec3 c, vec3 w){
  if(uFog<=0.) return c;
  float d=length(w-uCamPos);
  return mix(c,uFogColor,clamp(1.-exp(-d*uFog),0.,.85));
}
void xray(vec3 w, float depth){
  if(uXray.w<=0.||w.y<1.1) return;
  vec2 q=gl_FragCoord.xy-uXray.xy;
  float r=length(q*vec2(1.,.85));
  if(depth<uXray.z && r<uXray.w && bayer(gl_FragCoord.xy)<(1.-r/uXray.w)*1.5) discard;
}
`;

export const WORLD_VERT = COMMON + /* glsl */ `
in vec3 color;
in float aId, aLayer, aEmis;
in vec3 iPaint;
out vec3 vCol, vN, vW;
out vec2 vUv;
flat out float vId, vLayer, vEmis;
uniform vec3 uPaint;
void main(){
  mat4 m=modelMatrix;
  #ifdef USE_INSTANCING
  m=modelMatrix*instanceMatrix;
  #endif
  vec4 w=m*vec4(position,1.);
  vN=normalize(mat3(m)*normal);
  vW=w.xyz; vUv=uv; vLayer=aLayer; vEmis=aEmis;
  // Negative red marks a paint-mask vertex: the body colour is supplied per vehicle.
  vCol=color.r<0.?uPaint*(-color.r):color;
  vec3 o=m[3].xyz;
  vId=aId+(dot(abs(o),vec3(1.))>.001?1.+mod(abs(floor(o.x*3.1)*7.+floor(o.z*2.7)*13.+floor(o.y*5.)*3.),1900.):0.);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

export const WORLD_FRAG = COMMON + FRAG_LIB + /* glsl */ `
in vec3 vCol, vN, vW;
in vec2 vUv;
flat in float vId, vLayer, vEmis;
uniform sampler2DArray uAtlas;
uniform sampler2D uSigns;
uniform float uChar;
void main(){
  if(uShadowPass>.5){ oColor=vec4(0.); oId=vec4(0.); return; }
  if(vId>.5) xray(vW,gl_FragCoord.z);
  vec3 alb=vCol; float em=vEmis;
  if(vLayer>.5){ alb*=texture(uAtlas,vec3(vUv,floor(vLayer+.5)-1.)).rgb*1.12; }
  else if(vLayer<-.5){
    vec4 s=texture(uSigns,vUv);
    alb=s.rgb;
  }
  // Window glass: reads as dark blue by day and a warm lit pane by night.
  if(em>.29&&em<.31){ alb=mix(vec3(.2,.3,.38),alb,smoothstep(.25,.7,uNight)); em=.8; }
  alb*=uChar;
  vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
  float nl=dot(n,uSunDir);
  float sh=nl>0.02?shadowAt(vW+n*.09):0.;
  vec3 band = (nl<=.06||sh<.5) ? uShade : (nl<.52 ? uMid : uLit);
  vec3 L=localLight(vW+n*.4);
  vec3 c=alb*(band+L);
  float e=em>=1.5 ? em-1. : em*uNight;
  c=mix(c,alb*(1.+.75*e),clamp(e,0.,1.));
  oColor=vec4(applyFog(c,vW),1.);
  oId=vec4(vId,n.x*2.+n.y*5.+n.z*3.,0.,1.);
}`;

/** Camera-facing pixel sprites: snapped to the pixel grid, with true standing depth. */
export const SPRITE_VERT = COMMON + /* glsl */ `
in vec3 iPos;
in vec4 iUv;
in vec4 iSize; // w px, h px, foot offset px, layer
in vec4 iTint; // rgb, emissive
uniform vec3 uBillRight;
uniform float uBillY;
out vec2 vUv; out vec3 vW; out vec4 vTint;
flat out float vId, vLayer; flat out vec3 vBase;
void main(){
  vec2 px=vec2(position.x*iSize.x, (position.y+.5)*iSize.y-iSize.z);
  vec3 w=iPos+uBillRight*(px.x/${PPM}.)+vec3(0.,px.y/${PPM}.*uBillY,0.);
  vW=w; vBase=iPos; vTint=iTint; vLayer=iSize.w;
  vUv=iUv.xy+vec2(uv.x,1.-uv.y)*iUv.zw;
  vId=2.+mod(abs(floor(iPos.x*5.)*11.+floor(iPos.z*5.)*17.),1900.);
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
  if(uShadowPass<.5&&uOrtho>.5){
    vec4 a=projectionMatrix*viewMatrix*vec4(iPos,1.);
    vec2 p=(a.xy*.5+.5)*uRes;
    gl_Position.xy+=(floor(p+.5)-p)/uRes*2.;
  }
}`;

export const SPRITE_FRAG = COMMON + FRAG_LIB + /* glsl */ `
in vec2 vUv; in vec3 vW; in vec4 vTint;
flat in float vId, vLayer; flat in vec3 vBase;
#ifdef ARRAY
uniform sampler2DArray uMap;
#else
uniform sampler2D uMap;
#endif
void main(){
  #ifdef ARRAY
  vec4 t=texture(uMap,vec3(vUv,vLayer));
  #else
  vec4 t=vLayer<-.5?vec4(1.):texture(uMap,vUv);
  #endif
  if(t.a<.5) discard;
  if(uShadowPass>.5){ if(vTint.a<0.) discard; oColor=vec4(0.); oId=vec4(0.); return; }
  float id=vId;
  #ifdef ARRAY
  float sh=shadowAt(vBase+uSunDir*1.1+vec3(0.,.35,0.));
  #else
  float sh=1.;
  if(vLayer>.5){ xray(vec3(vW.x,vW.y,vW.z),gl_FragCoord.z); }
  if(vLayer<-.5) id=0.;
  #endif
  vec3 c=t.rgb*vTint.rgb;
  float e=abs(vTint.a);
  vec3 lit=c*((sh<.5?uShade:uLit)+localLight(vec3(vBase.x,vW.y,vBase.z)));
  c=mix(lit,c*(1.+e*.6),clamp(e,0.,1.));
  oColor=vec4(applyFog(c,vW),1.);
  oId=vec4(id,0.,1.,1.);
}`;

export const WATER_FRAG = COMMON + FRAG_LIB + /* glsl */ `
in vec3 vCol, vN, vW;
in vec2 vUv;
flat in float vId, vLayer, vEmis;
uniform vec3 uWaterA, uWaterFar, uGlint;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  if(uShadowPass>.5) discard;
  vec3 base=uWaterA*mix(vec3(1.),vCol,1.);
  float sh=shadowAt(vW);
  float dist=length(vW-uCamPos);
  float far=uOrtho>.5?0.:clamp((dist-30.)/420.,0.,1.);
  float q=floor(far*14.+bayer(gl_FragCoord.xy))/14.;
  base=mix(base,uWaterFar,q);
  vec3 c=base*(sh<.5?vec3(.6,.62,.86):vec3(1.));
  vec3 L=localLight(vec3(vW.x,.5,vW.z));
  c+=L*vec3(.12,.62,.42);
  // Horizontal dashes, a few pixels wide, that blink on and off.
  if(uOrtho>.5){
    vec2 cell=vec2(floor(vW.x*${PPM}./7.),floor(vW.z*${PPM}.*.7071));
    float r=h2(cell+floor(uTime*1.4+h2(cell)*9.));
    float lum=max(max(L.r,L.g),L.b);
    if(r>.9975-lum*.05) c+=uGlint*.35+L*.6;
    float swell=h2(floor(vec2(vW.x/3.3+uTime*.12,vW.z*2.1)));
    if(swell>.975) c*=1.07;
  } else {
    vec3 v=normalize(vW-uCamPos);
    vec2 sd=normalize(uSunDir.xz), vd=normalize(v.xz);
    float az=acos(clamp(dot(sd,vd),-1.,1.));
    float row=floor(gl_FragCoord.y);
    vec2 cell=vec2(floor((gl_FragCoord.x+h2(vec2(row,3.))*9.)/(3.+far*2.)),row);
    float r=h2(cell+floor(uTime*3.+h2(cell)*7.)*.37);
    float width=.09+.30*(1.-far);
    float k=exp(-az*az/(width*width*.35));
    if(r<k*1.05) c=mix(c,uGlint*1.7,.95);
    c+=uGlint*k*.35;
  }
  c=applyFog(c,vW);
  oColor=vec4(c,1.); oId=vec4(0.,0.,2.,1.);
}`;

export const SKY_VERT = /* glsl */ `
out vec2 vP;
void main(){ vP=position.xy; gl_Position=vec4(position.xy,.99999,1.); }`;

export const SKY_FRAG = COMMON + FRAG_LIB + /* glsl */ `
in vec2 vP;
uniform mat4 uInvVP;
uniform vec3 uSkyTop, uSkyMid, uSkyLow, uCloudLit, uCloudDark, uSunCol;
uniform float uStars, uMoon;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y); }
float fbm(vec2 p){ return vn(p)*.5+vn(p*2.1+7.)*.27+vn(p*4.3+3.)*.15+vn(p*9.1)*.08; }
void main(){
  vec4 a=uInvVP*vec4(vP,-1.,1.), b=uInvVP*vec4(vP,1.,1.);
  vec3 d=normalize(b.xyz/b.w-a.xyz/a.w);
  float by=bayer(gl_FragCoord.xy);
  float h=clamp(d.y,0.,1.);
  float t=floor(pow(h,.62)*22.+by)/22.;
  vec3 c=t<.45?mix(uSkyLow,uSkyMid,t/.45):mix(uSkyMid,uSkyTop,(t-.45)/.55);
  vec3 sd=normalize(uSunDir);
  float s=max(dot(d,sd),0.);
  float glow=pow(s,7.)*.6+pow(s,48.)*.6;
  c=mix(c,uSunCol,floor(clamp(glow,0.,1.)*16.+by)/16.*(1.-uMoon));
  if(d.y>.015){
    vec2 p=d.xz/(d.y+.16);
    float ang=atan(uSunDir.z,uSunDir.x);
    p=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*p;
    p=p*vec2(2.6,1.05)+vec2(uTime*.006,2.);
    float n=fbm(p), n2=fbm(p+vec2(-.13,0.));
    float edge=.53-.05*smoothstep(.1,.5,d.y);
    if(n>edge&&d.y>.03){
      vec3 cl=n2<edge+.015?uCloudLit:uCloudDark;
      c=mix(c,cl,n>edge+.02||n2<edge?.92:.5);
    }
    if(uStars>.05){
      vec2 g=floor(vec2(atan(d.x,d.z)*90.,d.y*130.));
      float r=h2(g);
      vec2 f=fract(vec2(atan(d.x,d.z)*90.,d.y*130.));
      if(r>.985&&length(f-.5)<.22&&n<edge) c+=vec3(.7,.75,.9)*uStars*(.4+.6*h2(g+floor(uTime*2.)));
    }
  }
  float disc=uMoon>.5?.9993:.9962;
  if(s>disc) c=uMoon>.5?vec3(1.1,1.15,1.3):vec3(2.2,2.1,1.9);
  oColor=vec4(c,1.); oId=vec4(0.,0.,2.,1.);
}`;

export const LINE_VERT = COMMON + /* glsl */ `
out vec3 vC; out vec3 vW; in vec4 aCol; flat out float vE;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=aCol.rgb; vE=aCol.a; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const LINE_FRAG = COMMON + FRAG_LIB + /* glsl */ `
in vec3 vC; in vec3 vW; flat in float vE;
void main(){ if(uShadowPass>.5) discard; oColor=vec4(vE>0.?vC*vE:vC*uLit,1.); oId=vec4(0.,0.,2.,1.); }`;

export const QUAD_VERT = /* glsl */ `out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;

/** Runs at native low resolution. One black pixel hugs every silhouette. */
export const OUTLINE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uColor,uIdTex,uDepth; uniform float uOrtho,uNear,uFar;
in vec2 vUv; out vec4 o;
float z(ivec2 p){ float d=texelFetch(uDepth,p,0).r;
  if(uOrtho>.5) return uNear+d*(uFar-uNear);
  return uNear*uFar/(uFar-d*(uFar-uNear)); }
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy), sz=textureSize(uColor,0);
  vec4 c=texelFetch(uColor,p,0); vec4 me=texelFetch(uIdTex,p,0); float d=z(p);
  float hit=0., crease=0.;
  ivec2 off[4]=ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1));
  for(int i=0;i<4;i++){
    ivec2 q=p+off[i];
    if(q.x<0||q.y<0||q.x>=sz.x||q.y>=sz.y) continue;
    vec4 n=texelFetch(uIdTex,q,0);
    float nd=z(q);
    if(n.x>.5&&abs(n.x-me.x)>.5){
      if(me.x<.5?nd<d+.6:nd<d-(uOrtho>.5?.35:.35+d*.01)) hit=1.;
    } else if(n.x>.5&&me.z<.5&&n.z<.5&&i!=1&&i!=2){
      if(nd<d-.9) hit=max(hit,.75);
      else if(abs(n.y-me.y)>.6) crease=1.;
    }
  }
  float fade=uOrtho>.5?1.:clamp(1.-(d-140.)/260.,.25,1.);
  vec3 ink=vec3(.045,.035,.08);
  vec3 col=c.rgb;
  if(crease>.5&&hit<.5) col*=.86;
  col=mix(col,ink,hit*fade);
  o=vec4(col,1.);
}`;

export const BLOOM_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uTex; uniform vec2 uDir; uniform float uFirst; in vec2 vUv; out vec4 o;
vec3 s(vec2 uv){ vec3 c=texture(uTex,uv).rgb; return uFirst>.5?max(c-1.,0.)*1.4:c; }
void main(){
  float w[5]=float[5](.227,.194,.121,.054,.016);
  vec3 c=s(vUv)*w[0];
  for(int i=1;i<5;i++){ vec2 d=uDir*float(i)*1.6; c+=(s(vUv+d)+s(vUv-d))*w[i]; }
  o=vec4(min(c,vec3(3.)),1.);
}`;

/** Upscale: texelFetch keeps every low-res pixel a uniform square; only light glow is smooth. */
export const BLIT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uTex,uBloom; uniform float uScale,uFlash; uniform vec2 uSize,uGlitch; in vec2 vUv; out vec4 o;
void main(){
  ivec2 p=ivec2(floor(gl_FragCoord.xy/uScale));
  vec3 c=texelFetch(uTex,min(p,textureSize(uTex,0)-1),0).rgb;
  c=min(c,vec3(1.))+texture(uBloom,gl_FragCoord.xy/(uScale*uSize)).rgb*.85;
  o=vec4(c+uFlash,1.);
}`;

export const LIGHT_VERT = /* glsl */ `
precision highp float;
in vec4 iA; // x,z,radius,angle
in vec4 iB; // rgb, cone (0 = pool)
uniform vec4 uLightRect; out vec2 vP; out vec4 vB;
void main(){
  vP=position.xy*2.; vB=iB;
  float c=cos(iA.w),s=sin(iA.w);
  vec2 q=vP; if(iB.w>.5) q=vec2(vP.x*.55,vP.y*.5+.5)*1.;
  vec2 r=vec2(q.x*c+q.y*s,-q.x*s+q.y*c)*iA.z;
  vec2 w=(iA.xy+r-uLightRect.xy)*uLightRect.zw;
  gl_Position=vec4(w*2.-1.,0.,1.);
}`;
export const LIGHT_FRAG = /* glsl */ `
precision highp float; in vec2 vP; in vec4 vB; out vec4 o;
void main(){
  float k;
  if(vB.w>.5){
    float y=vP.y*.5+.5; float hw=.12+.8*y;
    float two=min(abs(abs(vP.x)-.28*y-.1),1.);
    k=(1.-smoothstep(hw*.55,hw,abs(vP.x)))*(1.-y)*(1.-y*.3)*smoothstep(0.,.06,y);
    k*=1.15-two*.6;
  } else { float r=length(vP); k=1.-smoothstep(.15,1.,r); }
  o=vec4(vB.rgb*k,1.);
}`;
