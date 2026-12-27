import * as THREE from 'three';
import { Rng, shade } from '../core';
import { drawText, textWidth } from './font';

export const LAYERS = ['siding', 'brick', 'shingle', 'metal', 'stucco', 'planks', 'shutter', 'lattice', 'tile', 'block'] as const;
export type Layer = (typeof LAYERS)[number];
export const layerIndex = (l?: Layer) => (l ? LAYERS.indexOf(l) + 1 : 0);
const N = 32;

export function buildAtlas(): THREE.DataArrayTexture {
  const data = new Uint8Array(N * N * 4 * LAYERS.length);
  const rng = new Rng(7);
  const px: Record<Layer, (x: number, y: number) => number> = {
    siding: (_x, y) => (y % 4 === 0 ? 0.8 : y % 4 === 1 ? 0.96 : 0.9),
    brick: (x, y) => { const row = Math.floor(y / 4); return y % 4 === 0 || (x + (row % 2) * 4) % 8 === 0 ? 0.72 : ((row * 5 + Math.floor((x + (row % 2) * 4) / 8) * 3) % 4 === 0 ? 0.98 : 0.88); },
    shingle: (x, y) => { const row = Math.floor(y / 4); return y % 4 === 0 ? 0.78 : (x + (row % 2) * 3) % 6 === 0 && y % 4 < 3 ? 0.82 : 0.92; },
    metal: (x) => (x % 5 === 0 ? 0.78 : x % 5 === 1 ? 1 : 0.92),
    stucco: (x, y) => ((x * 13 + y * 29 + ((x * y) % 7)) % 41 === 0 ? 0.83 : 0.93),
    planks: (x, y) => (x % 6 === 0 ? 0.7 : (x * 7 + Math.floor(y / 9)) % 5 === 0 ? 0.84 : 0.94),
    shutter: (_x, y) => (y % 3 === 0 ? 0.78 : 0.95),
    lattice: (x, y) => ((x + y) % 6 === 0 || (x - y + 64) % 6 === 0 ? 0.95 : 0.55),
    tile: (x, y) => (y % 5 === 0 ? 0.72 : x % 4 === 0 ? 0.8 : y % 5 === 1 ? 1 : 0.9),
    block: (x, y) => { const row = Math.floor(y / 5); return y % 5 === 0 || (x + (row % 2) * 5) % 10 === 0 ? 0.8 : 0.93; },
  };
  LAYERS.forEach((l, i) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = Math.min(255, Math.round((px[l](x, y) + (rng.next() - 0.5) * 0.02) * 255));
      data.set([v, v, v, 255], (i * N * N + y * N + x) * 4);
    }
  });
  const t = new THREE.DataArrayTexture(data, N, N, LAYERS.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** Packs every shop sign, plate and painted panel into one pixel texture. */
const SHEET = 2048;
export class SignSheet {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  private c: CanvasRenderingContext2D;
  private x = 0; private y = 0; private row = 0;
  constructor() {
    this.canvas.width = this.canvas.height = SHEET;
    this.c = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = false;
  }
  alloc(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    if (this.x + w > SHEET) { this.x = 0; this.y += this.row; this.row = 0; }
    const { x, y } = this;
    this.x += w; this.row = Math.max(this.row, h);
    this.c.save();
    this.c.translate(x, y);
    this.c.beginPath(); this.c.rect(0, 0, w, h); this.c.clip();
    draw(this.c);
    this.c.restore();
    this.texture.needsUpdate = true;
    return { u: x / SHEET, v: y / SHEET, uw: w / SHEET, vh: h / SHEET, w, h };
  }
  private made = new Map<string, ReturnType<SignSheet['alloc']>>();
  text(lines: string[], bg: string, fg: string, border = fg) {
    const id = [lines.join('|'), bg, fg, border].join(), had = this.made.get(id);
    if (had) return had;
    const w = Math.max(...lines.map((l) => textWidth(l))) + 10, h = lines.length * 9 + 7;
    const t = this.alloc(w, h, (c) => {
      c.fillStyle = border; c.fillRect(0, 0, w, h);
      c.fillStyle = bg; c.fillRect(1, 1, w - 2, h - 2);
      lines.forEach((l, i) => drawText(c, l, Math.floor((w - textWidth(l)) / 2), 4 + i * 9, fg));
    });
    this.made.set(id, t);
    return t;
  }
}

export interface SpriteRef { u: number; v: number; uw: number; vh: number; w: number; h: number; foot: number }

type Pal = readonly number[];
/** Tiny pixel painter that keeps sprites hard-edged. */
class Px {
  d: Int32Array;
  constructor(public w: number, public h: number) { this.d = new Int32Array(w * h).fill(-1); }
  set(x: number, y: number, c: number) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  get(x: number, y: number) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.d[y * this.w + x]; }
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: (t: number, o: number) => number) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      for (let o = 0; o < w; o++) this.set(Math.floor(x - w / 2 + o + 0.5), Math.floor(y), c(t, o));
    }
  }
}

const LEAF: Pal = [0x2c5a48, 0x3f7a4a, 0x679a48, 0x93b355, 0xb3c868];
const LEAF2: Pal = [0x27523f, 0x35704a, 0x568c47, 0x7fa650, 0x9fba5e];
const RED: Pal = [0x8b2f2c, 0xb93a2c, 0xdb4427, 0xee5e33, 0xf98148];
const PALM: Pal = [0x1f4f3e, 0x2f7a48, 0x55a045, 0x93cc5c, 0xc3e276];
const BARK: Pal = [0x553829, 0x7a5236, 0xa6764a, 0xc3925c];

function canopy(p: Px, cx: number, cy: number, rx: number, ry: number, pal: Pal, rng: Rng, lumps: number, spots?: number) {
  const blobs: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < lumps; i++) {
    const a = rng.range(0, Math.PI * 2), q = Math.sqrt(rng.next()) * 0.78;
    blobs.push({ x: cx + Math.cos(a) * rx * q, y: cy + Math.sin(a) * ry * q, r: rng.range(0.27, 0.42) * Math.min(rx, ry) + 2 });
  }
  blobs.sort((a, b) => a.y - b.y);
  // Silhouette, then each lump shaded from its upper left so clumps read as leaves.
  for (const b of blobs) for (let y = -b.r; y <= b.r; y++) for (let x = -b.r; x <= b.r; x++) {
    const d = Math.hypot(x, y * 1.12) / b.r, wob = 1 + 0.12 * Math.sin(Math.atan2(y, x) * 7 + b.x);
    if (d > wob * 0.98) continue;
    const gx = b.x + x, gy = b.y + y;
    const global = ((gx - cx) / rx) * 0.38 + ((gy - cy) / ry) * 0.75;
    const local = (x / b.r) * 0.45 + (y / b.r) * 0.75;
    const n = rng.next() * 0.42 - 0.21;
    const v = 0.5 - global * 0.5 - local * 0.42 + n * 0.8;
    let i = v < 0.1 ? 0 : v < 0.42 ? 1 : v < 0.74 ? 2 : v < 1.08 ? 3 : 4;
    if (d > 0.88 && local > 0.25) i = Math.max(0, i - 1);
    p.set(gx, gy, pal[i]);
  }
  if (spots !== undefined) for (let i = 0; i < rx * 1.4; i++) {
    const x = cx + rng.range(-rx, rx) | 0, y = cy + rng.range(-ry, ry) | 0;
    if (p.get(x, y) >= 0) { p.set(x, y, spots); if (rng.chance(0.4)) p.set(x + 1, y, shade(spots, 0.8)); }
  }
}

function tree(w: number, h: number, pal: Pal, seed: number, wide = 1): Px {
  const p = new Px(w, h), rng = new Rng(seed), cx = w / 2;
  const cy = h * 0.4, bot = h - 1, fork = h * 0.72;
  const bark = (_t: number, o: number) => (o === 0 ? BARK[2] : o === 1 ? BARK[1] : BARK[0]);
  p.line(cx, bot, cx, fork, 5, bark);
  p.line(cx - 1, bot, cx - 4, bot, 1, () => BARK[1]);
  p.line(cx, bot, cx + 4, bot, 1, () => BARK[0]);
  p.line(cx, fork + 2, cx - w * 0.2, h * 0.5, 3, bark);
  p.line(cx, fork + 2, cx + w * 0.19, h * 0.5, 3, bark);
  p.line(cx, fork, cx + 1, h * 0.4, 3, bark);
  canopy(p, cx, cy, w * 0.47 * wide, h * 0.36, pal, rng, 26);
  if (pal === RED) {
    for (let i = 0; i < 5; i++) canopyPatch(p, cx + rng.range(-w * 0.3, w * 0.3), cy + rng.range(-3, h * 0.2), rng.range(3, 6), LEAF2, rng);
  }
  return p;
}
function canopyPatch(p: Px, cx: number, cy: number, r: number, pal: Pal, rng: Rng) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.hypot(x, y) < r * rng.range(0.7, 1.05) && p.get((cx + x) | 0, (cy + y) | 0) >= 0) p.set(cx + x, cy + y, pal[rng.int(0, 2)]);
}

function palm(w: number, h: number, seed: number, lean: number): Px {
  const p = new Px(w, h), rng = new Rng(seed);
  const topX = w / 2 + lean, topY = h * 0.34, bx = w / 2;
  const n = Math.round(h - topY);
  for (let i = 0; i < n; i++) {
    const t = i / n, x = bx + (topX - bx) * Math.pow(t, 1.6), wd = t < 0.08 ? 6 : 4;
    for (let o = 0; o < wd; o++) p.set(x - wd / 2 + o, h - 1 - i, i % 4 === 0 ? BARK[0] : o === 0 ? BARK[3] : o < wd - 1 ? BARK[2] : BARK[1]);
  }
  const fronds = [[-1, 0.16], [1, 0.12], [-0.92, -0.25], [0.95, -0.22], [-0.62, -0.62], [0.66, -0.6], [-0.7, 0.72], [0.72, 0.7], [-0.28, 0.95], [0.3, 0.92], [0.04, -0.85]];
  const R = w * 0.47;
  fronds.forEach(([dx, dy], k) => {
    const len = R * rng.range(0.88, 1.02), steps = Math.ceil(len * 1.6);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = topX + dx * len * t, y = topY + dy * len * 0.46 * t - Math.sin(t * Math.PI * 0.8) * len * 0.2 * (1 - Math.max(0, dy) * 0.7) + t * t * t * len * 0.44;
      const leaf = Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) * 5 + 1;
      const front = k >= 6;
      for (let o = 1; o <= leaf; o++) if ((i + o) % 4 !== 0 || o < 2) p.set(x - dx * o * 0.35, y + o, o > leaf * 0.6 ? PALM[0] : front ? PALM[2] : PALM[1]);
      p.set(x, y, front || t < 0.8 ? PALM[3] : PALM[2]);
      if (t < 0.75) p.set(x, y - 1, i % 3 ? PALM[2] : PALM[4]);
    }
  });
  for (const [x, y] of [[-2, 2], [1, 3], [3, 1]]) { p.set(topX + x, topY + y, 0x8a5a2e); p.set(topX + x, topY + y + 1, 0x5e3b22); }
  return p;
}

function bush(w: number, h: number, pal: Pal, seed: number, spots?: number): Px {
  const p = new Px(w, h);
  canopy(p, w / 2, h * 0.54, w * 0.46, h * 0.44, pal, new Rng(seed), 9 + (w >> 2), spots);
  return p;
}
function tuft(seed: number): Px {
  const p = new Px(12, 8), r = new Rng(seed);
  for (let i = 0; i < 7; i++) p.line(6 + r.range(-1.5, 1.5), 7, 6 + r.range(-6, 6), r.range(0, 4), 1, (t) => (t > 0.6 ? LEAF[3] : LEAF[1]));
  return p;
}

export class SpriteSheet {
  readonly texture: THREE.CanvasTexture;
  readonly refs: Record<string, SpriteRef> = {};
  constructor() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1024;
    const c = cv.getContext('2d')!;
    let x = 0, y = 0, row = 0;
    const put = (name: string, p: Px, foot = 1) => {
      if (x + p.w + 1 > 1024) { x = 0; y += row + 1; row = 0; }
      const im = c.createImageData(p.w, p.h);
      p.d.forEach((v, i) => { if (v >= 0) im.data.set([v >> 16 & 255, v >> 8 & 255, v & 255, 255], i * 4); });
      c.putImageData(im, x, y);
      this.refs[name] = { u: x / 1024, v: y / 1024, uw: p.w / 1024, vh: p.h / 1024, w: p.w, h: p.h, foot };
      x += p.w + 1; row = Math.max(row, p.h);
    };
    put('tree0', tree(78, 84, LEAF, 3)); put('tree1', tree(70, 76, LEAF, 11)); put('tree2', tree(86, 80, LEAF2, 23)); put('tree3', tree(62, 72, LEAF2, 37));
    put('red0', tree(82, 66, RED, 5)); put('red1', tree(74, 62, RED, 9));
    put('palm0', palm(62, 82, 4, 5)); put('palm1', palm(58, 74, 8, -6)); put('palm2', palm(64, 90, 15, 9)); put('palm3', palm(54, 62, 21, 2));
    put('bush0', bush(30, 22, LEAF, 2)); put('bush1', bush(24, 17, LEAF2, 4)); put('bush2', bush(34, 24, LEAF2, 6));
    put('flower0', bush(28, 21, LEAF, 8, 0xf2719a)); put('flower1', bush(26, 20, LEAF2, 9, 0xf05a38)); put('flower2', bush(26, 19, LEAF, 12, 0xf7e9d2));
    put('tuft0', tuft(1)); put('tuft1', tuft(2)); put('ground0', bush(20, 9, LEAF, 31)); put('ground1', bush(15, 8, LEAF2, 33));
    this.texture = new THREE.CanvasTexture(cv);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = false;
  }
}
