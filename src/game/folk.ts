import { clamp, damp, dist2, wrapAngle } from '../core';
import { Actor } from './actor';
import { TOWNSPEOPLE, castIndex } from './cast';
import type { Game } from './game';
import type { Vehicle } from './vehicle';
import { isLand } from '../world/path';

const CROWD = 36;

/** Townspeople. Each one runs a single small state at a time over the pavement graph. */
export class Folk {
  npcs: Actor[] = [];
  story: Actor[] = [];
  private t = 0;
  constructor(private g: Game) {}

  *people(): Generator<Actor> { yield* this.npcs; yield* this.story; yield* this.g.missions?.goons ?? []; yield* this.g.law.officers; yield this.g.player; }

  spawn(x: number, z: number, cast = castIndex(this.g.rng.pick(TOWNSPEOPLE))): Actor {
    const a = new Actor(cast, x, z, 'npc'); a.pace = this.g.rng.range(1.25, 1.85);
    this.npcs.push(a); return a;
  }
  private populate(near: boolean) {
    const g = this.g, peds = g.isl.nav.peds, near2 = g.isl.nav.pedsNear(g.focusX, g.focusZ);
    if (near2.length) for (let k = 0; k < 14; k++) {
      const i = g.rng.pick(near2), p = peds[i], d = g.distTo(p.x, p.z);
      if (d > 72 || (!near && g.onScreen(p.x, p.z, 2) && !p.door)) continue;
      const a = this.spawn(p.x, p.z);
      a.prev = i; a.node = g.rng.pick(p.links).to;
      if (!near && p.door) { a.state = 'inside'; a.hidden = true; a.node = i; a.timer = g.rng.range(0.5, 6); }
      return;
    }
  }
  seed() { for (let i = 0; i < 200 && this.npcs.length < CROWD; i++) this.populate(true); }

  // ---------- state changes ----------
  scare(x: number, z: number, r: number) {
    for (const a of this.npcs) {
      if (a.state === 'down' || a.hidden || a.script) continue;
      const d = dist2(a.x, a.z, x, z);
      if (d > r) continue;
      if (a.state !== 'flee' && a.state !== 'cower') { if (this.g.rng.chance(0.2)) this.g.audio.yelp(this.g.distTo(a.x, a.z)); a.state = d < 6 && this.g.rng.chance(0.25) ? 'cower' : 'flee'; a.node = -1; }
      a.fearX = x; a.fearZ = z; a.timer = this.g.rng.range(7, 12);
    }
  }
  /** Someone abandons their car and runs. */
  bail(v: Vehicle): Actor | null {
    if (v.driver < 0) return null;
    const p = this.g.fleet.exitSpot(v), cast = v.driver;
    v.driver = -1; v.role = 'idle';
    const a = this.spawn(p.x, p.z, cast);
    a.state = 'flee'; a.fearX = v.x; a.fearZ = v.z; a.timer = 10;
    return a;
  }
  hurt(a: Actor, n: number, byPlayer: boolean, how: 'punch' | 'gun' | 'car' | 'blast') {
    const g = this.g;
    if (a.dead || (a.script && a.kind === 'story')) return;
    if (a === g.player) { g.hurtPlayer(n); return; }
    a.health -= n; a.hurtT = 0.12;
    if (how !== 'blast') g.fx.blood(a.x, 1, a.z, how === 'punch' ? 2 : 6);
    if (byPlayer && !(how === 'car' && n < 33 && a.health > 0)) g.law.crime(a.kind === 'cop' ? 'hitCop' : how === 'punch' ? 'punch' : how === 'car' ? 'runOver' : 'shoot', a.x, a.z, a);
    if (a.health <= 0) {
      a.state = 'down'; a.dead = true; a.downT = 0; a.hidden = false;
      if (byPlayer) { g.law.crime(a.kind === 'cop' ? 'killCop' : 'kill', a.x, a.z, a); g.drop(a.x, a.z, a.kind === 'cop' ? 'ammo' : 'cash'); }
    }
 if (a.dead && g.missions.goons.includes(a)) g.hud.toast(`${g.missions.goons.filter((q) => !q.dead).length} LEFT`);
    this.scare(a.x, a.z, how === 'punch' ? 12 : 28);
    if (a.kind === 'npc' && !a.dead) { a.state = 'flee'; a.timer = 9; a.node = -1; a.fearX = byPlayer ? g.player.x : a.x; a.fearZ = byPlayer ? g.player.z : a.z; }
  }

  // ---------- the brain ----------
  private brain(a: Actor, dt: number) {
    const g = this.g, peds = g.isl.nav.peds;
    a.timer -= dt;
    switch (a.state) {
      case 'inside':
        a.vx = a.vz = 0;
        if (a.timer <= 0) { a.hidden = false; a.prev = a.node; a.node = peds[a.node].links[0].to; a.state = 'walk'; }
        return;
      case 'enter':
        a.vx = a.vz = 0;
        if (a.timer <= 0) { a.state = 'inside'; a.hidden = true; a.timer = g.rng.range(4, 18); }
        return;
      case 'cower': a.vx = a.vz = 0; if (a.timer <= 0) { a.state = 'walk'; a.node = -1; } return;
      case 'stand': a.vx = a.vz = 0; return;
      case 'dodge':
        a.vx = a.dodgeX; a.vz = a.dodgeZ;
        if (a.timer <= 0) { a.state = 'walk'; }
        return;
      case 'flee': {
        if (a.timer <= 0) { a.state = 'walk'; a.node = -1; return; }
        if (a.node < 0) a.node = this.awayNode(a);
        const p = peds[a.node];
        if (!p || dist2(a.x, a.z, p.x, p.z) < 1) { const from = a.node; a.node = this.away(from, a); a.prev = from; }
        this.steer(a, 5.2);
        return;
      }
      case 'walk': case 'cross': {
        if (a.node < 0) { a.node = g.isl.nav.nearestPed(a.x, a.z, 60); if (a.node < 0) return; }
        const p = peds[a.node];
        if (dist2(a.x, a.z, p.x, p.z) < 0.7) {
          if (p.door) { a.state = 'enter'; a.timer = 0.35; a.yaw = p.door.yaw + Math.PI; if (g.distTo(a.x, a.z) < 14) g.audio.door(); return; }
          const o = p.links.filter((l) => l.to !== a.prev), pick = g.rng.weighted(o.length ? o : p.links, (l) => (peds[l.to].door ? 0.25 : l.cross ? 0.7 : 1));
          a.prev = a.node; a.node = pick.to; a.state = pick.cross ? 'cross' : 'walk';
          a.timer = 0;
        }
        this.steer(a, a.state === 'cross' ? 2.5 : a.pace);
        this.watch(a);
        return;
      }
    }
  }
  private steer(a: Actor, sp: number) {
    const p = this.g.isl.nav.peds[a.node]; if (!p) return;
    const dx = p.x - a.x, dz = p.z - a.z, l = Math.hypot(dx, dz) || 1;
    // Keep to one side of the pavement so two-way foot traffic passes cleanly.
    const off = l > 2 ? 0.5 : 0;
    a.vx = ((dx - dz / l * off) / l) * sp; a.vz = ((dz + dx / l * off) / l) * sp;
  }
  /** Leap clear of a car about to pass through this spot. */
  private watch(a: Actor) {
    for (const v of this.g.fleet.list) {
      if (v.speed < 5) continue;
      const dx = a.x - v.x, dz = a.z - v.z; if (Math.abs(dx) > 13 || Math.abs(dz) > 13) continue;
      const ux = v.vx / v.speed, uz = v.vz / v.speed, f = dx * ux + dz * uz, s = dx * uz - dz * ux;
      if (f > 0 && f < v.speed * 0.8 + 1 && Math.abs(s) < v.spec.W / 2 + 0.8) {
        const k = s >= 0 ? 1 : -1; a.dodgeX = uz * k * 5.6; a.dodgeZ = -ux * k * 5.6; a.state = 'dodge'; a.timer = 0.42;
        if (this.g.rng.chance(0.3)) this.g.audio.yelp(this.g.distTo(a.x, a.z));
        return;
      }
    }
  }
  private away(i: number, a: Actor): number {
    const n = this.g.isl.nav.peds[i]; let b = -1, bd = -1;
    for (const l of n?.links ?? []) { const p = this.g.isl.nav.peds[l.to]; if (p.door) continue; const d = dist2(p.x, p.z, a.fearX, a.fearZ) - (l.to === a.prev ? 6 : 0); if (d > bd) { bd = d; b = l.to; } }
    return b;
  }
  private awayNode(a: Actor): number {
    let b = -1, bs = -1e9;
    this.g.isl.nav.peds.forEach((p, i) => { if (p.door) return; const d = dist2(p.x, p.z, a.x, a.z); if (d > 22) return; const s = dist2(p.x, p.z, a.fearX, a.fearZ) - d * 0.8; if (s > bs) { bs = s; b = i; } });
    return b;
  }

  /** Shared body update: knockback, cars running people down, walls and falling over. */
  body(a: Actor, dt: number, solid: boolean) {
    const g = this.g;
    a.hurtT = Math.max(0, a.hurtT - dt); a.cool -= dt; a.punchT = Math.max(0, a.punchT - dt);
    if (a.dead || a.state === 'down') { a.downT += dt; a.vx = damp(a.vx, 0, 6, dt); a.vz = damp(a.vz, 0, 6, dt); a.x += a.vx * dt; a.z += a.vz * dt; return; }
    if (a.hidden || a.vehicle) return;
    if (a.knock > 0) a.knock -= dt;
    const nx = a.x + a.vx * dt, nz = a.z + a.vz * dt;
    if (solid || a.knock > 0) { const r = g.phys.slide(a.x, a.z, a.vx * dt, a.vz * dt); a.stuck = dist2(r.x, r.z, a.x, a.z) < Math.hypot(a.vx, a.vz) * dt * 0.3 && Math.hypot(a.vx, a.vz) > 0.5 ? a.stuck + dt : 0; if (a.kind === 'player' || a.kind === 'cop' || isLand(r.x, r.z)) { a.x = r.x; a.z = r.z; } }
    else if (isLand(nx, nz)) { a.x = nx; a.z = nz; } else a.node = -1;
    if (Math.hypot(a.vx, a.vz) > 0.2 && a.knock <= 0) { const w = Math.atan2(a.vx, a.vz); a.yaw += wrapAngle(w - a.yaw) * Math.min(1, dt * 14); }
    a.move(dt);
    for (const v of g.fleet.list) {
      if (Math.abs(v.x - a.x) > 6 || Math.abs(v.z - a.z) > 6 || !v.contains(a.x, a.z, 0.3)) continue;
      if (v.speed > 3.6 && a.knock <= 0) {
        const mine = v === g.car;
        a.knock = 0.45; a.vx = v.vx * 0.75 + (a.x - v.x) * 1.5; a.vz = v.vz * 0.75 + (a.z - v.z) * 1.5;
        g.audio.punch(true); if (mine) g.fx.kick(3);
        this.hurt(a, v.speed * (a.kind === 'player' ? 2.2 : 5.4), mine, 'car');
      } else if (a.kind !== 'player') { const dx = a.x - v.x, dz = a.z - v.z, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), s = Math.sign(dx * cy - dz * sy) || 1; a.x += cy * s * dt * 3; a.z -= sy * s * dt * 3; }
      break;
    }
  }

  update(dt: number) {
    const g = this.g;
    if ((this.t -= dt) <= 0) {
      this.t = 0.2;
      if (this.npcs.length < CROWD) this.populate(false);
      this.npcs = this.npcs.filter((a) => a.script || !((g.distTo(a.x, a.z) > 88 && !a.vehicle) || (a.dead && a.downT > 28 && !g.onScreen(a.x, a.z, 2))));
    }
    for (const a of this.npcs) { if (!a.dead && !a.script) this.brain(a, dt); this.body(a, dt, a.state === 'dodge' || a.script); }
    for (const a of this.story) this.body(a, dt, true);
    void clamp;
  }
}
