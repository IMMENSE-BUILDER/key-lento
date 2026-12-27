import * as THREE from 'three';
import { Geo } from '../world/builder';
import { SignSheet } from '../render/textures';

export type PartName = 'hood' | 'trunk' | 'doorL' | 'doorR' | 'bumperF' | 'bumperR';
export const PARTS: PartName[] = ['hood', 'trunk', 'doorL', 'doorR', 'bumperF', 'bumperR'];
export type ModelId = 'hero' | 'sedan' | 'hatch' | 'wagon' | 'suv' | 'pickup' | 'van' | 'muscle' | 'sports' | 'exotic' | 'taxi' | 'icecream' | 'police' | 'swat' | 'boxtruck' | 'bus';
export interface Spec {
  id: ModelId; label: string; L: number; W: number; belt: number; top: number; cabL: number; cabZ: number; mass: number;
  accel: number; vmax: number; grip: number; health: number; park: number; traffic: number; colors: number[]; kind?: 'bed' | 'box' | 'bus' | 'van';
}
const DAILY = [0xf4efe6, 0xb9bcc4, 0x7c8a96, 0x3f5f8f, 0x8c3b34, 0x4f6f5a, 0xd8c8a0, 0x3a3844, 0xa8c0c8, 0xc8643c];
const S = (id: ModelId, label: string, L: number, W: number, belt: number, top: number, cabL: number, cabZ: number, mass: number, accel: number, vmax: number, grip: number, health: number, park: number, traffic: number, colors: number[], kind?: Spec['kind']): Spec =>
  ({ id, label, L, W, belt, top, cabL, cabZ, mass, accel, vmax, grip, health, park, traffic, colors, kind });

/** `park` and `traffic` are spawn weights: exotics are deliberately very rare. */
export const SPECS: Record<ModelId, Spec> = {
  hero: S('hero', 'Marauder 86', 4.9, 2.05, 0.98, 1.48, 2.3, -0.45, 1350, 17, 33, 8.5, 150, 0, 0, [0xf59a1f]),
  sedan: S('sedan', 'Costa', 4.8, 1.95, 0.98, 1.55, 2.5, -0.15, 1300, 11.5, 26, 7.5, 100, 30, 30, DAILY),
  hatch: S('hatch', 'Pebble', 4.0, 1.85, 1.0, 1.6, 2.5, -0.4, 1050, 11.5, 25, 7.8, 85, 22, 20, [0xe2503f, 0x4a8fd0, 0xf2c53d, 0xf4efe6, 0x3fa060, 0xb9bcc4, 0xe58fb0]),
  wagon: S('wagon', 'Costa Estate', 5.0, 1.95, 0.98, 1.6, 3.2, -0.6, 1400, 10.5, 25, 7.3, 105, 12, 10, [0x8a6a4a, 0x4f6f5a, 0xb9bcc4, 0x23365c, 0xd8c8a0]),
  suv: S('suv', 'Bayou', 4.9, 2.1, 1.2, 2.0, 3.2, -0.45, 1850, 11, 26, 7, 130, 12, 12, [0x2b2735, 0xf4efe6, 0x4f6f5a, 0x7c8a96, 0x8c3b34]),
  pickup: S('pickup', 'Mudlark', 5.4, 2.1, 1.15, 1.95, 1.7, 0.35, 1750, 11.5, 26, 6.8, 130, 18, 16, [0x8c3b34, 0xb9bcc4, 0x3f5f8f, 0x2f7b52, 0xd8c8a0, 0x5a5160], 'bed'),
  van: S('van', 'Hauler', 5.1, 2.1, 1.25, 2.3, 4.0, -0.4, 1900, 9.5, 23, 6.5, 130, 8, 9, [0xf4efe6, 0xa8c0c8, 0xc8a060, 0x4f6f5a], 'van'),
  muscle: S('muscle', 'Gator GT', 4.9, 2.0, 0.96, 1.46, 2.1, -0.5, 1400, 16, 32, 7.6, 110, 5, 4, [0x2f7b52, 0x3f5fc0, 0xc63a2c, 0x2b2735, 0xf2c53d]),
  sports: S('sports', 'Kestrel', 4.4, 1.98, 0.88, 1.32, 1.9, -0.3, 1150, 18, 35, 9.5, 95, 2, 2, [0xe2503f, 0xf4efe6, 0x23a99e, 0xf2c53d]),
  exotic: S('exotic', 'Veloce V16', 4.6, 2.1, 0.86, 1.26, 1.8, -0.1, 1300, 24, 42, 11, 95, 0.5, 0.35, [0x2f6fe0, 0x2b2735, 0xf08434, 0xe8e8f0]),
  taxi: S('taxi', 'Key Cab', 4.8, 1.95, 0.98, 1.55, 2.5, -0.15, 1350, 12, 27, 7.5, 105, 0, 9, [0xf6bf26]),
  icecream: S('icecream', 'Mr. Drip', 5.3, 2.2, 1.2, 2.7, 3.6, -0.65, 2000, 13, 21.5, 7.5, 400, 0, 0, [0xfdf3e4], 'box'),
  police: S('police', 'Sheriff Cruiser', 4.9, 2.0, 0.98, 1.55, 2.4, -0.15, 1550, 16.5, 32, 8.6, 160, 0, 0, [0xf4efe6]),
  swat: S('swat', 'Tactical Truck', 5.6, 2.3, 1.35, 2.5, 4.2, -0.5, 2700, 14.5, 29, 7.5, 280, 0, 0, [0x2d3344], 'van'),
  boxtruck: S('boxtruck', 'Freighter', 6.8, 2.4, 1.2, 3.0, 4.6, -1.0, 3000, 8.5, 21, 6, 190, 1, 5, [0xf4efe6, 0xf2c53d, 0x4a8fd0], 'box'),
  bus: S('bus', 'Key Lento Transit', 9.4, 2.6, 1.3, 2.9, 9.0, 0, 5200, 7, 17, 6, 320, 0, 2.5, [0xf7ead6], 'bus'),
};

export interface Model { core: THREE.BufferGeometry; parts: Partial<Record<PartName, THREE.BufferGeometry>>; wheel: THREE.BufferGeometry; wheelR: number; axle: number; track: number }
const GLASS = 0x263747, DARK = 0x24212e, TRIM = 0xc7c5cc, HEAD = 0xfff3c8, TAIL = 0xe8332c;
const PAINT = { paint: true };
const cache = new Map<ModelId, Model>();

export function buildModel(id: ModelId, signs: SignSheet): Model {
  const hit = cache.get(id);
  if (hit) return hit;
  const s = SPECS[id], { L, W, belt, top, cabL, cabZ } = s, y0 = 0.36, h = L / 2, w = W / 2;
  const g = new Geo(); g.at(0, 0, 0);
  const parts: Partial<Record<PartName, THREE.BufferGeometry>> = {};
  const wheelR = id === 'bus' || id === 'boxtruck' || id === 'swat' ? 0.5 : id === 'suv' || id === 'pickup' ? 0.44 : 0.37;
  const axle = L * 0.31, bus = s.kind === 'bus';
  const cabF = cabZ + cabL / 2, cabR = cabZ - cabL / 2;
  // Lower hull, with arches painted dark behind the wheels.
  g.box(0, y0, 0, W * 0.96, belt - y0 - 0.02, L * 0.97, 100, PAINT, { w: W * 0.94, l: L * 0.95, color: 0x2b2835 });
  g.box(0, y0 - 0.06, 0, W * 0.98, 0.16, L * 0.9, DARK);
  for (const z of [axle, -axle]) for (const e of [-1, 1]) {
    const x = e * (W * 0.481 + 0.012), r = wheelR + 0.1;
    const pts = Array.from({ length: 7 }, (_, i) => { const a = (i / 6) * Math.PI; return [x, 0.3 + Math.sin(a) * r, z + Math.cos(a) * r * e] as [number, number, number]; });
    g.poly(pts, DARK);
  }
  const roofCol = id === 'police' ? 0xf4efe6 : 100, roofO = id === 'police' ? {} : PAINT;
  const pillars = (tw: number, tl: number, dz: number) => {
    g.box(0, belt, cabZ, W * 0.9, top - belt, cabL, GLASS, {}, { w: tw, l: tl, dz, none: true });
    g.box(0, top, cabZ + dz, tw + 0.04, 0.07, tl + 0.06, roofCol, roofO);
    // Glint across the windscreen, painted door posts on the sides.
    g.poly([[-0.5, belt + 0.12, cabF - 0.02], [-0.28, belt + 0.12, cabF - 0.02], [-0.1, top - 0.08, cabZ + dz + tl / 2 + 0.05], [-0.32, top - 0.08, cabZ + dz + tl / 2 + 0.05]], 0x6d8ca0);
    for (const e of [-1, 1]) g.box(e * (W * 0.45 - (W * 0.9 - tw) / 4 + 0.03), belt, cabZ + dz * 0.4, 0.06, top - belt, 0.13, roofCol, roofO, { dx: -e * (W * 0.9 - tw) / 4 });
  };
  if (!s.kind) {
    const low = id === 'sports' || id === 'exotic', dz = id === 'hatch' || id === 'wagon' || id === 'suv' ? -cabL * 0.05 : -0.05;
    pillars(W * (low ? 0.66 : 0.74), cabL * (id === 'wagon' || id === 'suv' ? 0.78 : id === 'hatch' ? 0.66 : 0.52), dz);
  } else if (s.kind === 'bed') {
    pillars(W * 0.78, cabL * 0.68, -0.08);
    const bz = (cabR - h * 0.96) / 2, bl = cabR + h * 0.94;
    g.box(0, belt - 0.42, bz, W * 0.8, 0.02, bl, 0x3b3744);
    for (const e of [-1, 1]) g.box(e * w * 0.9, belt - 0.04, bz, 0.16, 0.14, bl, 100, PAINT);
    g.box(-0.3, belt - 0.4, bz + 0.2, 0.8, 0.5, 0.8, 0xa86f3e, { layer: 'planks' });
  } else if (s.kind === 'van') {
    g.box(0, belt, cabZ, W * 0.95, top - belt, cabL, 100, PAINT, { w: W * 0.86, l: cabL * 0.9, dz: -cabL * 0.05 });
    const f = cabF + 0.01;
    g.poly([[-W * 0.42, belt + 0.06, f], [W * 0.42, belt + 0.06, f], [W * 0.38, top - 0.16, f - cabL * 0.09], [-W * 0.38, top - 0.16, f - cabL * 0.09]], GLASS);
    for (const e of [-1, 1]) g.poly([[e * (W * 0.476), belt + 0.08, cabF - 0.2], [e * (W * 0.476), belt + 0.08, cabF - 1.3], [e * (W * 0.45), top - 0.28, cabF - 1.3], [e * (W * 0.45), top - 0.28, cabF - 0.5]], GLASS);
    for (const e of [-1, 1]) g.box(e * W * 0.3, top, cabZ, 0.08, 0.1, cabL * 0.7, TRIM);
  } else if (s.kind === 'box') {
    const cz = cabF + 0.75;
    g.box(0, belt, cz, W * 0.88, 0.95, 1.5, GLASS, {}, { w: W * 0.8, l: 0.9, dz: -0.28, none: true });
    g.box(0, belt + 0.95, cz - 0.28, W * 0.82, 0.07, 0.96, 100, PAINT);
    g.box(0, y0 + 0.4, cabZ, W, top - y0 - 0.4, cabL, id === 'icecream' ? 0xfdf3e4 : 0xf2eee6, { layer: id === 'icecream' ? undefined : 'metal' }, { color: 0xe6dfd6, layer: 'metal' });
  } else {
    g.box(0, belt - 0.2, 0, W * 0.96, top - belt + 0.2, L * 0.96, 100, PAINT, { w: W * 0.9, l: L * 0.94 });
    for (const e of [-1, 1]) for (let z = -h + 1; z < h - 1.2; z += 1.35) g.poly([[e * w * 0.975, belt + 0.12, z], [e * w * 0.975, belt + 0.12, z + 1.2], [e * w * 0.94, top - 0.35, z + 1.2], [e * w * 0.94, top - 0.35, z]], GLASS);
    g.poly([[-w * 0.85, belt - 0.05, h * 0.965], [w * 0.85, belt - 0.05, h * 0.965], [w * 0.82, top - 0.4, h * 0.955], [-w * 0.82, top - 0.4, h * 0.955]], GLASS);
    const t = signs.text(['12 KEY LENTO'], '#14121c', '#f6bf26', '#14121c'); g.sign(0, top - 0.36, h * 0.96, 2, 0.34, t, 1.5, 0.05);
    for (const e of [-1, 1]) { g.box(e * w * 0.962, y0 + 0.1, 0, 0.04, 0.4, L * 0.95, 0xee6b4a); }
    for (const z of [-2.8, 0, 2.6]) g.box(0, top, z, 1.1, 0.2, 1.1, 0x4a4456);
  }
  // Lamps.
  for (const e of [-1, 1]) { g.box(e * w * 0.72, belt - 0.32, h * 0.965, 0.44, 0.2, 0.09, HEAD, { emis: 0.9 }); g.box(e * w * 0.72, belt - 0.32, -h * 0.965, 0.44, 0.17, 0.09, TAIL, { emis: 0.8 }); }
  g.box(0, belt - 0.33, h * 0.962, W * 0.36, 0.2, 0.06, DARK);

  // Panels that can be torn off.
  const mk = (n: PartName, f: (q: Geo) => void) => { const q = new Geo(); q.at(0, 0, 0); f(q); parts[n] = q.build(); };
  const stripe = id === 'hero' ? 0xd8401f : id === 'muscle' ? 0xf4efe6 : 0;
  const hoodL = s.kind === 'box' ? 0.6 : h * 0.95 - cabF, trunkL = cabR + h * 0.95;
  if (!bus && hoodL > 0.3) mk('hood', (q) => {
    const z = h * 0.95 - hoodL / 2;
    q.box(0, belt - 0.05, z, W * 0.93, 0.12, hoodL, 100, PAINT, { w: W * 0.86, l: hoodL * 0.97 });
    if (stripe) for (const e of [-1, 1]) q.box(e * 0.3, belt + 0.075, z, 0.36, 0.015, hoodL * 0.96, stripe);
    if (id === 'police') q.box(0, belt + 0.075, z, W * 0.8, 0.015, hoodL * 0.9, 0x2f6b4c);
    if (id === 'hero' || id === 'exotic') q.box(0, belt + 0.07, z - 0.1, 0.6, 0.12, 0.7, id === 'hero' ? 0xd8401f : DARK);
  });
  if (!s.kind && trunkL > 0.35) mk('trunk', (q) => {
    const z = -h * 0.95 + trunkL / 2;
    q.box(0, belt - 0.05, z, W * 0.92, 0.12, trunkL, 100, PAINT, { w: W * 0.86, l: trunkL * 0.96 });
    if (stripe) for (const e of [-1, 1]) q.box(e * 0.3, belt + 0.075, z, 0.36, 0.015, trunkL * 0.94, stripe);
    if (id === 'sports' || id === 'exotic' || id === 'hero') { q.box(0, belt + 0.3, -h * 0.9, W * 0.86, 0.07, 0.34, 100, PAINT); for (const e of [-1, 1]) q.box(e * 0.7, belt + 0.06, -h * 0.9, 0.08, 0.26, 0.2, DARK); }
  });
  if (!bus) for (const [n, e] of [['doorL', -1], ['doorR', 1]] as [PartName, number][]) mk(n, (q) => {
    const dl = Math.min(cabL * 0.62, 1.7), z = s.kind === 'box' ? cabF + 0.7 : cabF - dl / 2 - 0.25;
    q.box(e * W * 0.487, y0 + 0.12, z, 0.07, belt - y0 - 0.12, dl, id === 'police' ? 0x2f6b4c : 100, id === 'police' ? {} : PAINT);
    q.box(e * W * 0.51, belt - 0.24, z - dl * 0.32, 0.03, 0.07, 0.2, TRIM);
    if (id === 'police') q.box(e * W * 0.51, y0 + 0.24, z + 0.1, 0.03, 0.24, 0.34, 0xf6cf4e);
  });
  mk('bumperF', (q) => q.box(0, y0 - 0.02, h * 0.98, W * 0.98, 0.26, 0.2, id === 'exotic' || id === 'swat' ? DARK : TRIM));
  mk('bumperR', (q) => { q.box(0, y0 - 0.02, -h * 0.98, W * 0.98, 0.26, 0.2, id === 'exotic' || id === 'swat' ? DARK : TRIM); q.box(0, y0 + 0.24, -h * 0.985, 0.5, 0.2, 0.06, 0xf4efe6); });

  if (id === 'hero') for (const e of [-1, 1]) { g.box(e * 0.3, top + 0.07, cabZ - 0.05, 0.36, 0.015, cabL * 0.5, stripe); g.box(e * W * 0.482, belt - 0.2, 0, 0.03, 0.1, L * 0.9, stripe); }
  if (id === 'taxi') { const t = signs.text(['TAXI'], '#fdf3dc', '#2b2735'); g.sign(0, top + 0.07, cabZ, 1.2, 0.4, t, 1.4, 0.16); for (const e of [-1, 1]) for (let i = 0; i < 10; i++) g.box(e * W * 0.483, belt - 0.16, -1.8 + i * 0.4, 0.02, 0.12, 0.2, DARK); }
  if (id === 'police' || id === 'swat') { g.box(-0.42, top + 0.07, cabZ, 0.6, 0.18, 0.3, 0xff3040, { emis: 1.7 }); g.box(0.42, top + 0.07, cabZ, 0.6, 0.18, 0.3, 0x4070ff, { emis: 1.7 }); }
  if (id === 'police') g.box(0, belt - 0.02, -h * 0.55, W * 0.7, 0.03, 0.7, 0x2f6b4c);
  if (id === 'swat') { const t = signs.text(['SWAT'], '#2d3344', '#f4efe6', '#2d3344'); const q = Math.PI / 2; void q; g.sign(0, belt + 0.25, -h * 0.955, 1.5, 0.5, t, 0.3, 0.05); }
  if (id === 'icecream') {
    const n = 7;
    for (const e of [-1, 1]) for (let i = 0; i < n; i++) { const a = cabR + (cabL * i) / n, b = a + cabL / n, c = i % 2 ? 0xfdf3e4 : 0xe2508a; g.poly([[e * w * 1.0, 2.35, a], [e * w * 1.0, 2.35, b], [e * (w + 0.55), 2.05, b], [e * (w + 0.55), 2.05, a]], c); }
    for (const e of [-1, 1]) { g.box(e * w * 1.005, 1.3, cabZ, 0.03, 0.75, cabL * 0.6, 0x5a4a68, { emis: 0.3 }); g.box(e * w * 1.01, 0.85, cabZ, 0.03, 0.26, cabL, 0x3fc3b8); }
    g.cyl(0, top, cabZ + 0.4, 0.2, 0.9, 0xd99a52, {}, 8, 0.52); g.cyl(0, top + 0.9, cabZ + 0.4, 0.62, 0.5, 0xffb3cf, {}, 8, 0.5); g.cyl(0, top + 1.4, cabZ + 0.4, 0.46, 0.5, 0xfdf3e4, {}, 8, 0.1); g.box(0, top + 1.85, cabZ + 0.4, 0.2, 0.2, 0.2, 0xe2352c);
  }
  if (id === 'boxtruck') { const t = signs.text(['FRESH CATCH'], '#f4efe6', '#23365c', '#f4efe6'); void t; for (const e of [-1, 1]) g.box(e * w * 1.005, 1.6, cabZ, 0.03, 0.5, cabL * 0.9, 100, PAINT); }

  const wg = new Geo(); wg.at(0, 0, 0);
  wg.roll(0, 0, 0, wheelR, 0.27, 0x1d1b25, 0x1d1b25, 8);
  for (const e of [-1, 1]) wg.roll(e * 0.13, 0, 0, wheelR * 0.55, 0.04, 0x9a98a4, id === 'exotic' ? 0xf6cf4e : 0xc9c7d0, 6);
  const m: Model = { core: g.build(), parts, wheel: wg.build(), wheelR, axle, track: W * 0.45 };
  cache.set(id, m);
  return m;
}
