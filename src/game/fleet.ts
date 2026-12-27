import { clamp, dist2 } from '../core';
import { GROUP } from './physics';
import type { Game } from './game';
import { ModelId, PARTS, PartName, SPECS } from './models';
import { Vehicle } from './vehicle';
import { isLand, toSD, isBeach } from '../world/path';
import { TOWNSPEOPLE, castIndex } from './cast';
import type { LightSrc } from '../render/pipeline';

const RACE_TRAFFIC = 9, TRAFFIC = 24, PARKED = 178;
/** Parked cars exist within this distance of the player and move along the chain with them. */
const REACH = 430;

/** Owns every car: parking, traffic drivers, damage, fires and chain explosions. */
export class Fleet {
  list: Vehicle[] = [];
  private spawnT = 0; private houseT = 0;
  trafficOn = true;
  constructor(private g: Game) {}

  spawn(id: ModelId, x: number, z: number, yaw: number, color?: number): Vehicle {
    const s = SPECS[id], v = new Vehicle(this.g.phys, this.g.pipe.scene, this.g.isl.signs, id, color ?? this.g.rng.pick(s.colors), x, z, yaw);
    this.list.push(v);
    return v;
  }
  remove(v: Vehicle) { v.dispose(); const i = this.list.indexOf(v); if (i >= 0) this.list.splice(i, 1); }

  /** Fill driveways and lots with rarity-weighted models in model-specific paint. */
  park(min = 0) {
    const { rng, isl } = this.g, chance = { drive: 0.85, trailer: 0.8, dealer: 0.75, marina: 0.45, lot: 0.3 };
    for (const v of [...this.list]) if (v.role === 'parked' && v.spot >= 0 && this.g.distTo(v.x, v.z) > REACH + 60) this.remove(v);
    const parked = this.list.filter((v) => v.role === 'parked'), used = new Set(parked.map((v) => v.spot));
    const order = isl.spots.map((_, i) => i).filter((i) => { const d = this.g.distTo(isl.spots[i].x, isl.spots[i].z); return d < REACH && d >= min && !used.has(i); }).sort(() => rng.next() - 0.5);
    let n = parked.length;
    for (const i of order) if (n < PARKED && !this.list.some((v) => dist2(v.x, v.z, isl.spots[i].x, isl.spots[i].z) < 3.4) && rng.chance(chance[isl.spots[i].kind])) { this.parkAt(i); n++; }
  }
  private parkAt(i: number) {
    const { rng, isl } = this.g, s = isl.spots[i];
    const m = rng.weighted(Object.values(SPECS), (q) => q.park * (s.kind === 'dealer' && (q.id === 'exotic' || q.id === 'sports') ? 4 : s.kind === 'trailer' && q.id === 'pickup' ? 3 : 1));
    const v = this.spawn(m.id, s.x + rng.range(-0.15, 0.15), s.z + rng.range(-0.15, 0.15), s.yaw + rng.range(-0.04, 0.04));
    v.role = 'parked'; v.spot = i;
  }

  private tidyT = 0;

  private spawnTraffic(r0: number, r1: number) {
    const { rng, isl, focusX: x, focusZ: z } = this.g, q = isl.nav.randomLaneNear(x, z, r0, r1, rng);
    if (!q) return;
    const o = isl.nav.laneAt(q.lane, q.t, { x: 0, z: 0, yaw: 0 });
    if (r0 > 20 && this.g.onScreen(o.x, o.z, 6)) return;
    for (const v of this.list) if (dist2(v.x, v.z, o.x, o.z) < 10) return;
    const m = rng.weighted(Object.values(SPECS), (s) => s.traffic), v = this.spawn(m.id, o.x, o.z, o.yaw);
    v.role = 'traffic'; v.owned = true; v.driver = castIndex(rng.pick(TOWNSPEOPLE)); v.cruise = rng.range(0.85, 1.2);
    this.setLane(v, q.lane.id, q.t);
    v.body.setLinvel({ x: Math.sin(o.yaw) * 8, y: 0, z: Math.cos(o.yaw) * 8 }, true);
  }
  setLane(v: Vehicle, id: number, t: number) { v.lane = this.g.isl.nav.lanes[id]; v.laneT = t; v.nextLane = this.g.rng.pick(v.lane.next); }

  /** Drive along the lane graph, choosing a fresh exit at every junction. */
  followLane(v: Vehicle, dt: number, polite: boolean) {
    const nav = this.g.isl.nav, o = { x: 0, z: 0, yaw: 0 };
    if (!v.lane) { const q = nav.nearestLane(v.x, v.z, v.yaw); this.setLane(v, q.lane.id, q.t); }
    let lane = v.lane!;
    nav.laneAt(lane, v.laneT, o);
    const along = (v.x - o.x) * Math.sin(o.yaw) + (v.z - o.z) * Math.cos(o.yaw), off = Math.abs((v.x - o.x) * Math.cos(o.yaw) - (v.z - o.z) * Math.sin(o.yaw));
    v.laneT = Math.max(0, v.laneT + clamp(along, -1.5, 3));
    if (off > 9) { const q = nav.nearestLane(v.x, v.z, v.yaw); this.setLane(v, q.lane.id, q.t); lane = v.lane!; }
    if (v.laneT >= lane.len) { const t = v.laneT - lane.len; this.setLane(v, v.nextLane, t); lane = v.lane!; }
    const next = nav.lanes[v.nextLane], look = 3.2 + v.speed * 0.3, rest = lane.len - v.laneT;
    if (look > rest) nav.laneAt(next, look - rest, o); else nav.laneAt(lane, v.laneT + look, o);
    let sp = lane.speed * v.cruise;
    if (!lane.turn && rest < 15) sp = Math.min(sp, next.speed * v.cruise + rest * 0.45);
    if (polite) sp = Math.min(sp, this.obstacle(v, dt, lane.width === 2, rest));
    v.driveTo(o.x, o.z, sp);
    if (sp < 0.4 && v.reverse <= 0) { v.throttle = 0; v.brake = 1; }
    if (sp > 3 && v.speed < 0.8) { if ((v.stuck += dt) > 3) { v.reverse = 1.3; v.stuck = 0; } } else v.stuck = Math.max(0, v.stuck - dt);
    v.reverse = Math.max(0, v.reverse - dt);
  }
  /** Highest safe speed given whoever is in front. */
  private obstacle(v: Vehicle, dt: number, main: boolean, rest: number): number {
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), look = 7 + v.speed * 1.15;
    let sp = 99, byPlayer = false;
    v.ghost = Math.max(0, v.ghost - dt);
    for (const o of this.list) {
      if (o === v) continue;
      const dx = o.x - v.x, dz = o.z - v.z;
      if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
      const f = dx * sy + dz * cy, s = dx * cy - dz * sy, head = Math.cos(o.yaw - v.yaw), ext = Math.abs(head) * o.spec.L / 2 + Math.sqrt(1 - head * head) * o.spec.W / 2, wid = Math.sqrt(Math.max(0, 1 - head * head)) * o.spec.L / 2 + Math.abs(head) * o.spec.W / 2;
      const mine = o === this.g.car;
      if (f > 0 && f < look + ext && Math.abs(s) < v.spec.W / 2 + wid + 0.25) {
        if (v.ghost > 0 && !mine) continue;
        const gap = f - v.spec.L / 2 - ext, lead = Math.max(0, o.vx * sy + o.vz * cy);
        const q = gap < 1.6 ? 0 : lead + (gap - 1.6) * 1.1;
        if (q < sp) { sp = q; byPlayer = mine; }
      } else if (v.ghost <= 0 && f > -4 && o.speed > 3 && Math.abs(head) < 0.85 && rest < 16) {
        // Crossing paths: side streets give way to the highway, otherwise lower id goes first.
        const om = o.lane?.width === 2;
        if (main && !om) continue;
        if (main === om && o.id > v.id) continue;
        const rvx = o.vx - v.vx, rvz = o.vz - v.vz, t = clamp(-(dx * rvx + dz * rvz) / (rvx * rvx + rvz * rvz + 0.01), 0, 1.9);
        if (t > 0.1 && Math.hypot(dx + rvx * t, dz + rvz * t) < 3.4) sp = Math.min(sp, 2.2);
      }
    }
    for (const a of this.g.folk.people()) {
      if (a.hidden || a.vehicle || a.state === 'down') continue;
      const dx = a.x - v.x, dz = a.z - v.z; if (Math.abs(dx) > 18 || Math.abs(dz) > 18) continue;
      const f = dx * sy + dz * cy, s = dx * cy - dz * sy;
      if (f > 0 && f < look && Math.abs(s) < v.spec.W / 2 + 0.7) { const q = Math.max(0, (f - v.spec.L / 2 - 1.8) * 1.1); if (q < sp) { sp = q; byPlayer = a === this.g.player; } }
    }
    if (sp < 1.2) {
      v.blocked += dt;
      if (byPlayer && v.blocked > 1.6 && v.honk <= 0) { v.honk = 2.5; this.g.audio.horn(this.g.distTo(v.x, v.z)); }
      // Nose to nose with the player: back off so neither side waits forever.
      if (byPlayer && v.blocked > 3.2 + (v.id % 4) * 0.5) { v.reverse = 1.4; v.blocked = 0; }
      if (!byPlayer && v.blocked > 2.4 + (v.id % 5) * 0.4) { v.ghost = 1.8; v.blocked = 0; }
    } else v.blocked = Math.max(0, v.blocked - dt * 2);
    v.honk -= dt;
    return sp;
  }

  control(dt: number) {
    for (const v of this.list) if (v.role === 'traffic') {
      if (v.dead) { v.throttle = 0; v.brake = 1; } else if (v.driver < 0) { v.role = 'idle'; } else this.followLane(v, dt, true);
    }
  }
  step(dt: number) {
    for (const v of this.list) {
      const awake = v.active || !v.body.isSleeping();
      let wet = false;
      if (awake) { const q = toSD(v.x, v.z); v.offroad = isBeach(q.s, q.d) ? 2 : 0; wet = !isLand(v.x, v.z); if (wet && v.sinking === 0 && v.y < -0.2) { this.g.fx.splash(v.x, v.z, 30); if (this.g.distTo(v.x, v.z) < 40) this.g.audio.splash(); } }
      v.step(dt, wet);
    }
  }

  damage(v: Vehicle, n: number, byPlayer: boolean) {
    if (v.dead || v.invulnerable) return;
    if (byPlayer) v.hitByPlayer = 8;
    v.health = Math.max(0, v.health - n);
    if (v.health === 0 && v.fuse < 0) { v.fuse = this.g.rng.range(2.6, 3.8); if (v.role === 'traffic') this.g.folk.bail(v); }
  }

  after(dt: number) {
    const g = this.g;
    const hits: { v: Vehicle; dv: number; lx: number; lz: number }[] = [];
    for (const v of this.list) {
      const i = v.impact(); v.lastImpact = i.dv; v.hitByPlayer = Math.max(0, v.hitByPlayer - dt);
      if (i.dv > 1.4) hits.push({ v, ...i });
    }
    const player = g.car && hits.find((h) => h.v === g.car), ram = !!g.missions.chaseTruck && hits.some((h) => h.v === g.missions.chaseTruck);
    for (const h of hits) {
      const { v, dv } = h, near = g.distTo(v.x, v.z);
      const touched = !!player && v !== g.car && dist2(v.x, v.z, g.car!.x, g.car!.z) < 8;
      if (touched) { v.hitByPlayer = 6; g.missions.onRam(v, dv); if (v.role === 'police' && dv > 3) g.law.crime('ramCop', v.x, v.z); }
      if (dv > 2.6) {
        this.damage(v, (dv - 2) * 4.6 * (v === g.car ? (ram ? 0.2 : 0.62) : 1), touched || v.hitByPlayer > 0);
        const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), front = Math.abs(h.lz) > Math.abs(h.lx), sgn = front ? -Math.sign(h.lz) : -Math.sign(h.lx);
        const px = v.x + (front ? sy * sgn * v.spec.L / 2 : cy * sgn * v.spec.W / 2), pz = v.z + (front ? cy * sgn * v.spec.L / 2 : -sy * sgn * v.spec.W / 2);
        if (near < 60) { g.audio.crash(dv / 14, near); g.fx.sparks(px, 0.8, pz, Math.min(16, 3 + dv)); }
        if (v === g.car) g.fx.kick(clamp(dv * 0.55, 0, 9));
        this.shed(v, dv, front ? (sgn > 0 ? ['bumperF', 'hood'] : ['bumperR', 'trunk']) : [sgn > 0 ? 'doorR' : 'doorL'], h);
        if (v.role === 'traffic' && dv > 6 && g.rng.chance(0.35)) g.folk.bail(v);
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i], d = g.distTo(v.x, v.z);
      if (d < 75) this.props(v);
      if (v.fuse >= 0 && !v.dead) {
        v.fuse -= dt;
        if (g.rng.chance(0.8)) g.fx.fire(v.x + Math.sin(v.yaw) * v.spec.L * 0.3, v.y + 1, v.z + Math.cos(v.yaw) * v.spec.L * 0.3);
        if (v.fuse < 0) this.explode(v);
      } else if (v.smoking && d < 70 && g.rng.chance(0.22 + 0.4 * (1 - v.health / (v.spec.health * 0.42)))) g.fx.smoke(v.x + Math.sin(v.yaw) * v.spec.L * 0.36, v.y + 1, v.z + Math.cos(v.yaw) * v.spec.L * 0.36, v.health < v.spec.health * 0.2);
      if (v.dead) { v.deadTime += dt; if (v.deadTime < 9 && g.rng.chance(0.3)) g.fx.fire(v.x + g.rng.range(-1, 1), 0.8, v.z + g.rng.range(-1, 1)); if (v.deadTime < 16 && g.rng.chance(0.2)) g.fx.smoke(v.x, 1.2, v.z, true); }
      if (v !== g.car && (v.y < -7 || (v.deadTime > 40 && d > 60) || v.deadTime > 120) && v.role !== 'mission') this.remove(v);
    }
  }
  private shed(v: Vehicle, dv: number, order: PartName[], h: { lx: number; lz: number }) {
    const wear = 1 - v.health / v.spec.health, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), wx = h.lx * cy + h.lz * sy, wz = -h.lx * sy + h.lz * cy;
    let k = 0;
    for (const n of [...order, ...PARTS]) {
      if (k >= (dv > 11 ? 3 : dv > 7 ? 2 : 1)) break;
      const mine = order.includes(n);
      if (v.hasPart(n) && ((mine && (dv > 6 || wear > 0.35)) || (!mine && wear > 0.7 && dv > 5))) { this.g.fx.detach(v, n, wx * 0.35, wz * 0.35); k++; }
    }
  }
  private props(v: Vehicle) {
    if (v.speed < 2.2) return;
    const g = this.g, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    g.isl.props.near(v.x, v.z, v.spec.L / 2 + 1.5, (p) => {
      if (!v.contains(p.x, p.z, p.r * 0.7)) return;
      g.isl.props.smash(p, v.vx, v.vz);
      const heavy = p.h > 3, k = heavy ? 0.82 : 0.95, l = v.body.linvel();
      v.body.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
      const d = g.distTo(p.x, p.z);
      g.audio.crash(heavy ? 0.6 : 0.25, d); g.fx.chips(p.x, 0.8, p.z);
      if (heavy) { this.damage(v, v.speed * 0.35, false); g.fx.sparks(p.x, 1, p.z, 8); if (v === g.car) g.fx.kick(3); }
      if (p.type === 'hydrant') g.addGeyser(p.x, p.z);
      void sy; void cy;
    });
  }

  explode(v: Vehicle) {
    if (v.dead) return;
    const g = this.g, blame = v.hitByPlayer > 0 || v === g.car;
    v.dead = true; v.fuse = -1; v.health = 0; v.siren = false; v.char();
    if (v.role === 'traffic' || v.role === 'police') { if (v.role === 'police') g.law.lostUnit(v); v.role = 'idle'; }
    v.driver = -1;
    const m = v.spec.mass;
    v.body.applyImpulse({ x: g.rng.range(-1, 1) * m, y: m * 7.5, z: g.rng.range(-1, 1) * m }, true);
    v.body.applyTorqueImpulse({ x: g.rng.range(-1, 1) * m * 4, y: g.rng.range(-1, 1) * m * 2, z: g.rng.range(-1, 1) * m * 3 }, true);
    for (const n of PARTS) if (v.hasPart(n) && g.rng.chance(0.8)) g.fx.detach(v, n, g.rng.range(-7, 7), g.rng.range(-7, 7));
    if (v === g.car) g.killPlayer('BLOWN UP');
    if (blame) g.law.crime('explode', v.x, v.z);
    this.blast(v.x, v.z, 8.5, 120, blame, v);
  }
  /** Radial damage: enough to ignite neighbours, which then cook off in turn. */
  blast(x: number, z: number, r: number, power: number, byPlayer: boolean, src?: Vehicle) {
    const g = this.g, d = g.distTo(x, z);
    g.fx.explosion(x, 0.5, z, d); g.audio.boom(d);
    for (const o of this.list) {
      if (o === src) continue;
      const q = dist2(o.x, o.z, x, z); if (q > r) continue;
      const k = 1 - q / (r * 1.25), m = o.spec.mass;
      o.body.applyImpulse({ x: ((o.x - x) / (q || 1)) * m * 6 * k, y: m * 3.4 * k, z: ((o.z - z) / (q || 1)) * m * 6 * k }, true);
      this.damage(o, power * 1.5 * k, byPlayer);
      if (!o.dead && o.health < o.spec.health * 0.3 && o.fuse < 0 && !o.invulnerable) { o.health = 0; o.fuse = g.rng.range(0.7, 1.8); }
      for (const n of PARTS) if (o.hasPart(n) && g.rng.chance(k * 0.5)) g.fx.detach(o, n, (o.x - x) * 1.4, (o.z - z) * 1.4);
    }
    g.isl.props.near(x, z, r * 0.7, (p) => { if (dist2(p.x, p.z, x, z) < r * 0.7) g.isl.props.smash(p, p.x - x, p.z - z); });
    for (const a of g.folk.people()) { const q = dist2(a.x, a.z, x, z); if (q < r && !a.hidden && !a.vehicle) { a.knock = 0.3; a.vx = ((a.x - x) / (q || 1)) * 9; a.vz = ((a.z - z) / (q || 1)) * 9; g.folk.hurt(a, power * (1 - q / (r * 1.1)), byPlayer, 'blast'); } }
    g.folk.scare(x, z, 38);
  }

  manage(dt: number) {
    const g = this.g;
    if ((this.spawnT -= dt) <= 0) {
      this.spawnT = 0.12;
      const t = this.list.filter((v) => v.role === 'traffic'), racing = g.missions.cur?.type === 'race';
      if (this.trafficOn && t.length < (racing ? RACE_TRAFFIC : TRAFFIC)) this.spawnTraffic(34, 100);
      for (const v of t) if (g.distTo(v.x, v.z) > 118 || ((v.blocked > 9 || (racing && t.length > RACE_TRAFFIC)) && !g.onScreen(v.x, v.z, 4))) this.remove(v);
      for (const v of [...this.list]) if ((v.role === 'idle' || (v.role === 'parked' && v.spot < 0)) && v !== g.car && v !== g.heroCar && !g.missions.keeps(v) && g.distTo(v.x, v.z) > 125) this.remove(v);
    }
    if ((this.houseT -= dt) <= 0) {
      this.houseT = 0.15; this.tidyT++;
      const parked = this.list.filter((v) => v.role === 'parked');
      let far = 0; for (const v of parked) if (v.spot >= 0 && far < 4 && g.distTo(v.x, v.z) > REACH + 60) { this.remove(v); far++; }
      for (let k = 0; k < 12 && parked.length - far < PARKED - 6; k++) { const used = new Set(parked.map((v) => v.spot)), i = g.rng.int(0, g.isl.spots.length - 1), s = g.isl.spots[i], d = g.distTo(s.x, s.z); if (!used.has(i) && d > 110 && d < REACH && !this.list.some((v) => dist2(v.x, v.z, s.x, s.z) < 3.4)) { this.parkAt(i); break; } }
      if (this.tidyT % 16 === 0) g.isl.props.repairFar(g.focusX, g.focusZ);
    }
  }
  seed() { for (let i = 0; i < 260 && this.list.filter((v) => v.role === 'traffic').length < TRAFFIC; i++) this.spawnTraffic(14, 100); }

  sync(dt: number, lights: LightSrc[], night: number, time: number, vista: boolean) {
    const g = this.g, R = vista ? 260 : 62;
    for (const v of this.list) {
      const vis = Math.abs(v.x - g.focusX) < R && Math.abs(v.z - g.focusZ) < R;
      v.group.visible = vis;
      if (!vis) continue;
      v.sync(dt);
      if (v.dead || v.sinking > 1.5) continue;
      const on = v.active && v.driver !== -1, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), h = v.spec.L / 2;
      if (on && night > 0.15) {
        lights.push({ x: v.x + sy * h, z: v.z + cy * h, r: 13, color: [1.1, 0.98, 0.78], k: 0.85 * night, angle: v.yaw, cone: true });
        lights.push({ x: v.x - sy * (h + 0.7), z: v.z - cy * (h + 0.7), r: 2.7, color: [1, 0.08, 0.12], k: (v.brake > 0.3 || v.throttle < 0 ? 1.2 : 0.55) * night });
      }
      if (v.siren) { const p = Math.floor(time * 7) % 2; lights.push({ x: v.x + (p ? 0.8 : -0.8), z: v.z, r: 8.5, color: p ? [0.2, 0.35, 1.5] : [1.6, 0.15, 0.2], k: 0.45 + night * 0.65 }); }
      if (v.fuse >= 0) lights.push({ x: v.x, z: v.z, r: 6, color: [1.5, 0.8, 0.3], k: 0.8 });
    }
  }
  nearest(x: number, z: number, r: number, f: (v: Vehicle) => boolean = () => true): Vehicle | null {
    let b: Vehicle | null = null, bd = r;
    for (const v of this.list) { if (v.dead || v.sinking || !f(v)) continue; const d = Math.max(0, dist2(v.x, v.z, x, z) - v.spec.L * 0.3); if (d < bd) { bd = d; b = v; } }
    return b;
  }
  /** Clear spot beside a car for someone stepping out. */
  exitSpot(v: Vehicle, side = -1): { x: number; z: number } {
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), w = v.spec.W / 2 + 0.75;
    // The driver sits on the left, which is +x in the car's frame when it faces the camera.
    for (const [a, b] of [[-side, 0], [side, 0], [0, -1], [0, 1]]) {
      const x = v.x + cy * a * w + sy * b * (v.spec.L / 2 + 0.8), z = v.z - sy * a * w + cy * b * (v.spec.L / 2 + 0.8), dx = x - v.x, dz = z - v.z, l = Math.hypot(dx, dz);
      if (!this.g.phys.ray(v.x, 1, v.z, dx / l, 0, dz / l, l + 0.4, GROUP.STATIC | GROUP.CAR, v.body)) return { x, z };
    }
    return { x: v.x + cy * w, z: v.z - sy * w };
  }
}
