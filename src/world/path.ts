import { Rng, clamp, smooth } from '../core';

/**
 * The island is laid out in road space: `s` metres along the highway (north to south)
 * and `d` metres to its east. Everything placed in (s,d) follows the island's curve.
 */
export const S0 = 0, S1 = 820;
export const ROWS = [70, 190, 330, 470, 610, 750];
export const COL = { V: -134, W: -70, H: 0, E: 70, X: 132 } as const;
export type ColKey = keyof typeof COL;

/** The chain of keys, north to south. `cols` are the streets each one has; `west`/`east` its shore distances. */
export interface Key { id: 'lento' | 'sombra' | 'mangrove' | 'cargo' | 'dorada'; name: string; s0: number; s1: number; rows: number[]; cols: ColKey[]; west: number; east: number }
export const KEYS: Key[] = [
  { id: 'lento', name: 'KEY LENTO', s0: S0, s1: S1, rows: ROWS, cols: ['W', 'H', 'E'], west: 106, east: 110 },
  { id: 'sombra', name: 'PORT SOMBRA', s0: 960, s1: 1780, rows: [1030, 1150, 1270, 1390, 1510, 1630, 1720], cols: ['V', 'W', 'H', 'E', 'X'], west: 172, east: 176 },
  { id: 'mangrove', name: 'MANGROVE KEY', s0: 1930, s1: 2510, rows: [2000, 2150, 2300, 2440], cols: ['W', 'H', 'E'], west: 128, east: 134 },
  { id: 'cargo', name: 'CARGO KEY', s0: 2660, s1: 3300, rows: [2730, 2870, 3010, 3230], cols: ['W', 'H', 'E', 'X'], west: 150, east: 178 },
  { id: 'dorada', name: 'ISLA DORADA', s0: 3460, s1: 4120, rows: [3530, 3670, 3810, 4000], cols: ['V', 'W', 'H', 'E'], west: 176, east: 168 },
];
export const CHAIN_END = KEYS[KEYS.length - 1].s1;
/** Sea bridges between neighbouring keys. */
export const BRIDGES: [number, number][] = KEYS.slice(1).map((k, i) => [KEYS[i].s1, k.s0]);
export const BRIDGE_HW = 15.5;
export const keyAt = (s: number): Key | undefined => KEYS.find((k) => s >= k.s0 && s <= k.s1);
/** Every cross street, numbered along the whole chain; node names are column + row number. */
export const ALL_ROWS = KEYS.flatMap((k) => k.rows.map((s) => ({ s, key: k })));
export const HW = 10, ST = 4.5;
export const BRIDGE_OUT = 46;
export const PIER_S = 262, PIER_END = -150, PIER_HW = 3.6;

const heading = (s: number) => {
  const h = 0.62 + 0.4 * Math.sin((clamp(s, 0, 820) / 820) * Math.PI * 2.2 + 0.4), u = s - 820;
  return u <= 0 ? h : h + (0.2 + 0.5 * Math.sin(u * 0.0028) - h) * smooth(0, 420, u);
};
const OFF = 70, N = CHAIN_END + OFF + 70;
const tab = new Float64Array((N + 1) * 2);
{
  let x = -230, z = -400;
  for (let i = 0; i <= N; i++) {
    tab[i * 2] = x; tab[i * 2 + 1] = z;
    const h = heading(i - OFF + 0.5);
    x += Math.sin(h); z += Math.cos(h);
  }
}
export const tangent = (s: number) => { const h = heading(s); return { x: Math.sin(h), z: Math.cos(h) }; };
export const headingAt = heading;

export function P(s: number, d: number): { x: number; z: number } {
  const f = clamp(s + OFF, 0, N - 0.001), i = Math.floor(f), t = f - i;
  const tn = tangent(s);
  return {
    x: tab[i * 2] + (tab[i * 2 + 2] - tab[i * 2]) * t + tn.z * d,
    z: tab[i * 2 + 1] + (tab[i * 2 + 3] - tab[i * 2 + 1]) * t - tn.x * d,
  };
}
export function toSD(x: number, z: number): { s: number; d: number } {
  // Headings never turn back north, so z rises along the road and can be bisected for a first guess.
  let lo = 0, hi = N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m * 2 + 1] < z) lo = m; else hi = m; }
  let s = lo - OFF;
  for (let i = 0; i < 9; i++) {
    const c = P(s, 0), t = tangent(s);
    s = clamp(s + ((x - c.x) * t.x + (z - c.z) * t.z) * 0.85, -68, CHAIN_END + 68);
  }
  const c = P(s, 0), t = tangent(s);
  return { s, d: (x - c.x) * t.z - (z - c.z) * t.x };
}

const wob = (s: number) => Math.sin(s * 0.043) * 2.6 + Math.sin(s * 0.11 + 2) * 1.2;
const cap = (s: number) => Math.sqrt(clamp(Math.min((s + 3) / 40, (S1 + 3 - s) / 40), 0, 1));
const keyShore = (k: Key, s: number, base: number, phase: number) =>
  Math.max(BRIDGE_HW + 1, (base + wob(s + phase) + 7 * Math.sin(s * 0.017 + phase)) * Math.sqrt(clamp(Math.min((s - k.s0 + 3) / 46, (k.s1 + 3 - s) / 46), 0, 1)));
export const eastShore = (s: number) => {
  if (s > S1) { const k = keyAt(s); return k ? keyShore(k, s, k.east, 40) : BRIDGE_HW; }
  let v = 110 + wob(s);
  v += (46 + 6 * Math.sin(s * 0.02)) * smooth(78, 112, s) * (1 - smooth(446, 462, s));
  v += 60 * smooth(448, 466, s) * (1 - smooth(630, 662, s));
  return Math.max(14, v * cap(s));
};
export const westShore = (s: number) => {
  if (s > S1) { const k = keyAt(s); return k ? -keyShore(k, s, k.west, 130) : -BRIDGE_HW; }
  let v = 106 + wob(s + 90);
  v -= (25 + wob(s + 90)) * smooth(203, 213, s) * (1 - smooth(334, 342, s));
  v += 60 * smooth(338, 352, s) * (1 - smooth(424, 446, s));
  return -Math.max(14, v * cap(s));
};
export const isBeach = (s: number, d: number) => (s > 92 && s < 452 && d > 82) || (s > 3678 && s < 3992 && d > 118);

export function isLandSD(s: number, d: number) {
  if (s >= S0 && s <= CHAIN_END && d > westShore(s) && d < eastShore(s)) return true;
  if (Math.abs(d) < 11 && s > -BRIDGE_OUT && s < CHAIN_END + BRIDGE_OUT) return true;
  return isDeck(s, d);
}
/** Piers, docks and platforms, as (s0,s1,d0,d1) rectangles. */
export const DECKS: [number, number, number, number][] = [
  [PIER_S - PIER_HW, PIER_S + PIER_HW, PIER_END, -78],
  [PIER_S - 8, PIER_S + 8, PIER_END - 9, PIER_END],
  [310, 345, -112.5, -109], [312, 345, -128, -124.5], [314, 345, -143.5, -140],
  [222, 225, -96, -79], [298, 301, -98, -79],
  [300, 303, 150, 182], [545, 548, 168, 192], [700, 703, -124, -100],
];
export const isDeck = (s: number, d: number) => {
  for (const k of DECKS) if (s > k[0] && s < k[1] && d > k[2] && d < k[3]) return true;
  return false;
};
export const isLand = (x: number, z: number) => { const q = toSD(x, z); return isLandSD(q.s, q.d); };
export const DROP = { s: 330, d: 122 };
export const worldRng = new Rng(20250);
