import * as THREE from 'three';
import { TAU } from '../core';

/**
 * Three blank body templates are drawn once as mask sheets. Each opaque pixel stores a
 * region and a shade step instead of a colour; `paint` turns a mask into a person.
 */
export type Body = 'male' | 'female' | 'large';
export const BODIES: Body[] = ['male', 'female', 'large'];
const REGIONS = ['skin', 'shirt', 'upperArm', 'foreArm', 'hips', 'shin', 'shoe', 'gun', 'gunDark', 'eye'] as const;
type Region = (typeof REGIONS)[number];

export const FW = 26, FH = 30, DIRS = 16;
/** Sheet rows. Columns are the 16 facing directions. */
export const ROW = { idle: 0, walk: 1, aim: 5, aimLong: 6, punch: 7, hands: 8, fall: 9 } as const;
const ROWS_N = 11;
export const SHEET_W = FW * DIRS, SHEET_H = FH * ROWS_N;

interface Template { region: Uint8Array; tone: Uint8Array; headX: Int16Array; headY: Int16Array }
interface Part { r: Region; c: [number, number, number]; h: [number, number, number]; pitch?: number; round?: boolean }

export type Hair = 'none' | 'short' | 'buzz' | 'long' | 'bun' | 'pony' | 'afro' | 'mohawk' | 'beard' | 'curly';
export type Hat = 'none' | 'cap' | 'straw' | 'cowboy' | 'beanie' | 'police' | 'helmet' | 'visor' | 'santa' | 'bandana';
export interface Look { body: Body; skin: number; shirt: number; sleeve: 'long' | 'short' | 'none'; pants: number; legs: 'long' | 'short'; shoes: number; hair: Hair; hairColor: number; hat: Hat; hatColor: number; shades: boolean; pattern?: number }

const V = 0.70710678;

/** Limb pose in pixels: x right, y up, z forward. */
function pose(body: Body, row: number): Part[] {
  const w = body === 'large' ? 4.1 : body === 'female' ? 2.7 : 3.2, t = body === 'large' ? 3.1 : 1.9;
  const legH = 5.2, torsoH = body === 'large' ? 4.4 : 4.1, hipY = legH * 2, parts: Part[] = [];
  const walk = row >= ROW.walk && row < ROW.walk + 4 ? row - ROW.walk : -1;
  const sw = walk < 0 ? 0 : [1, 0, -1, 0][walk], bob = walk === 1 || walk === 3 ? 0.7 : 0;
  const falling = row === ROW.fall;
  const legX = w * 0.52;
  for (const s of [-1, 1]) {
    const f = sw * s * 2.6;
    parts.push({ r: 'hips', c: [legX * s, hipY * 0.75 + bob, f * 0.35], h: [w * 0.47, legH * 0.52, 1.6] });
    parts.push({ r: 'shin', c: [legX * s, hipY * 0.32 + (f < 0 ? 0.6 : 0), f * 0.85], h: [w * 0.42, legH * 0.5, 1.45] });
    parts.push({ r: 'shoe', c: [legX * s, 0.9 + (f < 0 ? 0.9 : 0), f + 0.6], h: [w * 0.45, 0.95, 2.1] });
  }
  const ty = hipY + torsoH + bob;
  parts.push({ r: 'hips', c: [0, hipY + 0.2 + bob, 0], h: [w, 1.1, t * 0.95] });
  parts.push({ r: 'shirt', c: [0, ty, 0], h: [w, torsoH, t] });
  if (body === 'female') parts.push({ r: 'shirt', c: [0, ty + 1, t * 0.55], h: [w * 0.8, 1.4, 1.1] });
  if (body === 'large') parts.push({ r: 'shirt', c: [0, ty - 1.4, 0.9], h: [w * 0.95, 2.6, t * 1.05] });
  const sh = ty + torsoH - 1.2, ax = w + 1.05;
  const arm = (s: number, e: [number, number, number], hnd: [number, number, number]) => {
    const S: [number, number, number] = [ax * s, sh, 0];
    const seg = (a: number[], b: number[], r: Region, k: number) => { for (let i = 0; i <= 3; i++) { const q = i / 3; parts.push({ r, c: [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q], h: [k, k + 0.25, k] }); } };
    seg(S, e, 'upperArm', 1.25); seg(e, hnd, 'foreArm', 1.05);
    parts.push({ r: 'skin', c: hnd, h: [1.15, 1.1, 1.15] });
  };
  if (row === ROW.aim || row === ROW.aimLong) {
    const long = row === ROW.aimLong, y = sh - 0.2;
    arm(1, [ax * 0.95, y - 0.6, 2.6], [1.5, y, 5.6]);
    arm(-1, [-ax * 0.8, y - 0.8, 2.6], [long ? 0.5 : 0.3, y - 0.1, long ? 7.6 : 5.6]);
    parts.push({ r: 'gunDark', c: [1.1, y + 0.7, long ? 7.6 : 7], h: [0.6, 0.75, long ? 5.6 : 2.4] });
    if (long) { parts.push({ r: 'gun', c: [1.1, y + 0.2, 3.4], h: [0.65, 1.2, 1.8] }); parts.push({ r: 'gunDark', c: [1.1, y - 1.2, 6.4], h: [0.55, 1.4, 0.7] }); }
  } else if (row === ROW.punch) {
    arm(1, [ax, sh - 0.5, 3], [1.6, sh, 7.4]); arm(-1, [-ax - 0.3, sh - 2.4, 0.6], [-ax * 0.6, sh - 1.2, 2.8]);
  } else if (row === ROW.hands || falling) {
    arm(1, [ax + 1, sh + 1.4, 0], [ax + 0.8, sh + 5.6, 0]); arm(-1, [-ax - 1, sh + 1.4, 0], [-ax - 0.8, sh + 5.6, 0]);
  } else {
    for (const s of [-1, 1]) arm(s, [ax * s + s * 0.2, sh - 3.1, -sw * s * 1.4], [ax * s + s * 0.2, sh - 6.2 + Math.abs(sw) * 0.6, -sw * s * 3.1]);
  }
  const hy = ty + torsoH + 3.4;
  parts.push({ r: 'skin', c: [0, ty + torsoH + 0.4, 0], h: [1.2, 1, 1.2] });
  parts.push({ r: 'skin', c: [0, hy, 0.2], h: [3.05, 3.2, 2.75], round: true });
  for (const s of [-1, 1]) parts.push({ r: 'eye', c: [1.35 * s, hy + 0.2, 2.95], h: [0.55, 0.85, 0.4] });
  return parts;
}

const HEAD_Y: Record<Body, number> = { male: 10.4 + 4.1 * 2 + 3.4, female: 10.4 + 4.1 * 2 + 3.4, large: 10.4 + 4.4 * 2 + 3.4 };

/** Rasterise posed boxes at the game's camera angle into one mask cell. */
function raster(parts: Part[], dir: number, lie: boolean, put: (x: number, y: number, r: number, t: number, z: number) => void) {
  const a = (dir / DIRS) * TAU, ca = Math.cos(a), sa = Math.sin(a), light = [-0.45, 0.72, 0.53];
  for (let py = 0; py < FH; py++) for (let px = 0; px < FW; px++) {
    // Screen ray through the pixel centre, undone back into the body's own axes.
    const sx = px - FW / 2 + 0.5, sy = FH - 2 - py;
    let best = 1e9, bi = -1, bn: number[] = [0, 0, 0];
    parts.forEach((p, i) => {
      // World: x right, y up, z towards camera. Sprite height already includes the foreshortening.
      const o = [sx, lie ? 0 : sy, lie ? -sy / V : 0], d = lie ? [0, V, V] : [0, 0.36, 0.933];
      const S = [o[0] + d[0] * 60, o[1] + d[1] * 60, o[2] + d[2] * 60], D = [-d[0], -d[1], -d[2]];
      const rot = (q: number[]) => {
        let [x, y, z] = [q[0] * ca - q[2] * sa, q[1], q[0] * sa + q[2] * ca];
        if (lie) { const ny = -z; z = y - 1.6; y = ny + 11; }
        return [x, y, z];
      };
      const rotD = (q: number[]) => { let [x, y, z] = [q[0] * ca - q[2] * sa, q[1], q[0] * sa + q[2] * ca]; if (lie) { const ny = -z; z = y; y = ny; } return [x, y, z]; };
      const O = rot(S), R = rotD(D);
      let t0 = -1e9, t1 = 1e9, ax = 0;
      if (p.round) {
        const q = [0, 1, 2].map((k) => (O[k] - p.c[k]) / p.h[k]), v = [0, 1, 2].map((k) => R[k] / p.h[k]);
        const A = v[0] ** 2 + v[1] ** 2 + v[2] ** 2, B = q[0] * v[0] + q[1] * v[1] + q[2] * v[2], C = q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - 1.18, disc = B * B - A * C;
        if (disc < 0) return;
        const t = (-B - Math.sqrt(disc)) / A;
        if (t < best) { best = t; bi = i; bn = [0, 1, 2].map((k) => (q[k] + v[k] * t) / p.h[k]); }
        return;
      }
      for (let k = 0; k < 3; k++) {
        if (Math.abs(R[k]) < 1e-6) { if (Math.abs(O[k] - p.c[k]) > p.h[k]) return; continue; }
        let n = (p.c[k] - p.h[k] - O[k]) / R[k], f = (p.c[k] + p.h[k] - O[k]) / R[k];
        if (n > f) [n, f] = [f, n];
        if (n > t0) { t0 = n; ax = k; }
        t1 = Math.min(t1, f);
      }
      if (t0 > t1 || t0 < 0) return;
      if (t0 < best) { best = t0; bi = i; bn = [0, 0, 0]; bn[ax] = -Math.sign(R[ax]); }
    });
    if (bi < 0) continue;
    const l = Math.hypot(...bn), n = bn.map((q) => q / l);
    const wx = n[0] * ca + n[2] * sa, wz = -n[0] * sa + n[2] * ca, k = wx * light[0] + (lie ? 0.6 : n[1] * light[1]) + wz * light[2];
    put(px, py, REGIONS.indexOf(parts[bi].r) + 1, k > 0.5 ? 2 : k > 0.12 ? 1 : 0, best);
  }
}

const templates = new Map<Body, Template>();
function template(body: Body): Template {
  let t = templates.get(body);
  if (t) return t;
  t = { region: new Uint8Array(SHEET_W * SHEET_H), tone: new Uint8Array(SHEET_W * SHEET_H), headX: new Int16Array(DIRS * ROWS_N), headY: new Int16Array(DIRS * ROWS_N) };
  for (let row = 0; row < ROWS_N; row++) {
    const parts = pose(body, Math.min(row, ROW.fall));
    for (let d = 0; d < DIRS; d++) {
      const lie = row === ROW.fall;
      raster(parts, d, lie, (x, y, r, tone) => { const i = (row * FH + y) * SHEET_W + d * FW + x; t!.region[i] = r; t!.tone[i] = tone; });
      // Accessories hang off this anchor, so every hat works on every body and frame.
      const bob = row === 2 || row === 4 ? 1 : 0;
      t.headX[row * DIRS + d] = lie ? Math.round(FW / 2 - Math.sin((d / DIRS) * TAU) * 0) : FW / 2;
      t.headY[row * DIRS + d] = FH - 2 - Math.round((HEAD_Y[body] + bob) * 0.93);
    }
  }
  templates.set(body, t);
  return t;
}

const tone3 = (c: number, t: number, cool = true): number => {
  const k = [0.64, 0.86, 1.06][t], f = (v: number, q: number) => Math.min(255, Math.round(v * q));
  return f(c >> 16 & 255, k * (t === 0 && cool ? 0.95 : 1)) << 16 | f(c >> 8 & 255, k * (t === 0 && cool ? 0.94 : 1)) << 8 | f(c & 255, t === 0 && cool ? k * 1.18 : k);
};

/** Draw hair, hats and glasses for one direction onto a cell, anchored at the head. */
function accessories(l: Look, dir: number, cx: number, cy: number, set: (x: number, y: number, c: number, behind?: boolean) => void) {
  const a = (dir / DIRS) * TAU, fx = Math.sin(a), fz = Math.cos(a), back = fz < -0.2, front = fz > 0.25;
  const H = (t: number) => tone3(l.hairColor, t), K = (t: number) => tone3(l.hatColor, t);
  const row = (y: number, x0: number, x1: number, c: (x: number) => number) => { for (let x = x0; x <= x1; x++) set(cx + x, cy + y, c(x)); };
  const sh = (x: number) => (x < -1 ? 2 : x < 2 ? 1 : 0);
  const hx = Math.round(-fx * 1.2);
  if (l.hair !== 'none') {
    const big = l.hair === 'afro' ? 1 : 0;
    if (l.hair !== 'mohawk') {
      row(-4 - big, -2 - big, 1 + big, (x) => H(sh(x)));
      row(-3, -3 - big, 2 + big, (x) => H(sh(x)));
      if (big) row(-5, -2, 1, (x) => H(sh(x)));
      if (l.hair === 'buzz') { row(-2, -3, 2, (x) => (back || x * fx < 0 ? H(1) : -1)); }
      else {
        const depth = back ? 3 : l.hair === 'curly' || big ? 0 : -1;
        for (let y = -2; y <= depth; y++) row(y, -3 - big, 2 + big, (x) => { const side = back || x * fx < -0.6 || (front && Math.abs(x + 0.5) > 2.4 && y < 1) || y < -1; return side ? H(sh(x)) : -1; });
      }
    } else for (let i = -6; i <= -3; i++) { set(cx + Math.round(-fx * 1), cy + i, H(2)); set(cx + Math.round(-fx * 1) - 1, cy + i, H(1)); }
    if (l.hair === 'long') for (let y = -1; y <= 5; y++) row(y, -4, 3, (x) => (back ? (y < 6 ? H(sh(x)) : -1) : Math.abs(x + 0.5) > 2.6 && (front || x * fx < 0) ? H(sh(x)) : !front && x * fx < -0.5 ? H(sh(x)) : -1));
    if (l.hair === 'bun') { row(-6, -1, 0, () => H(2)); row(-5, -2, 1, (x) => H(sh(x))); }
    if (l.hair === 'pony' && fz < 0.75) for (let y = -2; y <= 5; y++) { const x = hx * 3 + (back ? -1 : 0); set(cx + x, cy + y, H(1)); set(cx + x + 1, cy + y, H(0)); }
    if (l.hair === 'beard' && !back) for (let y = 2; y <= 4; y++) row(y, -2, 1, (x) => (x * fx > -1.4 ? H(1) : -1));
  }
  if (l.shades && fz > -0.35) {
    const o = Math.round(fx * 2);
    row(0, Math.max(-3, -3 + o), Math.min(2, 2 + o), () => 0x14121f); row(1, Math.max(-3, -2 + o), Math.min(2, 1 + o), (x) => ((x + 9 - o) % 3 === 0 ? -1 : 0x14121f));
    set(cx - 2 + o, cy, 0x6f86a8);
  }
  const bx = Math.round(fx * 3), by = fz > 0.3 ? 1 : 0;
  const dome = (top: number, w: number) => { for (let y = top; y <= -2; y++) row(y, -w + (y === top ? 1 : 0), w - 1 - (y === top ? 1 : 0), (x) => K(sh(x))); };
  switch (l.hat) {
    case 'cap': case 'visor': dome(l.hat === 'cap' ? -5 : -3, 3); if (!back) row(-2 + by, -2 + bx, 1 + bx, () => K(0)); if (l.hat === 'cap') set(cx - 1 + Math.round(fx * 2), cy - 3, back ? K(0) : 0xf7f0e2); break;
    case 'straw': case 'cowboy': dome(-6, 2); row(-3, -5, 4, (x) => K(sh(x))); row(-2, -5, 4, (x) => K(x < 0 ? 1 : 0)); row(-4, -2, 1, () => (l.hat === 'straw' ? 0xb23a2e : K(0))); break;
    case 'beanie': dome(-5, 3); row(-2, -3, 2, () => K(0)); break;
    case 'police': dome(-5, 3); row(-5, -4, 3, (x) => K(sh(x))); if (!back) { row(-2 + by, -2 + bx, 1 + bx, () => 0x12101c); set(cx + Math.round(fx * 2) - 1, cy - 4, 0xf6cf4e); } break;
    case 'helmet': dome(-5, 4); for (let y = -2; y <= 1; y++) row(y, -4, 3, (x) => (back || Math.abs(x + 0.5) > 3 ? K(sh(x)) : -1)); if (!back) row(0, -2 + Math.round(fx), 1 + Math.round(fx), () => 0x5a7288); break;
    case 'santa': dome(-6, 3); row(-2, -4, 3, () => 0xf7f0e2); row(-7, 1, 2, () => 0xf7f0e2); break;
    case 'bandana': dome(-4, 3); row(-3, -3, 2, (x) => (x % 2 ? K(2) : 0xf7f0e2)); if (back) set(cx + hx, cy - 1, K(0)); break;
  }
}

/** Recolour a mask sheet, pixel by pixel, into a finished character sheet. */
export function paint(l: Look, out: Uint8Array, offset: number) {
  const t = template(l.body);
  const colors: Record<Region, number> = {
    skin: l.skin, shirt: l.shirt, hips: l.pants, shoe: l.shoes, gun: 0x7a5638, gunDark: 0x2c2a38, eye: 0x1a1420,
    upperArm: l.sleeve === 'none' ? l.skin : l.shirt, foreArm: l.sleeve === 'long' ? l.shirt : l.skin, shin: l.legs === 'short' ? l.skin : l.pants,
  };
  const put = (i: number, c: number) => { out[offset + i * 4] = c >> 16 & 255; out[offset + i * 4 + 1] = c >> 8 & 255; out[offset + i * 4 + 2] = c & 255; out[offset + i * 4 + 3] = 255; };
  for (let i = 0; i < t.region.length; i++) {
    const r = t.region[i];
    if (!r) continue;
    const reg = REGIONS[r - 1];
    let c = colors[reg];
    if (l.pattern !== undefined && (reg === 'shirt' || (reg === 'upperArm' && l.sleeve !== 'none'))) { const x = i % SHEET_W, y = (i / SHEET_W) | 0; if ((x * 3 + y * 5) % 7 === 0 || (x + y * 3) % 9 === 0) c = l.pattern; }
    put(i, tone3(c, t.tone[i]));
  }
  for (let row = 0; row < ROWS_N; row++) for (let d = 0; d < DIRS; d++) {
    if (row >= ROW.fall) continue;
    const ox = d * FW, oy = row * FH;
    accessories(l, d, t.headX[row * DIRS + d], t.headY[row * DIRS + d], (x, y, c) => { if (c >= 0 && x >= 0 && y >= 0 && x < FW && y < FH) put((oy + y) * SHEET_W + ox + x, c); });
  }
  // The bottom row carries hair colour on the fallen pose, where hats have come off.
  for (let d = 0; d < DIRS; d++) for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = (ROW.fall * FH + y) * SHEET_W + d * FW + x;
    if (l.hair !== 'none' && REGIONS[t.region[i] - 1] === 'skin' && t.tone[i] === 0) put(i, tone3(l.hairColor, 1));
  }
}

export function buildPeople(looks: Look[]): THREE.DataArrayTexture {
  const size = SHEET_W * SHEET_H * 4, data = new Uint8Array(size * looks.length);
  looks.forEach((l, i) => paint(l, data, i * size));
  const t = new THREE.DataArrayTexture(data, SHEET_W, SHEET_H, looks.length);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** 30px dialogue bust. */
export function portrait(l: Look): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 30;
  const g = c.getContext('2d')!, f = (x: number, y: number, w: number, h: number, col: number) => { g.fillStyle = '#' + col.toString(16).padStart(6, '0'); g.fillRect(x, y, w, h); };
  f(0, 0, 30, 30, 0x8ec6d6); f(0, 18, 30, 12, 0x79b4c6);
  const fat = l.body === 'large' ? 2 : 0, S = (t: number) => tone3(l.skin, t), H = (t: number) => tone3(l.hairColor, t);
  if (l.hair === 'long') f(6, 6, 18, 19, H(0)); if (l.hair === 'afro') f(5, 1, 20, 13, H(1));
  f(4 - fat, 24, 22 + fat * 2, 6, tone3(l.shirt, 1)); f(4 - fat, 24, 5, 6, l.sleeve === 'none' ? S(1) : tone3(l.shirt, 2)); f(21 + fat, 24, 5, 6, l.sleeve === 'none' ? S(0) : tone3(l.shirt, 0));
  if (l.pattern !== undefined) for (let i = 0; i < 6; i++) f(6 + i * 3, 25 + (i % 2) * 2, 1, 1, l.pattern);
  f(12, 20, 6, 5, S(0)); f(8 - fat / 2, 6, 14 + fat, 15, S(1)); f(9, 20, 12, 2, S(1)); f(8 - fat / 2, 7, 4, 12, S(2)); f(20 + fat / 2, 8, 2, 12, S(0)); f(6 - fat / 2, 12, 2, 4, S(1)); f(22 + fat / 2, 12, 2, 4, S(0));
  f(10, 12, 3, 2, 0xf7f3ea); f(17, 12, 3, 2, 0xf7f3ea); f(11, 12, 2, 2, 0x2a2030); f(17, 12, 2, 2, 0x2a2030); f(10, 10, 4, 1, H(0)); f(16, 10, 4, 1, H(0)); f(14, 13, 2, 4, S(0)); f(14, 13, 1, 3, S(2)); f(12, 18, 6, 1, 0x8c4a40);
  if (l.hair === 'beard') { f(8, 16, 14, 5, H(1)); f(12, 18, 6, 1, 0x8c4a40); }
  if (l.hair !== 'none' && l.hair !== 'mohawk') { f(8, 4, 14, 4, H(1)); f(8, 4, 6, 2, H(2)); f(7, 6, 2, l.hair === 'buzz' ? 3 : 6, H(1)); f(21, 6, 2, l.hair === 'buzz' ? 3 : 6, H(0)); }
  if (l.hair === 'mohawk') f(13, 0, 4, 7, H(2)); if (l.hair === 'bun') f(11, 1, 8, 4, H(1));
  if (l.shades) { f(9, 11, 5, 4, 0x15121f); f(16, 11, 5, 4, 0x15121f); f(14, 12, 2, 1, 0x15121f); f(10, 12, 2, 1, 0x7690b4); f(17, 12, 2, 1, 0x7690b4); }
  const K = (t: number) => tone3(l.hatColor, t);
  if (l.hat === 'cap' || l.hat === 'visor' || l.hat === 'police') { f(7, 2, 16, 6, K(1)); f(7, 2, 6, 3, K(2)); f(6, 8, 18, 2, K(0)); if (l.hat === 'police') { f(5, 3, 20, 2, K(2)); f(14, 4, 2, 3, 0xf6cf4e); } }
  if (l.hat === 'straw' || l.hat === 'cowboy') { f(8, 0, 14, 7, K(1)); f(8, 0, 6, 4, K(2)); f(2, 7, 26, 3, K(2)); f(2, 9, 26, 1, K(0)); f(8, 5, 14, 2, 0xb23a2e); }
  if (l.hat === 'beanie' || l.hat === 'bandana' || l.hat === 'helmet' || l.hat === 'santa') { f(7, 2, 16, 7, K(1)); f(7, 2, 6, 4, K(2)); f(7, 8, 16, 1, K(0)); }
  return c;
}
