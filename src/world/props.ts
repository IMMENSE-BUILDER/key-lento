import * as THREE from 'three';
import { Geo } from './builder';
import { P, headingAt } from './path';

export type PropType = 'lamp' | 'globe' | 'dock' | 'hydrant' | 'stop' | 'limit' | 'bin' | 'dumpster' | 'bench' | 'cone' | 'barrier' | 'mailbox' | 'picnic' | 'umbrella0' | 'umbrella1' | 'umbrella2' | 'fence' | 'chain' | 'news' | 'crate' | 'chair' | 'meter' | 'bags';
export interface Prop { type: PropType; idx: number; group: string; x: number; z: number; y: number; yaw: number; r: number; h: number; broken: number; dirX: number; dirZ: number; lamp?: number; collider?: number }

const TEAL = 0x1c6b63, DARK = 0x2b2735;
const umb = (a: number, b: number) => (g: Geo) => {
  g.cyl(0, 0, 0, 0.06, 2.1, 0xe8dfcf, {}, 5);
  for (let i = 0; i < 8; i++) {
    const p = (k: number): [number, number, number] => [Math.sin(k * Math.PI / 4) * 1.5, 1.95, Math.cos(k * Math.PI / 4) * 1.5];
    g.poly([p(i), p(i + 1), [0, 2.75, 0]], i % 2 ? a : b);
  }
};
const DEFS: Record<PropType, { r: number; h: number; build: (g: Geo) => void }> = {
  lamp: { r: 0.3, h: 7, build: (g) => { g.box(0, 0, 0, 0.5, 0.9, 0.5, 0xd8cfc0); g.box(0, 0.9, 0, 0.24, 6.3, 0.24, TEAL); g.box(0, 7, 1.1, 0.2, 0.2, 2.6, TEAL); g.box(0, 6.86, 2.5, 0.45, 0.26, 1.2, 0xffe9ad, { emis: 1 }); } },
  globe: { r: 0.25, h: 4, build: (g) => { g.box(0, 0, 0, 0.34, 0.5, 0.34, DARK); g.box(0, 0.5, 0, 0.2, 3.1, 0.2, DARK); g.cyl(0, 3.6, 0, 0.36, 0.7, 0xfff0c4, { emis: 1 }, 8, 0.3); } },
  dock: { r: 0.25, h: 3, build: (g) => { g.box(0, -1.6, 0, 0.35, 4.3, 0.35, 0x5a3c2c); g.box(0, 2.7, 0, 0.5, 0.45, 0.5, 0xffe9b0, { emis: 1 }); g.box(0, 3.15, 0, 0.6, 0.12, 0.6, DARK); } },
  hydrant: { r: 0.25, h: 0.9, build: (g) => { g.cyl(0, 0, 0, 0.24, 0.7, 0xd8402f, {}, 6); g.cyl(0, 0.7, 0, 0.2, 0.22, 0xf4efe4, {}, 6, 0.08); g.box(0, 0.4, 0, 0.7, 0.18, 0.2, 0xd8402f); } },
  stop: { r: 0.2, h: 2.6, build: (g) => { g.box(0, 0, 0, 0.1, 2.2, 0.1, 0x8e8a90); g.roll(0, 2.4, 0, 0.55, 0.1, 0xf2ece0, 0xcf3328, 8); } },
  limit: { r: 0.2, h: 2.4, build: (g) => { g.box(0, 0, 0, 0.1, 1.6, 0.1, 0x8e8a90); g.box(0, 1.5, 0, 0.95, 1.2, 0.08, 0xf5efe2); g.box(-0.18, 1.8, 0.05, 0.22, 0.6, 0.06, DARK); g.box(0.2, 1.8, 0.05, 0.22, 0.6, 0.06, DARK); } },
  bin: { r: 0.35, h: 1, build: (g) => { g.cyl(0, 0, 0, 0.38, 0.95, 0x25505a, {}, 7, 0.42); g.cyl(0, 0.95, 0, 0.45, 0.14, 0x1a2830, {}, 7, 0.3); } },
  dumpster: { r: 1, h: 1.4, build: (g) => { g.box(0, 0.1, 0, 2.3, 1.1, 1.3, 0x2f6b4c, {}, { w: 2.5, l: 1.5 }); g.box(0, 1.2, 0, 2.5, 0.12, 1.5, 0x1e3a35); } },
  bench: { r: 0.6, h: 0.9, build: (g) => { g.box(0, 0.4, 0, 1.8, 0.12, 0.5, 0xa86c3c); g.box(0, 0.5, -0.24, 1.8, 0.5, 0.1, 0x8d562f); g.box(-0.7, 0, 0, 0.12, 0.4, 0.4, DARK); g.box(0.7, 0, 0, 0.12, 0.4, 0.4, DARK); } },
  cone: { r: 0.25, h: 0.8, build: (g) => { g.box(0, 0, 0, 0.55, 0.08, 0.55, 0xd4622a); g.cyl(0, 0.08, 0, 0.2, 0.35, 0xf07a2e, {}, 6, 0.14); g.cyl(0, 0.43, 0, 0.14, 0.14, 0xfaf2e0, {}, 6, 0.1); g.cyl(0, 0.57, 0, 0.1, 0.2, 0xf07a2e, {}, 6, 0.04); } },
  barrier: { r: 0.8, h: 1.2, build: (g) => { for (let i = 0; i < 5; i++) { g.box(-0.96 + i * 0.48, 0.75, 0, 0.48, 0.32, 0.1, i % 2 ? 0xf7f0e2 : 0xee6f2c); g.box(-0.96 + i * 0.48, 0.32, 0, 0.48, 0.26, 0.1, i % 2 ? 0xee6f2c : 0xf7f0e2); } g.box(-1, 0, 0, 0.12, 1.2, 0.6, 0xf4ecdc); g.box(1, 0, 0, 0.12, 1.2, 0.6, 0xf4ecdc); } },
  mailbox: { r: 0.2, h: 1.2, build: (g) => { g.box(0, 0, 0, 0.12, 0.85, 0.12, 0x7a5236); g.box(0, 0.85, 0, 0.32, 0.34, 0.6, 0xe9e4d8); g.box(0.2, 0.95, 0.1, 0.06, 0.3, 0.14, 0xd8402f); } },
  picnic: { r: 0.9, h: 0.9, build: (g) => { g.box(0, 0.72, 0, 1.9, 0.12, 0.85, 0xb97a45, { layer: 'planks' }); g.box(0, 0.4, 0.8, 1.9, 0.1, 0.32, 0x96603a); g.box(0, 0.4, -0.8, 1.9, 0.1, 0.32, 0x96603a); g.box(-0.6, 0, 0, 0.12, 0.7, 1.4, 0x6e4329); g.box(0.6, 0, 0, 0.12, 0.7, 1.4, 0x6e4329); } },
  umbrella0: { r: 0.3, h: 2.7, build: umb(0xe8463a, 0xfdf3dc) },
  umbrella1: { r: 0.3, h: 2.7, build: umb(0x23b3a8, 0xfdf3dc) },
  umbrella2: { r: 0.3, h: 2.7, build: umb(0xf4a13a, 0xe2508a) },
  fence: { r: 1.1, h: 1.7, build: (g) => { g.box(0, 0, 0, 2.5, 1.65, 0.12, 0x9b8468, { layer: 'planks' }); g.box(-1.2, 0, 0, 0.18, 1.85, 0.18, 0x6f543c); } },
  chain: { r: 1.1, h: 1.8, build: (g) => { g.box(0, 0.1, 0, 2.5, 1.6, 0.05, 0xb9b7c4, { layer: 'lattice' }); g.box(0, 1.68, 0, 2.5, 0.1, 0.1, 0x7c7886); g.box(-1.2, 0, 0, 0.12, 1.85, 0.12, 0x5d5866); } },
  news: { r: 0.3, h: 1.1, build: (g) => { g.box(0, 0.2, 0, 0.6, 0.9, 0.5, 0x2f6fc0); g.box(0, 0.6, 0.27, 0.42, 0.35, 0.03, 0xdfe9ee); g.box(0, 0, 0, 0.2, 0.2, 0.3, DARK); } },
  crate: { r: 0.6, h: 0.9, build: (g) => { g.box(0, 0, 0, 1, 0.85, 1, 0xa86f3e, { layer: 'planks' }); g.box(0.15, 0.85, -0.1, 0.7, 0.55, 0.7, 0xc08a50, { layer: 'planks' }); } },
  chair: { r: 0.4, h: 0.9, build: (g) => { g.box(0, 0.35, 0, 0.65, 0.1, 0.65, 0xf4efe6); g.box(0, 0.4, -0.3, 0.65, 0.6, 0.1, 0xf4efe6); g.box(0, 0, 0, 0.5, 0.35, 0.5, 0xc9c0b5); } },
  meter: { r: 0.15, h: 1.3, build: (g) => { g.box(0, 0, 0, 0.1, 1, 0.1, 0x77727c); g.box(0, 1, 0, 0.26, 0.35, 0.2, 0x4b4a5c); } },
  bags: { r: 0.5, h: 0.7, build: (g) => { g.cyl(-0.25, 0, 0, 0.4, 0.55, 0x26232e, {}, 6, 0.12); g.cyl(0.35, 0, 0.1, 0.36, 0.5, 0x302c3a, {}, 6, 0.1); } },
};

const BAND = 160;

export class Props {
  list: Prop[] = [];
  private groups = new Map<string, Prop[]>();
  private meshes = new Map<string, THREE.InstancedMesh>();
  private band = (z: number) => Math.floor(z / BAND);
  private grid = new Map<number, Prop[]>();
  private falling = new Set<Prop>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private key = (x: number, z: number) => (Math.floor(x / 8) + 500) * 4000 + Math.floor(z / 8) + 500;

  add(type: PropType, s: number, d: number, yaw = 0, y = 0): Prop {
    const p = P(s, d);
    return this.addXZ(type, p.x, p.z, headingAt(s) + yaw, y);
  }
  addXZ(type: PropType, x: number, z: number, yaw: number, y = 0): Prop {
    const id = `${type}:${this.band(z)}`, l = this.groups.get(id) ?? this.groups.set(id, []).get(id)!;
    const o: Prop = { type, idx: l.length, group: id, x, z, y, yaw, r: DEFS[type].r, h: DEFS[type].h, broken: -1, dirX: 0, dirZ: 0 };
    l.push(o); this.list.push(o);
    const k = this.key(x, z);
    (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(o);
    return o;
  }
  build(scene: THREE.Object3D, mat: THREE.Material) {
    for (const [id, l] of this.groups) {
      const t = l[0].type;
      const g = new Geo();
      g.at(0, 0, 0);
      DEFS[t].build(g);
      const im = new THREE.InstancedMesh(g.build(), mat, l.length);
      im.frustumCulled = false;
      this.meshes.set(id, im);
      l.forEach((p) => this.pose(p, 0));
      scene.add(im);
    }
  }
  private pose(p: Prop, tilt: number) {
    const axis = new THREE.Vector3(p.dirZ, 0, -p.dirX);
    this.m.makeRotationY(p.yaw);
    if (tilt) { this.q.setFromAxisAngle(axis.normalize(), tilt); this.m.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(this.q)); }
    this.m.setPosition(p.x, p.y + (tilt ? Math.sin(tilt) * 0.2 : 0), p.z);
    const im = this.meshes.get(p.group)!;
    im.setMatrixAt(p.idx, this.m);
    im.instanceMatrix.needsUpdate = true;
  }
  /** Only bands of the chain within `r` metres are drawn. */
  show(z: number, r: number) { for (const [id, m] of this.meshes) { const b = +id.split(':')[1] * BAND; m.visible = z > b - r && z < b + BAND + r; } }
  near(x: number, z: number, r: number, fn: (p: Prop) => void) {
    const c = Math.ceil(r / 8);
    for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) {
      const l = this.grid.get(this.key(x + i * 8, z + j * 8));
      if (l) for (const p of l) if (p.broken < 0) fn(p);
    }
  }
  /** Knock a prop flat in the given direction. */
  smash(p: Prop, dx: number, dz: number) {
    const l = Math.hypot(dx, dz) || 1;
    p.broken = 0; p.dirX = dx / l; p.dirZ = dz / l;
    this.falling.add(p);
  }
  update(dt: number) {
    for (const p of this.falling) {
      p.broken += dt;
      const t = Math.min(1, p.broken / 0.45);
      p.x += p.dirX * dt * 3 * (1 - t); p.z += p.dirZ * dt * 3 * (1 - t);
      this.pose(p, t * t * 1.52);
      if (t >= 1) this.falling.delete(p);
    }
  }
  repairFar(x: number, z: number) {
    for (const p of this.list) if (p.broken > 0 && !this.falling.has(p) && Math.hypot(p.x - x, p.z - z) > 140) { p.broken = -1; this.pose(p, 0); }
  }
}
