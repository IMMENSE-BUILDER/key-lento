import * as THREE from 'three';
import { PPM, PITCH, clamp } from '../core';
import * as S from './shaders';
import { U } from './shaders';

export interface LightSrc { x: number; z: number; r: number; color: [number, number, number]; k: number; angle?: number; cone?: boolean }

const CAM_DIST = 160;
const NEAR = 1, FAR = 380;
const SHADOW_SIZE = 2048;
const MAX_LIGHTS = 420;

const fsMat = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: S.QUAD_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false,
});

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, NEAR, FAR);
  readonly persp = new THREE.PerspectiveCamera(50, 1, 0.5, 1400);
  readonly focus = new THREE.Vector3();
  readonly lights: LightSrc[] = [];
  vista = false;
  scale = 4;
  w = 480;
  h = 270;
  flash = 0;
  skyUniforms: Record<string, THREE.IUniform>;

  private rt!: THREE.WebGLRenderTarget;
  private outlineRt!: THREE.WebGLRenderTarget;
  private bloomA!: THREE.WebGLRenderTarget;
  private bloomB!: THREE.WebGLRenderTarget;
  private shadowRt: THREE.WebGLRenderTarget;
  private lightRt: THREE.WebGLRenderTarget;
  private shadowCam = new THREE.OrthographicCamera(-60, 60, 60, -60, 1, 420);
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private outline: THREE.ShaderMaterial;
  private bloom: THREE.ShaderMaterial;
  private blit: THREE.ShaderMaterial;
  private sky: THREE.Mesh;
  private lightScene = new THREE.Scene();
  private lightGeo: THREE.InstancedBufferGeometry;
  private lightA = new Float32Array(MAX_LIGHTS * 4);
  private lightB = new Float32Array(MAX_LIGHTS * 4);

  constructor(canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;

    this.shadowRt = new THREE.WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.shadowRt.depthTexture = new THREE.DepthTexture(SHADOW_SIZE, SHADOW_SIZE, THREE.UnsignedIntType);
    this.lightRt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.outline = fsMat(S.OUTLINE_FRAG, { uColor: { value: null }, uIdTex: { value: null }, uDepth: { value: null }, uOrtho: U.uOrtho, uNear: { value: NEAR }, uFar: { value: FAR } });
    this.bloom = fsMat(S.BLOOM_FRAG, { uTex: { value: null }, uDir: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.blit = fsMat(S.BLIT_FRAG, { uTex: { value: null }, uBloom: { value: null }, uScale: { value: 4 }, uSize: { value: new THREE.Vector2() }, uFlash: { value: 0 }, uGlitch: { value: new THREE.Vector2() } });

    this.skyUniforms = {
      uInvVP: { value: new THREE.Matrix4() }, uSkyTop: { value: new THREE.Vector3() }, uSkyMid: { value: new THREE.Vector3() }, uSkyLow: { value: new THREE.Vector3() },
      uCloudLit: { value: new THREE.Vector3() }, uCloudDark: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Vector3() }, uStars: { value: 0 }, uMoon: { value: 0 },
    };
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.SKY_VERT, fragmentShader: S.SKY_FRAG, uniforms: { ...U, ...this.skyUniforms }, depthWrite: false,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10;
    this.scene.add(this.sky);

    const lg = new THREE.InstancedBufferGeometry();
    lg.index = this.quad.geometry.index;
    const unit = new THREE.PlaneGeometry(1, 1);
    lg.index = unit.index;
    lg.setAttribute('position', unit.getAttribute('position'));
    lg.setAttribute('iA', new THREE.InstancedBufferAttribute(this.lightA, 4).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('iB', new THREE.InstancedBufferAttribute(this.lightB, 4).setUsage(THREE.DynamicDrawUsage));
    this.lightGeo = lg;
    const lm = new THREE.Mesh(lg, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.LIGHT_VERT, fragmentShader: S.LIGHT_FRAG, uniforms: { uLightRect: U.uLightRect },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true,
    }));
    lm.frustumCulled = false;
    this.lightScene.add(lm);

    this.ortho.rotation.set(-PITCH, 0, 0);
    this.ortho.updateMatrixWorld();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(320, Math.floor(window.innerWidth * dpr)), H = Math.max(180, Math.floor(window.innerHeight * dpr));
    this.scale = Math.max(1, Math.round(H / 270));
    this.w = Math.ceil(W / this.scale);
    this.h = Math.ceil(H / this.scale);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(W, H, false);
    for (const t of [this.rt, this.outlineRt, this.bloomA, this.bloomB]) t?.dispose();
    const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType, generateMipmaps: false } as const;
    this.rt = new THREE.WebGLRenderTarget(this.w, this.h, { ...near, count: 2 });
    this.rt.depthTexture = new THREE.DepthTexture(this.w, this.h, THREE.UnsignedIntType);
    this.outlineRt = new THREE.WebGLRenderTarget(this.w, this.h, { ...near, depthBuffer: false });
    const lin = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
    this.bloomA = new THREE.WebGLRenderTarget(this.w >> 1, this.h >> 1, lin);
    this.bloomB = new THREE.WebGLRenderTarget(this.w >> 1, this.h >> 1, lin);
    U.uRes.value.set(this.w, this.h);
    const hw = this.w / PPM / 2, hh = this.h / PPM / 2;
    Object.assign(this.ortho, { left: -hw, right: hw, top: hh, bottom: -hh });
    this.ortho.updateProjectionMatrix();
    this.persp.aspect = this.w / this.h;
    this.persp.updateProjectionMatrix();
  }

  /** Quantise the camera to whole screen pixels along its own right/up axes. */
  setFocus(x: number, y: number, z: number, shakeX = 0, shakeY = 0) {
    const c = Math.cos(PITCH), s = Math.sin(PITCH);
    const u = Math.round(x * PPM + shakeX) / PPM;
    const v = Math.round((y * c - z * s) * PPM + shakeY) / PPM;
    this.focus.set(x, y, z);
    // Position = right*u + up*v - forward*distance, with forward = (0,-s,-c).
    const f = y * -s + z * -c;
    const depth = f - CAM_DIST;
    this.ortho.position.set(u, v * c - s * depth, -v * s - c * depth);
    this.ortho.updateMatrixWorld();
  }

  toWorld(px: number, py: number, planeY: number): THREE.Vector3 {
    const o = new THREE.Vector3((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0).unproject(this.ortho);
    const d = new THREE.Vector3(0, -Math.sin(PITCH), -Math.cos(PITCH));
    return o.addScaledVector(d, (planeY - o.y) / d.y);
  }

  toScreen(x: number, y: number, z: number): { x: number; y: number; z: number } {
    const v = new THREE.Vector3(x, y, z).project(this.vista ? this.persp : this.ortho);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h, z: v.z };
  }

  private updateShadowCam(extent: number) {
    const c = this.shadowCam, dir = U.uSunDir.value;
    Object.assign(c, { left: -extent, right: extent, top: extent, bottom: -extent });
    c.position.copy(this.focus).addScaledVector(dir, 200);
    c.up.set(0, 1, 0);
    c.lookAt(this.focus);
    c.updateMatrixWorld();
    c.updateProjectionMatrix();
    // Snap to shadow texels so shadow edges hold still while the camera scrolls.
    const texel = (extent * 2) / SHADOW_SIZE;
    const r = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), u = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
    const a = c.position.dot(r), b = c.position.dot(u);
    c.position.addScaledVector(r, Math.round(a / texel) * texel - a).addScaledVector(u, Math.round(b / texel) * texel - b);
    c.updateMatrixWorld();
    U.uShadowMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render() {
    const r = this.renderer, cam = this.vista ? this.persp : this.ortho;
    r.info.reset();
    const extent = this.vista ? 210 : 62 * Math.max(1, this.w / this.h / 1.9);

    U.uOrtho.value = this.vista ? 0 : 1;
    U.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);

    // Light map: every lamp, headlight and siren splatted top-down.
    const lightSpan = this.vista ? 460 : extent * 2;
    U.uLightRect.value.set(this.focus.x - lightSpan / 2, this.focus.z - lightSpan / 2, 1 / lightSpan, 1 / lightSpan);
    let n = 0;
    for (const l of this.lights) {
      if (n >= MAX_LIGHTS) break;
      if (Math.abs(l.x - this.focus.x) > lightSpan / 2 + l.r || Math.abs(l.z - this.focus.z) > lightSpan / 2 + l.r) continue;
      this.lightA.set([l.x, l.z, l.r, l.angle ?? 0], n * 4);
      this.lightB.set([l.color[0] * l.k, l.color[1] * l.k, l.color[2] * l.k, l.cone ? 1 : 0], n * 4);
      n++;
    }
    this.lightGeo.instanceCount = n;
    this.lightGeo.getAttribute('iA').needsUpdate = true;
    this.lightGeo.getAttribute('iB').needsUpdate = true;
    r.setClearColor(0, 1);
    r.setRenderTarget(this.lightRt);
    r.clear();
    if (n) r.render(this.lightScene, this.quadCam);

    // Shadow pass: billboards turn to face the light so they cast full silhouettes.
    this.updateShadowCam(extent);
    U.uShadowPass.value = 1;
    U.uShadowMap.value = S.dummyTexture;
    const sd = U.uSunDir.value, sl = Math.hypot(sd.x, sd.z) || 1;
    U.uBillRight.value.set(sd.z / sl, 0, -sd.x / sl);
    U.uBillY.value = this.vista ? 1.15 : Math.SQRT2;
    this.sky.visible = false;
    r.setRenderTarget(this.shadowRt);
    r.clear();
    r.render(this.scene, this.shadowCam);
    U.uShadowPass.value = 0;
    U.uShadowMap.value = this.shadowRt.depthTexture!;
    U.uLightMap.value = this.lightRt.texture;

    // Main pass straight into the low-resolution target.
    U.uBillRight.value.setFromMatrixColumn(cam.matrixWorld, 0);
    this.sky.visible = this.vista;
    if (this.vista) {
      this.skyUniforms.uInvVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
      this.persp.updateMatrixWorld();
    }
    r.setRenderTarget(this.rt);
    r.setClearColor(0, 0);
    r.clear();
    r.render(this.scene, cam);

    const o = this.outline.uniforms;
    o.uColor.value = this.rt.textures[0];
    o.uIdTex.value = this.rt.textures[1];
    o.uDepth.value = this.rt.depthTexture;
    o.uNear.value = cam.near;
    o.uFar.value = cam.far;
    this.pass(this.outline, this.outlineRt);

    const b = this.bloom.uniforms;
    b.uTex.value = this.outlineRt.texture; b.uDir.value.set(2 / this.w, 0); b.uFirst.value = 1;
    this.pass(this.bloom, this.bloomA);
    b.uFirst.value = 0;
    for (let i = 0; i < 2; i++) {
      b.uTex.value = this.bloomA.texture; b.uDir.value.set(0, (2 + i * 2) / this.h);
      this.pass(this.bloom, this.bloomB);
      if (i === 0) {
        b.uTex.value = this.bloomB.texture; b.uDir.value.set(4 / this.w, 0);
        this.pass(this.bloom, this.bloomA);
      }
    }
    const q = this.blit.uniforms;
    q.uTex.value = this.outlineRt.texture; q.uBloom.value = this.bloomB.texture;
    q.uScale.value = this.scale; q.uSize.value.set(this.w, this.h); q.uFlash.value = clamp(this.flash, 0, 0.6);
    this.pass(this.blit, null);
  }
}

export const worldMaterial = (paint = 0xffffff) => {
  const c = new THREE.Color().setHex(paint, THREE.LinearSRGBColorSpace);
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: S.WORLD_VERT, fragmentShader: S.WORLD_FRAG, side: THREE.DoubleSide,
    uniforms: { ...U, uPaint: { value: new THREE.Vector3(c.r, c.g, c.b) }, uChar: { value: 1 } },
  });
};
export const waterMaterial = () => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: S.WORLD_VERT, fragmentShader: S.WATER_FRAG, side: THREE.DoubleSide,
  uniforms: { ...U, uPaint: { value: new THREE.Vector3(1, 1, 1) }, uChar: { value: 1 } },
});
export const lineMaterial = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.LINE_VERT, fragmentShader: S.LINE_FRAG, uniforms: { ...U } });

/** A growable batch of camera-facing sprites drawn in one call. */
export class SpriteBatch {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private a: Record<'iPos' | 'iUv' | 'iSize' | 'iTint', THREE.InstancedBufferAttribute>;
  count = 0;
  constructor(readonly max: number, map: THREE.Texture, array: boolean) {
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo.index = q.index;
    this.geo.setAttribute('position', q.getAttribute('position'));
    this.geo.setAttribute('uv', q.getAttribute('uv'));
    const mk = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.a = { iPos: mk(3), iUv: mk(4), iSize: mk(4), iTint: mk(4) };
    for (const k in this.a) this.geo.setAttribute(k, this.a[k as 'iPos']);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.SPRITE_VERT, fragmentShader: S.SPRITE_FRAG, defines: array ? { ARRAY: 1 } : {},
      uniforms: { ...U, uMap: { value: map } }, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
  }
  clear() { this.count = 0; }
  add(x: number, y: number, z: number, u: number, v: number, uw: number, vh: number, w: number, h: number, foot: number, layer: number, r = 1, g = 1, b = 1, e = 0) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.a.iPos.setXYZ(i, x, y, z);
    this.a.iUv.setXYZW(i, u, v, uw, vh);
    this.a.iSize.setXYZW(i, w, h, foot, layer);
    this.a.iTint.setXYZW(i, r, g, b, e);
  }
  commit() {
    this.geo.instanceCount = this.count;
    for (const k in this.a) {
      const at = this.a[k as 'iPos'];
      at.clearUpdateRanges();
      at.addUpdateRange(0, this.count * at.itemSize);
      at.needsUpdate = true;
    }
  }
}
