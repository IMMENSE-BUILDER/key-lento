import { Rng, clamp, smooth } from '../core';

/**
 * The island is laid out in road space: `s` metres along the highway (north to south)
 * and `d` metres to its east. Everything placed in (s,d) follows the island's curve.
 */
export const S0 = 0, S1 = 820;
export const ROWS = [70, 190, 330, 470, 610, 750];
export const COL = { W: -70, H: 0, E: 70, X: 132 } as const;
export const HW = 10, ST = 4.5;
export const BRIDGE_OUT = 46;
export const PIER_S = 262, PIER_END = -150, PIER_HW = 3.6;

const heading = (s: number) => 0.62 + 0.4 * Math.sin((clamp(s, 0, 820) / 820) * Math.PI * 2.2 + 0.4);
const N = 960, OFF = 70;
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
  let s = clamp((z + 400) * 1.0, -60, 880);
  for (let i = 0; i < 9; i++) {
    const c = P(s, 0), t = tangent(s);
    s = clamp(s + ((x - c.x) * t.x + (z - c.z) * t.z) * 0.85, -68, 888);
  }
  const c = P(s, 0), t = tangent(s);
  return { s, d: (x - c.x) * t.z - (z - c.z) * t.x };
}

const wob = (s: number) => Math.sin(s * 0.043) * 2.6 + Math.sin(s * 0.11 + 2) * 1.2;
const cap = (s: number) => Math.sqrt(clamp(Math.min((s + 3) / 40, (S1 + 3 - s) / 40), 0, 1));
export const eastShore = (s: number) => {
  let v = 110 + wob(s);
  v += (46 + 6 * Math.sin(s * 0.02)) * smooth(78, 112, s) * (1 - smooth(446, 462, s));
  v += 60 * smooth(448, 466, s) * (1 - smooth(630, 662, s));
  return Math.max(14, v * cap(s));
};
export const westShore = (s: number) => {
  let v = 106 + wob(s + 90);
  v -= (25 + wob(s + 90)) * smooth(203, 213, s) * (1 - smooth(334, 342, s));
  v += 60 * smooth(338, 352, s) * (1 - smooth(424, 446, s));
  return -Math.max(14, v * cap(s));
};
export const isBeach = (s: number, d: number) => s > 92 && s < 452 && d > 82;

export function isLandSD(s: number, d: number) {
  if (s >= S0 && s <= S1 && d > westShore(s) && d < eastShore(s)) return true;
  if (Math.abs(d) < 11 && s > -BRIDGE_OUT && s < S1 + BRIDGE_OUT) return true;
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
