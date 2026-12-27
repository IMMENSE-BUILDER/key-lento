import { Rng, TAU } from '../core';
import { ALL_ROWS, COL, ColKey, P } from './path';

export interface Lane { id: number; x: Float32Array; z: Float32Array; len: number; step: number; speed: number; next: number[]; turn: boolean; a: string; b: string; idx: number; width: number }
export interface PedNode { x: number; z: number; links: { to: number; cross: boolean }[]; door?: Door }
export interface Door { x: number; z: number; yaw: number; name: string; node?: number }
type SD = [number, number];

const EDGES: [string, string][] = [];
ALL_ROWS.forEach(({ key }, r) => {
  const next = ALL_ROWS[r + 1];
  // Within a key every street carries on; only the highway crosses to the next one.
  if (next) for (const c of key.cols) if (next.key === key || c === 'H') EDGES.push([c + r, c + (r + 1)]);
  for (let i = 1; i < key.cols.length; i++) EDGES.push([key.cols[i - 1] + r, key.cols[i] + r]);
});
EDGES.push(['E3', 'X3'], ['E4', 'X4'], ['X3', 'X4']);
export { EDGES };
export const nodeSD = (k: string): SD => [ALL_ROWS[+k.slice(1)].s, COL[k[0] as ColKey]];

export class Nav {
  lanes: Lane[] = [];
  peds: PedNode[] = [];
  nodes: Record<string, { x: number; z: number; adj: string[] }> = {};
  private roadLanes: Lane[] = [];

  constructor() {
    for (const [a, b] of EDGES) for (const k of [a, b]) if (!this.nodes[k]) { const [s, d] = nodeSD(k); this.nodes[k] = { ...P(s, d), adj: [] }; }
    for (const [a, b] of EDGES) { this.nodes[a].adj.push(b); this.nodes[b].adj.push(a); this.edgeLanes(a, b); this.edgeLanes(b, a); }
    this.roadLanes = [...this.lanes];
    for (const k in this.nodes) this.turns(k);
    this.sidewalks();
  }

  private addLane(pts: SD[], speed: number, turn: boolean, a: string, b: string, idx: number, width: number): Lane {
    const w = pts.map(([s, d]) => P(s, d));
    const cum = [0];
    for (let i = 1; i < w.length; i++) cum.push(cum[i - 1] + Math.hypot(w[i].x - w[i - 1].x, w[i].z - w[i - 1].z));
    const len = cum[cum.length - 1], n = Math.max(2, Math.ceil(len / 1.5)), step = len / n;
    const x = new Float32Array(n + 1), z = new Float32Array(n + 1);
    for (let i = 0, j = 0; i <= n; i++) {
      const t = i * step;
      while (j < cum.length - 2 && cum[j + 1] < t) j++;
      const f = (t - cum[j]) / (cum[j + 1] - cum[j] || 1);
      x[i] = w[j].x + (w[j + 1].x - w[j].x) * f; z[i] = w[j].z + (w[j + 1].z - w[j].z) * f;
    }
    const l: Lane = { id: this.lanes.length, x, z, len, step, speed, next: [], turn, a, b, idx, width };
    this.lanes.push(l);
    return l;
  }
  private margin = (k: string, alongS: boolean) => (alongS ? 9 : k[0] === 'H' ? 14.5 : 9);

  private edgeLanes(a: string, b: string) {
    const [sa, da] = nodeSD(a), [sb, db] = nodeSD(b);
    const alongS = a[0] === b[0], hwy = alongS && a[0] === 'H';
    const dir = Math.sign(alongS ? sb - sa : db - da);
    (hwy ? [4.1, 7.7] : [2.2]).forEach((off, idx) => {
      const pts: SD[] = [];
      const m0 = this.margin(a, alongS), m1 = this.margin(b, alongS), L = alongS ? Math.abs(sb - sa) : Math.abs(db - da);
      const n = Math.ceil(L / 4);
      for (let i = 0; i <= n; i++) {
        const t = m0 + (L - m0 - m1) * (i / n);
        pts.push(alongS ? [sa + dir * t, da - dir * off] : [sa + dir * off, da + dir * t]);
      }
      this.addLane(pts, hwy ? 16.5 : 9.5, false, a, b, idx, hwy ? 2 : 1);
    });
  }

  private turns(k: string) {
    const inn = this.roadLanes.filter((l) => l.b === k), out = this.roadLanes.filter((l) => l.a === k);
    const dirOf = (a: string, b: string): SD => { const [sa, da] = nodeSD(a), [sb, db] = nodeSD(b); return [Math.sign(sb - sa), Math.sign(db - da)]; };
    const [ns, nd] = nodeSD(k);
    for (const i of inn) {
      const di = dirOf(i.a, k);
      const make = (strict: boolean) => {
        for (const o of out) {
          if (o.b === i.a) continue;
          const dO = dirOf(k, o.b);
          const straight = di[0] === dO[0] && di[1] === dO[1];
          // Right of south (+s) is west (-d); right of east (+d) is south (+s).
          const right: SD = di[0] !== 0 ? [0, -di[0]] : [di[1], 0];
          const isRight = dO[0] === right[0] && dO[1] === right[1];
          if (o.width === 2 && !straight && o.idx !== (isRight ? 1 : 0)) continue;
          if (i.width === 2 && strict && (straight ? o.idx !== i.idx : i.idx !== (isRight ? 1 : 0))) continue;
          const offI = i.width === 2 ? [4.1, 7.7][i.idx] : 2.2, offO = o.width === 2 ? [4.1, 7.7][o.idx] : 2.2;
          const mI = this.margin(k, di[0] !== 0), mO = this.margin(k, dO[0] !== 0);
          const p0: SD = di[0] ? [ns - di[0] * mI, nd - di[0] * offI] : [ns + di[1] * offI, nd - di[1] * mI];
          const p1: SD = dO[0] ? [ns + dO[0] * mO, nd - dO[0] * offO] : [ns + dO[1] * offO, nd + dO[1] * mO];
          const c: SD = straight ? [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2] : di[0] ? [p1[0], p0[1]] : [p0[0], p1[1]];
          const pts: SD[] = [];
          for (let q = 0; q <= 12; q++) { const t = q / 12, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); }
          const l = this.addLane(pts, straight ? 12 : 7, true, i.a, o.b, 0, 1);
          i.next.push(l.id); l.next.push(o.id);
        }
      };
      make(true);
      if (!i.next.length) make(false);
    }
  }

  private node(s: number, d: number) { const p = P(s, d); this.peds.push({ ...p, links: [] }); return this.peds.length - 1; }
  link(a: number, b: number, cross = false) { this.peds[a].links.push({ to: b, cross }); this.peds[b].links.push({ to: a, cross }); }

  private sidewalks() {
    const corner: Record<string, number> = {};
    const offD = (k: string) => (k[0] === 'H' ? 13 : 6.4);
    for (const k in this.nodes) {
      const [s, d] = nodeSD(k), o = offD(k);
      for (const a of [-1, 1]) for (const b of [-1, 1]) corner[`${k}${a}${b}`] = this.node(s + a * 6.4, d + b * o);
      const has = (c: string) => this.nodes[k].adj.includes(c);
      const r = +k.slice(1), up = k[0] + (r - 1), dn = k[0] + (r + 1);
      const order = ['V', 'W', 'H', 'E', 'X'], i = order.indexOf(k[0]);
      this.link(corner[`${k}-1-1`], corner[`${k}-11`], has(up)); this.link(corner[`${k}1-1`], corner[`${k}11`], has(dn));
      this.link(corner[`${k}-1-1`], corner[`${k}1-1`], has(order[i - 1] + r)); this.link(corner[`${k}-11`], corner[`${k}11`], has(order[i + 1] + r));
    }
    for (const [a, b] of EDGES) {
      const [sa, da] = nodeSD(a), [sb, db] = nodeSD(b), alongS = a[0] === b[0];
      for (const side of [-1, 1]) {
        const n0 = corner[alongS ? `${a}1${side}` : `${a}${side}1`], n1 = corner[alongS ? `${b}-1${side}` : `${b}${side}-1`];
        let prev = n0;
        const L = alongS ? sb - sa - 12.8 : db - da - offD(a) - offD(b), n = Math.max(1, Math.round(L / 13));
        for (let i = 1; i < n; i++) {
          const t = (L * i) / n;
          const m = alongS ? this.node(sa + 6.4 + t, da + side * offD(a)) : this.node(sa + side * 6.4, da + offD(a) + t);
          this.link(prev, m); prev = m;
        }
        this.link(prev, n1);
      }
    }
  }
  addDoor(d: Door) {
    let best = -1, bd = 46;
    this.peds.forEach((p, i) => { const q = Math.hypot(p.x - d.x, p.z - d.z); if (!p.door && q < bd) { bd = q; best = i; } });
    if (best < 0) return;
    this.peds.push({ x: d.x, z: d.z, links: [], door: d });
    d.node = this.peds.length - 1;
    this.link(best, d.node);
  }

  private nearLanes: { x: number; z: number; l: Lane[] } = { x: 1e9, z: 0, l: [] };
  private nearPeds: { x: number; z: number; n: number; l: number[] } = { x: 1e9, z: 0, n: 0, l: [] };
  /** Pavement nodes around a point, cached until it moves or doors are added. */
  pedsNear(x: number, z: number): number[] {
    const c = this.nearPeds;
    if (Math.hypot(c.x - x, c.z - z) > 24 || c.n !== this.peds.length) { c.x = x; c.z = z; c.n = this.peds.length; c.l = []; this.peds.forEach((p, i) => { if (Math.abs(p.x - x) < 104 && Math.abs(p.z - z) < 104) c.l.push(i); }); }
    return c.l;
  }
  private lanesNear(x: number, z: number): Lane[] {
    const c = this.nearLanes;
    if (Math.hypot(c.x - x, c.z - z) > 24) { c.x = x; c.z = z; c.l = this.roadLanes.filter((l) => { const m = l.x.length >> 1; return Math.hypot(l.x[m] - x, l.z[m] - z) < l.len / 2 + 135; }); }
    return c.l;
  }

  laneAt(l: Lane, t: number, out: { x: number; z: number; yaw: number }) {
    const f = Math.max(0, Math.min(l.x.length - 1.0001, t / l.step)), i = Math.floor(f), k = f - i;
    out.x = l.x[i] + (l.x[i + 1] - l.x[i]) * k; out.z = l.z[i] + (l.z[i + 1] - l.z[i]) * k;
    out.yaw = Math.atan2(l.x[i + 1] - l.x[i], l.z[i + 1] - l.z[i]);
    return out;
  }
  nearestLane(x: number, z: number, yaw?: number): { lane: Lane; t: number; dist: number } {
    let best = { lane: this.lanes[0], t: 0, dist: 1e9 };
    let score = 1e9;
    for (const l of this.lanes) {
      if (l.turn) continue;
      const m = l.x.length >> 1;
      if (Math.hypot(l.x[m] - x, l.z[m] - z) - l.len / 2 - 2 > score) continue;
      for (let i = 0; i < l.x.length; i += 2) {
        const q = Math.hypot(l.x[i] - x, l.z[i] - z);
        if (q > score) continue;
        let sc = q;
        if (yaw !== undefined && i + 1 < l.x.length) { const y = Math.atan2(l.x[i + 1] - l.x[i], l.z[i + 1] - l.z[i]); sc += Math.abs(((yaw - y + Math.PI * 3) % TAU) - Math.PI) * 4; }
        if (sc < score) { score = sc; best = { lane: l, t: i * l.step, dist: q }; }
      }
    }
    return best;
  }
  randomLaneNear(x: number, z: number, r0: number, r1: number, rng: Rng): { lane: Lane; t: number } | null {
    const lanes = this.lanesNear(x, z);
    if (lanes.length) for (let k = 0; k < 24; k++) {
      const l = rng.weighted(lanes, (q) => q.len * (q.width === 2 ? 2.4 : 1)), t = rng.range(0, l.len - 2), i = Math.floor(t / l.step);
      const q = Math.hypot(l.x[i] - x, l.z[i] - z);
      if (q > r0 && q < r1) return { lane: l, t };
    }
    return null;
  }
  nearestPed(x: number, z: number, max = 40): number {
    let b = -1, bd = max;
    for (let i = 0; i < this.peds.length; i++) { const p = this.peds[i], q = Math.hypot(p.x - x, p.z - z); if (q < bd && !p.door) { bd = q; b = i; } }
    return b;
  }
  /** Road-graph route between two world points, as intersection centres. */
  route(x0: number, z0: number, x1: number, z1: number): { x: number; z: number }[] {
    const A = this.nearestLane(x0, z0).lane, B = this.nearestLane(x1, z1).lane;
    if ((A.a === B.a && A.b === B.b) || (A.a === B.b && A.b === B.a)) return [];
    const D: Record<string, number> = {}, prev: Record<string, string> = {}, open = new Set(Object.keys(this.nodes));
    for (const k of open) D[k] = 1e9;
    for (const k of [A.a, A.b]) D[k] = Math.hypot(this.nodes[k].x - x0, this.nodes[k].z - z0);
    while (open.size) {
      let u = ''; for (const k of open) if (!u || D[k] < D[u]) u = k;
      open.delete(u);
      for (const v of this.nodes[u].adj) { const c = D[u] + Math.hypot(this.nodes[u].x - this.nodes[v].x, this.nodes[u].z - this.nodes[v].z); if (c < D[v]) { D[v] = c; prev[v] = u; } }
    }
    const end = [B.a, B.b].sort((p, q) => D[p] + Math.hypot(this.nodes[p].x - x1, this.nodes[p].z - z1) - D[q] - Math.hypot(this.nodes[q].x - x1, this.nodes[q].z - z1))[0];
    const path = [end];
    while (prev[path[0]]) path.unshift(prev[path[0]]);
    return path.map((k) => this.nodes[k]);
  }
}
