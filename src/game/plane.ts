import * as THREE from 'three';
import { clamp, damp } from '../core';
import { worldMaterial } from '../render/pipeline';
import { Geo } from '../world/builder';
import { CHAIN_END, P, isLand, toSD } from '../world/path';
import type { Game } from './game';

const CRUISE = 16.5, WATER = -1.2;
interface Parcel { x: number; y: number; z: number; vx: number; vy: number; vz: number; mesh: THREE.Mesh; spin: number }

/** A seaplane that drives like a car: throttle and steering only, altitude looks after itself. */
export class Seaplane {
  x = 0; z = 0; yaw = 0; alt = 0; speed = 0; throttle = 0; occupied = false;
  parcels: Parcel[] = [];
  readonly group = new THREE.Group();
  private prop: THREE.Mesh; private bank = 0; private pitch = 0; private box: THREE.BufferGeometry; private mat = worldMaterial(0xb8382c);

  constructor(private g: Game) {
    const q = new Geo(); q.at(0, 0, 0);
    const RED = 100, P = { paint: true }, CREAM = 0xf6ead0, GREY = 0xa9a8b4, DARK = 0x2a2734, GLASS = 0x22405a;
    q.box(0, 1.5, 1.6, 1.3, 1.35, 3.4, RED, P, { w: 1.15, l: 3.3 });
    q.poly([[-0.65, 1.5, -0.1], [-0.2, 2.1, -4.6], [-0.2, 2.5, -4.6], [-0.58, 2.85, -0.1]], RED, P); q.poly([[0.65, 1.5, -0.1], [0.2, 2.1, -4.6], [0.2, 2.5, -4.6], [0.58, 2.85, -0.1]], RED, P);
    q.poly([[-0.58, 2.85, -0.1], [0.58, 2.85, -0.1], [0.2, 2.5, -4.6], [-0.2, 2.5, -4.6]], RED, P); q.poly([[-0.65, 1.5, -0.1], [0.65, 1.5, -0.1], [0.2, 2.1, -4.6], [-0.2, 2.1, -4.6]], 0x7d2822);
    q.box(0, 1.6, 3.6, 1.1, 1.05, 0.7, GREY, {}, { w: 0.95 }); q.box(0, 2.85, 0.9, 1.1, 0.5, 1.7, GLASS, {}, { w: 1, l: 1.3 });
    // High wing with cream panels and red tips.
    q.box(0, 3.35, 0.9, 11.6, 0.16, 1.75, CREAM); for (const e of [-1, 1]) { q.box(e * 5.4, 3.36, 0.9, 1.3, 0.18, 1.78, RED, P); q.box(e * 2.6, 3.52, 0.6, 1.1, 0.02, 0.9, 0xd9c39a); q.box(e * 1.6, 2.1, 1, 0.12, 1.3, 0.12, GREY, {}, { dx: e * 1.2 }); }
    q.box(0, 3.52, 0.9, 0.8, 0.03, 0.9, GLASS);
    q.box(0, 2.4, -4.3, 4, 0.12, 1.1, CREAM); for (const e of [-1, 1]) q.box(e * 1.7, 2.41, -4.3, 0.6, 0.13, 1.12, RED, P); q.box(0, 2.4, -4.35, 0.14, 1.5, 1.1, RED, P, { l: 0.6, dz: -0.2 });
    for (const e of [-1, 1]) { q.box(e * 1.25, 0.1, 0.5, 0.62, 0.55, 5.2, GREY, {}, { w: 0.7, l: 5.6, color: 0xc9c8d2 }); q.poly([[e * 1.25 - 0.3, 0.1, 3.1], [e * 1.25 + 0.3, 0.1, 3.1], [e * 1.25, 0.62, 4], [e * 1.25, 0.62, 4]], GREY); for (const z of [1.7, -0.4]) q.box(e * 1.25, 0.6, z, 0.1, 1, 0.1, DARK, {}, { dx: -e * 0.7 }); }
    this.group.add(new THREE.Mesh(q.build(), this.mat));
    const p = new Geo(); p.at(0, 0, 0); p.box(0, -1.05, 0, 0.16, 2.1, 0.06, 0xe8c04a); p.box(0, -0.13, 0.03, 0.26, 0.26, 0.2, DARK);
    this.prop = new THREE.Mesh(p.build(), this.mat); this.prop.position.set(0, 2.1, 4.05); this.group.add(this.prop);
    const b = new Geo(); b.at(0, 0, 0); b.box(0, -0.5, 0, 1.2, 0.9, 1.2, 0xf6efe1); b.box(0, -0.12, 0, 1.24, 0.2, 1.24, 0xe2508a); b.box(0, 0.4, 0, 0.3, 0.2, 0.3, 0xe2508a);
    this.box = b.build();
    g.pipe.scene.add(this.group);
    this.reset();
  }
  reset(at = 'plane') { const p = this.g.isl.places[at]; this.x = p.x; this.z = p.z; this.yaw = p.yaw; this.alt = 0; this.speed = 0; this.throttle = 0; this.occupied = false; this.bank = this.pitch = 0; }
  get flying() { return this.alt > 1; }

  update(dt: number, steer: number, gas: number) {
    if (!this.occupied) { this.speed = damp(this.speed, 0, 1.5, dt); if (this.alt > 0) this.alt = Math.max(0, this.alt - 5 * dt); }
    else {
      const over = isLand(this.x, this.z);
      this.throttle = clamp(this.throttle + gas * dt * 0.9, 0, 1);
      if (gas < 0 && !this.flying) this.throttle = Math.max(0, this.throttle - dt * 2);
      const want = this.throttle * 28;
      this.speed = damp(this.speed, this.flying && over ? Math.max(want, 15.6) : want, 0.9, dt);
      this.yaw -= steer * dt * 1.25 * clamp(this.speed / 9, 0, 1);
      const q = toSD(this.x, this.z), hub = P(Math.max(60, Math.min(CHAIN_END - 60, q.s)), 0), far = Math.hypot(this.x - hub.x, this.z - hub.z);
      if (far > 480) { const home = Math.atan2(hub.x - this.x, hub.z - this.z); this.yaw += Math.atan2(Math.sin(home - this.yaw), Math.cos(home - this.yaw)) * dt * 1.6; }
      // Enough speed lifts off by itself; easing back over water settles it down again.
      const target = this.speed > 14.5 ? CRUISE : over ? 11 : 0, climb = target > this.alt ? 7 : 5.5, was = this.alt;
      this.alt += clamp(target - this.alt, -climb * dt, climb * dt);
      if (was > 0.4 && this.alt <= 0.4) { this.g.fx.splash(this.x, this.z, 26); this.g.audio.splash(); this.g.fx.kick(3); }
      this.pitch = damp(this.pitch, clamp((target - this.alt) * 0.03, -0.16, 0.2), 3, dt);
    }
    const nx = this.x + Math.sin(this.yaw) * this.speed * dt, nz = this.z + Math.cos(this.yaw) * this.speed * dt;
    const bump = this.alt < 2.2 && [[0, 5], [3.5, 1], [-3.5, 1], [0, -4]].some(([a, b]) => isLand(nx + Math.cos(this.yaw) * a + Math.sin(this.yaw) * b, nz - Math.sin(this.yaw) * a + Math.cos(this.yaw) * b)) && isLand(nx + Math.sin(this.yaw) * 5, nz + Math.cos(this.yaw) * 5);
    if (bump) { if (this.speed > 4) { this.g.audio.crash(0.4); this.g.fx.kick(4); } this.speed = 0; this.throttle = 0; } else { this.x = nx; this.z = nz; }
    if (this.alt < 0.5 && this.speed > 4 && Math.random() < 0.5) this.g.fx.splash(this.x - Math.sin(this.yaw) * 3, this.z - Math.cos(this.yaw) * 3, 1);
    this.bank = damp(this.bank, steer * 0.42 * (this.flying ? 1 : 0.15), 4, dt);
    this.group.position.set(this.x, WATER + this.alt + (this.flying ? 0 : Math.sin(this.g.time * 1.6) * 0.06), this.z);
    this.group.rotation.set(-this.pitch, this.yaw, this.bank, 'YXZ');
    this.prop.rotation.z += (this.occupied ? 14 + this.speed * 1.4 : 0) * dt;
    for (let i = this.parcels.length - 1; i >= 0; i--) {
      const p = this.parcels[i];
      p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.spin += dt * 3;
      p.mesh.position.set(p.x, p.y, p.z); p.mesh.rotation.set(p.spin, p.spin * 0.6, 0);
      const ground = isLand(p.x, p.z) ? 0.5 : -1;
      if (p.y <= ground) {
        this.parcels.splice(i, 1); this.g.pipe.scene.remove(p.mesh);
        if (ground > 0) { this.g.fx.sugar(p.x, 0.6, p.z); this.g.audio.punch(true); } else { this.g.fx.splash(p.x, p.z, 22); this.g.audio.splash(); }
        this.g.missions.onParcel(p.x, p.z);
      }
    }
  }
  /** Parcels keep most of the plane's speed, so they must be let go early. */
  drop() {
    const m = new THREE.Mesh(this.box, this.mat), k = 0.7;
    this.g.pipe.scene.add(m);
    this.parcels.push({ x: this.x, y: WATER + this.alt + 0.6, z: this.z, vx: Math.sin(this.yaw) * this.speed * k, vy: -0.5, vz: Math.cos(this.yaw) * this.speed * k, mesh: m, spin: 0 });
    this.g.audio.door();
  }
}
