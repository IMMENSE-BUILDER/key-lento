import * as THREE from 'three';
import { PPM, Rng, clamp, hex } from '../core';
import { LightSrc, Pipeline, SpriteBatch, lineMaterial } from '../render/pipeline';
import { dummyTexture } from '../render/shaders';
import { GROUP, Physics, RAPIER, groups } from './physics';
import { PartName } from './models';
import { Vehicle } from './vehicle';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; drag: number; life: number; max: number; s0: number; s1: number; c: [number, number, number][]; em: number }
interface Debris { body: RAPIER.RigidBody; mesh: THREE.Group; life: number }
const MAX = 1400, LINES = 128;
const c = (...h: number[]) => h.map(hex);
const FIRE = c(0xfff6c8, 0xffd24a, 0xff8a2a, 0xd8402a, 0x5a3a48, 0x3a3444), SMOKE = c(0x6b6474, 0x544e60, 0x3e394a), DUST = c(0xe8d6ae, 0xcdb892), SPARK = c(0xfff6c8, 0xffc24a), SPLASH = c(0xe8fbf6, 0xa6e8e0, 0x6cc8c4), BLOOD = c(0xc8302a, 0x8a1f26), BLACK = c(0x3a3542, 0x2a2632);

export class Effects {
  shake = 0; shakeX = 0; shakeY = 0;
  readonly lights: (LightSrc & { t: number; t0: number })[] = [];
  private ps: P[] = [];
  private batch = new SpriteBatch(MAX, dummyTexture, false);
  private debris: Debris[] = [];
  private lines: { a: THREE.Vector3; b: THREE.Vector3; t: number; col: [number, number, number] }[] = [];
  private lineGeo = new THREE.BufferGeometry();
  private rng = new Rng(99);
  constructor(private scene: THREE.Object3D, private phys: Physics, private pipe: Pipeline) {
    scene.add(this.batch.mesh);
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINES * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.lineGeo.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(LINES * 8), 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.LineSegments(this.lineGeo, lineMaterial()); m.frustumCulled = false; scene.add(m);
  }
  private add(x: number, y: number, z: number, sp: number, up: number, life: number, s0: number, s1: number, col: P['c'], em = 0, g = 0, drag = 1.5) {
    if (this.ps.length >= MAX) return;
    const a = this.rng.range(0, 6.28), k = sp * Math.sqrt(this.rng.next());
    this.ps.push({ x, y, z, vx: Math.cos(a) * k, vy: up * this.rng.range(0.4, 1.1), vz: Math.sin(a) * k, g, drag, life: 0, max: life * this.rng.range(0.6, 1.15), s0, s1, c: col, em });
  }
  smoke(x: number, y: number, z: number, dark = false) { this.add(x, y, z, 0.5, 2.6, 1.5, 3, 8, dark ? BLACK : SMOKE, 0, 0, 0.6); }
  fire(x: number, y: number, z: number) { this.add(x, y, z, 0.8, 3.4, 0.7, 7, 2, FIRE, 1.4, 0, 1); }
  dust(x: number, z: number) { this.add(x, 0.2, z, 1, 0.9, 0.6, 2, 5, DUST); }
  tyre(x: number, z: number) { this.add(x, 0.2, z, 0.6, 0.8, 0.7, 3, 6, c(0xd8d2d6, 0xb9b2ba)); }
  sparks(x: number, y: number, z: number, n = 6) { for (let i = 0; i < n; i++) this.add(x, y, z, 6, 4, 0.3, 1, 1, SPARK, 1.8, -14); }
  blood(x: number, y: number, z: number, n = 6) { for (let i = 0; i < n; i++) this.add(x, y, z, 2.4, 2.4, 0.5, 2, 1, BLOOD, 0, -14); }
  splash(x: number, z: number, n = 14) { for (let i = 0; i < n; i++) this.add(x, -1, z, 3, 5, 0.7, 3, 1, SPLASH, 0, -12); }
  sugar(x: number, y: number, z: number) { for (let i = 0; i < 26; i++) this.add(x, y, z, 4, 4, 1, 4, 2, c(0xffffff, 0xf4efe6, 0xd8d2d6), 0, -5); }
  casing(x: number, z: number) { this.add(x, 1.1, z, 1.8, 2.6, 0.5, 1, 1, c(0xf6cf4e), 0, -14); }
  chips(x: number, y: number, z: number) { for (let i = 0; i < 5; i++) this.add(x, y, z, 2.6, 2.6, 0.4, 2, 1, c(0xe8dcc8, 0xa79b8c), 0, -12); }
  muzzle(x: number, y: number, z: number, yaw: number, big = 1) {
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    for (let i = 0; i < 4; i++) this.ps.push({ x: x + sx * i * 0.17, y, z: z + sz * i * 0.17, vx: sx * 3, vy: 0, vz: sz * 3, g: 0, drag: 0, life: 0, max: 0.055, s0: (5 - i) * big, s1: 1, c: SPARK, em: 2 });
    this.light(x + sx, z + sz, 5, [1.4, 1, 0.5], 0.06);
  }
  light(x: number, z: number, r: number, color: [number, number, number], t: number, k = 1.2) { this.lights.push({ x, z, r, color, k, t, t0: t }); }
  tracer(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: [number, number, number] = [1, 0.92, 0.6]) { if (this.lines.length < LINES) this.lines.push({ a: new THREE.Vector3(x0, y0, z0), b: new THREE.Vector3(x1, y1, z1), t: 0.07, col }); }
  explosion(x: number, y: number, z: number, d: number) {
    for (let i = 0; i < 70; i++) this.add(x, y + 0.5, z, 9, 7, 0.9, 13, 3, FIRE, 1.6, 1.5, 2.6);
    for (let i = 0; i < 34; i++) this.add(x, y + 1, z, 5, 5, 2.4, 6, 14, BLACK, 0, 0.8, 1.6);
    this.sparks(x, y + 1, z, 26);
    this.light(x, z, 17, [1.8, 1, 0.45], 0.55, 1.6);
    this.kick(clamp(16 - d * 0.28, 0, 14));
    this.pipe.flash = Math.max(this.pipe.flash, clamp(0.32 - d * 0.008, 0, 0.32));
  }
  kick(px: number) { this.shake = Math.max(this.shake, px); }

  detach(v: Vehicle, n: PartName, ix: number, iz: number) {
    const m = v.takePart(n); if (!m) return;
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox!, ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    v.group.updateMatrixWorld();
    const w = ctr.clone().applyMatrix4(v.group.matrixWorld), q = v.group.quaternion, grp = new THREE.Group();
    m.position.copy(ctr).negate(); grp.add(m); this.scene.add(grp);
    const b = this.phys.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(w.x, w.y + 0.15, w.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinvel(v.vx * 0.6 + ix, 4 + this.rng.range(0, 2.5), v.vz * 0.6 + iz).setAngvel({ x: this.rng.range(-7, 7), y: this.rng.range(-7, 7), z: this.rng.range(-7, 7) }).setLinearDamping(0.3).setAngularDamping(0.8));
    this.phys.world.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(0.06, sz.x / 2), Math.max(0.05, sz.y / 2), Math.max(0.06, sz.z / 2)).setMass(24).setFriction(0.7).setRestitution(0.25).setCollisionGroups(groups(GROUP.DEBRIS, GROUP.STATIC | GROUP.CAR)), b);
    this.debris.push({ body: b, mesh: grp, life: 22 });
    if (this.debris.length > 46) this.debris[0].life = 0;
  }
  get debrisCount() { return this.debris.length; }

  update(dt: number) {
    this.pipe.flash = Math.max(0, this.pipe.flash - dt * 2.2);
    this.shake = Math.max(0, this.shake - dt * (8 + this.shake * 4));
    this.shakeX = Math.round((Math.random() * 2 - 1) * this.shake); this.shakeY = Math.round((Math.random() * 2 - 1) * this.shake);
    let n = 0;
    this.batch.clear();
    for (const p of this.ps) {
      p.life += dt; if (p.life >= p.max) continue;
      const f = Math.exp(-p.drag * dt); p.vx *= f; p.vz *= f; p.vy = p.vy * f + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.g < 0 && p.vy < 0 && p.y > -0.6) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      const t = p.life / p.max, s = Math.max(1, Math.round(p.s0 + (p.s1 - p.s0) * t)), k = p.c[Math.min(p.c.length - 1, Math.floor(t * p.c.length))];
      this.batch.add(p.x, p.y, p.z, 0, 0, 1, 1, s, s, s >> 1, -1, k[0], k[1], k[2], -(p.em ? p.em * (1 - t * 0.8) : 0.001));
      this.ps[n++] = p;
    }
    this.ps.length = n;
    this.batch.commit();
    for (let i = this.lights.length - 1; i >= 0; i--) { const l = this.lights[i]; l.t -= dt; if (l.t <= 0) this.lights.splice(i, 1); }
    const pos = this.lineGeo.getAttribute('position') as THREE.BufferAttribute, col = this.lineGeo.getAttribute('aCol') as THREE.BufferAttribute;
    this.lines = this.lines.filter((l) => (l.t -= dt) > 0);
    this.lines.forEach((l, i) => { pos.setXYZ(i * 2, l.a.x, l.a.y, l.a.z); pos.setXYZ(i * 2 + 1, l.b.x, l.b.y, l.b.z); for (const j of [0, 1]) col.setXYZW(i * 2 + j, l.col[0], l.col[1], l.col[2], 1.7); });
    this.lineGeo.setDrawRange(0, this.lines.length * 2); pos.needsUpdate = col.needsUpdate = true;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.life -= dt;
      if (d.life <= 0) { this.scene.remove(d.mesh); this.phys.world.removeRigidBody(d.body); this.debris.splice(i, 1); continue; }
      const p = d.body.translation(), r = d.body.rotation(); d.mesh.position.set(p.x, p.y, p.z); d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (p.y < -5) d.life = 0;
    }
    void PPM;
  }
}
