export const PPM = 9;
export const PITCH = Math.PI / 4;
export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
export const damp = (a: number, b: number, k: number, dt: number) => lerp(b, a, Math.exp(-k * dt));

export class Rng {
  constructor(private s: number) {}
  next() {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  chance(p: number) { return this.next() < p; }
  weighted<T>(items: readonly T[], w: (t: T) => number): T {
    let total = 0;
    for (const i of items) total += w(i);
    let r = this.next() * total;
    for (const i of items) if ((r -= w(i)) <= 0) return i;
    return items[items.length - 1];
  }
}

export const hex = (h: number): [number, number, number] => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
export const shade = (h: number, k: number) => {
  const f = (v: number) => clamp(Math.round(v * k), 0, 255);
  return f(h >> 16 & 255) << 16 | f(h >> 8 & 255) << 8 | f(h & 255);
};
