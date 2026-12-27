import * as THREE from 'three';
import { clamp, damp, dist2, wrapAngle } from '../core';
import { worldMaterial } from '../render/pipeline';
import { Geo } from '../world/builder';
import { MARINAS } from '../world/keys';
import { CHAIN_END, isLand, P, toSD } from '../world/path';
import type { Game } from './game';
import type { Mission } from './missions';

const WATER = -1.2;
const LIVERY = [0xff6148, 0xfa4a95, 0x16c7ac, 0xf6ad24, 0x708aff];
const FREIGHT = ['Spare engines', 'Nightclub vinyl', 'Stone crabs', 'Rare imports', 'Black pearls'];
type Port = typeof MARINAS[number];
export interface SeaGate { x: number; z: number; yaw: number; r: number }

function offshoreRoute(from: Port, to: Port) {
  const points = [from as { x: number; z: number }, P(from.s, -278)];
  const legs = Math.ceil(Math.abs(to.s - from.s) / 145);
  for (let i = 1; i < legs; i++) {
    const s = from.s + (to.s - from.s) * i / legs;
    points.push(P(s, -290 + 24 * Math.sin(s / 65)));
  }
  points.push(P(to.s, -278), to);
  let length = 0;
  const gates = points.slice(1).map((p, i) => {
    const a = points[i];
    length += dist2(a.x, a.z, p.x, p.z);
    return { x: p.x, z: p.z, yaw: Math.atan2(p.x - a.x, p.z - a.z), r: p === to ? 10 : 15 };
  });
  return { gates, limit: Math.ceil(20 + length / 15), reward: Math.round(length / 50) * 50 };
}

function speedboat() {
  const q = new Geo(), white = 0xfff2db, navy = 0x242842, paint = { paint: true };
  q.id = 66;
  q.box(0, -0.34, -0.72, 1.6, 0.97, 4.5, white, {}, { w: 2.48, color: navy });
  q.box(0, 0.26, -0.72, 2.21, 0.24, 4.54, 100, paint, { w: 2.42 });
  q.poly([[-1.24, 0.64, 1.51], [0, 0.97, 3.85], [1.24, 0.64, 1.51]], white);
  q.poly([[-0.53, 0.66, 1.51], [0, 0.99, 3.85], [0.53, 0.66, 1.51]], 100, paint);
  for (const side of [-1, 1]) {
    q.poly([[side * 1.24, 0.64, 1.51], [0, 0.97, 3.85], [0, -0.22, 3.07], [side * 0.8, -0.34, 1.51]], white);
    q.box(side * 1.14, 0.62, -0.72, 0.23, 0.23, 4.5, 100, paint);
    q.box(side * 0.54, 0.63, -0.67, 0.72, 0.53, 0.44, white, {}, { dz: -0.15 });
    q.box(side * 0.54, -0.3, -3.22, 0.56, 1.36, 0.67, navy, {}, { color: 0x47506c });
    q.box(side * 0.54, 0.7, -3.22, 0.59, 0.13, 0.7, white);
    q.box(side * 1.12, 0.86, 1.21, 0.22, 0.12, 0.35, side > 0 ? 0x33ffbb : 0xff4444, { emis: 1.7 });
  }
  q.box(0, 0.63, 1, 2.22, 0.4, 1.12, white);
  q.box(0, 1.03, 1.06, 2.18, 0.54, 0.26, 0x386886, {}, { w: 1.82, dz: -0.34, color: 0x98e9ff });
  return q.build();
}

export class Marine {
  readonly ports = MARINAS;
  private boats: THREE.Mesh[];
  private helm: THREE.Mesh;
  private crates: THREE.Mesh[] = [];
  private buoys: THREE.Mesh[] = [];
  private home = -1;
  private spray = 0;
  private roll = 0;
  occupied = false;
  intact = 0;
  x = 0; z = 0; yaw = 0; speed = 0; boost = 1; boosting = false;

  constructor(private g: Game) {
    const hull = speedboat();
    this.boats = MARINAS.map((p) => {
      const boat = new THREE.Mesh(hull, worldMaterial(LIVERY[p.index]));
      boat.position.set(p.x, WATER, p.z);
      boat.rotation.y = p.yaw;
      g.pipe.scene.add(boat);
      return boat;
    });
    const post = new Geo();
    for (const p of MARINAS) {
      post.at(p.dock.x, 0, p.dock.z, p.yaw);
      for (const side of [-1.22, 1.22]) {
        post.box(side, 0, 0, 0.3, 1.9, 0.3, 0x244058);
        post.box(side, 1.6, 0, 0.38, 0.45, 0.38, 0x53eeff, { emis: 1.8 });
      }
    }
    g.pipe.scene.add(new THREE.Mesh(post.build(), worldMaterial()));
    const pilot = new Geo();
    pilot.box(-0.5, 0.83, -0.25, 0.6, 0.61, 0.48, 0x15a69c);
    pilot.box(-0.5, 1.44, -0.25, 0.43, 0.39, 0.42, 0xb96a45);
    pilot.box(-0.5, 1.7, -0.27, 0.46, 0.2, 0.46, 0x362736);
    this.helm = new THREE.Mesh(pilot.build(), worldMaterial());
    const crate = new Geo();
    crate.box(0, 0.66, -1.93, 0.64, 0.76, 1.04, 0xe4a14f);
    for (const z of [-2.24, -1.62]) crate.box(0, 0.65, z, 0.66, 0.8, 0.11, 0x623b46);
    const box = crate.build(), mat = worldMaterial();
    for (let i = -1; i <= 1; i++) {
      const cargo = new THREE.Mesh(box, mat);
      cargo.position.x = i * 0.69;
      this.crates.push(cargo);
    }
    const buoy = new Geo();
    buoy.cyl(0, -0.25, 0, 1.06, 0.94, 0xff5d37, {}, 8, 0.77);
    buoy.cyl(0, 0.69, 0, 0.46, 1.7, 0xfff4dd, {}, 6, 0.27);
    buoy.cyl(0, 1.2, 0, 0.42, 0.58, 0xff5d37, {}, 6, 0.36);
    buoy.box(0, 2.39, 0, 0.57, 0.57, 0.57, 0xff5599, { emis: 2 });
    const marker = buoy.build();
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(marker, mat);
      mesh.visible = false;
      this.buoys.push(mesh);
      g.pipe.scene.add(mesh);
    }
  }

  get port() { return MARINAS.find((p) => dist2(this.x, this.z, p.x, p.z) < 10); }
  get vx() { return Math.sin(this.yaw) * this.speed; }
  get vz() { return Math.cos(this.yaw) * this.speed; }

  get offers() {
    const port = this.port;
    if (!port || !this.occupied || this.g.missions.active || Math.abs(this.speed) > 3) return '';
    const north = MARINAS[port.index - 1], south = MARINAS[port.index + 1];
    return [north && `G: ${north.name}`, south && `T: ${south.name}`].filter(Boolean).join('   ');
  }

  freight(direction: number) {
    const from = this.port, g = this.g;
    if (!from || !this.offers) return;
    const to = MARINAS[from.index + direction];
    if (!to) return;
    if (g.law.stars) return g.hud.toast('NOT WHILE WANTED');
    const { gates, limit, reward } = offshoreRoute(from, to);
    const id = `freight:${from.index}:${to.index}`;
    const job: Mission = {
      id, side: true, title: FREIGHT[from.index], reward,
      steps: [{ type: 'freight', text: to.name, gates, limit }],
      start: () => {
        this.intact = this.crates.length;
        this.boats[this.home].add(...this.crates);
        g.hud.toast(`${job.title.toUpperCase()} TO ${to.name}`);
      },
      cleanup: () => this.crates.forEach((box) => box.removeFromParent()),
      finish: (m) => {
        const record = g.extras.best[id], time = limit - m.clock;
        const bonus = this.intact === 3 ? 350 : 0;
        const pay = Math.round(reward * this.intact / 3) + bonus + Math.floor(m.clock) * 10;
        const best = record === undefined || time < record;
        if (best) g.extras.best[id] = time;
        g.extras.deliveries++;
        g.money += pay;
        g.audio.pass();
        g.hud.banner('CARGO DELIVERED', `${this.intact}/3  +$${pay}   ${best ? 'NEW BEST ' : ''}${time.toFixed(1)}s${bonus ? '   CLEAN RUN' : ''}`, '#70ecda');
      },
    };
    g.missions.start(job);
  }

  prompt() {
    if (this.occupied) {
      if (Math.abs(this.speed) > 3) return null;
      return { text: this.port ? 'Step onto pier' : 'Dive overboard', act: () => this.leave() };
    }
    if (this.g.missions.active) return null;
    const index = this.boats.findIndex((m, i) => m.visible &&
      (this.g.distTo(m.position.x, m.position.z) < 4.6 || (i !== this.home && this.g.distTo(MARINAS[i].dock.x, MARINAS[i].dock.z) < 4)));
    return index < 0 ? null : { text: 'Board speedboat', act: () => this.board(index) };
  }

  private board(index: number) {
    const m = this.boats[index], p = this.g.player;
    this.home = index;
    this.x = m.position.x; this.z = m.position.z; this.yaw = m.rotation.y;
    this.occupied = p.hidden = true;
    this.g.hud.wheel = false;
    p.swim = p.aiming = false;
    p.x = this.x; p.z = this.z; p.vx = p.vz = p.y = 0;
    m.add(this.helm);
    this.g.audio.blip(4);
    this.g.hud.toast('W/S POWER   A/D STEER   SPACE BOOST');
  }

  leave() {
    const p = this.g.player, port = this.port;
    if (this.g.missions.cur?.type === 'freight') this.g.missions.fail('Cargo abandoned');
    this.occupied = p.hidden = this.boosting = false;
    this.speed = this.roll = 0;
    this.helm.removeFromParent();
    if (port) {
      p.x = port.dock.x; p.z = port.dock.z;
      this.resetBoat();
    } else {
      p.x = this.x + Math.cos(this.yaw) * 2;
      p.z = this.z - Math.sin(this.yaw) * 2;
    }
  }

  private resetBoat() {
    const p = MARINAS[this.home], m = this.boats[this.home];
    m.position.set(p.x, WATER, p.z);
    m.rotation.set(0, p.yaw, 0, 'YXZ');
    this.home = -1;
  }

  private blocked(x: number, z: number) {
    if (isLand(x, z)) return true;
    const plane = this.g.plane;
    if (!plane.flying && dist2(x, z, plane.x, plane.z) < 4) return true;
    for (const b of this.g.isl.moorings) {
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx) + Math.abs(dz) > 2 * b.halfLength + 6) continue;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      if (Math.abs(dx * c - dz * s) < b.halfWidth + 1 && Math.abs(dx * s + dz * c) < b.halfLength + 1) return true;
    }
    return false;
  }

  private drive(dt: number) {
    const { input, fx, audio, player } = this.g, gas = -input.y;
    this.boosting = input.key('Space') && gas > 0 && this.boost > 0;
    this.boost = clamp(this.boost + dt * (this.boosting ? -0.32 : input.key('Space') ? 0 : 0.105), 0, 1);
    const target = gas < 0 ? -7 : gas * (this.boosting ? 40 : 28);
    this.speed = damp(this.speed, target, gas * this.speed < 0 ? 3.8 : gas === 0 ? 1.6 : 1.22, dt);
    const steer = input.x * (this.speed < -0.5 ? -1 : 1);
    this.yaw -= steer * dt * (2.15 - Math.abs(this.speed) * 0.024);
    const s = clamp(toSD(this.x, this.z).s, 0, CHAIN_END), hub = P(s, 0);
    if (dist2(this.x, this.z, hub.x, hub.z) > 430) {
      const inward = Math.atan2(hub.x - this.x, hub.z - this.z);
      this.yaw += wrapAngle(inward - this.yaw) * dt * 3;
      this.speed = Math.max(this.speed, 9);
    }
    const x = this.x + this.vx * dt, z = this.z + this.vz * dt, tip = this.speed < 0 ? -3.4 : 3.5;
    if (this.blocked(x, z) || this.blocked(x + Math.sin(this.yaw) * tip, z + Math.cos(this.yaw) * tip)) {
      if (Math.abs(this.speed) > 7) {
        audio.crash(0.55); fx.kick(3); fx.splash(this.x, this.z, 18);
        if (this.g.missions.cur?.type === 'freight') {
          this.crates[--this.intact].removeFromParent();
          if (!this.intact) this.g.missions.fail('All crates lost');
          else this.g.hud.toast(`CRATE LOST   ${this.intact}/3 LEFT`);
        }
      }
      this.speed = 0;
    } else {
      player.x = this.x = x; player.z = this.z = z;
    }
    this.roll = damp(this.roll, steer * this.speed * 0.008, 5, dt);
    this.spray += Math.abs(this.speed) * dt;
    if (this.spray > 0.85) {
      this.spray = 0;
      for (const side of [-1, 1]) fx.splash(x - Math.sin(this.yaw) * 3 + side * Math.cos(this.yaw), z - Math.cos(this.yaw) * 3 - side * Math.sin(this.yaw), this.boosting ? 3 : 1);
    }
  }

  update(dt: number) {
    if (this.occupied && !this.g.over) this.drive(dt);
    else if (this.home >= 0 && this.g.distTo(this.x, this.z) > 65) this.resetBoat();
    const m = this.g.missions, gate = m.cur?.type === 'freight' ? m.cur.gates[m.gate] : null;
    this.buoys.forEach((buoy, i) => {
      buoy.visible = !!gate;
      if (!gate) return;
      const d = (i === 0 ? 1 : -1) * gate.r;
      buoy.position.set(gate.x + Math.cos(gate.yaw) * d, WATER + Math.sin(this.g.time * 3 + i) * 0.12, gate.z - Math.sin(gate.yaw) * d);
    });
    this.boats.forEach((m, i) => {
      if (i === this.home) {
        m.position.x = this.x; m.position.z = this.z;
        m.rotation.set(-Math.max(this.speed, 0) * 0.0025, this.yaw, this.roll, 'YXZ');
      }
      m.visible = i === this.home || this.home < 0 || dist2(this.x, this.z, m.position.x, m.position.z) > 32;
      m.position.y = WATER + Math.sin(this.g.time * 2.6 + i) * 0.08;
    });
  }
}
