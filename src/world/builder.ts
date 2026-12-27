import * as THREE from 'three';
import { PPM, hex } from '../core';
import { Layer, layerIndex } from '../render/textures';

export type V3 = [number, number, number];
export interface Opt { layer?: Layer; emis?: number; id?: number; sign?: { u: number; v: number; uw: number; vh: number }; paint?: boolean }

/** Accumulates flat-shaded polygons with the attributes the world shader expects. */
export class Geo {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; ids: number[] = []; lay: number[] = []; em: number[] = [];
  m = new THREE.Matrix4();
  id = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private n = new THREE.Vector3();

  at(x: number, y: number, z: number, yaw = 0) { this.m.makeRotationY(yaw).setPosition(x, y, z); return this; }

  poly(p: V3[], color: number, o: Opt = {}, uvs?: [number, number][]) {
    const w = p.map((q) => this.a.set(q[0], q[1], q[2]).applyMatrix4(this.m).clone());
    this.n.crossVectors(this.b.subVectors(w[1], w[0]), this.c.subVectors(w[2], w[0]));
    if (this.n.lengthSq() < 1e-10 && w.length > 3) this.n.crossVectors(this.b.subVectors(w[2], w[0]), this.c.subVectors(w[3], w[0]));
    this.n.normalize();
    // Texels are sized to one screen pixel: horizontals at PPM, verticals foreshortened by the camera.
    const u0 = new THREE.Vector3(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]).normalize();
    const nl = new THREE.Vector3().crossVectors(u0, new THREE.Vector3(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]));
    const v0 = nl.cross(u0).normalize();
    const c: V3 = o.paint ? [-(color / 100), 0, 0] : hex(color);
    const emit = (i: number) => {
      this.pos.push(w[i].x, w[i].y, w[i].z);
      this.nor.push(this.n.x, this.n.y, this.n.z);
      if (o.sign && uvs) this.uv.push(o.sign.u + uvs[i][0] * o.sign.uw, o.sign.v + uvs[i][1] * o.sign.vh);
      else {
        const r = [p[i][0] - p[0][0], p[i][1] - p[0][1], p[i][2] - p[0][2]];
        this.uv.push((r[0] * u0.x + r[1] * u0.y + r[2] * u0.z) * PPM / 32, (r[0] * v0.x + r[1] * v0.y + r[2] * v0.z) * PPM * 0.75 / 32);
      }
      this.col.push(c[0], c[1], c[2]);
      this.ids.push(o.id ?? this.id);
      this.lay.push(o.sign ? -1 : layerIndex(o.layer));
      this.em.push(o.emis ?? 0);
    };
    for (let i = 1; i < p.length - 1; i++) { emit(0); emit(i); emit(i + 1); }
  }

  /** Box from its base centre, optionally with a smaller or shifted top (dx,dz). */
  box(x: number, y: number, z: number, w: number, h: number, l: number, color: number, o: Opt = {}, top: { w?: number; l?: number; dx?: number; dz?: number; color?: number; layer?: Layer; none?: boolean } = {}) {
    const a = w / 2, b = l / 2, A = (top.w ?? w) / 2, B = (top.l ?? l) / 2, X = x + (top.dx ?? 0), Z = z + (top.dz ?? 0), Y = y + h;
    const p: V3[] = [[x - a, y, z + b], [x + a, y, z + b], [x + a, y, z - b], [x - a, y, z - b], [X - A, Y, Z + B], [X + A, Y, Z + B], [X + A, Y, Z - B], [X - A, Y, Z - B]];
    this.poly([p[0], p[1], p[5], p[4]], color, o);
    this.poly([p[1], p[2], p[6], p[5]], color, o);
    this.poly([p[2], p[3], p[7], p[6]], color, o);
    this.poly([p[3], p[0], p[4], p[7]], color, o);
    if (!top.none) this.poly([p[4], p[5], p[6], p[7]], top.color ?? color, { ...o, paint: o.paint && top.color === undefined, layer: top.layer ?? (top.color !== undefined ? undefined : o.layer) });
  }
  /** Gable roof with the ridge along local x. */
  gable(x: number, y: number, z: number, w: number, h: number, l: number, color: number, wall: number, o: Opt = {}, wallO: Opt = {}, over = 0.5) {
    const a = w / 2 + over, b = l / 2 + over, k = (over * h) / (l / 2);
    this.poly([[x - a, y - k, z + b], [x + a, y - k, z + b], [x + a, y + h, z], [x - a, y + h, z]], color, o);
    this.poly([[x + a, y - k, z - b], [x - a, y - k, z - b], [x - a, y + h, z], [x + a, y + h, z]], color, o);
    this.poly([[x + w / 2, y, z + l / 2], [x + w / 2, y, z - l / 2], [x + w / 2, y + h - 0.05, z]], wall, wallO);
    this.poly([[x - w / 2, y, z - l / 2], [x - w / 2, y, z + l / 2], [x - w / 2, y + h - 0.05, z]], wall, wallO);
  }
  hip(x: number, y: number, z: number, w: number, h: number, l: number, color: number, o: Opt = {}, over = 0.5) {
    const a = w / 2 + over, b = l / 2 + over, r = Math.max(0.2, w / 2 - l / 2);
    this.poly([[x - a, y, z + b], [x + a, y, z + b], [x + r, y + h, z], [x - r, y + h, z]], color, o);
    this.poly([[x + a, y, z - b], [x - a, y, z - b], [x - r, y + h, z], [x + r, y + h, z]], color, o);
    this.poly([[x + a, y, z + b], [x + a, y, z - b], [x + r, y + h, z]], color, o);
    this.poly([[x - a, y, z - b], [x - a, y, z + b], [x - r, y + h, z]], color, o);
  }
  /** Low barrel roof along local x, as on trailers and quonset shops. */
  barrel(x: number, y: number, z: number, w: number, h: number, l: number, color: number, wall: number, o: Opt = {}) {
    const n = 6, pt = (i: number): [number, number] => { const t = (i / n) * Math.PI; return [y + Math.sin(t) * h, z + Math.cos(t) * l / 2]; };
    for (let i = 0; i < n; i++) {
      const [y0, z0] = pt(i), [y1, z1] = pt(i + 1);
      this.poly([[x - w / 2, y0, z0], [x + w / 2, y0, z0], [x + w / 2, y1, z1], [x - w / 2, y1, z1]], color, o);
    }
    const cap = Array.from({ length: n + 1 }, (_, i) => pt(i));
    this.poly(cap.map(([Y, Z]) => [x + w / 2, Y, Z] as V3), wall);
    this.poly(cap.map(([Y, Z]) => [x - w / 2, Y, Z] as V3).reverse(), wall);
  }
  cyl(x: number, y: number, z: number, r: number, h: number, color: number, o: Opt = {}, n = 8, rTop = r, topColor = color) {
    const p = (i: number, R: number, Y: number): V3 => [x + Math.sin((i / n) * Math.PI * 2) * R, Y, z + Math.cos((i / n) * Math.PI * 2) * R];
    for (let i = 0; i < n; i++) this.poly([p(i, r, y), p(i + 1, r, y), p(i + 1, rTop, y + h), p(i, rTop, y + h)], color, o);
    this.poly(Array.from({ length: n }, (_, i) => p(i, rTop, y + h)), topColor, o);
  }
  /** Wheel/log lying along local x. */
  roll(x: number, y: number, z: number, r: number, w: number, color: number, face: number, n = 8, o: Opt = {}) {
    const p = (i: number, X: number): V3 => [X, y + Math.sin((i / n) * Math.PI * 2) * r, z + Math.cos((i / n) * Math.PI * 2) * r];
    for (let i = 0; i < n; i++) this.poly([p(i, x - w / 2), p(i, x + w / 2), p(i + 1, x + w / 2), p(i + 1, x - w / 2)], color, o);
    this.poly(Array.from({ length: n }, (_, i) => p(n - i, x + w / 2)), face, o);
    this.poly(Array.from({ length: n }, (_, i) => p(i, x - w / 2)), face, o);
  }
  /** Upright sign panel facing local +z, readable from both sides. */
  sign(x: number, y: number, z: number, w: number, h: number, s: NonNullable<Opt['sign']>, emis = 0.9, thick = 0.12) {
    const q: [number, number][] = [[0, 1], [1, 1], [1, 0], [0, 0]];
    this.poly([[x - w / 2, y, z + thick], [x + w / 2, y, z + thick], [x + w / 2, y + h, z + thick], [x - w / 2, y + h, z + thick]], 0xffffff, { sign: s, emis }, q);
    this.poly([[x + w / 2, y, z - thick], [x - w / 2, y, z - thick], [x - w / 2, y + h, z - thick], [x + w / 2, y + h, z - thick]], 0xffffff, { sign: s, emis }, q);
    this.poly([[x - w / 2, y + h, z + thick], [x + w / 2, y + h, z + thick], [x + w / 2, y + h, z - thick], [x - w / 2, y + h, z - thick]], 0x3a3040);
    this.poly([[x + w / 2, y, z + thick], [x + w / 2, y, z - thick], [x + w / 2, y + h, z - thick], [x + w / 2, y + h, z + thick]], 0x3a3040);
    this.poly([[x - w / 2, y, z - thick], [x - w / 2, y, z + thick], [x - w / 2, y + h, z + thick], [x - w / 2, y + h, z - thick]], 0x3a3040);
  }
  get empty() { return this.pos.length === 0; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.col, 3));
    g.setAttribute('aId', f(this.ids, 1)); g.setAttribute('aLayer', f(this.lay, 1)); g.setAttribute('aEmis', f(this.em, 1));
    return g;
  }
}
