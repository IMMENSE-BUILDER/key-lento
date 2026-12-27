import { clamp, dist2 } from '../core';
import { Actor } from './actor';
import { LAW, castIndex } from './cast';
import type { Game } from './game';
import type { Vehicle } from './vehicle';
import { isLand } from '../world/path';

/** Point value of each crime. Twelve points is one star. */
export const CRIMES = { punch: 12, gunfire: 5, steal: 22, runOver: 16, shoot: 6, kill: 34, explode: 40, ramCop: 14, hitCop: 38, killCop: 70, knock: 0 } as const;
export type Crime = keyof typeof CRIMES;
export const STAR_AT = [0, 12, 45, 100, 180, 290, 430];
const FELONY: Crime[] = ['steal', 'shoot', 'kill', 'explode', 'hitCop', 'killCop'];
const UNITS = [0, 1, 2, 3, 4, 5, 6];

interface Unit { v: Vehicle; crew: number[]; out: Actor[]; route: { x: number; z: number }[]; t: number; stuck: number; swat: boolean }

export class Law {
  points = 0; stars = 0; seen = false; unseen = 0; blink = false; bust = 0; felonies = 0;
  officers: Actor[] = [];
  units: Unit[] = [];
  lastX = 0; lastZ = 0;
  private spawnT = 0; private gunT = 0; private sight = 0;
  constructor(private g: Game) {}

  /** A crime only counts when a townsperson or an officer can actually see it. */
  crime(c: Crime, x: number, z: number, victim?: Actor): boolean {
    const g = this.g;
    if (g.over || g.missions.lawless) return false;
    if (c === 'gunfire') { if (g.time < this.gunT) return false; this.gunT = g.time + 0.8; }
    const cop = this.officers.some((o) => !o.dead && dist2(o.x, o.z, x, z) < 34 && g.phys.sees(o.x, o.z, x, z)) || this.units.some((u) => !u.v.dead && dist2(u.v.x, u.v.z, x, z) < 34);
    const civ = !cop && (g.folk.npcs.some((n) => n !== victim && !n.dead && !n.hidden && dist2(n.x, n.z, x, z) < (c === 'gunfire' ? 28 : 21) && g.phys.sees(n.x, n.z, x, z)) || g.fleet.list.some((v) => v.role === 'traffic' && dist2(v.x, v.z, x, z) < 18));
    if (!cop && !civ) return false;
    if (FELONY.includes(c)) this.felonies++;
    this.add(CRIMES[c]);
    return true;
  }
  add(n: number) {
    if (n <= 0) return;
    this.points += n;
    let s = this.stars; while (s < 6 && this.points >= STAR_AT[s + 1]) s++;
    if (s > this.stars) { this.stars = s; this.g.audio.star(); }
    this.unseen = 0; this.blink = false; this.lastX = this.g.player.x; this.lastZ = this.g.player.z;
  }
  setStars(n: number) { this.stars = n; this.points = STAR_AT[n]; this.unseen = 0; this.blink = false; this.lastX = this.g.focusX; this.lastZ = this.g.focusZ; }
  clear() { this.stars = 0; this.points = 0; this.unseen = 0; this.blink = false; this.bust = 0; this.felonies = 0; }
  reset() { this.clear(); for (const u of this.units) this.g.fleet.remove(u.v); this.units = []; this.officers = []; }
  lostUnit(v: Vehicle) { const u = this.units.find((q) => q.v === v); if (u) { u.crew = []; } }
  get siren() { let k = 0; for (const u of this.units) if (u.v.siren) k = Math.max(k, clamp(1 - this.g.distTo(u.v.x, u.v.z) / 80, 0, 1)); return k; }

  private dispatch() {
    const g = this.g, alive = this.units.filter((u) => !u.v.dead && (u.crew.length || u.out.some((o) => !o.dead))).length;
    if (alive >= UNITS[this.stars]) return;
    const q = g.isl.nav.randomLaneNear(g.focusX, g.focusZ, this.stars > 3 ? 40 : 52, 105, g.rng); if (!q) return;
    const o = g.isl.nav.laneAt(q.lane, q.t, { x: 0, z: 0, yaw: 0 });
    if (g.onScreen(o.x, o.z, 5) || g.fleet.list.some((v) => dist2(v.x, v.z, o.x, o.z) < 7)) return;
    const swat = this.stars >= 4 && g.rng.chance(this.stars === 6 ? 0.7 : 0.45), v = g.fleet.spawn(swat ? 'swat' : 'police', o.x, o.z, o.yaw);
    v.role = 'police'; v.siren = true; v.owned = true;
    const pick = () => castIndex(swat ? LAW.swat : g.rng.chance(0.5) ? LAW.cop : LAW.cop2);
    v.driver = pick();
    this.units.push({ v, crew: swat ? [v.driver, pick(), pick()] : [v.driver, pick()], out: [], route: [], t: 0, stuck: 0, swat });
  }
  private deploy(u: Unit) {
    const g = this.g;
    u.v.driver = -1; u.v.throttle = 0; u.v.brake = 1; u.v.steer = 0;
    u.crew.forEach((c, i) => {
      const p = g.fleet.exitSpot(u.v, i % 2 ? 1 : -1), a = new Actor(c, p.x + i * 0.2, p.z, 'cop', u.swat ? 130 : 75);
      a.state = 'chase'; a.weapon = this.stars < 2 ? 'fists' : u.swat ? 'rifle' : this.stars >= 3 && i ? 'smg' : 'pistol'; a.cool = g.rng.range(0.4, 1); a.pace = u.swat ? 5 : 5.5;
      this.officers.push(a); u.out.push(a);
    });
    u.crew = []; g.audio.door();
  }

  private driveUnit(u: Unit, dt: number) {
    const g = this.g, v = u.v, tx = g.focusX, tz = g.focusZ, d = dist2(v.x, v.z, tx, tz), tgt = g.car?.speed ?? 0;
    if (!u.crew.length) { v.throttle = 0; v.brake = 1; if (this.stars && g.car && g.car.speed > 7 && d > 16) this.reboard(u); return; }
    if (v.dead) return;
    if (d < (g.car ? 8 : 13) && tgt < 4 && v.speed < 9) { if (v.speed < 2.5) this.deploy(u); else { v.throttle = 0; v.brake = 1; } return; }
    if ((u.t -= dt) <= 0) { u.t = 0.8; u.route = d > 26 ? g.isl.nav.route(v.x, v.z, tx, tz) : []; }
    while (u.route.length && dist2(v.x, v.z, u.route[0].x, u.route[0].z) < 11) u.route.shift();
    let ax = tx, az = tz, sp = clamp(8 + d * 0.75, 9, v.spec.vmax);
    if (u.route.length) { ax = u.route[0].x; az = u.route[0].z; const q = dist2(v.x, v.z, ax, az); sp = Math.min(v.spec.vmax * 0.8, u.route.length > 1 ? 10 + q * 0.45 : 26); }
    else if (g.car) { ax += g.car.vx * 0.35; az += g.car.vz * 0.35; }
    // Whiskers: swing around walls and parked cars.
    if (v.reverse <= 0) for (const s of [0, 0.42, -0.42]) {
      const y = v.yaw + s, L = 4.5 + v.speed * 0.4, h = g.phys.ray(v.x, 1, v.z, Math.sin(y), 0, Math.cos(y), L, 1, v.body);
      if (h && d > 9) { const k = (s > 0 ? -1 : 1) * (1 - h.timeOfImpact / L) * 14; ax += Math.cos(v.yaw) * k; az -= Math.sin(v.yaw) * k; sp = Math.min(sp, 6 + h.timeOfImpact * 1.6); }
    }
    v.driveTo(ax, az, sp);
    v.reverse = Math.max(0, v.reverse - dt);
    if (v.speed < 0.8) { if ((u.stuck += dt) > 1.4) { u.stuck = 0; v.reverse = 1.1; } } else u.stuck = Math.max(0, u.stuck - dt);
  }
  private reboard(u: Unit) {
    const near = u.out.filter((o) => !o.dead && dist2(o.x, o.z, u.v.x, u.v.z) < 9 && !this.g.onScreen(o.x, o.z, -14) || (!o.dead && dist2(o.x, o.z, u.v.x, u.v.z) < 3.2));
    for (const o of u.out) if (!o.dead && !near.includes(o)) { const dx = u.v.x - o.x, dz = u.v.z - o.z, l = Math.hypot(dx, dz) || 1; o.vx = (dx / l) * 5.5; o.vz = (dz / l) * 5.5; o.timer = 0.3; }
    if (!near.length || u.v.health <= 0) return;
    for (const o of near) { u.crew.push(o.cast); u.out.splice(u.out.indexOf(o), 1); this.officers.splice(this.officers.indexOf(o), 1); }
    u.v.driver = u.crew[0];
  }

  private officer(a: Actor, dt: number) {
    const g = this.g, p = g.player, d = dist2(a.x, a.z, g.focusX, g.focusZ), clear = d < 45 && g.phys.sees(a.x, a.z, g.focusX, g.focusZ);
    a.timer -= dt;
    if (a.timer > 0) { a.aiming = false; return; }
    if (!this.stars) { a.vx = a.vz = 0; a.aiming = false; return; }
    const lethal = this.stars >= 2;
    if (lethal && a.weapon === 'fists') a.weapon = 'pistol';
    const tx = this.seen ? g.focusX : this.lastX, tz = this.seen ? g.focusZ : this.lastZ, dx = tx - a.x, dz = tz - a.z, l = Math.hypot(dx, dz) || 1;
    a.aiming = lethal && clear && d < 24; a.aimYaw = Math.atan2(g.focusX - a.x, g.focusZ - a.z);
    const hold = lethal && clear && d < 11 && !g.arrestable;
    let sp = hold ? 0 : lethal && a.aiming ? 3.2 : a.pace;
    if (l < 1.1) sp = 0;
    let ux = dx / l, uz = dz / l;
    if (a.stuck > 0.25) { const s = a.cast % 2 ? 1 : -1; [ux, uz] = [ux * 0.2 - uz * s, uz * 0.2 + ux * s]; }
    a.vx = ux * sp; a.vz = uz * sp;
    if (hold) a.yaw = a.aimYaw;
    if (a.aiming && a.cool <= 0 && !p.dead) { a.cool = g.combat.fire(a, a.aimYaw + g.rng.range(-0.1, 0.1) * (g.car ? 1.2 : 1), a.weapon, false) * g.rng.range(2.4, 5.5) * (this.stars >= 5 ? 0.6 : 1); }
  }

  update(dt: number) {
    const g = this.g;
    if ((this.sight -= dt) <= 0) {
      this.sight = 0.15;
      this.seen = !g.player.hidden && (this.officers.some((o) => !o.dead && dist2(o.x, o.z, g.focusX, g.focusZ) < 46 && g.phys.sees(o.x, o.z, g.focusX, g.focusZ)) || this.units.some((u) => u.crew.length > 0 && !u.v.dead && dist2(u.v.x, u.v.z, g.focusX, g.focusZ) < 46 && g.phys.sees(u.v.x, u.v.z, g.focusX, g.focusZ)));
    }
    if (this.stars) {
      if (this.seen) { this.unseen = 0; this.lastX = g.focusX; this.lastZ = g.focusZ; } else this.unseen += dt;
      // Six stars never cool down: the hunt ends only in death or arrest.
      const relentless = this.stars === 6, need = 9 + this.stars * 4;
      this.blink = !relentless && this.unseen > 4;
      if (!relentless && this.unseen > need) { this.clear(); g.hud.toast('YOU LOST THE LAW'); }
      if ((this.spawnT -= dt) <= 0) { this.spawnT = 0.35; if (!this.blink) this.dispatch(); }
    }
    for (const u of [...this.units]) {
      if (this.stars) { if (!u.v.dead) { u.v.siren = true; this.driveUnit(u, dt); } }
      else { u.v.siren = false; if (u.crew.length && !u.v.dead) g.fleet.followLane(u.v, dt, true); else { u.v.throttle = 0; u.v.brake = 1; } }
      const far = g.distTo(u.v.x, u.v.z);
      if (far > (this.stars ? 125 : 70) || (!this.stars && !g.onScreen(u.v.x, u.v.z, 6))) { if (!u.v.dead && u.v !== g.car) g.fleet.remove(u.v); this.units.splice(this.units.indexOf(u), 1); for (const o of u.out) if (!g.onScreen(o.x, o.z, 2)) this.officers = this.officers.filter((q) => q !== o); }
      else if (u.v === g.car) { this.units.splice(this.units.indexOf(u), 1); }
    }
    for (const a of this.officers) { if (!a.dead) this.officer(a, dt); g.folk.body(a, dt, true); if (!isLand(a.x, a.z) && !a.dead) { a.vx = a.vz = 0; a.y = -1.1; a.swim = true; } else { a.y = 0; a.swim = false; } }
    this.officers = this.officers.filter((a) => g.distTo(a.x, a.z) < 95 && !(a.dead && a.downT > 24) && (this.stars > 0 || g.onScreen(a.x, a.z, 3)));
    // Arrest: an officer beside a player who is standing still, or parked, makes the collar.
    let k = 0;
    if (this.stars && g.arrestable && !g.over) for (const o of this.officers) if (!o.dead) { const d = dist2(o.x, o.z, g.focusX, g.focusZ), r = g.car ? 3 : 1.7; if (d < r) k = Math.max(k, g.car ? (g.playerStill ? 0.45 : 0) : g.playerStill ? 1.5 : this.stars === 1 ? 1.1 : 0.35); }
    this.bust = clamp(this.bust + (k ? k * dt : -dt * 1.5), 0, 1);
    if (this.bust >= 1) g.bustPlayer();
  }
}
