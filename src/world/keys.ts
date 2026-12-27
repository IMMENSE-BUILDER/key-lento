import { shade } from '../core';
import type { Island, ShopOpt } from './island';
import { ALL_ROWS, BRIDGES, BRIDGE_HW, COL, DECKS, Key, KEYS, P, eastShore, headingAt, isBeach, isLandSD, westShore } from './path';
import type { PropType } from './props';

/** Everything south of Key Lento: the bridges and the four newer keys. */
const LOT = 0xbfad91, WALK = 0xe1d3b8, LINE = 0xf3ead2, SAND = 0xf4d38f, CONC = 0xaaa3a6, ROAD = 0x635b61, WHITE = 0xf4efe6, STEEL = 0x8a8794;
const WARM: [number, number, number] = [1.25, 0.98, 0.5];
const SIGN = [['#f3b52f', '#5a2413'], ['#1f8f8a', '#fdf3dc'], ['#e2508a', '#fff3e4'], ['#f7efdf', '#c63a2c'], ['#23365c', '#f8d978'], ['#d8402f', '#fdf3dc'], ['#3a2a52', '#5ef0dc']];
type Side = 1 | -1;

/** Land and bridges go down before any roads, on the map as well as in the world. */
export function buildLand(i: Island) {
  for (const b of BRIDGES) bridge(i, b);
  for (const k of KEYS.slice(1)) ground(i, k);
}
/** Mission spots, kept clear of trees. Road-space position, then heading relative to the highway. */
const POSTS: Record<string, [number, number, number]> = {
  marisol: [1306, -17.6, Math.PI / 2], exotic: [1570, 39.7, 0], sombraDrop: [1182, -153, 0], debt: [1570, -40, 0],
  ray: [2470, 30, -Math.PI / 2], crate0: [2070, -78, 0], crate1: [2110, 78, 0], crate2: [2222, -78, 0], crate3: [2370, 78, 0], crate4: [2424, -78, 0], still0: [2050, -77, 0], still1: [2228, 77, 0], still2: [2384, -77, 0],
  olga: [2810, -126, Math.PI / 2], yard: [2870, -98, 0], truckLoad: [2870, -92, Math.PI / 2], haulEnd: [3644, -147, 0],
  sterling: [3606, -147, Math.PI / 2], dockD: [3590, -228, 0], planeD: [3590, -243, -Math.PI / 2], golf: [3631.5, 92, 0], strip: [3120, 94, 0], beacon: [4078, 38, 0],
};
export function buildKeys(i: Island) {
  for (const n in POSTS) { const [s, d, t] = POSTS[n]; i.places[n] = { ...P(s, d), yaw: headingAt(s) + t }; if (s > 1900 || d < -140) i.reserve(s - 3.5, s + 3.5, d - 3.5, d + 3.5); }
  for (const k of KEYS.slice(1)) {
    ({ sombra, mangrove, cargo, dorada } as Record<string, (i: Island, k: Key) => void>)[k.id](i, k);
    street(i, k);
    plants(i, k);
  }
}

const lamp = (i: Island, t: PropType, s: number, d: number, r = 7, k = 1.1) => i.lampFor(i.props.add(t, s, d), r, k, WARM);
const look = (i: Island) => { const r = i.rng, c = r.pick(SIGN); return { wall: r.pick([0xf0dcae, 0xa9d2cb, 0xf0b9a0, 0xf3ead6, 0x9db7d2, 0xeec66f, 0xd99a8a, 0xe3a0a0, 0xc7d9a2]), roof: r.pick([0xb8b2b8, 0xa99ea6, 0x7d8b8d, 0xc4beb6]), awning: r.pick([0x23a99e, 0xe2503f, 0xe2508a, 0xf0a030, 0x2f6fc0]), door: r.pick([0xc83a2e, 0x1f6f78, 0xe0a12f]), signBg: c[0], signFg: c[1] }; };
const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
const blocks = (k: Key) => k.rows.slice(0, -1).map((a, n) => [a + 9.5, k.rows[n + 1] - 9.5]);

function bridge(i: Island, [a, b]: [number, number]) {
  i.strip(a, b, -BRIDGE_HW, BRIDGE_HW, 0.02, 0xb4a4a4, { map: 0xe1d3b8 });
  const n = Math.round((b - a) / 10), l = (b - a) / n;
  for (let q = 0; q < n; q++) {
    const s = a + (q + 0.5) * l, { g, p, yaw } = i.place(s, 0, 'S');
    g.id = 1; g.box(0, -1.1, 0, BRIDGE_HW * 2, 1.1, l + 0.2, 0x8d7f8c, {}, { none: true });
    i.boxes.push({ x: p.x, y: -0.5, z: p.z, hx: BRIDGE_HW, hy: 0.5, hz: l / 2 + 0.3, yaw });
    if (q % 2) for (const x of [-10, 0, 10]) g.box(x, -2.4, 0, 2, 1.4, 2, 0x75697a);
    for (const e of [-1, 1]) { const r = i.place(s, e * (BRIDGE_HW - 0.35), 'S'); r.g.id = 2; r.g.box(0, 0, 0, 0.5, 0.95, l + 0.3, 0xd4c6c0); i.solid(r.p, r.yaw, 0.5, 1, l + 0.3); }
  }
  i.reserve(a, b, -20, 20);
}

function ground(i: Island, k: Key) {
  const c = { sombra: 0x7b9a50, mangrove: 0x5f7f3e, cargo: 0x9a9468, dorada: 0x7fae4a, lento: 0 }[k.id], r = i.rng;
  i.strip(k.s0, k.s1, westShore, 0, 0, c, { step: 2, solid: true });
  i.strip(k.s0, k.s1, 0, eastShore, 0, c, { step: 2, solid: true });
  for (let n = 0; n < 200; n++) {
    const s = r.range(k.s0 + 8, k.s1 - 16), d = r.range(-k.west, k.east), w = r.range(3, 10), l = r.range(3, 12);
    if (isLandSD(s, d - w) && isLandSD(s + l, d + w)) i.strip(s, s + l, d - w / 2, d + w / 2, 0.012, shade(c, r.pick([0.9, 1.07])), { map: null });
  }
}

/** Lamps, poles, median planting and pavement clutter for a whole key. */
function street(i: Island, k: Key) {
  const r = i.rng;
  for (let s = k.s0 + 8, n = 0; s < k.s1 - 6; s += 15, n++) {
    if (k.rows.some((q) => Math.abs(q - s) < 9)) continue;
    const e = n % 2 ? 1 : -1, q = i.props.add('lamp', s, e * 10.7, e > 0 ? -Math.PI / 2 : Math.PI / 2), p = P(s, e * 7.6);
    i.lamps.push({ x: p.x, y: 6, z: p.z, r: 8.6, color: [1.2, 0.92, 0.56], k: 1, prop: i.props.list.indexOf(q) });
    if (!k.rows.some((w) => Math.abs(w - s) < 16)) i.sprite(n % 3 === 1 ? 'red' : 'palm', s, 0);
  }
  for (const c of k.cols) if (c !== 'H') for (let s = k.rows[0] + 14; s < k.rows[k.rows.length - 1]; s += 27) {
    if (k.rows.some((q) => Math.abs(q - s) < 10)) continue;
    lamp(i, 'globe', s, COL[c] + (COL[c] < 0 ? 5.6 : -5.6), 7.5, 1);
  }
  for (const [a, b] of blocks(k)) for (let s = a + 4; s < b; s += 9) if (r.chance(0.6)) { const e = r.chance(0.5) ? 1 : -1; i.props.add(r.pick(['bin', 'bench', 'news', 'bags', 'meter'] as PropType[]), s, e * 14.2, e > 0 ? -Math.PI / 2 : Math.PI / 2); }
}

function plants(i: Island, k: Key) {
  const r = i.rng, wild = k.id === 'mangrove', goal = { sombra: 260, mangrove: 900, cargo: 220, dorada: 560, lento: 0 }[k.id];
  const near = i.reserved.filter((q) => q[1] > k.s0 - 10 && q[0] < k.s1 + 10), keep = i.reserved;
  i.reserved = near;
  for (let t = 0, n = 0; t < 9000 && n < goal; t++) {
    const s = r.range(k.s0 + 3, k.s1 - 3), d = r.range(-k.west - 10, k.east + 10);
    if (d > eastShore(s) - 2.5 || d < westShore(s) + 2.5 || !i.isFree(s, d, 1.4)) continue;
    const beach = isBeach(s, d);
    if (beach && !r.chance(0.12)) continue;
    const big = beach || r.chance(wild ? 0.72 : 0.5), kind = big ? (beach || r.chance(wild ? 0.15 : 0.5) ? 'palm' : r.chance(0.07) ? 'red' : 'tree') : r.pick(['bush', 'bush', 'ground', 'tuft', 'flower']), m = big ? 2.2 : 0.8;
    if (!i.isFree(s, d, m)) continue;
    i.sprite(kind, s, d); i.reserve(s - m, s + m, d - m, d + m); n++;
  }
  i.reserved = keep;
}

/** Marked stalls in a car park, nose-in along one line. */
function stalls(i: Island, a: number, b: number, d: number, face: Side, kind: 'lot' | 'marina' = 'lot') {
  for (let s = a + 1.7; s < b - 1.4; s += 3.3) { i.strip(s - 1.7, s - 1.58, d - 2.6, d + 2.6, 0.12, LINE, { map: null }); i.spots.push({ ...P(s, d), yaw: headingAt(s) + face * Math.PI / 2, kind }); }
}

/** A terrace of tall buildings along a street, straight onto the pavement. `face` is the way they look. */
function terrace(i: Island, a: number, b: number, d: number, face: Side, names: string[], floors: [number, number], l = 13) {
  const w = (b - a) / names.length, r = i.rng;
  names.forEach((n, q) => {
    const f = r.int(floors[0], floors[1]), s = a + (q + 0.5) * w, o = look(i), tall = f > 3;
    const res = i.shop(s, d, face > 0 ? 'E' : 'W', n, { ...o, w: w - 1.4, l, h: f * 3.4 + 0.8, floors: f, layer: r.pick(tall ? ['stucco', 'block', 'brick'] as const : ['brick', 'stucco', 'siding'] as const), awning: n ? o.awning : -1 });
    if (tall) crown(i, s, d, face, w - 1.4, l, f * 3.4 + 0.8);
    if (n === 'CLINIC') i.mark(`clinic:${s}`, res); if (n === 'POLICE HQ' || n === 'SHERIFF' || n === 'PATROL') i.mark(`police:${s}`, res); if (n.includes('AMMO') || n === 'GUNS') i.mark(`ammo:${s}`, res);
    if (r.chance(0.5)) i.props.add('dumpster', s, d - face * (l / 2 + 2.2));
  });
  i.strip(a - 1, b + 1, ...span(d + face * l / 2, d + face * (l / 2 + 3)), 0.05, WALK, { map: null });
}
function crown(i: Island, s: number, d: number, f: Side, w: number, l: number, h: number) {
  const { g } = i.place(s, d, f > 0 ? 'E' : 'W', h), r = i.rng;
  if (r.chance(0.5)) { g.box(w * 0.2, 0, 0, w * 0.4, 2.6, l * 0.4, 0xd8cfc6, { layer: 'stucco' }, { color: 0xa99ea6 }); g.box(w * 0.2, 2.6, 0, 0.16, 4.5, 0.16, 0x4a4456); g.box(w * 0.2, 7, 0, 0.4, 0.4, 0.4, 0xff4a3a, { emis: 1.4 }); }
  else { for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(w * 0.2 + x, 0, z, 0.2, 1.6, 0.2, 0x5b3d2b); g.cyl(w * 0.2, 1.6, 0, 1.7, 2.4, 0x9a6a3e, { layer: 'planks' }, 9); g.cyl(w * 0.2, 4, 0, 1.9, 1.2, 0x6b4a34, {}, 9, 0.1); }
}
const names = (i: Island, pool: string[], n: number) => Array.from({ length: n }, () => (i.rng.chance(0.62) ? i.rng.pick(pool) : ''));
const CITY = ['CAFE', 'DELI', 'NOODLES', 'CUBANO', 'PHARMACY', 'BOOKS', 'VIDEO', 'TATTOO', 'BAKERY', 'CIGARS', 'BANK', 'GYM', 'LAUNDRY', 'FLORIST', 'DISCO', 'SUSHI', 'JEWELS', 'SHOES', 'TOYS', 'CAMERAS', 'HOTEL|LUNA', 'HOTEL|SOL', 'PAWN', 'VINYL', 'CASINO', 'RAMEN', 'ARCADE', 'BARBER'];

/** Pier with boats either side, running out from the shore. */
export const PIERS: { s: number; side: Side; len: number }[] = [
  { s: 1212, side: -1, len: 46 }, { s: 1336, side: -1, len: 46 }, { s: 1455, side: 1, len: 60 },
  { s: 2070, side: -1, len: 34 }, { s: 2110, side: -1, len: 34 }, { s: 2230, side: 1, len: 40 }, { s: 2370, side: 1, len: 40 },
  { s: 3560, side: -1, len: 58 }, { s: 3590, side: -1, len: 58 }, { s: 3620, side: -1, len: 58 }, { s: 3850, side: 1, len: 64 },
];
const pierBase = (p: { s: number; side: Side }) => (p.side > 0 ? eastShore(p.s) : westShore(p.s)) - p.side * 3;
for (const p of PIERS) DECKS.push([p.s - 1.7, p.s + 1.7, ...span(pierBase(p), pierBase(p) + p.side * p.len)]);

// West-coast launches share the existing walkable piers on three islands.
DECKS.push([378, 382, -194, -147], [3008, 3012, -192, -138]);
export const MARINAS = [380, 1212, 2110, 3010, 3620].map((s, index) => {
  const end = DECKS.find(([a, b]) => s > a && s < b)![2];
  return { s, index, name: KEYS[index].name, dock: P(s, end + 1), ...P(s, end - 5), yaw: headingAt(s) - Math.PI / 2 };
});
function piers(i: Island, k: Key, big: boolean) {
  for (const p of PIERS) if (p.s > k.s0 && p.s < k.s1) {
    const b = pierBase(p);
    i.strip(p.s - 1.6, p.s + 1.6, ...span(p.side > 0 && k.cols.includes('X') ? COL.X + 6 : p.side * 78, b), 0.05, WALK, { map: null }); i.reserve(p.s - 3, p.s + 3, ...span(p.side * 78, b));
    for (let q = 8; q < p.len; q += 14) { lamp(i, 'dock', p.s + 1.4, b + p.side * q, 6.5); i.boat(p.s - 4.4, b + p.side * (q + 4), p.side * Math.PI / 2, big && q > 20 ? 1 : 0); if (i.rng.chance(0.7)) i.boat(p.s + 5, b + p.side * (q + 5), -p.side * Math.PI / 2, big ? 1 : 0); }
  }
}

function sombra(i: Island, k: Key) {
  const r = i.rng;
  blocks(k).forEach(([a, b], n) => {
    const L = b - a, m = (a + b) / 2, few = Math.round(L / 20);
    for (const e of [-1, 1] as Side[]) {
      const main = names(i, CITY, few), back = names(i, CITY, Math.round(L / 17));
      if (n === 0) main[1] = e > 0 ? 'CLINIC' : 'POLICE HQ';
      if (n === 1 && e > 0) main[2] = 'GUNS'; if (n === 4 && e < 0) main[1] = 'CLINIC';
      const tall: [number, number] = n > 0 && n < 4 ? [4, 8] : [2, 5];
      if (n === 2 && e < 0) plaza(i, a, b, e); else {
        terrace(i, a, b, e * 24, -e as Side, main, tall, 15);
        i.strip(a, b, ...span(e * 31.6, e * 47.6), 0.04, LOT); i.reserve(a, b, ...span(e * 14, e * 48));
        stalls(i, a + 8, b - 8, e * 44.4, e); stalls(i, a + 8, b - 8, e * 35.2, -e as Side);
        for (const s of [a - 3, b - 3]) i.strip(s, s + 6, ...span(e * 37.5, e * 42), 0.085, LOT, { map: null });
        terrace(i, a, b, e * 55, e, back, [2, 4], 12);
      }
      const X = e * (e > 0 ? COL.X : -COL.V);
      terrace(i, a, b, e * 85, -e as Side, names(i, CITY, Math.round(L / 19)), [2, 4], 12);
      terrace(i, a, b, X - e * 14, e, names(i, CITY, Math.round(L / 19)), [2, 5], 12);
      i.strip(a, b, ...span(e * 91.5, X - e * 20.5), 0.04, LOT); i.reserve(a, b, ...span(e * 78, X - e * 7));
      stalls(i, a + 8, b - 8, (e * 91.5 + X - e * 20.5) / 2, e);
      // Waterfront: hotels facing the outer street, then a palm promenade.
      const bay = PIERS.some((p) => p.side === e && p.s > a && p.s < b);
      if (!bay && n < 5) for (let q = 0; q < 3; q++) hotel(i, a + (q + 0.5) * L / 3, X + e * 15.5, -e as Side, L / 3 - 8);
      else { i.strip(a, b, ...span(X + e * 8, X + e * 24), 0.03, r.pick([0x86b04c, LOT])); for (let s = a + 5; s < b; s += 11) i.props.add('picnic', s, X + e * 13); }
      for (let s = a; s < b; s += 11) { const sh = (e > 0 ? eastShore(s) : westShore(s)) - e * 5; if (Math.abs(sh) > Math.abs(X) + 11) { i.strip(s, s + 11, ...span(sh, sh + e * 3.4), 0.05, WALK, { map: null }); if (r.chance(0.6)) lamp(i, 'globe', s + 3, sh + e * 0.6, 6.5); i.sprite('palm', s + 7, sh - e * 0.8); } }
    }
    void m;
  });
  for (const e of [-1, 1]) i.poleSign(k.s0 + 26, e * 17, ['PORT', 'SOMBRA'], '#3a2a52', '#5ef0dc', 6.5);
  piers(i, k, true);
}
function hotel(i: Island, s: number, d: number, f: Side, w: number) {
  const r = i.rng, c = r.pick([[0xf6a5b4, 0x23a99e], [0x9fdcd4, 0xf6a5b4], [0xf7d08a, 0xe2508a], [0xf4efe6, 0x2f6fc0]]), n = r.int(3, 6), q = r.pick([['#3a2a52', '#5ef0dc'], ['#e2508a', '#fff3e4'], ['#23365c', '#f8d978']]);
  i.shop(s, d, f > 0 ? 'E' : 'W', r.pick(['HOTEL|CORAL', 'THE FLAMINGO', 'HOTEL|MIRADOR', 'OCEAN|PALACE', 'THE PEARL', 'HOTEL|AZUL']), { w, l: 12, h: n * 3.4 + 0.8, floors: n, wall: c[0], trim: WHITE, roof: 0xd4cdc7, layer: 'stucco', awning: c[1], signBg: q[0], signFg: q[1] });
  const { g } = i.place(s, d, f > 0 ? 'E' : 'W');
  for (let y = 1; y < n; y++) g.box(0, y * 3.4 + 0.3, 6.2, w + 0.5, 0.22, 0.7, c[1]);
  g.box(-w / 2 + 1.2, 1, 6.5, 0.5, n * 3.4 + 2, 0.5, c[1], { emis: 0.9 });
}
function plaza(i: Island, a: number, b: number, e: Side) {
  const m = (a + b) / 2, D = e * 38;
  i.strip(a, b, ...span(e * 15, e * 62), 0.045, 0xd9cbb4); i.reserve(a, b, ...span(e * 14, e * 62));
  const { g, p, yaw } = i.place(m, D, 'S');
  g.cyl(0, 0, 0, 7, 0.7, 0xc9bcae, {}, 16); g.cyl(0, 0.7, 0, 6.3, 0.04, 0x3fb5b0, {}, 16); g.cyl(0, 0.7, 0, 1.2, 3.4, 0xd8cfc0, {}, 8, 0.6); g.cyl(0, 3.6, 0, 2.4, 0.4, 0xc9bcae, {}, 10, 2.7, 0x3fb5b0);
  i.solid(p, yaw, 11, 3, 11);
  for (let s = a + 6; s < b; s += 12) for (const d of [20, 28, 48, 57]) { i.sprite(d % 3 ? 'palm' : 'red', s, e * d); i.props.add('bench', s + 4, e * d); if (d === 28) lamp(i, 'globe', s + 7, e * d); }
}

function mangrove(i: Island, k: Key) {
  const r = i.rng;
  piers(i, k, false);
  // Still pools, darker at the rim.
  for (let n = 0, t = 0; n < 34 && t < 900; t++) {
    const s = r.range(k.s0 + 24, k.s1 - 24), e = r.chance(0.5) ? 1 : -1, d = e * r.range(88, 116), R = r.range(4, 9);
    if (!i.isFree(s, d, R) || !isLandSD(s, d + e * (R + 5))) continue;
    const { g } = i.place(s, d, 'S'); g.id = 1; g.cyl(0, 0, 0, R + 0.8, 0.03, 0x4a6034, {}, 11); g.cyl(0, 0.03, 0, R, 0.02, 0x3f8a84, {}, 11); g.cyl(R * 0.2, 0.05, R * 0.1, R * 0.5, 0.01, 0x4d9c92, {}, 9);
    i.reserve(s - R, s + R, d - R, d + R); n++;
    for (let q = 0; q < 7; q++) i.sprite(q % 3 ? 'tuft' : 'bush', s + Math.sin(q * 0.9) * (R + 1), d + Math.cos(q * 0.9) * (R + 1));
  }
  const strip: [number, Side, string[]][] = [[0, 1, ['GAS-N-GO', 'GATOR|FARM', 'BAIT &|AMMO']], [0, -1, ['AIRBOATS', 'CRAB|SHACK', 'LIQUOR']], [1, 1, ['SWAMP|TOURS', 'CLINIC', 'FEED']], [1, -1, ['SHERIFF', 'BAR-B-Q', 'GAS STOP']], [2, 1, ['TACKLE', 'MOTEL', 'CATFISH']], [2, -1, ['BOAT|REPAIR', 'DINER', 'TAXIDERMY']]];
  shopsAlong(i, k, strip, 'gable');
  blocks(k).forEach(([a, b]) => {
    const n = Math.floor((b - a) / 27), w = (b - a) / n;
    for (let q = 0; q < n; q++) for (const e of [-1, 1] as Side[]) {
      const s = a + (q + 0.5) * w;
      if (r.chance(0.8)) i.house(s, e * 55, e > 0 ? 'E' : 'W', e * 70);
      if (r.chance(0.55) && i.isFree(s, e * 88, 7) && !PIERS.some((p) => p.side === e && Math.abs(p.s - s) < 11)) i.house(s, e * 88, e > 0 ? 'W' : 'E', e * 70);
    }
  });
  // Watchtower over the swamp.
  const { g, p, yaw } = i.place(2478, 40, 'S');
  for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) g.box(x, 0, z, 0.3, 11, 0.3, 0x6f543c);
  for (const y of [3.5, 7]) g.box(0, y, 0, 3.9, 0.25, 3.9, 0x8a6a48); g.box(0, 11, 0, 4.6, 0.3, 4.6, 0x9a6a3e, { layer: 'planks' }); g.box(0, 11.3, 0, 3.4, 1.1, 3.4, 0x8a6a48, { layer: 'planks' }); g.hip(0, 13.6, 0, 4.4, 1.7, 4.2, 0x6b7a52, { layer: 'metal' });
  i.solid(p, yaw, 4, 11, 4); i.reserve(2474, 2482, 36, 44);
}
function shopsAlong(i: Island, k: Key, list: [number, Side, string[]][], style: ShopOpt['style']) {
  const B = blocks(k);
  for (const [n, e, l] of list) { const [a, b] = B[n], w = (b - a) / l.length; l.forEach((t, q) => {
    const s0 = a + q * w + 0.8, s1 = a + (q + 1) * w - 0.8;
    if (t.startsWith('GAS')) return void i.gas(s0, s1, e, t);
    const res = i.lot(s0, s1, e, t, { ...look(i), style: i.rng.chance(0.5) ? style : 'front', ...(t === 'MOTEL' ? { h: 7, floors: 2, w: 30, style: 'flat' as const } : {}) }), s = (s0 + s1) / 2;
    if (t === 'CLINIC') i.mark(`clinic:${s}`, res); if (t === 'SHERIFF' || t === 'PATROL') i.mark(`police:${s}`, res); if (t.includes('AMMO')) i.mark(`ammo:${s}`, res);
  }); }
}

const BOXC = [0xc8503c, 0x2f7f86, 0xe0a03a, 0x3f5f9a, 0x7a8f4a, 0xb9b2b6, 0xd8743a];
function stack(i: Island, s: number, d: number, high: number) {
  const { g, p, yaw } = i.place(s, d, 'S');
  for (let y = 0; y < high; y++) { g.id = i.newId(); const c = i.rng.pick(BOXC); g.box(0, y * 2.6, 0, 2.5, 2.55, 11.6, c, { layer: 'shutter' }, { color: shade(c, 1.08), layer: 'metal' }); }
  i.solid(p, yaw, 2.5, high * 2.6, 11.6); i.mapRect(p, yaw, 2.5, 11.6, '#c8704c');
}
function cargo(i: Island, k: Key) {
  const r = i.rng, B = blocks(k), [y0, y1] = [k.rows[0] + 12, k.rows[3] - 12];
  shopsAlong(i, k, [[0, 1, ['GAS-N-GO', 'CLINIC', 'DINER']], [0, -1, ['CUSTOMS', 'PATROL', 'TOOLS']], [1, 1, ['TRUCK|PARTS', 'BAR', 'SURPLUS|AMMO']], [1, -1, ['FREIGHT', 'SCRAP', 'UNION|HALL']], [2, 1, ['AIR CARGO', 'MOTEL', 'GAS STOP', 'TYRES']], [2, -1, ['COLD|STORE', 'PAINT', 'DEPOT', 'WELDING']]], 'barrel');
  // Container yard on the west quay.
  i.strip(y0, y1, (s) => westShore(s) + 0.5, -78, 0.035, CONC); i.reserve(y0, y1, -190, -77);
  for (const s of k.rows.slice(1, 3)) i.strip(s - 4, s + 4, -80, -74, 0.085, CONC, { map: null });
  for (let s = y0 + 10; s < y1 - 8; s += 13.5) for (let d = -118; d < -84; d += 2.9) { if (Math.floor((d + 118) / 2.9) % 5 === 4 || k.rows.some((q) => Math.abs(q - s) < 12) || !r.chance(0.8)) continue; stack(i, s, d, r.int(1, 3)); }
  for (let s = y0 + 30; s < y1; s += 74) crane(i, s, -131);
  for (let s = y0 + 6; s < y1; s += 26) lamp(i, 'lamp', s, -80, 10);
  // Freighter tied up alongside.
  for (const s of [2830, 3110]) ship(i, s, westShore(s) - 15);
  // Warehouses behind the shops, facing the back streets.
  B.forEach(([a, b], n) => { for (const e of [-1, 1] as Side[]) { const c = Math.round((b - a) / 34), w = (b - a) / c; for (let q = 0; q < c; q++) i.shop(a + (q + 0.5) * w, e * 55.5, e > 0 ? 'E' : 'W', r.pick(['DOCK ' + (n * 4 + q + 1), 'LENTO|FREIGHT', 'IMPORTS']), { ...look(i), w: w - 4, l: 12, h: 6.4, layer: 'metal', style: r.pick(['barrel', 'gable'] as const), awning: -1, wall: r.pick([0xa9b4b8, 0xc99a7a, 0x8fa3a0, 0xd4c49a]), roof: 0xa9a4a8 }); } });
  // Fuel depot, then the airstrip down the long southern block.
  for (let s = B[0][0] + 14; s < B[0][1] - 10; s += 22) for (const d of [90, 110]) { const { g, p, yaw } = i.place(s, d, 'S'); g.cyl(0, 0, 0, 7.4, 7, WHITE, { layer: 'metal' }, 14); g.cyl(0, 7, 0, 7.4, 1.1, 0xd8d2cc, {}, 14, 1); g.cyl(0, 4.6, 0, 7.5, 0.8, r.pick([0xd8402f, 0x23a99e]), {}, 14); i.solid(p, yaw, 13, 8, 13); i.mapRect(p, yaw, 14, 14, '#e8e2d6'); }
  i.reserve(B[0][0], B[0][1], 78, 124);
  for (let s = B[1][0] + 8; s < B[1][1] - 6; s += 14) for (let d = 84; d < 118; d += 5.4) if (r.chance(0.7)) stack(i, s, d, r.int(1, 2));
  i.reserve(B[1][0], B[1][1], 78, 124);
  const [a, b] = B[2];
  i.strip(a, b, 79, 123, 0.03, 0x9aa060); i.strip(a + 2, b - 2, 84, 104, 0.05, ROAD); i.reserve(a, b, 78, 124);
  for (let s = a + 16; s < b - 14; s += 12) i.strip(s, s + 6, 93.7, 94.3, 0.07, LINE, { map: null });
  for (const s of [a + 5, b - 13]) for (let d = 86; d < 103; d += 2.4) i.strip(s, s + 7, d, d + 1.2, 0.07, LINE, { map: null });
  i.strip(a + 40, b - 40, 104, 122, 0.045, CONC); i.strip(a + 80, a + 86, 74, 85, 0.085, ROAD, { map: null });
  for (const s of [a + 58, a + 92, a + 128]) lightPlane(i, s, 113, r.pick([0x2f6fc0, 0xd8402f, 0xe0a03a]));
  for (let s = a + 6; s < b; s += 13) for (const d of [83, 105]) { const p = P(s, d), { g } = i.place(s, d, 'S'); g.box(0, 0, 0, 0.4, 0.3, 0.4, 0x7fd8ff, { emis: 1.4 }); i.lamps.push({ ...p, y: 1, r: 3, color: [0.5, 0.8, 1.3], k: 0.7 }); }
  const T = i.place(b - 26, 114, 'W'); T.g.box(0, 0, 0, 5, 11, 5, WHITE, { layer: 'stucco' }); T.g.box(0, 11, 0, 6.4, 2.6, 6.4, 0x2f4356, {}, { w: 7.4, l: 7.4, color: 0xd8402f }); T.g.box(0, 13.6, 0, 0.2, 4, 0.2, 0x4a4456); i.solid(T.p, T.yaw, 5, 12, 5);
  for (const [n, [s0, s1]] of B.entries()) { i.strip(s0, s1, 140, (s) => eastShore(s) - 3, 0.035, n === 2 ? 0xb09f7c : CONC); i.reserve(s0, s1, 140, 190); stalls(i, s0 + 6, s1 - 6, 145, 1); for (let s = s0 + 10; s < s1 - 8; s += 15) if (r.chance(0.75) && Math.abs(eastShore(s)) > 168) stack(i, s, 157, r.int(1, 3)); }
}
function crane(i: Island, s: number, d: number) {
  const { g, p, yaw, w } = i.place(s, d, 'S'), C = 0xe8743a;
  for (const x of [-7, 7]) for (const z of [-6, 6]) { g.box(x, 0, z, 1, 18, 1, C); const q = w(x, z); i.boxes.push({ x: q.x, y: 4, z: q.z, hx: 0.7, hy: 4, hz: 0.7, yaw }); }
  for (const z of [-6, 6]) { g.box(0, 9, z, 14, 0.8, 0.8, C); g.box(0, 17.4, z, 15, 0.9, 1, C); }
  g.box(-6, 18.3, 0, 46, 1.2, 2.4, shade(C, 0.92)); g.box(4, 19.5, 0, 5, 2.6, 3.4, WHITE); g.box(-18, 13, 0, 0.2, 5.3, 0.2, 0x3a3444); g.box(-18, 10.5, 0, 2.5, 2.5, 6, 0x2f7f86, { layer: 'shutter' });
  g.box(-28, 19.5, 0, 0.5, 0.5, 0.5, 0xff4a3a, { emis: 1.4 }); void p;
}
function ship(i: Island, s: number, d: number) {
  const { g, p, yaw } = i.place(s, d, 'S', -1.6), H = 0x34506a;
  i.moorings.push({ ...p, yaw, halfWidth: 8.3, halfLength: 44 });
  g.box(0, 0, -4, 15, 1.4, 78, 0x9c3a34, {}, { none: true }); g.box(0, 1.4, -4, 15, 4, 78, H, {}, { w: 16.5, l: 80, color: 0x8a7f86 });
  g.poly([[-7.5, 0, 35], [7.5, 0, 35], [8.2, 5.4, 36], [0, 6.4, 49]], H); g.poly([[-7.5, 0, 35], [0, 6.4, 49], [-8.2, 5.4, 36]], H); g.poly([[-8.2, 5.4, 36], [8.2, 5.4, 36], [0, 6.4, 49]], 0x8a7f86);
  g.box(0, 5.4, -36, 13, 9, 9, WHITE); g.box(0, 11.2, -36, 13.1, 1.4, 9.1, 0x2f4356); g.box(0, 14.4, -36, 15, 0.5, 11, 0xd8d2cc); g.box(0, 14.9, -38, 3, 4, 3, 0xd8402f);
  for (let z = -24; z < 30; z += 12.4) for (const x of [-5.2, -2.6, 0, 2.6, 5.2]) for (let y = 0; y < i.rng.int(1, 3); y++) { g.id = i.newId(); const c = i.rng.pick(BOXC); g.box(x, 5.4 + y * 2.6, z, 2.5, 2.55, 11.6, c, { layer: 'shutter' }, { color: shade(c, 1.08) }); }
  i.solid(p, yaw, 16, 10, 82); i.mapRect(p, yaw, 16, 86, '#5a6a80');
}
function lightPlane(i: Island, s: number, d: number, c: number) {
  const { g, p, yaw } = i.place(s, d, 'W');
  g.box(0, 0.8, 1, 1.2, 1.4, 3.6, WHITE, {}, { w: 1, l: 3.2 }); g.box(0, 1.1, -2.6, 0.6, 0.7, 4, WHITE); g.box(0, 1.5, 0.8, 1.22, 0.5, 1.6, 0x2f4356); g.box(0, 2.2, 0.9, 10.5, 0.16, 1.6, c); g.box(0, 1.6, -4.2, 3.6, 0.12, 1, c); g.box(0, 1.6, -4.3, 0.14, 1.5, 1, c); g.box(0, 0.4, 3, 0.14, 2.2, 0.08, 0x2a2734);
  for (const x of [-0.8, 0.8]) g.roll(x, 0.35, 1.4, 0.35, 0.2, 0x2a2734, STEEL); i.solid(p, yaw, 1.6, 2.4, 8);
}

function mansion(i: Island, s: number, d: number, f: Side, edge: number) {
  const r = i.rng, W = 20, L = 13, { g, p, yaw, w } = i.place(s, d, f > 0 ? 'E' : 'W'), wall = r.pick([0xf8efe0, 0xf6d9c0, 0xe6eef0, 0xf4e0a8]), roof = r.pick([0xc4694a, 0x5f7f86, 0xb4553d]), hw = W / 2, hl = L / 2;
  g.box(0, 0, 0, W, 6.6, L, wall, { layer: 'stucco' }, { none: true }); g.hip(0, 6.6, 0, W, 3, L, roof, { layer: 'tile' }, 0.8);
  g.box(-hw - 3, 0, 1, 6, 3.4, 8, wall, { layer: 'stucco' }, { none: true }); g.hip(-hw - 3, 3.4, 1, 8.2, 1.5, 7.8, roof, { layer: 'tile' }, 0.4);
  for (const y of [0.9, 4.2]) for (const u of [-7.4, -4, 4, 7.4]) { i.window(g, 0, hw, hl, u, y, 1.7, 1.7, WHITE); i.window(g, 2, hw, hl, u, y, 1.7, 1.7, WHITE); }
  for (const e of [1, 3]) for (const u of [-3, 3]) i.window(g, e, hw, hl, u, 4.2, 1.5, 1.6, WHITE);
  i.door(g, hw, hl, 0, 0x7b3f2a, 1.7); for (const x of [-2.6, 2.6]) g.cyl(x, 0, hl + 2.2, 0.35, 5.6, WHITE, {}, 8); g.gable(0, 5.6, hl + 1.2, 6.6, 1.3, 3.2, roof, WHITE, {}, {}, 0.2);
  i.panel(g, 0, hw, hl, 0, 4, 2, 1.8, 0xffd772, { emis: 0.3 }, 0.1);
  i.solid(p, yaw, W, 7, L); i.solid(p, yaw, 6, 4, 8, -hw - 3, 1); i.mapRect(p, yaw, W, L, '#e8b08a');
  // Pool and terrace behind, drive in front.
  const bx = i.place(s, d - f * 14, f > 0 ? 'E' : 'W').g; i.flat(bx, 0, 0, 17, 11, 0.05, 0xe8dcc8); i.flat(bx, 0, 0, 12, 6.4, 0.07, WHITE); i.flat(bx, 0, 0, 11.2, 5.6, 0.09, 0x4cc8cc); i.flat(bx, 2, 0.6, 4, 0.3, 0.1, 0xb8f0ec);
  for (const x of [-6, 6]) i.props.add('umbrella0', s + x, d - f * 9.6); for (const x of [-3, 0, 3]) i.props.add('chair', s + x, d - f * 9.8);
  const fr = d + f * hl; i.strip(s - 12, s - 7.5, ...span(fr - f * 2, edge), 0.088, 0xd9c9ae); i.strip(s - 1, s + 1, ...span(fr + f * 1, edge - f * 2), 0.06, 0xe8dcc8, { map: null });
  for (const q of [3.5, 9.5]) if (Math.abs(edge - fr) > q + 3) i.spots.push({ ...P(s - 9.7, fr + f * q), yaw: yaw + (r.chance(0.5) ? Math.PI : 0), kind: 'dealer' });
  for (let x = -14; x <= 14; x += 2.2) if (x > -6.5 || x < -13) if (Math.abs(x) > 1.6) i.sprite(r.chance(0.7) ? 'bush' : 'flower', s + x, edge - f * 4.4);
  for (const x of [4.5, -4.5]) i.sprite('palm', s + x, fr + f * 4);
  i.nav.addDoor({ ...w(0, hl + 1.6), yaw, name: 'mansion' }); i.lamps.push({ ...w(0, hl + 2.4), y: 3, r: 9, color: WARM, k: 0.9 }, { ...P(s, d - f * 14), y: 1, r: 8, color: [0.4, 1.1, 1.2], k: 0.8 });
  i.reserve(s - 16, s + 13, ...span(d - f * 21, edge));
}
function dorada(i: Island, k: Key) {
  const r = i.rng, B = blocks(k);
  shopsAlong(i, k, [[0, 1, ['GAS-N-GO', 'BOUTIQUE', 'CLINIC']], [0, -1, ['YACHT|CLUB', 'GALLERY', 'SHERIFF']], [1, 1, ['BISTRO', 'EXOTICS', 'SPA']], [1, -1, ['JEWELS', 'WINE', 'SPORTING|AMMO']]], 'hip');
  B.forEach(([a, b], n) => {
    const c = Math.floor((b - a) / 33), w = (b - a) / c;
    for (let q = 0; q < c; q++) {
      const s = a + (q + 0.5) * w;
      if (n === 2) { mansion(i, s, 40, -1, 10.5 + 5); mansion(i, s, -40, 1, -15.5); }
      if (n > 0 || q > c - 2) mansion(i, s, -106, -1, COL.V + 5.5); else i.reserve(a, a + 4, -120, -80);
      if (n < 2) { i.house(s - 8, 55, 'E', COL.E); i.house(s + 8, 55, 'E', COL.E); i.house(s - 8, -55, 'W', COL.W); i.house(s + 8, -55, 'W', COL.W); }
    }
  });
  // Golf course on the north-east block.
  const [a, b] = B[0]; i.reserve(a, b, 78, 170);
  i.strip(a, b, 79, (s) => eastShore(s) - 3, 0.02, 0x74b046);
  for (const [s, d, t] of [[a + 20, 92, a + 92], [a + 100, 120, a + 24], [a + 22, 146, a + 90]]) {
    i.strip(Math.min(s, t), Math.max(s, t), (q) => d - 7 + Math.sin(q * 0.12) * 2, (q) => d + 7 + Math.sin(q * 0.12) * 2, 0.03, 0x8fc75a);
    const { g } = i.place(t, d, 'S'); g.id = 1; g.cyl(0, 0, 0, 8.5, 0.05, 0xa6dc6c, {}, 14); g.cyl(0, 0.05, 0, 0.3, 0.02, 0x2a2734, {}, 6); g.box(0, 0, 0, 0.1, 3.2, 0.1, WHITE); g.box(0.65, 2.4, 0, 1.2, 0.8, 0.06, 0xd8402f); g.cyl(10, 0, 5, 3.6, 0.04, SAND, {}, 9); g.cyl(-10, 0, -4, 3, 0.04, SAND, {}, 9);
  }
  { const { g } = i.place(a + 60, 106, 'S'); g.id = 1; g.cyl(0, 0, 0, 8, 0.04, 0x4a7a3e, {}, 12); g.cyl(0, 0.04, 0, 7.2, 0.02, 0x3fa5a4, {}, 12); }
  for (let q = 0; q < 40; q++) { const s = r.range(a + 4, b - 4), d = r.pick([82, 106, 133, 158]) + r.range(-2, 2); if (d < eastShore(s) - 4 && Math.abs(s - a - 60) > 10) i.sprite(r.pick(['tree', 'palm', 'bush']), s, d); }
  // Resort and beach on the east side.
  const [c0] = B[1], c1 = B[2][1];
  i.strip(c0, c1, 118, eastShore, 0.02, SAND, { step: 3 }); i.strip(c0, c1, (s) => eastShore(s) - 3.2, eastShore, 0.03, 0xcfae78, { step: 3 });
  for (let s = c0 + 22; s < c1 - 20; s += 45) if (!k.rows.some((q) => Math.abs(q - s) < 26)) { hotel(i, s, 100, -1, 32); i.strip(s - 20, s + 20, 79, 92, 0.045, LOT); i.strip(s - 4, s + 4, 74, 80, 0.085, LOT, { map: null }); stalls(i, s - 18, s + 18, 88.4, 1); i.reserve(s - 21, s + 21, 78, 118); const g = i.place(s, 112, 'E').g; i.flat(g, 0, 0, 22, 8, 0.06, WHITE); i.flat(g, 0, 0, 20.6, 6.6, 0.08, 0x4cc8cc); }
  for (let q = 0; q < 80; q++) { const s = r.range(c0 + 4, c1 - 4), d = r.range(122, 160); if (d > eastShore(s) - 5 || !i.isFree(s, d, 3)) continue; i.reserve(s - 2, s + 2, d - 2, d + 2); i.props.add(`umbrella${r.int(0, 2)}` as PropType, s, d); i.flat(i.place(s + 1.5, d, 'E').g, 0, 0, 1.1, 2.2, 0.05, r.pick([0xe2503f, 0x23a99e, 0xf0a030, 0xe2508a])); }
  piers(i, k, true);
  // Lighthouse on the southern tip.
  const { g, p, yaw } = i.place(4078, 46, 'S');
  for (let y = 0; y < 6; y++) g.cyl(0, y * 4, 0, 3.6 - y * 0.32, 4, y % 2 ? 0xd8402f : WHITE, {}, 12, 3.6 - (y + 1) * 0.32);
  g.cyl(0, 24, 0, 2.6, 0.5, 0x3a3444, {}, 12); g.cyl(0, 24.5, 0, 1.3, 2.4, 0xffe9a0, { emis: 1.8 }, 10); g.cyl(0, 26.9, 0, 1.9, 1.7, 0xd8402f, {}, 10, 0.1);
  i.solid(p, yaw, 6, 24, 6); i.lamps.push({ ...p, y: 6, r: 26, color: [1.3, 1.15, 0.8], k: 1.2 }); i.reserve(4066, 4090, 34, 58); i.places.lighthouse = { ...P(4078, 40), yaw: 0 };
  i.strip(4070, 4086, 38, 54, 0.04, WALK);
}
