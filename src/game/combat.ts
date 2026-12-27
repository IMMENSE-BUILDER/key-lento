import { dist2, wrapAngle } from '../core';
import { Actor } from './actor';
import type { Game } from './game';
import { GROUP } from './physics';
import { WEAPONS, WeaponId } from './weapons';
import type { Vehicle } from './vehicle';

export class Combat {
  constructor(private g: Game) {}

  punch(a: Actor, yaw: number): number {
    const g = this.g, w = WEAPONS.fists;
    a.punchT = 0.26; a.yaw = yaw;
    let best: Actor | null = null, bd = w.range;
    for (const o of g.folk.people()) {
      if (o === a || o.dead || o.hidden || o.vehicle) continue;
      const d = dist2(o.x, o.z, a.x, a.z);
      if (d < bd && Math.abs(wrapAngle(Math.atan2(o.x - a.x, o.z - a.z) - yaw)) < 1.1) { bd = d; best = o; }
    }
    if (best) {
      best.knock = 0.16; best.vx = Math.sin(yaw) * 5; best.vz = Math.cos(yaw) * 5;
      g.folk.hurt(best, w.damage, a === g.player, 'punch');
      g.audio.punch(true); if (a === g.player) { g.fx.kick(2.5); g.hitMark(best.dead); }
    } else {
      const v = g.fleet.nearest(a.x + Math.sin(yaw), a.z + Math.cos(yaw), 0.9);
      if (v && a === g.player) { g.audio.crash(0.2, 0); g.fx.sparks(a.x + Math.sin(yaw), 0.9, a.z + Math.cos(yaw), 2); if (!v.active) g.fleet.damage(v, 2.5, true); }
      else g.audio.punch(false);
    }
    return w.rate;
  }

  /** Hitscan shot. Returns the delay before the next one. */
  fire(a: Actor, yaw: number, id: WeaponId, byPlayer: boolean, from?: Vehicle): number {
    const g = this.g, w = WEAPONS[id];
    if (id === 'fists') return this.punch(a, yaw);
    const reach = from ? 1.5 : id === 'pistol' ? 0.8 : 1.1, ox = (from ? from.x : a.x) + Math.sin(yaw) * reach, oz = (from ? from.z : a.z) + Math.cos(yaw) * reach, y = 1.05;
    g.fx.muzzle(ox, y + 0.25, oz, yaw, id === 'shotgun' ? 1.6 : 1); g.fx.casing(a.x, a.z);
    g.audio.gun(id, byPlayer ? 0 : g.distTo(ox, oz));
    if (byPlayer) { g.fx.kick(w.kick); g.law.crime('gunfire', ox, oz); g.folk.scare(ox, oz, 26); }
    let struck = false, killed = false;
    for (let i = 0; i < w.pellets; i++) {
      const q = yaw + g.rng.range(-1, 1) * w.spread * (byPlayer ? 1 : 1.5), dx = Math.sin(q), dz = Math.cos(q);
      const wall = g.phys.ray(ox, y, oz, dx, 0, dz, w.range, GROUP.STATIC | GROUP.CAR, from?.body);
      let t = wall ? wall.timeOfImpact : w.range, hit: Actor | null = null;
      for (const o of g.folk.people()) {
        if (o === a || o.dead || o.hidden || o.vehicle || (!byPlayer && o.kind === 'cop')) continue;
        const rx = o.x - ox, rz = o.z - oz, f = rx * dx + rz * dz;
        if (f > -0.2 && f < t && Math.abs(rx * dz - rz * dx) < 0.62) { t = f; hit = o; }
      }
      const hx = ox + dx * t, hz = oz + dz * t;
      if (i % 2 === 0) g.fx.tracer(ox, y + 0.25, oz, hx, y + 0.1, hz, byPlayer ? [1, 0.92, 0.6] : [1, 0.7, 0.5]);
      if (hit) { hit.knock = 0.07; hit.vx = dx * 4; hit.vz = dz * 4; g.folk.hurt(hit, w.damage * (byPlayer ? 1 : 0.34), byPlayer, 'gun'); struck = true; killed ||= hit.dead; g.audio.punch(true); }
      else if (wall) {
        const v = g.fleet.list.find((c) => c.collider.handle === wall.collider.handle);
        if (v) { g.fx.sparks(hx, y, hz, 4); g.fleet.damage(v, w.damage * (byPlayer ? 0.42 : 0.2), byPlayer); v.body.applyImpulse({ x: dx * 260, y: 0, z: dz * 260 }, true); struck = true; if (g.rng.chance(0.4)) g.audio.crash(0.12, g.distTo(hx, hz)); if (v === g.car && !byPlayer && g.rng.chance(0.4)) g.hurtPlayer(w.damage * 0.12); }
        else g.fx.chips(hx, y, hz);
      }
    }
    if (byPlayer && struck) g.hitMark(killed);
    return w.rate;
  }
}
