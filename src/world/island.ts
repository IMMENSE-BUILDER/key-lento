import * as THREE from 'three';
import { Rng, shade } from '../core';
import { SignSheet, SpriteRef, SpriteSheet, buildAtlas, Layer } from '../render/textures';
import { SpriteBatch, lineMaterial, waterMaterial, worldMaterial } from '../render/pipeline';
import { U } from '../render/shaders';
import { Geo, Opt } from './builder';
import { Nav, nodeSD, EDGES } from './nav';
import { Props, PropType } from './props';
import { buildKeys, buildLand } from './keys';
import { ALL_ROWS, BRIDGES, BRIDGE_HW, BRIDGE_OUT, CHAIN_END, KEYS, keyAt, COL, DECKS, DROP, P, PIER_END, PIER_S, ROWS, S0, S1, ST, eastShore, headingAt, isLandSD, westShore } from './path';

type Face = 'N' | 'S' | 'E' | 'W';
export interface BoxCol { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number; pitch?: number }
export interface Spot { x: number; z: number; yaw: number; kind: 'lot' | 'drive' | 'dealer' | 'marina' | 'trailer' }
export interface Lamp { x: number; y: number; z: number; r: number; color: [number, number, number]; k: number; prop?: number; always?: boolean }
export interface Place { x: number; z: number; yaw: number }

const C = { road: 0x635b61, lot: 0xbfad91, walk: 0xe1d3b8, grass: 0x739e46, verge: 0x86b04c, sand: 0xf4d38f, wet: 0xcfae78, wall: 0x7d626b, line: 0xf3ead2, yellow: 0xe0a63c, drive: 0xcdbb9c };
const WARM: [number, number, number] = [1.25, 0.98, 0.5];
const Y = { grass: 0, sand: 0.02, lot: 0.04, walk: 0.06, verge: 0.075, apron: 0.085, road: 0.1, mark: 0.12 };
const MAP_SCALE = 1, MAP_X = -440, MAP_Z = -480, MAP_W = 2100, MAP_H = 3820;

export class Island {
  readonly group = new THREE.Group();
  readonly nav = new Nav();
  readonly props = new Props();
  readonly boxes: BoxCol[] = [];
  readonly trunks: { x: number; z: number; r: number }[] = [];
  readonly spots: Spot[] = [];
  readonly moorings: { x: number; z: number; yaw: number; halfWidth: number; halfLength: number }[] = [];
  readonly lamps: Lamp[] = [];
  readonly ground: number[] = [];
  readonly map = document.createElement('canvas');
  readonly places: Record<string, Place> = {};
  readonly sprites = new SpriteSheet();
  readonly signs = new SignSheet();
  private mc: CanvasRenderingContext2D;
  private chunks = new Map<string, Geo>();
  reserved: [number, number, number, number][] = [];
  rng = new Rng(4242);
  private idc = 3;
  private wires: number[] = [];
  private flora: { x: number; z: number; ref: SpriteRef; tint: number }[] = [];

  constructor() {
    this.map.width = MAP_W * MAP_SCALE; this.map.height = MAP_H * MAP_SCALE;
    this.mc = this.map.getContext('2d')!;
    this.mc.fillStyle = '#2f9f98';
    this.mc.fillRect(0, 0, this.map.width, this.map.height);
    this.terrain();
    // A separate seed keeps Key Lento itself unchanged.
    const own = this.rng; this.rng = new Rng(90210); buildLand(this); this.rng = own;
    this.roads();
    this.blocks();
    this.harbor();
    this.beach();
    this.trailerPark();
    this.streetFurniture();
    this.vegetation();
    buildKeys(this);
    this.finish();
  }

  /** Nearest clinic, police station or ammo shop anywhere on the chain. */
  nearestPlace(kind: string, x: number, z: number): Place | null {
    let b: Place | null = null, bd = 1e9;
    for (const k in this.places) if (k === kind || k.startsWith(kind + ':')) { const p = this.places[k], q = Math.hypot(p.x - x, p.z - z); if (q < bd) { bd = q; b = p; } }
    return b;
  }
  private plants: { z: number; mesh: THREE.Object3D }[] = [];
  /** Hide scenery the camera cannot reach. */
  show(z: number, r: number) { this.props.show(z, r); for (const p of this.plants) p.mesh.visible = Math.abs(p.z + 80 - z) < 80 + r; }

  static mapX = (x: number) => (x - MAP_X) * MAP_SCALE;
  static mapZ = (z: number) => (z - MAP_Z) * MAP_SCALE;
  static readonly mapScale = MAP_SCALE;

  // ---------- helpers ----------
  private chunk(x: number, z: number) {
    const k = `${Math.floor(x / 56)},${Math.floor(z / 56)}`;
    let g = this.chunks.get(k);
    if (!g) this.chunks.set(k, (g = new Geo()));
    return g;
  }
  newId() { this.idc = (this.idc % 1900) + 1; return this.idc; }
  private yawOf(s: number, f: Face) { return headingAt(s) + { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }[f]; }
  /** Point a chunk's builder at a structure's local frame (+z is its front). */
  place(s: number, d: number, f: Face, y = 0) {
    const p = P(s, d), yaw = this.yawOf(s, f), g = this.chunk(p.x, p.z);
    g.at(p.x, y, p.z, yaw);
    g.id = this.newId();
    const w = (lx: number, lz: number) => ({ x: p.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z: p.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz });
    return { g, p, yaw, w };
  }
  reserve(s0: number, s1: number, d0: number, d1: number) { this.reserved.push([Math.min(s0, s1), Math.max(s0, s1), Math.min(d0, d1), Math.max(d0, d1)]); }
  isFree(s: number, d: number, m: number) {
    for (const r of this.reserved) if (s > r[0] - m && s < r[1] + m && d > r[2] - m && d < r[3] + m) return false;
    return true;
  }
  strip(s0: number, s1: number, d0: number | ((s: number) => number), d1: number | ((s: number) => number), y: number, color: number, o: { step?: number; map?: number | null; solid?: boolean; opt?: Opt } = {}) {
    const f0 = typeof d0 === 'number' ? () => d0 : d0, f1 = typeof d1 === 'number' ? () => d1 : d1;
    const n = Math.max(1, Math.ceil((s1 - s0) / (o.step ?? 5)));
    const mc = o.map === null ? 0 : (o.map ?? color);
    this.mc.fillStyle = '#' + mc.toString(16).padStart(6, '0');
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
      const A = P(a, f0(a)), B = P(b, f0(b)), D = P(b, f1(b)), E = P(a, f1(a));
      const parts = Math.max(1, Math.ceil(Math.abs(f1(a) - f0(a)) / 50));
      for (let k = 0; k < parts; k++) {
        const t0 = k / parts, t1 = (k + 1) / parts, L = (p: typeof A, q: typeof A, t: number): [number, number, number] => [p.x + (q.x - p.x) * t, y, p.z + (q.z - p.z) * t];
        const q = [L(A, E, t0), L(B, D, t0), L(B, D, t1), L(A, E, t1)];
        const g = this.chunk(q[0][0], q[0][2]);
        g.m.identity();
        g.poly(q, color, { id: 0, ...o.opt });
        if (o.solid) for (const j of [0, 1, 2, 0, 2, 3]) this.ground.push(q[j][0], 0, q[j][2]);
      }
      if (o.map !== null) {
        this.mc.beginPath();
        for (const p of [A, B, D, E]) this.mc.lineTo(Island.mapX(p.x), Island.mapZ(p.z));
        this.mc.closePath(); this.mc.fill();
        this.mc.strokeStyle = this.mc.fillStyle; this.mc.lineWidth = 0.6; this.mc.stroke();
      }
    }
  }
  flat(g: Geo, x: number, z: number, w: number, l: number, y: number, color: number) {
    g.poly([[x - w / 2, y, z + l / 2], [x + w / 2, y, z + l / 2], [x + w / 2, y, z - l / 2], [x - w / 2, y, z - l / 2]], color, { id: 0 });
  }
  solid(p: { x: number; z: number }, yaw: number, w: number, h: number, l: number, lx = 0, lz = 0, y = 0) {
    this.boxes.push({ x: p.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, y: y + h / 2, z: p.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz, hx: w / 2, hy: h / 2, hz: l / 2, yaw });
  }
  mapRect(p: { x: number; z: number }, yaw: number, w: number, l: number, color: string) {
    const c = this.mc;
    c.save(); c.translate(Island.mapX(p.x), Island.mapZ(p.z)); c.rotate(-yaw);
    c.fillStyle = color; c.fillRect((-w / 2) * MAP_SCALE, (-l / 2) * MAP_SCALE, w * MAP_SCALE, l * MAP_SCALE); c.restore();
  }
  /** Flat panel stuck on a wall. face 0 front, 1 right, 2 back, 3 left; u runs along the wall. */
  panel(g: Geo, face: number, hw: number, hl: number, u: number, y: number, w: number, h: number, color: number, o: Opt = {}, off = 0.05) {
    const a = u - w / 2, b = u + w / 2, Y1 = y + h;
    const q: [number, number, number][] = face === 0 ? [[a, y, hl + off], [b, y, hl + off], [b, Y1, hl + off], [a, Y1, hl + off]]
      : face === 2 ? [[b, y, -hl - off], [a, y, -hl - off], [a, Y1, -hl - off], [b, Y1, -hl - off]]
        : face === 1 ? [[hw + off, y, -a], [hw + off, y, -b], [hw + off, Y1, -b], [hw + off, Y1, -a]]
          : [[-hw - off, y, a], [-hw - off, y, b], [-hw - off, Y1, b], [-hw - off, Y1, a]];
    g.poly(q, color, o);
  }
  window(g: Geo, face: number, hw: number, hl: number, u: number, y: number, w: number, h: number, trim = 0xf4ecdc, lit = this.rng.chance(0.55), mull = true) {
    this.panel(g, face, hw, hl, u, y - 0.14, w + 0.36, h + 0.3, trim, {}, 0.05);
    this.panel(g, face, hw, hl, u, y, w, h, 0x27323f, {}, 0.09);
    if (lit) this.panel(g, face, hw, hl, u, y, w, h, 0xffd772, { emis: 0.3 }, 0.1);
    this.panel(g, face, hw, hl, u - w * 0.18, y + h * 0.15, 0.16, h * 0.7, 0x7f98a6, {}, 0.12);
    if (mull) this.panel(g, face, hw, hl, u + 0.05, y, 0.12, h, trim, {}, 0.13);
  }
  door(g: Geo, hw: number, hl: number, u: number, color: number, w = 1.15) {
    this.panel(g, 0, hw, hl, u, 0, w + 0.35, 2.45, 0xf4ecdc, {}, 0.06);
    this.panel(g, 0, hw, hl, u, 0, w, 2.25, color, {}, 0.1);
    this.panel(g, 0, hw, hl, u + w * 0.3, 1, 0.14, 0.18, 0xf7d468, {}, 0.14);
    g.box(u, 0, hl + 0.5, w + 0.8, 0.14, 0.9, 0xa79b8c);
  }
  sprite(kind: string, s: number, d: number) { const p = P(s, d); this.spriteXZ(kind, p.x, p.z); }
  private spriteXZ(kind: string, x: number, z: number) {
    const n = Object.keys(this.sprites.refs).filter((k) => k.startsWith(kind));
    this.flora.push({ x, z, ref: this.sprites.refs[this.rng.pick(n)], tint: this.rng.range(0.94, 1.05) });
    if (kind === 'tree' || kind === 'palm' || kind === 'red') this.trunks.push({ x, z, r: kind === 'palm' ? 0.28 : 0.38 });
  }
  poleSign(s: number, d: number, lines: string[], bg: string, fg: string, h = 5.4) {
    const { g, p } = this.place(s, d, 'S');
    const yaw = this.rng.range(-0.16, 0.22);
    g.at(p.x, 0, p.z, yaw);
    const t = this.signs.text(lines, bg, fg);
    const w = t.w * 0.19, sh = t.h * 0.26;
    g.box(0, 0, 0, 0.34, h, 0.34, 0x4a4456);
    g.sign(0, h, 0, w, sh, t, 0.95, 0.16);
    this.boxes.push({ x: p.x, y: 2, z: p.z, hx: 0.25, hy: 2, hz: 0.25, yaw });
    this.reserve(s - 2, s + 2, d - 2, d + 2);
    this.lamps.push({ x: p.x, y: 3, z: p.z + 1.5, r: 5.5, color: [0.9, 0.62, 0.4], k: 0.7 });
  }

  // ---------- terrain & roads ----------
  private terrain() {
    const inner = (sgn: number) => (s: number) => (sgn > 0 ? eastShore(s) : westShore(s));
    this.strip(S0, S1, inner(-1), 0, Y.grass, C.grass, { step: 2, solid: true });
    this.strip(S0, S1, 0, inner(1), Y.grass, C.grass, { step: 2, solid: true });
    // Lighter lawn patches break up the green.
    for (let i = 0; i < 260; i++) {
      const s = this.rng.range(12, 800), d = this.rng.range(-100, 100), w = this.rng.range(3, 10), l = this.rng.range(3, 12);
      if (isLandSD(s, d - w) && isLandSD(s + l, d + w)) this.strip(s, s + l, d - w / 2, d + w / 2, 0.012, this.rng.chance(0.5) ? 0x7ba84b : 0x6a9442, { map: null });
    }
    // Beach: dry sand, wet rim.
    const blend = (s: number) => 86 + 26 * (1 - Math.min(1, Math.max(0, (s - 92) / 16))) + 24 * Math.max(0, Math.min(1, (s - 434) / 16));
    this.strip(94, 450, blend, (s) => eastShore(s), Y.sand, C.sand, { step: 3 });
    this.strip(100, 448, (s) => eastShore(s) - 3.2, (s) => eastShore(s), 0.03, C.wet, { step: 3 });
    // Seawall skirt and the shallow band beyond it.
    for (const f of [eastShore, westShore]) {
      const sgn = f === eastShore ? 1 : -1, st = 2;
      for (let s = S0; s < CHAIN_END; s += st) {
        if (!keyAt(s) || !keyAt(s + st)) continue;
        const a = P(s, f(s)), b = P(s + st, f(s + st)), g = this.chunk(a.x, a.z);
        g.m.identity();
        const beach = sgn > 0 && (s > 100 && s < 446 || s > 3680 && s < 3990);
        g.poly([[a.x, -1.6, a.z], [b.x, -1.6, b.z], [b.x, 0, b.z], [a.x, 0, a.z]], beach ? 0xa48d74 : C.wall, { id: 1 });
        if (!beach) { const a2 = P(s, f(s) - sgn * 0.8), b2 = P(s + st, f(s + st) - sgn * 0.8); g.poly([[a.x, 0.05, a.z], [b.x, 0.05, b.z], [b2.x, 0.05, b2.z], [a2.x, 0.05, a2.z]], 0x9c8088, { id: 0 }); }
      }
    }
    for (const s of KEYS.flatMap((k) => [k.s0, k.s1])) {
      const a = P(s, westShore(s)), b = P(s, eastShore(s)), g = this.chunk(a.x, a.z);
      g.m.identity(); g.poly([[a.x, -1.6, a.z], [b.x, -1.6, b.z], [b.x, 0, b.z], [a.x, 0, a.z]], C.wall, { id: 1 });
    }
    // Unfinished highway bridges off each tip.
    for (const [a, b, bar] of [[-BRIDGE_OUT, S0, -16], [CHAIN_END, CHAIN_END + BRIDGE_OUT, CHAIN_END + 16]]) {
      this.strip(a, b, -11.4, 11.4, 0.02, 0xb4a4a4);
      this.strip(a, b, -10, 10, Y.road, C.road);
      for (const d of [-11, 11]) {
        const n = 8;
        for (let i = 0; i < n; i++) { const s = a + ((b - a) * (i + 0.5)) / n; const { g, p, yaw } = this.place(s, d, 'S'); g.id = 2; g.box(0, 0, 0, 0.5, 1, (b - a) / n + 0.05, 0xd4c6c0); this.solid(p, yaw, 0.5, 1, (b - a) / n); }
      }
      for (let i = 0; i < 4; i++) { const s = a + ((b - a) * (i + 0.5)) / 4, { g, p, yaw } = this.place(s, 0, 'S'); g.id = 1; g.box(0, -2.2, 0, 22.8, 2.2, (b - a) / 4, 0x8d7f8c, {}, { none: true }); this.boxes.push({ x: p.x, y: -0.5, z: p.z, hx: 11.4, hy: 0.5, hz: (b - a) / 8 + 0.2, yaw }); }
      for (let d = -8.5; d <= 8.5; d += 2.4) this.props.add('barrier', bar, d);
      this.reserve(a, b, -14, 14);
    }
  }

  private roads() {
    const mark = (s0: number, s1: number, d: number, w: number, c: number, dash = 0, gap = 0) => {
      if (!dash) return this.strip(s0, s1, d - w / 2, d + w / 2, Y.mark, c, { map: null });
      for (let s = s0; s < s1 - 1; s += dash + gap) this.strip(s, Math.min(s1, s + dash), d - w / 2, d + w / 2, Y.mark, c, { map: null, step: 8 });
    };
    // Sidewalks first, asphalt over them, so every junction joins cleanly.
    for (const [a, b] of EDGES) {
      const [sa, da] = nodeSD(a), [sb, db] = nodeSD(b);
      if (a[0] === b[0]) {
        const h = a[0] === 'H', dirt = !h && keyAt(sa)?.id === 'mangrove';
        for (const sg of [-1, 1]) {
          const o = h ? [11.4, 14.6] : [ST + 0.7, ST + 3];
          this.strip(sa - 7.5, sb + 7.5, da + sg * o[0], da + sg * o[1], Y.walk, dirt ? 0x9a8a5e : C.walk);
          if (h) this.strip(sa, sb, sg * 9.8, sg * 11.5, 0.05, C.verge, { map: null });
        }
        this.reserve(sa - 8, sb + 8, da - (h ? 15 : 8), da + (h ? 15 : 8));
      } else {
        for (const sg of [-1, 1]) this.strip(sa + (sg > 0 ? ST + 0.7 : -ST - 3), sa + (sg > 0 ? ST + 3 : -ST - 0.7), da - 7.5, db + 7.5, Y.walk, C.walk);
        this.reserve(sa - 8, sa + 8, da - 8, db + 8);
      }
    }
    this.strip(S0, ROWS[0], -10, 10, Y.road, C.road); this.strip(ROWS[5], S1, -10, 10, Y.road, C.road);
    this.reserve(S0, ROWS[0], -15, 15); this.reserve(ROWS[5], S1, -15, 15);
    { const e = ALL_ROWS[ALL_ROWS.length - 1].s; this.strip(e, CHAIN_END, -10, 10, Y.road, C.road); this.reserve(e, CHAIN_END, -15, 15); }
    for (const [a, b] of EDGES) {
      const [sa, da] = nodeSD(a), [sb, db] = nodeSD(b);
      if (a[0] === b[0]) {
        const w = a[0] === 'H' ? HWY : ST;
        this.strip(sa - (w === ST ? ST : 0), sb + (w === ST ? ST : 0), da - w, da + w, Y.road, w === ST && keyAt(sa)?.id === 'mangrove' ? 0xa88a62 : C.road);
      } else this.strip(sa - ST, sa + ST, da - ST, db + ST, Y.road, C.road, { step: 9 });
      if (a[0] !== b[0] || a[0] !== 'H') {
        if (a[0] === b[0]) { if (keyAt(sa)?.id !== 'mangrove') mark(sa + 10, sb - 10, da, 0.16, C.yellow, 3, 5); }
        else for (let d = da + (a[0] === 'H' ? 15 : 9); d < db - (b[0] === 'H' ? 15 : 9); d += 8) this.strip(sa - 0.08, sa + 0.08, d, d + 3, Y.mark, C.yellow, { map: null });
      }
    }
    // Corner fillets.
    for (const k in this.nav.nodes) {
      const [s, d] = nodeSD(k), hd = k[0] === 'H' ? HWY : ST;
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const needS = this.nav.nodes[k].adj.includes(k[0] + (+k.slice(1) + a)), order = 'VWHEX', needD = this.nav.nodes[k].adj.includes(order[order.indexOf(k[0]) + b] + k.slice(1));
        if (!(needS || k[0] === 'H') || !needD) continue;
        const R = 3, cs = s + a * (ST + R), cd = d + b * (hd + R);
        const g0 = P(s + a * ST, d + b * hd), g = this.chunk(g0.x, g0.z);
        g.m.identity();
        for (let i = 0; i < 5; i++) {
          const q = (j: number) => { const t = (j / 5) * Math.PI / 2; const p = P(cs - a * R * Math.cos(t), cd - b * R * Math.sin(t)); return [p.x, Y.road, p.z] as [number, number, number]; };
          g.poly([[g0.x, Y.road, g0.z], q(i), q(i + 1)], C.road, { id: 0 });
        }
      }
    }
    // Highway markings and planted median.
    const segs = [[S0, ROWS[0]], ...ALL_ROWS.slice(0, -1).map((r, i) => [r.s, ALL_ROWS[i + 1].s]), [ALL_ROWS[ALL_ROWS.length - 1].s, CHAIN_END]];
    for (const [a, b] of segs) {
      const s0 = a === S0 ? a : a + 10, s1 = b === CHAIN_END ? b : b - 10;
      for (const sg of [-1, 1]) {
        mark(s0, s1, sg * 9.55, 0.2, C.line);
        mark(s0, s1, sg * 2.55, 0.18, C.yellow);
        mark(s0 + 1, s1, sg * 5.95, 0.2, C.line, 3, 5);
      }
      this.strip(s0 + 1, s1 - 1, -2.05, 2.05, Y.mark, C.verge);
      this.strip(s0 + 1, s1 - 1, -2.25, -2.05, Y.mark, 0xb8ab98, { map: null }); this.strip(s0 + 1, s1 - 1, 2.05, 2.25, Y.mark, 0xb8ab98, { map: null });
      if (a >= ROWS[0] && b <= ROWS[5]) for (let s = s0 + 7, i = 0; s < s1 - 5; s += 13, i++) this.sprite(i % 3 === 1 ? 'red' : i % 3 === 2 ? 'palm' : this.rng.chance(0.5) ? 'palm' : 'red', s, this.rng.range(-0.4, 0.4));
    }
    // Crosswalks.
    for (const k in this.nav.nodes) {
      const [s, d] = nodeSD(k), order = 'VWHEX', hd = k[0] === 'H' ? HWY : ST;
      for (const a of [-1, 1]) {
        if (this.nav.nodes[k].adj.includes(k[0] + (+k.slice(1) + a))) for (let q = -hd + 0.7; q < hd - 0.2; q += 1.25) { const c = s + a * 6.4; this.strip(c - 1, c + 1, d + q, d + q + 0.62, Y.mark, C.line, { map: null }); }
        if (this.nav.nodes[k].adj.includes(order[order.indexOf(k[0]) + a] + k.slice(1))) for (let q = -ST + 0.5; q < ST - 0.4; q += 1.25) { const c = d + a * (hd + 2.4); this.strip(s + q, s + q + 0.62, c - 1, c + 1, Y.mark, C.line, { map: null }); }
      }
    }
  }

  // ---------- buildings ----------
  shop(s: number, d: number, f: Face, name: string, o: ShopOpt): { yaw: number; p: { x: number; z: number } } {
    const { w, l } = o, h = o.h ?? 4.2, { g, p, yaw, w: at } = this.place(s, d, f), hw = w / 2, hl = l / 2, r = this.rng;
    const layer = o.layer ?? 'siding';
    g.box(0, 0, 0, w, h, l, o.wall, { layer }, { none: true });
    g.box(0, 0, 0, w + 0.12, 0.5, l + 0.12, shade(o.wall, 0.72), {}, { none: true });
    const st = o.style ?? 'flat', trim = o.trim ?? 0xf4ecdc;
    if (st === 'flat') {
      g.box(0, h, 0, w, 0.02, l, o.roof, { layer: 'stucco' });
      for (const [x, z, a, b] of [[0, hl, w + 0.4, 0.4], [0, -hl, w + 0.4, 0.4], [hw, 0, 0.4, l], [-hw, 0, 0.4, l]]) g.box(x, h - 0.1, z, a, 0.8, b, trim);
      g.box(-w * 0.22, h, -l * 0.15, 1.8, 1.1, 1.6, 0xb9b4ba, { layer: 'metal' }); g.cyl(w * 0.2, h, -l * 0.2, 0.35, 0.9, 0x6b6570, {}, 6);
    } else if (st === 'gable') g.gable(0, h, 0, w, 2.4, l, o.roof, o.wall, { layer: o.roofLayer ?? 'metal' }, { layer });
    else if (st === 'hip') g.hip(0, h, 0, w, 2.6, l, o.roof, { layer: o.roofLayer ?? 'shingle' }, 0.7);
    else if (st === 'barrel') g.barrel(0, h, 0, w, 2.2, l, o.roof, o.wall, { layer: 'metal' });
    else if (st === 'front') { g.gable(0, h, 0, w, 1.8, l, o.roof, o.wall, { layer: 'metal' }, { layer }); g.box(0, h, hl, w + 0.5, 2.1, 0.5, trim, { layer }); g.box(0, h + 2.1, hl, w * 0.5, 0.8, 0.5, trim, { layer }); }
    for (let k = 1; k < (o.floors ?? 1); k++) for (const face of [0, 1, 2, 3]) { const W = face % 2 ? l : w; for (let u = -W / 2 + 2; u < W / 2 - 1; u += 3) this.window(g, face, hw, hl, u, k * 3.4 + 1, 1.5, 1.6, trim, r.chance(0.5)); }
    this.panel(g, 0, hw, hl, 0, 0.5, w - 1.2, 2.3, trim, {}, 0.05);
    for (let u = -hw + 1.7; u < hw - 1; u += 2.5) if (Math.abs(u) > 1.3) { this.panel(g, 0, hw, hl, u, 0.7, 2.1, 1.9, 0xffe3a0, { emis: 0.3 }, 0.09); this.panel(g, 0, hw, hl, u - 0.5, 0.9, 0.2, 1.5, 0x8fb0bc, {}, 0.13); }
    this.door(g, hw, hl, 0, o.door ?? 0xc83a2e, 1.4);
    const aw = o.awning ?? 0x23a99e;
    if (aw >= 0) {
      const n = Math.round(w / 1.1);
      for (let i = 0; i < n; i++) { const a = -hw + (w * i) / n, b = a + w / n; g.poly([[a, 2.95, hl + 1.35], [b, 2.95, hl + 1.35], [b, 3.6, hl + 0.05], [a, 3.6, hl + 0.05]], i % 2 ? 0xfbf1dd : aw); g.poly([[a, 2.68, hl + 1.35], [b, 2.68, hl + 1.35], [b, 2.95, hl + 1.35], [a, 2.95, hl + 1.35]], i % 2 ? 0xe5dac5 : shade(aw, 0.85)); }
    }
    for (const face of [1, 3]) this.window(g, face, hw, hl, 0, 1.2, 1.6, 1.4, trim);
    this.panel(g, 2, hw, hl, w * 0.2, 0, 1.2, 2.2, 0x6a5c5c, {}, 0.06); this.window(g, 2, hw, hl, -w * 0.2, 1.3, 1.4, 1.2, trim);
    g.box(-w * 0.35, 1.2, -hl - 0.35, 0.9, 0.8, 0.6, 0xc8c3c6, { layer: 'metal' });
    if (name) {
      const t = this.signs.text(name.split('|'), o.signBg ?? '#f3b52f', o.signFg ?? '#5a2413');
      const k = Math.min(0.2, (w - 0.6) / t.w), sw = t.w * k, sh = t.h * k * 1.45;
      const top = st === 'flat' ? h + 0.5 : st === 'front' ? h + 0.2 : h + (st === 'barrel' ? 1.7 : 2.1);
      g.sign(0, top, st === 'flat' || st === 'front' ? hl + 0.32 : 0, sw, sh, t, 1, 0.14);
    }
    this.solid(p, yaw, w, h + 1, l);
    this.mapRect(p, yaw, w, l, '#d98a6a');
    const along = f === 'E' || f === 'W';
    this.reserve(s - (along ? w : l) / 2 - 0.5, s + (along ? w : l) / 2 + 0.5, d - (along ? l : w) / 2 - 0.5, d + (along ? l : w) / 2 + 0.5);
    const fr = at(0, hl + 1.3);
    this.nav.addDoor({ ...fr, yaw, name: name || 'home' });
    this.lamps.push({ ...at(0, hl + 2.2), y: 3, r: Math.max(6.5, w * 0.62), color: WARM, k: 0.72 });
    return { yaw, p };
  }

  house(s: number, d: number, f: Face, street: number): { door: { x: number; z: number }; yaw: number } {
    const r = this.rng, w = r.range(11, 13.5), l = r.range(8, 9), h = 3.1;
    const { g, p, yaw, w: at } = this.place(s, d, f), hw = w / 2, hl = l / 2;
    const wall = r.pick([0xf0dcae, 0xa9d2cb, 0xf0b9a0, 0xe8e2d2, 0x9db7d2, 0xe9c06d, 0xc7d9a2, 0xe3a0a0]), roof = r.pick([0xb4654a, 0x8b8590, 0x5f7f86, 0xa8553f, 0x767078, 0xc9c2b8]), trim = r.pick([0xf6efe1, 0xf6efe1, 0x24706a, 0x7b4a35]);
    g.box(0, 0, 0, w, h, l, wall, { layer: 'siding' }, { none: true });
    g.box(0, 0, 0, w + 0.1, 0.4, l + 0.1, 0x9b8f88, {}, { none: true });
    const rl: Layer = roof === 0xc9c2b8 ? 'metal' : roof === 0xb4654a ? 'tile' : 'shingle';
    if (r.chance(0.55)) g.gable(0, h, 0, w, 2.3, l, roof, wall, { layer: rl }, { layer: 'siding' }, 0.7); else g.hip(0, h, 0, w, 2.4, l, roof, { layer: rl }, 0.7);
    if (r.chance(0.6)) g.box(w * 0.25, h + 0.4, -l * 0.22, 0.8, 1.9, 0.8, 0xa65b46, { layer: 'brick' });
    const du = -hw + 3;
    this.door(g, hw, hl, du, r.pick([0xc83a2e, 0x1f6f78, 0x6f3f28, 0xe0a12f]));
    this.window(g, 0, hw, hl, hw - 2.6, 1, 2.6, 1.4, trim); this.window(g, 0, hw, hl, 0.6, 1.1, 1.3, 1.3, trim);
    for (const face of [1, 3]) for (const u of [-l * 0.22, l * 0.22]) this.window(g, face, hw, hl, u, 1.1, 1.3, 1.3, trim);
    this.window(g, 2, hw, hl, -2.5, 1.1, 1.8, 1.3, trim); this.panel(g, 2, hw, hl, 2, 0, 1.1, 2.2, 0x7d6a5b, {}, 0.06);
    // Porch.
    g.box(du, 0, hl + 1.2, 4, 0.2, 2.4, 0xb99a78, { layer: 'planks' });
    for (const x of [du - 1.8, du + 1.8]) g.box(x, 0.2, hl + 2.2, 0.2, 2.5, 0.2, trim);
    g.poly([[du - 2.2, 2.7, hl + 2.6], [du + 2.2, 2.7, hl + 2.6], [du + 2.2, 3.3, hl], [du - 2.2, 3.3, hl]], shade(roof, 0.92));
    this.solid(p, yaw, w, h + 1, l);
    this.mapRect(p, yaw, w, l, '#d98a6a');
    this.reserve(s - w / 2 - 1, s + w / 2 + 1, d - l / 2 - 1, d + l / 2 + 1);
    const door = at(du, hl + 3), out = f === 'E' ? 1 : -1, front = d + out * hl, edge = street - out * ST;
    this.nav.addDoor({ ...door, yaw, name: 'house' });
    this.lamps.push({ ...at(du, hl + 1.8), y: 2.5, r: 4.5, color: WARM, k: r.chance(0.7) ? 0.8 : 0 });
    // Driveway beside the front window, with room for a car or two.
    const sx = f === 'W' ? 1 : -1, ds = s + sx * (hw - 2.2) , dw = 3.4, back = front - out * 0;
    this.strip(ds - dw / 2, ds + dw / 2, Math.min(back, edge), Math.max(back, edge), 0.088, C.drive);
    this.reserve(ds - dw / 2 - 0.6, ds + dw / 2 + 0.6, Math.min(back, edge), Math.max(back, edge));
    const dp = P(ds, front + out * 3.4);
    if (Math.abs(edge - front) > 7) this.spots.push({ x: dp.x, z: dp.z, yaw: yaw + (r.chance(0.5) ? 0 : Math.PI), kind: 'drive' });
    const ps = s + sx * du; // path to the door
    this.strip(ps - 0.6, ps + 0.6, Math.min(front + out * 2.4, street - out * 7.5), Math.max(front + out * 2.4, street - out * 7.5), 0.05, C.walk, { map: null });
    this.props.add('mailbox', s - sx * 1, street - out * 8.2, f === 'E' ? Math.PI / 2 : -Math.PI / 2);
    this.props.add('bin', s + sx * (hw + 1.1), front - out * 1);
    if (r.chance(0.45)) this.props.add('chair', ps + sx * 2.6, front + out * 1.2, yaw - headingAt(s));
    if (r.chance(0.3)) { this.props.add('picnic', s, d - out * (hl + 4)); }
    for (let i = 0; i < 4; i++) { const q = ps + sx * (3.2 + i * 1.8); if (Math.abs(q - ds) > 2.6) this.sprite(r.chance(0.5) ? 'flower' : 'bush', q, front + out * 0.9); }
    for (const e of [-1, 1]) for (let i = 0; i < 4; i++) if (r.chance(0.85)) this.props.add('fence', s + e * (hw + 3), d - out * (hl - 1 - i * 2.5), Math.PI / 2);
    return { door, yaw };
  }

  /** A commercial lot: car park in front, shop behind, driveway to the highway. */
  lot(s0: number, s1: number, side: 1 | -1, name: string, o: Partial<ShopOpt> = {}, kind: Spot['kind'] = 'lot') {
    const r = this.rng, mid = (s0 + s1) / 2, f: Face = side > 0 ? 'W' : 'E', l = o.l ?? 11, bd = side * (34 + l / 2);
    const st: ShopOpt = { w: Math.min(s1 - s0 - 6, o.w ?? r.range(15, 20)), l, wall: 0xf0dcae, roof: 0xbdb7bb, ...o } as ShopOpt;
    const res = this.shop(mid, bd, f, name, st);
    const d0 = side * 15.2, d1 = side * 33.8;
    this.strip(s0 + 1, s1 - 1, Math.min(d0, d1), Math.max(d0, d1), Y.lot, C.lot);
    this.reserve(s0, s1, Math.min(d0, d1), Math.max(d0, d1));
    for (const e of [s0 + 6, s1 - 6]) this.strip(e - 3.4, e + 3.4, Math.min(side * 9.8, d0), Math.max(side * 9.8, d0), Y.apron, C.lot, { map: null });
    const row = (dc: number, face: number, skip: (s: number) => boolean) => {
      for (let s = s0 + 3.2; s < s1 - 3; s += 3.3) {
        this.strip(s - 1.65 - 0.07, s - 1.65 + 0.07, dc - 2.6, dc + 2.6, Y.mark, C.line, { map: null });
        if (skip(s)) continue;
        const p = P(s, dc);
        this.spots.push({ x: p.x, z: p.z, yaw: headingAt(s) + (face > 0 ? Math.PI / 2 : -Math.PI / 2), kind });
      }
    };
    row(side * 29.4, side * (r.chance(0.5) ? 1 : -1), (s) => Math.abs(s - mid) < 2);
    row(side * 18.4, -side, (s) => Math.abs(s - (s0 + 6)) < 5 || Math.abs(s - (s1 - 6)) < 5 || Math.abs(s - mid) < 2);
    this.props.add('bin', mid + 2.8, side * 32.6); this.props.add('dumpster', s0 + 4, side * 47, Math.PI / 2);
    if (r.chance(0.6)) this.props.add('news', mid - 3, side * 32.8, side > 0 ? -Math.PI / 2 : Math.PI / 2);
    if (r.chance(0.6)) this.props.add('bench', mid - 5, side * 32.6, side > 0 ? -Math.PI / 2 : Math.PI / 2);
    for (let s = s0 + 1.5; s < s1 - 1; s += 2.5) if (r.chance(0.9)) this.props.add(r.chance(0.75) ? 'fence' : 'chain', s, side * 48.6);
    this.reserve(s0, s1, side * 48, side * 49.2);
    for (const e of [s0 + 0.4, s1 - 0.4]) for (let q = 17; q < 33; q += 3.4) if (r.chance(0.65)) this.sprite(r.chance(0.7) ? 'bush' : 'flower', e, side * q);
    return res;
  }

  gas(s0: number, s1: number, side: 1 | -1, name: string) {
    const mid = (s0 + s1) / 2, res = this.lot(s0, s1, side, name, { w: 15, l: 9, wall: 0xf4efe2, roof: 0xd4cdc7, awning: 0xd8402f, signBg: '#f6efe0', signFg: '#c63a2c' });
    const { g, p, yaw } = this.place(mid + 1, side * 24, side > 0 ? 'W' : 'E');
    for (const x of [-6.5, 6.5]) for (const z of [-2.8, 2.8]) { g.box(x, 0, z, 0.4, 4.6, 0.4, 0xe9e2d6); this.solid(p, yaw, 0.4, 4.6, 0.4, x, z); }
    g.box(0, 4.6, 0, 16, 0.9, 8.4, 0xd8402f, {}, { color: 0xeee6da, layer: 'metal' });
    this.panel(g, 0, 8, 4.2, 0, 4.85, 16, 0.3, 0xfdf3dc, { emis: 0.8 }); this.panel(g, 1, 8, 4.2, 0, 4.85, 8.4, 0.3, 0xfdf3dc, { emis: 0.8 }); this.panel(g, 3, 8, 4.2, 0, 4.85, 8.4, 0.3, 0xfdf3dc, { emis: 0.8 }); this.panel(g, 2, 8, 4.2, 0, 4.85, 16, 0.3, 0xfdf3dc, { emis: 0.8 });
    for (const x of [-3.2, 3.2]) { g.box(x, 0, 0, 1, 1.9, 0.8, 0xf2ebdd); g.box(x, 1.2, 0, 1.04, 0.5, 0.84, 0x2f3c4b); g.box(x, 0, 0, 3, 0.18, 1.4, 0xa79b8c); this.solid(p, yaw, 1, 1.9, 0.8, x, 0); }
    const at = P(mid + 1, side * 24);
    // The canopy covers the middle of the lot, so clear any stalls under it.
    for (let i = this.spots.length - 1; i >= 0; i--) if (Math.hypot(this.spots[i].x - at.x, this.spots[i].z - at.z) < 9) this.spots.splice(i, 1);
    this.lamps.push({ x: at.x, y: 4, z: at.z, r: 11, color: [1.1, 1.02, 0.78], k: 1.1 });
    this.poleSign(s1 - 1.5, side * 16.6, ['GAS', '3.19'], '#c63a2c', '#fdf3dc', 6);
    return res;
  }

  private blocks() {
    const r = this.rng;
    const pal = () => ({ wall: r.pick([0xf0dcae, 0xa9d2cb, 0xf0b9a0, 0xf3ead6, 0x9db7d2, 0xeec66f, 0xd99a8a]), roof: r.pick([0xb8b2b8, 0xa8583f, 0x7d8b8d, 0xc4beb6]), style: r.pick(['flat', 'front', 'barrel', 'gable'] as const), awning: r.pick([0x23a99e, 0xe2503f, 0xe2508a, 0xf0a030, 0x2f6fc0]), door: r.pick([0xc83a2e, 0x1f6f78, 0xe0a12f]) });
    const col = [['#f3b52f', '#5a2413'], ['#1f8f8a', '#fdf3dc'], ['#e2508a', '#fff3e4'], ['#f7efdf', '#c63a2c'], ['#23365c', '#f8d978'], ['#d8402f', '#fdf3dc']];
    const go = (i: number, side: 1 | -1, names: string[]) => {
      const a = ROWS[i] + 9, b = ROWS[i + 1] - 9, w = (b - a) / names.length;
      names.forEach((n, k) => {
        const s0 = a + k * w + 0.8, s1 = a + (k + 1) * w - 0.8, c = r.pick(col);
        if (n.startsWith('GAS')) return this.gas(s0, s1, side, n);
        const dealer = n === 'USED CARS', o = { ...pal(), signBg: c[0], signFg: c[1] };
        if (n.startsWith('STOW')) Object.assign(o, { wall: 0xf08434, awning: -1, layer: 'shutter', style: 'gable', roof: 0xc4beb6, w: 30, l: 12, signBg: '#f08434', signFg: '#fff3e4' });
        if (n.includes('MOTEL')) Object.assign(o, { h: 7, floors: 2, w: 30, style: 'flat', wall: 0xf0b9a0 });
        const res = this.lot(s0, s1, side, n, o, dealer ? 'dealer' : 'lot');
        if (side < 0) this.poleSign(s0 + 1.6, side * 16.7, [n.split('|')[0]], c[0], c[1]);
        if (n.includes('AMMO')) this.mark('ammo', res);
      });
    };
    // Northern Downtown: taller, tighter, straight onto the pavement.
    const down = (side: 1 | -1, list: [string, Partial<ShopOpt>][]) => {
      const a = ROWS[0] + 9, b = ROWS[1] - 9, w = (b - a) / list.length;
      list.forEach(([n, o], k) => {
        const mid = a + (k + 0.5) * w, l = 15, c = r.pick(col);
        const res = this.shop(mid, side * (16 + l / 2), side > 0 ? 'W' : 'E', n, { w: w - 1.6, l, h: 7.4, floors: 2, wall: 0xe9d8b8, roof: 0xb3adb5, layer: 'brick', signBg: c[0], signFg: c[1], ...o, ...(o.floors ? { h: o.floors * 3.4 + 0.8 } : {}) });
        if (n === 'CLINIC') this.mark('clinic', res);
        if (n === 'SHERIFF') this.mark('police', res);
        this.strip(mid - w / 2, mid + w / 2, side * 14.4, side * 16, 0.055, C.walk);
        // Shared rear car park.
        this.strip(mid - w / 2, mid + w / 2, side * 31.5, side * 46, Y.lot, C.lot);
        for (let s = mid - w / 2 + 2.6; s < mid + w / 2 - 1; s += 3.3) { const p = P(s, side * 42.6); this.strip(s - 1.7, s - 1.58, Math.min(side * 40, side * 45.2), Math.max(side * 40, side * 45.2), Y.mark, C.line, { map: null }); this.spots.push({ ...p, yaw: headingAt(s) + side * Math.PI / 2, kind: 'lot' }); }
        this.props.add('dumpster', mid, side * 33); this.props.add('news', mid + 3, side * 15.6); this.props.add('bench', mid - 4, side * 15.6, side > 0 ? -Math.PI / 2 : Math.PI / 2); this.props.add('bin', mid + 5.6, side * 15.6);
        this.reserve(mid - w / 2, mid + w / 2, side * 14, side * 46.5);
      });
      // Lane from the side street into the rear car park.
      for (const s of [ROWS[0] + 4, ROWS[1] - 10]) this.strip(s, s + 6, Math.min(side * 36, side * 41), Math.max(side * 36, side * 41), Y.apron, C.lot);
    };
    down(1, [['CLINIC', { wall: 0xf4efe6, layer: 'stucco', awning: 0xd8402f, signBg: '#f7efdf', signFg: '#c63a2c' }], ['KEY BANK', { wall: 0xe3d2ab }], ['HOTEL|MARLIN', { floors: 4, wall: 0xf0b9a0, layer: 'stucco', awning: 0x23a99e }], ['ROXY', { wall: 0x6d5a86, awning: 0xe2508a, signBg: '#e2508a', signFg: '#fff3e4' }], ['RECORDS', { wall: 0xa9d2cb }]]);
    down(-1, [['SHERIFF', { wall: 0xb9c4cc, awning: 0x2f4f86, signBg: '#23365c', signFg: '#f8d978' }], ['CITY HALL', { floors: 3, wall: 0xf3ead6, layer: 'block', awning: -1 }], ['NEON BAR', { wall: 0x5a4a68, awning: 0x23a99e, signBg: '#23365c', signFg: '#5ef0dc' }], ['ARCADE', { wall: 0xeec66f }], ['FLATS', { floors: 4, wall: 0xc98a72 }]]);
    go(1, 1, ['GAS-N-GO', 'PELICAN|DINER', 'SURF SHOP']); go(1, -1, ['SANDBAR', 'SUDS', 'LIQUOR']);
    go(2, 1, ['KEY MART', 'TIKI BAR', 'DIVE SHOP']); go(2, -1, ['STOW-IT-ALL', 'TACOS', 'BAIT &|AMMO']);
    go(3, 1, ['DONUTS', 'MOTEL', 'BOWL-O']); go(3, -1, ['GAS STOP', 'PIZZA', 'USED CARS']);
    go(4, 1, ['BURGERS', 'AUTO', 'BAR']); go(4, -1, ['COCO BAR', 'LIME PIE', 'CAR WASH']);
    // Houses on both sides of the back streets.
    for (let i = 0; i < 5; i++) {
      const a = ROWS[i] + 10, b = ROWS[i + 1] - 10, n = Math.floor((b - a) / 21), w = (b - a) / n;
      for (let k = 0; k < n; k++) {
        const s = a + (k + 0.5) * w;
        if (i !== 1) this.house(s, -55, 'W', COL.W);
        this.house(s, 55, 'E', COL.E);
        if (i === 0 || i === 3 || i === 4) {
          const res = this.house(s, -86, 'E', COL.W);
          if (i === 4 && k === 2) { this.places.tenant = { ...res.door, yaw: res.yaw }; const t = P(s + 5, -78); this.places.truck = { ...t, yaw: res.yaw }; }
          if (i === 3 && k === 1) this.places.home = { ...res.door, yaw: res.yaw };
        }
        if (i === 4) this.house(s, 86, 'W', COL.E);
      }
    }
  }
  mark(k: string, r: { yaw: number; p: { x: number; z: number } }) {
    const door = [...this.nav.peds].reverse().find((q) => q.door)!.door!;
    this.places[k] = { x: door.x, z: door.z, yaw: r.yaw };
  }

  // ---------- waterfront ----------
  deck(r: [number, number, number, number], posts: boolean) {
    const [s0, s1, d0, d1] = r, sc = (s0 + s1) / 2, dc = (d0 + d1) / 2, { g, p, yaw } = this.place(sc, dc, 'S');
    const w = d1 - d0, l = s1 - s0;
    g.id = 1;
    g.box(0, -0.45, 0, w, 0.5, l, 0x8a5636, {}, { none: true });
    this.flat(g, 0, 0, w, l, 0.055, 0xb87442);
    const along = w > l;
    for (let t = -(along ? w : l) / 2 + 0.6; t < (along ? w : l) / 2; t += 0.9) this.flat(g, along ? t : 0, along ? 0 : t, along ? 0.12 : w, along ? l : 0.12, 0.065, 0x935a35);
    this.boxes.push({ x: p.x, y: -0.45, z: p.z, hx: w / 2, hy: 0.45, hz: l / 2, yaw });
    if (posts) for (let t = -(along ? w : l) / 2 + 0.5; t <= (along ? w : l) / 2; t += 6) for (const e of [-1, 1]) { const x = along ? t : e * w / 2, z = along ? e * l / 2 : t; g.id = this.newId(); g.cyl(x, -1.6, z, 0.32, 2.4, 0x6a4230, {}, 6, 0.32, 0x8f5f40); }
    this.mapRect(p, yaw, w, l, '#a86c3c');
    this.reserve(s0, s1, d0, d1);
  }
  boat(s: number, d: number, yaw: number, kind: number) {
    const { g, p } = this.place(s, d, 'S', -1.2);
    this.moorings.push({ ...p, yaw: yaw + headingAt(s), halfWidth: kind ? 1.5 : 1.05, halfLength: kind ? 4.8 : 3 });
    g.at(p.x, -1.2, p.z, yaw + headingAt(s));
    const hull = this.rng.pick([0xf4efe6, 0xd8e6ea, 0xe8d6b0]), stripe = this.rng.pick([0x23365c, 0xc63a2c, 0x1f8f8a]), L = kind ? 9 : 5.6, W = kind ? 3 : 2.1;
    g.box(0, 0, -L * 0.1, W * 0.75, 0.9, L * 0.8, hull, {}, { w: W, color: 0xc9a476 });
    g.poly([[-W * 0.37, 0, L * 0.3], [0, 0.25, L * 0.62], [0, 1, L * 0.72], [-W / 2, 0.9, L * 0.3]], hull); g.poly([[0, 0.25, L * 0.62], [W * 0.37, 0, L * 0.3], [W / 2, 0.9, L * 0.3], [0, 1, L * 0.72]], hull);
    g.poly([[-W / 2, 0.92, L * 0.3], [W / 2, 0.92, L * 0.3], [0, 1.02, L * 0.72]], hull);
    g.box(0, 0.45, -L * 0.1, W * 0.94, 0.2, L * 0.81, stripe, {}, { none: true });
    if (kind) { g.box(0, 0.9, 0, 2.1, 1.9, 2.8, 0xf4efe6); g.box(0, 1.8, 0, 2.15, 0.6, 2.85, 0x2f4356); g.box(0, 2.8, 0, 2.5, 0.16, 3.3, 0xb4553d); g.box(0, 2.9, -1.6, 0.14, 3.6, 0.14, 0x4b3f4c); g.box(0, 0.9, -3.2, 1.3, 0.6, 1, 0x9a6a3e); }
    else { g.box(0, 0.9, 0.2, 1, 0.7, 0.6, 0xe8e2d6); g.box(0, 1.5, 0.45, 1.3, 0.5, 0.08, 0x53788a); g.box(0, 0.7, -L * 0.52, 0.5, 0.9, 0.5, 0x2b2735); }
  }
  private harbor() {
    const r = this.rng;
    DECKS.forEach((d) => this.deck(d, true));
    // Boardwalk along the inlet.
    this.strip(208, 334, -78.4, -76.6, 0.07, 0xb87442, { map: null });
    for (let s = 211; s < 334; s += 11) { const q = this.props.add('globe', s, -78); this.lampFor(q, 6.5, 1.15, WARM); }
    for (const s of [216, 238, 250, 276, 290, 318]) this.props.add(r.pick(['bench', 'crate', 'bin'] as PropType[]), s, -77, Math.PI / 2);
    // The harbour row: shopfronts facing the water.
    const row: [string, Partial<ShopOpt>][] = [['SUNSET|GRILL', { wall: 0xf0b9a0, style: 'front', awning: 0xe2503f, signBg: '#23365c', signFg: '#f8b36a' }], ['CHARTERS', { wall: 0xe8e2d2, style: 'gable', awning: 0x2f6fc0, signBg: '#f7efdf', signFg: '#23365c' }], ['CONES', { wall: 0xf3c7d2, style: 'barrel', awning: 0xe2508a, signBg: '#1fa79c', signFg: '#fff3e4' }], ['CAPT PAWN', { wall: 0xe9cf90, style: 'front', awning: -1, signBg: '#f3b52f', signFg: '#5a2413' }], ['TACKLE', { wall: 0xa9d2cb, style: 'gable', awning: 0x23a99e, signBg: '#c63a2c', signFg: '#fdf3dc' }]];
    const a = ROWS[1] + 11, w = (ROWS[2] - ROWS[1] - 22) / row.length;
    row.forEach(([n, o], i) => {
      const s = a + (i + 0.5) * w;
      this.shop(s, -56, 'W', n, { w: w - 5, l: 10, wall: 0, roof: 0xb8b2b8, h: 4, ...o } as ShopOpt);
      this.strip(s - w / 2 + 2, s + w / 2 - 2, -63, -61, 0.05, C.walk, { map: null });
      this.props.add('bin', s + w / 2 - 2.5, -62); if (i % 2) this.props.add('picnic', s - w / 2 + 3, -62.4); else this.props.add('chair', s + 4, -62);
      this.sprite('flower', s - w / 2 + 1.5, -61); this.sprite('bush', s + w / 2 - 1, -60.4);
    });
    for (let s = 214; s < 330; s += 17) this.sprite('palm', s + r.range(-2, 2), -74.6 - 1.4);
    // Pier dressing.
    for (let d = -88; d > PIER_END; d -= 15) for (const e of [-3.2, 3.2]) if (e > 0) { const q = this.props.add('dock', PIER_S + e, d); this.lampFor(q, 6.5, 1.1, WARM); }
    for (const [s, d] of [[-7, -156], [7, -156]]) { const q = this.props.add('dock', PIER_S + s, d); this.lampFor(q, 7.5, 1.2, WARM); }
    this.props.add('crate', PIER_S - 6, -152); this.props.add('crate', PIER_S - 5, -153.4); this.props.add('bench', PIER_S + 5.5, -151.6);
    this.places.planeDock = { ...P(PIER_S, PIER_END - 6), yaw: 0 };
    this.places.plane = { ...P(PIER_S, PIER_END - 15.5), yaw: headingAt(PIER_S) - Math.PI / 2 };
    for (const [s, d, k] of [[227.6, -88, 0], [303.2, -90, 0], [308, -100, 1], [309, -120, 0], [309.6, -134, 1], [296, -91, 0], [547, 183, 0], [697, -115, 0]] as const) this.boat(s, d, Math.PI / 2 * (k ? 1 : -1), k);
    this.boat(272, -120, 0.4, 0); this.boat(240, -122, 2.4, 1);
    // Marina and fish house on the far shore.
    this.strip(352, 426, -148, -80, Y.lot, C.lot);
    this.strip(372, 380, -80, -74, Y.apron, C.lot);
    this.reserve(350, 428, -150, -74);
    const b = this.shop(368, -96, 'S', "BRIAN'S|BOATYARD", { w: 20, l: 12, wall: 0x8fb7c9, roof: 0xb4553d, style: 'gable', awning: 0x23a99e, signBg: '#23365c', signFg: '#f8d978' });
    this.places.brian = { ...P(379.5, -101), yaw: b.yaw };
    this.places.heroCar = { ...P(389, -88), yaw: headingAt(389) + Math.PI / 2 };
    this.shop(359, -130, 'S', 'FISH HOUSE', { w: 22, l: 12, wall: 0xf3ead6, roof: 0x1c6b63, style: 'gable', awning: 0xe2503f, signBg: '#1c6b63', signFg: '#fdf3dc' });
    for (let i = 0; i < 9; i++) { const p = P(420, -146 + i * 3.4); this.strip(417.3, 422.7, -147.8 + i * 3.4, -147.66 + i * 3.4, Y.mark, C.line, { map: null }); this.spots.push({ ...p, yaw: headingAt(420) + (i % 2 ? Math.PI : 0), kind: 'marina' }); }
    // Open boat shed.
    const { g, p, yaw } = this.place(403, -122, 'S');
    for (const x of [-7, 0, 7]) for (const z of [-4.5, 4.5]) { g.box(x, 0, z, 0.4, 5, 0.4, 0x4a4456); this.solid(p, yaw, 0.4, 5, 0.4, x, z); }
    g.gable(0, 5, 0, 16, 1.6, 10, 0x2f7b62, 0x2f7b62, { layer: 'metal' });
    for (const x of [-3.6, 3.6]) { g.id = this.newId(); g.box(x, 0.7, 0, 2, 0.9, 6, x > 0 ? 0xf4efe6 : 0x1f8f8a, {}, { w: 2.5, l: 6.6, color: 0xd2b183 }); g.box(x, 0, 0, 1.4, 0.7, 4, 0x5a5160); this.solid(p, yaw, 2.4, 1.6, 6.4, x, 0); }
    for (const [s, d] of [[392, -142], [394, -139], [390, -140], [385, -84], [383, -110], [410, -86]]) this.props.add('crate', s, d);
    for (let d = -146; d < -84; d += 2.5) if (Math.abs(d + 114) > 5) this.props.add('chain', 426.5, d);
    for (const [s, d] of [[382, -88], [382, -118], [412, -108], [388, -146]]) { const q = this.props.add('globe', s, d); this.lampFor(q, 8, 1.1, WARM); }
  }
  lampFor(q: { x: number; z: number; idx: number }, r: number, k: number, color: [number, number, number]) { this.lamps.push({ x: q.x, y: 4, z: q.z, r, color, k, prop: this.props.list.length - 1 }); }

  private beach() {
    const r = this.rng;
    const stand = (s: number, n: string, bg: string, fg: string, aw: number) => this.shop(s, 87, 'W', n, { w: 9, l: 6, h: 3.2, wall: 0xf0dcae, roof: 0xb8b2b8, style: 'gable', awning: aw, signBg: bg, signFg: fg });
    stand(140, 'FRUIT', '#c63a2c', '#fdf3dc', 0xe2503f); stand(232, 'SHRIMP', '#23365c', '#f6efe0', 0x23a99e); stand(405, 'SMOOTHIE', '#e2508a', '#fff3e4', 0xe2508a);
    for (const c of [160, 255, 300, 385]) {
      this.strip(c - 14, c + 14, 77.6, 92, 0.045, C.lot); this.reserve(c - 14, c + 14, 77.6, 92);
      this.strip(c - 3.5, c + 3.5, 74, 78, Y.apron, C.lot, { map: null });
      for (let i = -4; i <= 4; i++) { this.strip(c + i * 3 - 1.5, c + i * 3 - 1.38, 86, 91.4, Y.mark, C.line, { map: null }); if (Math.abs(i) > 0) { const p = P(c + i * 3, 88.6); this.spots.push({ ...p, yaw: headingAt(c) + (i % 2 ? 1 : -1) * Math.PI / 2, kind: 'lot' }); } }
    }
    const { s: ds, d: dd } = DROP;
    this.reserve(ds - 15, ds + 15, dd - 15, dd + 15);
    this.places.drop = { ...P(ds, dd), yaw: headingAt(ds) };
    for (let i = 0; i < 90; i++) {
      const s = r.range(112, 440), d = r.range(98, eastShore(s) - 6);
      if (!this.isFree(s, d, 3) || d > eastShore(s) - 5) continue;
      this.reserve(s - 2, s + 2, d - 2, d + 2);
      this.props.add(`umbrella${r.int(0, 2)}` as PropType, s, d);
      const { g } = this.place(s + 1.5, d + r.range(-1, 1), 'E');
      const c = r.pick([0xe2503f, 0x23a99e, 0xf0a030, 0xe2508a, 0x4a8fd0]);
      this.flat(g, 0, 0, 1.1, 2.2, 0.05, c); for (let k = -0.7; k <= 0.7; k += 0.7) this.flat(g, 0, k, 1.1, 0.28, 0.06, 0xfdf3dc);
      if (r.chance(0.35)) this.props.add('chair', s - 1.4, d + 0.8, r.range(0, 6));
    }
    // Lifeguard tower and short swimming pier.
    for (const s of [215, 372]) {
      const { g, p, yaw } = this.place(s, 134, 'E');
      for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) g.box(x, 0, z, 0.22, 2.2, 0.22, 0xf4efe6);
      g.box(0, 2.2, 0, 3.6, 0.2, 3.6, 0xb87442, { layer: 'planks' }); g.box(0, 2.4, 0, 2.5, 2, 2.5, 0xf4efe6, { layer: 'siding' }); g.box(0, 3.1, 0, 2.55, 0.7, 2.55, 0x31485a); g.hip(0, 4.4, 0, 2.6, 1, 2.4, 0xe2503f, {}, 0.6);
      g.box(0, 0.4, 2.6, 1, 0.1, 2.6, 0x9a6a3e); this.solid(p, yaw, 3, 4, 3);
      this.reserve(s - 3, s + 3, 130, 138);
    }
    for (const e of [0.62, -0.62]) this.flatRot(DROP.s, DROP.d, 11, 1.3, headingAt(DROP.s) * 0 + e + 0.16, 0.06, 0xe23a2c);
  }
  private flatRot(s: number, d: number, w: number, l: number, yaw: number, y: number, c: number) {
    const p = P(s, d), g = this.chunk(p.x, p.z); g.at(p.x, 0, p.z, yaw); this.flat(g, 0, 0, w, l, y, c);
  }

  private trailerPark() {
    const r = this.rng;
    this.poleSign(ROWS[3] + 9, 123, ['LAZY PALM', 'TRAILERS'], '#1f8f8a', '#fdf3dc', 4);
    let n = 0;
    for (const side of [-1, 1]) for (let s = ROWS[3] + 20; s < ROWS[4] - 12; s += 15.5, n++) {
      const d = COL.X + side * 16, W = 13, L = 4.6, { g, p, yaw, w: at } = this.place(s, d, 'S'), hw = W / 2, hl = L / 2;
      const wall = r.pick([0xe59a80, 0x9db9d8, 0xf1ddd6, 0xcfe0b8, 0xf0d28e]), trim = 0xf6efe1;
      g.box(0, 0, 0, W - 0.2, 0.6, L - 0.2, 0xe9d9c8, { layer: 'planks' }, { none: true });
      g.box(0, 0.6, 0, W, 2.3, L, wall, { layer: 'siding' }, { none: true });
      for (const face of [0, 1, 2, 3]) this.panel(g, face, hw, hl, 0, 1.0, face % 2 ? L : W, 0.32, trim, {}, 0.03);
      g.barrel(0, 2.9, 0, W + 0.4, 0.85, L + 0.3, r.pick([0xb5b0ab, 0x77727a, 0xc4beb6]), trim, { layer: 'metal' });
      this.window(g, 0, hw, hl, -4, 1.5, 1.4, 1, trim); this.window(g, 0, hw, hl, 0, 1.5, 2.6, 0.9, trim); this.window(g, 0, hw, hl, 4.6, 1.5, 1.4, 1, trim);
      this.window(g, side > 0 ? 3 : 1, hw, hl, 0, 1.4, 2.2, 1.1, trim); this.window(g, 2, hw, hl, 3, 1.5, 1.4, 1, trim);
      this.panel(g, 0, hw, hl, 2.3, 0.5, 1, 2, r.pick([0xc83a2e, 0x1f6f78, 0xf6efe1]), {}, 0.1); g.box(2.3, 0, hl + 0.7, 1.4, 0.4, 1.2, 0x9a6a3e, { layer: 'planks' });
      g.cyl(-3, 3.6, 0, 0.16, 0.7, 0x4a4456, {}, 5); if (r.chance(0.6)) g.cyl(4, 3.7, 0.2, 0.1, 0.4, 0x9a9298, {}, 5, 0.8, 0xf4efe6);
      if (r.chance(0.5)) for (let i = 0; i < 5; i++) g.poly([[-6 + i * 0.7, 2.2, hl + 1.5], [-5.3 + i * 0.7, 2.2, hl + 1.5], [-5.3 + i * 0.7, 2.8, hl], [-6 + i * 0.7, 2.8, hl]], i % 2 ? 0xfdf3dc : 0xe2503f);
      this.solid(p, yaw, W, 4, L); this.mapRect(p, yaw, W, L, '#d98a6a');
      this.reserve(s - 3.2, s + 3.2, d - 7, d + 7);
      const door = at(2.3, hl + 2);
      this.nav.addDoor({ ...door, yaw, name: 'trailer' });
      this.lamps.push({ ...at(2.3, hl + 1), y: 2.4, r: 4, color: WARM, k: r.chance(0.6) ? 0.8 : 0 });
      const c = s + 7.2, e0 = COL.X + side * 4.4, e1 = COL.X + side * 17;
      this.strip(c - 2, c + 2, Math.min(e0, e1), Math.max(e0, e1), 0.088, C.drive); this.reserve(c - 2, c + 2, Math.min(e0, e1), Math.max(e0, e1));
      const q = P(c, COL.X + side * 13); this.spots.push({ ...q, yaw: headingAt(c) + side * Math.PI / 2, kind: 'trailer' });
      this.props.add('bin', s - 3.6, COL.X + side * 8.8); this.props.add('chair', s + 4, d + side * 4, r.range(0, 6)); if (r.chance(0.5)) this.props.add('crate', s + 4, d + side * 6); if (r.chance(0.4)) this.props.add('bags', s - 4, d + 1);
      this.sprite('flower', s - 3.4, d - side * 5.6); this.sprite('bush', s - 3.6, d + 3);
      if (side > 0 && n === 11) this.places.pickup = { ...at(-1, hl + 3), yaw };
    }
    if (!this.places.pickup) { const p = P(540, 141); this.places.pickup = { ...p, yaw: 0 }; }
  }

  // ---------- dressing ----------
  private streetFurniture() {
    const r = this.rng;
    // Highway lamps lean over the lanes from alternating kerbs.
    for (let s = S0 + 12, i = 0; s < S1 - 6; s += 15, i++) {
      if (ROWS.some((q) => Math.abs(q - s) < 9)) continue;
      const side = i % 2 ? 1 : -1, q = this.props.add('lamp', s, side * 10.7, side > 0 ? -Math.PI / 2 : Math.PI / 2), p = P(s, side * 7.6);
      this.lamps.push({ x: p.x, y: 6, z: p.z, r: 8.6, color: [1.2, 0.92, 0.56], k: 1, prop: this.props.list.indexOf(q) });
    }
    const wire = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      for (const o of [-0.9, 0, 0.9]) {
        const n = 7;
        for (let i = 0; i < n; i++) for (const t of [i / n, (i + 1) / n]) { const sag = 4 * t * (1 - t) * 1; this.wires.push(a.x + (b.x - a.x) * t + o, 8.4 - sag, a.z + (b.z - a.z) * t + o * 0.3); }
      }
    };
    for (const [c, off] of [[COL.W, -8.4], [COL.E, 8.4], [COL.X, -8.6]] as const) {
      let last: { x: number; z: number } | null = null;
      const s0 = c === COL.X ? ROWS[3] + 12 : ROWS[0] + 12, s1 = c === COL.X ? ROWS[4] : ROWS[5];
      for (let s = s0, i = 0; s < s1; s += 27, i++) {
        if (c === COL.W && s > 204 && s < 336) { last = null; continue; }
        const d = c + off, { g, p, yaw } = this.place(s, d, 'S');
        g.box(0, 0, 0, 0.42, 8.9, 0.42, 0x5b3d2b, {}, { w: 0.32, l: 0.32 }); g.box(0, 8, 0, 2.4, 0.24, 0.24, 0x5b3d2b); g.box(0.4, 6.3, 0.2, 0.6, 1.1, 0.6, 0x9d98a4);
        for (const x of [-1, 0, 1]) g.box(x, 8.24, 0, 0.16, 0.26, 0.16, 0xd9d3da);
        g.box(c < 0 ? 1.4 : -1.4, 7, 0, 2.6, 0.14, 0.14, 0x4a4456); g.box(c < 0 ? 2.6 : -2.6, 6.8, 0, 0.9, 0.2, 0.45, 0xffe9ad, { emis: 1 });
        this.solid(p, yaw, 0.4, 8, 0.4);
        const l = P(s, c + off * 0.62); this.lamps.push({ x: l.x, y: 6, z: l.z, r: 7.4, color: [1.15, 0.86, 0.5], k: 0.95 });
        if (last) wire(last, p); last = p;
        this.reserve(s - 1, s + 1, d - 1, d + 1);
      }
    }
    for (const k in this.nav.nodes) {
      const [s, d] = nodeSD(k), hd = k[0] === 'H' ? 12.4 : 5.6;
      if (k[0] !== 'H') { this.props.add('stop', s + 8.4, d - hd); this.props.add('hydrant', s - 8.6, d + hd); }
      else { this.props.add('limit', s + 13, -10.7); this.props.add('limit', s - 13, 10.7); this.props.add('hydrant', s + 16, 10.7); }
    }
    for (let i = 0; i < 70; i++) { const s = r.range(82, 740), sd = r.chance(0.5) ? 1 : -1; if (ROWS.some((q) => Math.abs(q - s) < 14)) continue; this.props.add(r.pick(['bin', 'bench', 'news', 'bags', 'meter'] as PropType[]), s, sd * 14, sd > 0 ? -Math.PI / 2 : Math.PI / 2); }
    for (const [s0, d] of [[258, 9.2], [560, -9.2], [430, 9.2]]) for (let i = 0; i < 7; i++) this.props.add('cone', s0 + i * 1.7, d - Math.sign(d) * Math.sin(i / 6 * Math.PI) * 0.6);
  }

  private vegetation() {
    const r = this.rng;
    let n = 0;
    for (let i = 0; i < 9000 && n < 760; i++) {
      const s = r.range(4, S1 - 4), d = r.range(-160, 185);
      if (!isLandSD(s, d) || d > eastShore(s) - 3 || d < westShore(s) + 3) continue;
      const beach = s > 92 && s < 452 && d > 86;
      if (!this.isFree(s, d, 1.4)) continue;
      if (beach) { if (n % 5 === 0 && d < 100) { this.sprite('palm', s, d); this.reserve(s - 3, s + 3, d - 3, d + 3); } else if (d < 96 && r.chance(0.5)) this.sprite('tuft', s, d); else continue; n++; continue; }
      const big = r.chance(0.56);
      if (big) {
        const kind = r.chance(0.2) ? 'palm' : r.chance(0.06) ? 'red' : r.chance(0.22) ? 'palm' : 'tree', m = kind === 'tree' ? 2.6 : 2;
        if (!this.isFree(s, d, m)) continue;
        this.sprite(kind, s, d); this.reserve(s - m, s + m, d - m, d + m);
      } else { this.sprite(r.pick(['bush', 'bush', 'ground', 'ground', 'tuft', 'flower']), s, d); this.reserve(s - 0.8, s + 0.8, d - 0.8, d + 0.8); }
      n++;
    }
  }

  private finish() {
    U.uAtlas.value = buildAtlas();
    U.uSigns.value = this.signs.texture;
    const mat = worldMaterial();
    for (const g of this.chunks.values()) if (!g.empty) { const m = new THREE.Mesh(g.build(), mat); m.matrixAutoUpdate = false; this.group.add(m); }
    this.props.build(this.group, mat);

    const wg = new Geo(); wg.at(0, 0, 0);
    const cx = 560, cz = 1390, R = 3300, N = 24;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const q = (R * 2) / N, x = cx - R + i * q, z = cz - R + j * q; wg.poly([[x, -1.2, z + q], [x + q, -1.2, z + q], [x + q, -1.2, z], [x, -1.2, z]], 0xffffff); }
    const water = waterMaterial(), wm = new THREE.Mesh(wg.build(), water); wm.renderOrder = 2;
    this.group.add(wm);
    const sg = new Geo(); sg.at(0, 0, 0);
    for (const f of [eastShore, westShore]) { const e = f === eastShore ? 1 : -1; for (let s = S0; s < CHAIN_END; s += 3) for (const [w0, w1, c] of [[0, 2.2, 0xfffff2], [2.2, 5.5, 0xf4faf2]] as const) { const a = P(s, f(s) + e * w0), b = P(s + 3, f(s + 3) + e * w0), c2 = P(s + 3, f(s + 3) + e * w1), d = P(s, f(s) + e * w1); sg.poly([[a.x, -1.17, a.z], [b.x, -1.17, b.z], [c2.x, -1.17, c2.z], [d.x, -1.17, d.z]], c); } }
    const shoreGeo = sg.build(), col = shoreGeo.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < col.count; i++) { const k = col.getZ(i) > 0.948 && col.getX(i) > 0.98 ? 1.2 : 1.09; col.setXYZ(i, k, k, k * 0.98); }
    this.group.add(new THREE.Mesh(shoreGeo, water));

    const bands = new Map<number, typeof this.flora>();
    for (const f of this.flora) { const b = Math.floor(f.z / 160); (bands.get(b) ?? bands.set(b, []).get(b)!).push(f); }
    for (const [b, l] of bands) {
      const batch = new SpriteBatch(l.length, this.sprites.texture, false);
      for (const f of l) batch.add(f.x, 0, f.z, f.ref.u, f.ref.v, f.ref.uw, f.ref.vh, f.ref.w, f.ref.h, f.ref.foot, 1, f.tint, f.tint, f.tint, 0);
      batch.commit();
      this.group.add(batch.mesh); this.plants.push({ z: b * 160, mesh: batch.mesh });
    }

    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(this.wires, 3));
    lg.setAttribute('aCol', new THREE.Float32BufferAttribute(new Float32Array(this.wires.length / 3 * 4).map((_, i) => [0.09, 0.07, 0.13, 0][i % 4]), 4));
    const lines = new THREE.LineSegments(lg, lineMaterial()); lines.frustumCulled = false;
    this.group.add(lines);
  }
}
const HWY = 10;
export interface ShopOpt { w: number; l: number; h?: number; floors?: number; wall: number; roof: number; trim?: number; layer?: Layer; roofLayer?: Layer; style?: 'flat' | 'gable' | 'hip' | 'barrel' | 'front'; awning?: number; door?: number; signBg?: string; signFg?: string }
