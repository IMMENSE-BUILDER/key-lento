import * as THREE from 'three';
import { Rng, clamp, dist2 } from '../core';
import { worldMaterial } from '../render/pipeline';
import { Geo } from '../world/builder';
import { KEYS, P, eastShore, headingAt, isBeach, isLand, isLandSD, keyAt, toSD, westShore } from '../world/path';
import type { Game } from './game';
import type { Mission } from './missions';
import { ModelId, SPECS } from './models';

const SAVE = 'key-lento-save-1';
export const FLAMINGOS = 50;
export interface Race { id: string; name: string; gates: { x: number; z: number }[]; len: number; start: { x: number; z: number } }

/** Laps are written as street corners, in the order they are driven. */
const LAPS: [string, string, [number, number][]][] = [
  ['lento', 'Key Lento Loop', [[70, 0], [330, 0], [610, 0], [610, 70], [330, 70], [330, 0], [70, 0]]],
  ['sombra', 'Sombra Neon Sprint', [[1030, 0], [1270, 0], [1270, 132], [1510, 132], [1510, -134], [1270, -134], [1270, 0], [1030, 0]]],
  ['mangrove', 'Mangrove Mud Run', [[2000, 0], [2000, 70], [2300, 70], [2300, -70], [2440, -70], [2440, 0], [2000, 0]]],
  ['cargo', 'Cargo Quay Circuit', [[2730, 0], [2730, 132], [3010, 132], [3010, -70], [2870, -70], [2870, 0], [3230, 0]]],
  ['dorada', 'Dorada Grand Prix', [[3530, 0], [3530, -134], [3810, -134], [3810, 70], [4000, 70], [4000, 0], [3530, 0]]],
  ['chain', 'The Long Highway', [[70, 0], [610, 0], [1150, 0], [1720, 0], [2300, 0], [2870, 0], [3530, 0], [4000, 0]]],
];

/** One business per island: name, price, dollars earned per minute of play. */
const TRADES: [string, number, number][] = [['Boat Hire', 3000, 60], ['Noodle Bar', 8000, 160], ['Bait Shop', 4500, 85], ['Warehouse', 12000, 250], ['Beach Club', 25000, 550]];
const SHOWROOM: [ModelId, number][] = [['muscle', 4000], ['sports', 9000], ['exotic', 25000]];
const TILL_MINUTES = 10;

/** Everything to do between missions: races, fares, buses, collectibles and the save file. */
export class Extras {
  best: Record<string, number> = {}; found = new Set<number>(); fares = 0; deliveries = 0;
  readonly races: Race[]; readonly flamingos: { x: number; z: number; mesh: THREE.Mesh }[] = [];
  readonly stops: { name: string; x: number; z: number; key: number }[];
  readonly trades: { name: string; price: number; rate: number; x: number; z: number }[]; readonly dealer: { x: number; z: number; s: number };
  owned = new Set<number>(); till: number[] = TRADES.map(() => 0); rides: ModelId[] = ['hero']; ride: ModelId = 'hero';
  private saveT = 0; hasSave = false;

  constructor(private g: Game) {
    this.races = LAPS.map(([id, name, l]) => {
      // Break long straights into gates no more than 130 m apart.
      const gates: Race['gates'] = []; let len = 0;
      for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], [c, d] = l[i], L = Math.hypot(c - a, d - b), n = Math.ceil(L / 130); len += L; for (let q = 1; q <= n; q++) gates.push(P(a + ((c - a) * q) / n, b + ((d - b) * q) / n)); }
      return { id, name, gates, len, start: P(l[0][0] - (id === 'chain' ? 24 : 12), id === 'chain' ? 14.6 : -14.6) };
    });
    this.stops = KEYS.map((k, i) => ({ name: k.name, key: i, ...P(k.rows[1] + 14, 14.4) }));
    this.trades = TRADES.map(([name, price, rate], i) => ({ name, price, rate, ...P(KEYS[i].rows[2] + 14, -14.4) }));
    this.dealer = { s: KEYS[1].rows[3] + 20, ...P(KEYS[1].rows[3] + 20, 14.4) };
    for (const s of this.stops) this.sign(s.x, s.z, 0x23a99e); for (const t of this.trades) this.sign(t.x, t.z, 0xf2c53d); this.sign(this.dealer.x, this.dealer.z, 0xf08434);
    this.scatter(); this.load();
    addEventListener('pagehide', () => this.save());
  }

  private sign(x: number, z: number, color: number) {
    const q = new Geo(); q.at(0, 0, 0); q.box(0, 0, 0, 0.12, 2.5, 0.12, 0x4a4456); q.box(0, 2.3, 0, 1.1, 0.8, 0.16, color, { emis: 0.5 }); q.box(0, 2.55, 0.1, 0.7, 0.12, 0.04, 0xfdf3e4, { emis: 0.5 }); q.box(0, 2.8, 0.1, 0.7, 0.12, 0.04, 0xfdf3e4, { emis: 0.5 });
    const m = new THREE.Mesh(q.build(), worldMaterial()); m.position.set(x, 0, z); m.scale.setScalar(1.35); this.signs.push(m); this.g.pipe.scene.add(m);
  }
  private signs: THREE.Mesh[] = [];
  private scatter() {
    const g = this.g, r = new Rng(777), q = new Geo(), PINK = 0xff6fae; q.at(0, 0, 0);
    q.box(-0.12, 0, 0, 0.07, 0.8, 0.07, 0xf0a030); q.box(0.12, 0, 0, 0.07, 0.8, 0.07, 0xf0a030); q.box(0, 0.75, 0, 0.55, 0.5, 0.9, PINK, { emis: 0.35 }); q.box(0, 1.1, 0.42, 0.18, 0.75, 0.18, PINK, { emis: 0.35 }); q.box(0, 1.75, 0.52, 0.24, 0.24, 0.42, PINK, { emis: 0.35 }); q.box(0, 1.75, 0.8, 0.14, 0.14, 0.2, 0x2a2734);
    const geo = q.build(), mat = worldMaterial();
    for (let t = 0; t < 20000 && this.flamingos.length < FLAMINGOS; t++) {
      const k = KEYS[this.flamingos.length % KEYS.length], s = r.range(k.s0 + 12, k.s1 - 12), d = r.range(westShore(s) + 6, eastShore(s) - 6);
      if (!isLandSD(s, d) || (!g.isl.isFree(s, d, 1.2) && !isBeach(s, d))) continue;
      const p = P(s, d);
      if (this.flamingos.some((f) => dist2(f.x, f.z, p.x, p.z) < 70) || this.inside(p.x, p.z, 1.4)) continue;
      const mesh = new THREE.Mesh(geo, mat); mesh.position.set(p.x, 0, p.z); mesh.visible = false; g.pipe.scene.add(mesh); this.flamingos.push({ ...p, mesh });
    }
  }
  /** Whether a point is within `m` metres of any wall or building. */
  inside(x: number, z: number, m: number) { return this.g.isl.boxes.some((b) => { if (b.y + b.hy < 0.3) return false; const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), n = Math.sin(b.yaw); return Math.abs(dx * c - dz * n) < b.hx + m && Math.abs(dx * n + dz * c) < b.hz + m; }); }

  // ---------- save file ----------
  private load() {
    let d: { money?: number; done?: string[]; best?: Record<string, number>; found?: number[]; fares?: number; deliveries?: number; owned?: number[]; till?: number[]; rides?: ModelId[]; ride?: ModelId; ammo?: Game['ammo'] };
    try { d = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); } catch { return; }
    if (!d || typeof d !== 'object') return;
    this.hasSave = true;
    this.g.money = Number(d.money) || 0; this.g.missions.done = new Set(d.done ?? []); this.best = d.best ?? {}; this.found = new Set((d.found ?? []).filter((i) => i < FLAMINGOS)); this.fares = Number(d.fares) || 0; Object.assign(this.g.ammo, d.ammo);
    this.deliveries = Number(d.deliveries) || 0;
    this.owned = new Set((d.owned ?? []).filter((i) => i < TRADES.length)); this.till = TRADES.map((_, i) => Number(d.till?.[i]) || 0); this.rides = (d.rides ?? ['hero']).filter((r) => r in SPECS); this.ride = d.ride && d.ride in SPECS ? d.ride : 'hero';
  }
  save() {
    if (this.g.mode === 'title') return;
    const g = this.g;
    try { localStorage.setItem(SAVE, JSON.stringify({ money: g.money, done: [...g.missions.done], best: this.best, found: [...this.found], fares: this.fares, deliveries: this.deliveries, owned: [...this.owned], till: this.till, rides: this.rides, ride: this.ride, ammo: g.ammo })); } catch { /* Private browsing: play on without saving. */ }
  }
  wipe() { try { localStorage.removeItem(SAVE); } catch { /* Nothing stored. */ } location.reload(); }

  // ---------- races ----------
  /** Gold, silver and bronze times in seconds. */
  medals(r: Race): [number, number, number] { const turns = r.id === 'chain' ? 0 : 7; return [Math.round(r.len / 19 + turns * 1.5), Math.round(r.len / 15 + turns * 1.8), Math.round(r.len / 11 + turns * 2.2)]; }
  medal(r: Race, t: number) { return this.medals(r).findIndex((m) => t <= m); }
  private race(r: Race): Mission {
    return { id: `race:${r.id}`, title: r.name, reward: 0, side: true, steps: [{ type: 'race', text: r.name, gates: r.gates }], finish: (m) => {
      const t = m.clock, k = this.medal(r, t), old = this.best[r.id], pay = [1500, 800, 400, 0][k < 0 ? 3 : k], first = old === undefined || this.medal(r, old) > k || this.medal(r, old) < 0;
      const cash = k < 0 ? 0 : first ? pay : Math.round(pay / 4); this.g.money += cash; if (old === undefined || t < old) this.best[r.id] = t;
      this.g.hud.banner(k < 0 ? 'TOO SLOW' : ['GOLD', 'SILVER', 'BRONZE'][k] + ' MEDAL', `${r.name}  ${t.toFixed(1)}s${cash ? `  +$${cash}` : `  bronze is ${this.medals(r)[2]}s`}`, ['#f6cf4e', '#c8d2dc', '#d08a4a', '#f0524a'][k < 0 ? 3 : k]);
      if (k < 0) this.g.audio.fail(); else this.g.audio.pass();
    } };
  }

  // ---------- taxi ----------
  private corner(near: number, far: number, x: number, z: number) {
    const g = this.g, peds = g.isl.nav.peds, l = peds.filter((p) => { if (p.door) return false; const d = dist2(p.x, p.z, x, z); return d > near && d < far; });
    return g.rng.pick(l.length ? l : peds);
  }
  shift(): Mission { return { id: 'taxi', title: 'Taxi shift', reward: 0, side: true, steps: [{ type: 'fare', text: 'Pick up the passenger' }], finish: () => {} }; }
  nextFare(riding: boolean) { const g = this.g; return riding ? this.corner(160, 520, g.focusX, g.focusZ) : this.corner(35, 110, g.focusX, g.focusZ); }

  // ---------- prompts ----------
  /** The race that starts here, if the player is parked at one. */
  get raceHere() { const g = this.g; return g.missions.active || !g.car || g.car.speed > 9 ? undefined : this.races.filter((q) => g.distTo(q.start.x, q.start.z) < 16).sort((a, b) => g.distTo(a.start.x, a.start.z) - g.distTo(b.start.x, b.start.z))[0]; }
  enterRace() { const r = this.raceHere; if (!r) return; if (this.g.law.stars) this.g.hud.toast('NOT WHILE WANTED'); else this.g.missions.start(this.race(r)); }
  prompt(): { text: string; act: () => void } | null {
    const g = this.g;
    if (g.missions.active || g.plane.occupied || g.car) return null;
    const n = this.trades.findIndex((q) => g.distTo(q.x, q.z) < 2.4);
    if (n >= 0) {
      const t = this.trades[n], cash = Math.floor(this.till[n]);
      if (this.owned.has(n)) return { text: cash ? `Collect $${cash} from your ${t.name}` : `Your ${t.name}: $${t.rate} a minute`, act: () => { if (!cash) return; g.money += cash; this.till[n] = 0; g.audio.cash(); this.save(); } };
      return { text: `Buy the ${t.name}  $${t.price}  (earns $${t.rate} a minute)`, act: () => { if (g.money < t.price) return g.hud.toast('NOT ENOUGH CASH'); g.money -= t.price; this.owned.add(n); g.audio.pass(); g.hud.banner('BUSINESS BOUGHT', `${t.name}: come back to collect the takings`, '#f6cf4e'); this.save(); } };
    }
    if (g.distTo(this.dealer.x, this.dealer.z) < 2.4) {
      const sale = SHOWROOM.find(([m]) => !this.rides.includes(m)), next = this.rides[(this.rides.indexOf(this.ride) + 1) % this.rides.length], m = sale ? sale[0] : next;
      return { text: sale ? `Buy a ${SPECS[m].label}  $${sale[1]}` : `Swap to your ${SPECS[m].label}`, act: () => {
        if (g.law.stars) return g.hud.toast('NOT WHILE WANTED');
        if (sale) { if (g.money < sale[1]) return g.hud.toast('NOT ENOUGH CASH'); g.money -= sale[1]; this.rides.push(m); }
        this.ride = m; const p = P(this.dealer.s + 5, 9.6), old = g.fleet.nearest(p.x, p.z, 4); if (old) g.fleet.remove(old);
        if (g.heroCar && g.fleet.list.includes(g.heroCar)) g.fleet.remove(g.heroCar);
        g.heroCar = g.fleet.spawn(m, p.x, p.z, headingAt(this.dealer.s + 5)); g.heroCar.role = 'idle'; g.audio.cash(); g.hud.toast('YOUR CAR IS AT THE KERB'); this.save();
      } };
    }
    const s = this.stops.find((q) => g.distTo(q.x, q.z) < 2.4); if (!s) return null;
    const to = this.stops[(s.key + 1) % this.stops.length];
    return { text: `Bus to ${to.name}  $20`, act: () => {
      if (g.law.stars) return g.hud.toast('NOT WHILE WANTED'); if (g.money < 20) return g.hud.toast('NOT ENOUGH CASH');
      g.money -= 20; g.relocate(to.x, to.z); g.dn.advance(60); g.audio.door();
    } };
  }
  update(dt: number) {
    const g = this.g;
    this.flamingos.forEach((f, i) => {
      const d = g.distTo(f.x, f.z), on = !this.found.has(i); f.mesh.visible = on && d < 90; if (!f.mesh.visible) return;
      f.mesh.rotation.y += dt * 1.6; f.mesh.position.y = 0.15 + Math.sin(g.time * 3 + i) * 0.12;
      if (d < 2.4 && !g.plane.occupied && !g.over) { this.found.add(i); g.money += 100; g.audio.star(); g.fx.sugar(f.x, 1, f.z); const n = this.found.size; if (n === FLAMINGOS) { g.money += 10000; g.hud.banner('ALL 50 FLAMINGOS', 'Brian has no idea what to do with them  +$10,000', '#ff9ac8'); } else g.hud.toast(`FLAMINGO ${n}/${FLAMINGOS}  +$100`); this.save(); }
    });
    for (const m of this.signs) m.visible = g.distTo(m.position.x, m.position.z) < 95;
    for (const n of this.owned) this.till[n] = Math.min(TRADES[n][2] * TILL_MINUTES, this.till[n] + (TRADES[n][2] / 60) * dt);
    if ((this.saveT -= dt) <= 0) { this.saveT = 5; this.save(); }
  }
  /** Overall completion, 0 to 100. */
  percent(missions: number, total: number) { return Math.floor(100 * (0.5 * (missions / total) + 0.25 * (this.races.filter((r) => this.best[r.id] !== undefined && this.medal(r, this.best[r.id]) >= 0).length / this.races.length) + 0.25 * (this.found.size / FLAMINGOS))); }
  get where() { return keyAt(clamp(toSD(this.g.focusX, this.g.focusZ).s, 0, 4120))?.name ?? 'OVERSEAS HIGHWAY'; }
}
export const clearSpot = (g: Game, x: number, z: number, i: number, n: number, r: number) => {
  for (let t = 0; t < 40; t++) { const a = ((i + t * 0.37) / n) * Math.PI * 2, q = r + (t % 5) * 1.3, p = { x: x + Math.sin(a) * q, z: z + Math.cos(a) * q }; if (isLand(p.x, p.z) && !g.extras.inside(p.x, p.z, 0.9)) return p; }
  return { x, z };
};
export const facing = (s: number, turn = 0) => headingAt(s) + turn;
