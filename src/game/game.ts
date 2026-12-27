import * as THREE from 'three';
import { PPM, Rng, clamp, damp, dist2 } from '../core';
import { Pipeline, SpriteBatch, worldMaterial } from '../render/pipeline';
import { buildPeople } from '../render/people';
import { U } from '../render/shaders';
import { Geo } from '../world/builder';
import { DayNight } from '../world/daynight';
import { Island } from '../world/island';
import { CHAIN_END, P, isLand, keyAt, toSD } from '../world/path';
import { Hud } from '../ui/hud';
import { Actor } from './actor';
import { Audio } from './audio';
import { CAST, HERO, castIndex } from './cast';
import { Combat } from './combat';
import { Effects } from './effects';
import { Extras } from './extras';
import { Fleet } from './fleet';
import { Folk } from './folk';
import { Input } from './input';
import { Law } from './law';
import { Marine } from './marine';
import { Missions } from './missions';
import { Physics } from './physics';
import { Seaplane } from './plane';
import { WEAPONS, WEAPON_ORDER, WeaponId } from './weapons';
import type { Vehicle } from './vehicle';

type Mode = 'title' | 'play' | 'pause' | 'map' | 'postcard';
const STEP = 1 / 60;
interface Drop { x: number; z: number; kind: 'cash' | 'ammo'; mesh: THREE.Mesh; t: number }

export class Game {
  readonly rng = new Rng((Math.random() * 1e9) | 0);
  readonly input = new Input(); readonly audio = new Audio(); readonly phys = new Physics();
  readonly pipe: Pipeline; readonly isl: Island; readonly dn: DayNight;
  marine!: Marine;
  fx!: Effects; fleet!: Fleet; folk!: Folk; law!: Law; combat!: Combat; plane!: Seaplane; missions!: Missions; extras!: Extras; hud!: Hud;
  player!: Actor; car: Vehicle | null = null; heroCar: Vehicle | null = null;
  mode: Mode = 'title'; time = 0; money = 1000; hint = ''; carNameT = 0; reloading = 0; markT = 0; markKill = false;
  clip = { fists: 0, pistol: 0, smg: 0, shotgun: 0, rifle: 0 } as Record<WeaponId, number>; ammo = { ...this.clip };
  over: { kind: 'wasted' | 'busted'; why: string; t: number } | null = null;
  private acc = 0; private camX = 0; private camZ = 0; private leadX = 0; private leadZ = 0; private people!: SpriteBatch; private entering: { v: Vehicle; t: number } | null = null;
  private drops: Drop[] = []; private dropGeo!: Record<Drop['kind'], THREE.BufferGeometry>; private ring!: THREE.Mesh; private mat = worldMaterial(); private geysers: { x: number; z: number; t: number }[] = [];
  mapS = 0; area = ''; areaT = 0;
  private hurtAt = -99; private yawView = 0; private titleT = 0; private still = 0;

  constructor(canvas: HTMLCanvasElement) { this.pipe = new Pipeline(canvas); this.isl = new Island(); this.pipe.scene.add(this.isl.group); this.dn = new DayNight(this.pipe); }

  async init() {
    await this.phys.init(this.isl);
    this.fx = new Effects(this.pipe.scene, this.phys, this.pipe); this.fleet = new Fleet(this); this.folk = new Folk(this); this.law = new Law(this); this.combat = new Combat(this); this.plane = new Seaplane(this);
    this.people = new SpriteBatch(160, buildPeople(CAST.map((c) => c.look)), true); this.pipe.scene.add(this.people.mesh);
    const b = this.isl.places.brian; this.player = new Actor(castIndex(HERO), b.x + 2.4, b.z + 3.4, 'player', 100); this.player.state = 'stand';
    this.marine = new Marine(this); this.missions = new Missions(this); this.hud = new Hud(this);
    const h = this.isl.places.heroCar; this.heroCar = this.fleet.spawn('hero', h.x, h.z, h.yaw); this.heroCar.role = 'idle';
    this.fleet.park(); this.fleet.seed(); this.folk.seed(); this.giveAmmo(1); this.extras = new Extras(this);
    if (this.extras.ride !== 'hero') { this.fleet.remove(this.heroCar); this.heroCar = this.fleet.spawn(this.extras.ride, h.x, h.z, h.yaw); this.heroCar.role = 'idle'; }
    const g = (f: (q: Geo) => void) => { const q = new Geo(); q.at(0, 0, 0); f(q); return q.build(); };
    this.dropGeo = { cash: g((q) => { q.box(0, 0.25, 0, 0.7, 0.3, 0.45, 0x7fd06a); q.box(0, 0.25, 0, 0.2, 0.32, 0.47, 0xf6efe1); }), ammo: g((q) => { q.box(0, 0.2, 0, 0.7, 0.45, 0.5, 0x5a6a4a); q.box(0, 0.36, 0, 0.72, 0.12, 0.52, 0xf6cf4e); }) };
    this.ring = new THREE.Mesh(g((q) => { for (let i = 0; i < 20; i++) { if (i % 5 === 4) continue; const p = (j: number, r: number): [number, number, number] => [Math.sin((j / 20) * 6.2832) * r, 0.16, Math.cos((j / 20) * 6.2832) * r]; q.poly([p(i, 1), p(i + 1, 1), p(i + 1, 0.86), p(i, 0.86)], 0xf25a9c, { emis: 1.55, id: 0 }); } }), this.mat);
    this.pipe.scene.add(this.ring);
    this.camX = this.focusX; this.camZ = this.focusZ; this.dn.hour = 18.35;
  }

  // ---------- shared queries ----------
  get focusX() { return this.plane?.occupied ? this.plane.x : this.car ? this.car.x : this.player.x; }
  get focusZ() { return this.plane?.occupied ? this.plane.z : this.car ? this.car.z : this.player.z; }
  distTo(x: number, z: number) { return dist2(x, z, this.focusX, this.focusZ); }
  onScreen(x: number, z: number, pad: number) { return Math.abs(x - this.camX) < this.pipe.w / PPM / 2 + pad && Math.abs(z - this.camZ) < this.pipe.h / PPM / 2 * 1.414 + pad + 3; }
  get arrestable() { return !this.plane.occupied && !this.marine.occupied && !this.player.swim && (!this.car || this.car.speed < 1.6); }
  get playerStill() { return this.still > 0.35; }
  hitMark(kill: boolean) { this.markT = 0.13; this.markKill = kill; }
  giveAmmo(k: number) { for (const w of WEAPON_ORDER) { this.clip[w] = WEAPONS[w].clip; this.ammo[w] = Math.max(this.ammo[w], Math.round(WEAPONS[w].start * k)); } }
  addGeyser(x: number, z: number) { this.geysers.push({ x, z, t: 14 }); }

  // ---------- player outcomes ----------
  hurtPlayer(n: number) { const p = this.player; if (this.over || this.plane.occupied || this.missions.talking) return; p.health = Math.max(0, p.health - n); p.hurtT = 0.1; this.hurtAt = this.time; this.fx.kick(Math.min(4, 1 + n * 0.1)); this.audio.hurt(); if (p.health <= 0) this.killPlayer(''); }
  killPlayer(why: string) { if (this.over) return; const p = this.player; if (this.car) this.leaveCar(true); p.health = 0; p.dead = true; p.state = 'down'; p.aiming = false; this.over = { kind: 'wasted', why: why || 'YOU WAKE UP AT THE CLINIC, $200 LIGHTER', t: 0 }; this.audio.fail(); }
  bustPlayer() { if (this.over) return; if (this.car) this.leaveCar(true); this.player.state = 'cower'; this.player.aiming = false; this.player.vx = this.player.vz = 0; this.over = { kind: 'busted', why: 'THE SHERIFF KEEPS YOUR AMMO AND $150', t: 0 }; this.audio.fail(); }
  private respawn() {
    const o = this.over!, p = this.player, at = this.isl.nearestPlace(o.kind === 'busted' ? 'police' : 'clinic', p.x, p.z)!;
    if (this.marine.occupied) this.marine.leave();
    this.missions.fail(o.kind === 'busted' ? 'You were arrested' : 'You were killed');
    this.money = Math.max(0, this.money - (o.kind === 'busted' ? 150 : 200));
    if (o.kind === 'busted') for (const w of WEAPON_ORDER) this.ammo[w] = Math.round(this.ammo[w] * 0.3);
    this.over = null; p.dead = false; p.state = 'stand'; p.health = 100; p.vx = p.vz = 0; p.knock = 0; p.x = at.x; p.z = at.z; p.swim = false; p.y = 0;
    this.law.reset(); this.folk.npcs.length = 0; this.camX = p.x; this.camZ = p.z; this.dn.advance(75);
    if (!this.heroCar || this.heroCar.dead || this.heroCar.sinking) { if (this.heroCar && this.fleet.list.includes(this.heroCar)) this.fleet.remove(this.heroCar); this.heroCar = null; }
    if (this.heroCar) this.fleet.remove(this.heroCar);
    const s = this.isl.spots.map((q) => ({ q, d: dist2(q.x, q.z, p.x, p.z) })).sort((a, b) => a.d - b.d).find((c) => !this.fleet.list.some((v) => dist2(v.x, v.z, c.q.x, c.q.z) < 3.4))!.q;
    this.heroCar = this.fleet.spawn(this.extras.ride, s.x, s.z, s.yaw); this.fleet.park(); this.fleet.seed(); this.folk.seed();
  }

  // ---------- vehicles ----------
  private tryEnter(v: Vehicle) { if (v.locked) { this.hud.toast('LOCKED'); return; } this.entering = { v, t: 0.28 }; this.audio.door(); this.player.yaw = Math.atan2(v.x - this.player.x, v.z - this.player.z); }
  private finishEnter(v: Vehicle) {
    if (v.dead || !this.fleet.list.includes(v)) return;
    const owned = v.owned; if (v.driver >= 0) { const d = this.folk.bail(v); if (d) { d.knock = 0.25; d.vx = (d.x - v.x) * 2; d.vz = (d.z - v.z) * 2; this.audio.yelp(0); } }
    this.car = v; v.role = 'player'; v.driver = this.player.cast; v.spot = -1; v.siren = false; v.reverse = 0; this.player.vehicle = v; this.player.aiming = false; this.carNameT = 3;
    if (owned) this.law.crime('steal', v.x, v.z); v.owned = false;
  }
  leaveCar(force = false) {
    const v = this.car; if (!v) return; const p = this.fleet.exitSpot(v), a = this.player;
    v.role = 'idle'; v.driver = -1; v.throttle = 0; v.steer = 0; v.brake = 1; v.hand = false; this.car = null; a.vehicle = null; a.x = p.x; a.z = p.z; a.yaw = v.yaw; a.vx = v.vx; a.vz = v.vz;
    if (v.speed > 8 && !force) { a.knock = 0.5; this.hurtPlayer(v.speed * 0.8); } this.audio.door();
  }
  boardPlane() { this.plane.occupied = true; this.player.hidden = true; this.player.aiming = false; this.audio.door(); this.hud.toast('W THROTTLE   A/D STEER'); }
  private leavePlane() {
    const p = this.plane; p.occupied = false; this.player.hidden = false; let best = { x: p.x + Math.cos(p.yaw) * 2.5, z: p.z - Math.sin(p.yaw) * 2.5 }, bd = 1e9;
    for (let r = 3; r < 15; r += 1.5) for (let a = 0; a < 6.28; a += 0.4) { const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (r < bd && isLand(x, z)) { bd = r; best = { x: x + Math.sin(a) * 0.8, z: z + Math.cos(a) * 0.8 }; } }
    this.player.x = best.x; this.player.z = best.z; this.audio.door();
  }

  /** What E would do right now, in priority order. */
  private interactions(): { text: string; act: () => void } | null {
    const p = this.player;
    if (this.marine.occupied) return this.marine.prompt();
    if (this.plane.occupied) return !this.plane.flying && this.plane.speed < 4 ? { text: 'Leave seaplane', act: () => this.leavePlane() } : null;
    const x = this.extras.prompt(); if (x) return x;
    if (this.car) return { text: '', act: () => this.leaveCar() };
    const m = this.missions.prompt(); if (m) return m;
    const boat = this.marine.prompt(); if (boat) return boat;
    const v = this.fleet.nearest(p.x, p.z, 2.6), S = this.isl.places, ammo = this.isl.nearestPlace('ammo', p.x, p.z)!, clinic = this.isl.nearestPlace('clinic', p.x, p.z)!;
    if (v) return { text: v.locked ? 'Locked' : v.driver >= 0 ? `Steal ${v.spec.label}` : `Drive ${v.spec.label}`, act: () => this.tryEnter(v) };
    if (dist2(p.x, p.z, ammo.x, ammo.z) < 2.6) return { text: 'Refill all ammo  $150', act: () => { if (this.money < 150) return this.hud.toast('NOT ENOUGH CASH'); this.money -= 150; this.giveAmmo(1.5); this.audio.cash(); } };
    if (dist2(p.x, p.z, clinic.x, clinic.z) < 2.6 && p.health < 100) return { text: 'Patch up  $50', act: () => { if (this.money < 50) return this.hud.toast('NOT ENOUGH CASH'); this.money -= 50; p.health = 100; this.audio.cash(); } };
    if (dist2(p.x, p.z, S.home.x, S.home.z) < 2.6) return { text: 'Rest for 6 hours', act: () => { if (this.law.stars) return this.hud.toast('NOT WHILE WANTED'); this.dn.advance(300); p.health = 100; this.audio.blip(4); } };
    if (dist2(p.x, p.z, this.plane.x, this.plane.z) < 12 && !this.plane.flying) return { text: 'Board seaplane', act: () => this.boardPlane() };
    return null;
  }

  // ---------- control ----------
  private aimPoint(): THREE.Vector3 { const d = devicePixelRatio || 1; return this.pipe.toWorld((this.input.mx * d) / this.pipe.scale, (this.input.my * d) / this.pipe.scale, 1.05); }
  private switchTo(w: WeaponId) { if (this.player.weapon !== w) { this.player.weapon = w; this.reloading = 0; this.player.cool = 0.12; this.audio.click(); } }
  private reload() { const w = this.player.weapon; if (w === 'fists' || this.reloading > 0 || this.clip[w] === WEAPONS[w].clip || !this.ammo[w]) return; this.reloading = WEAPONS[w].reload; this.audio.click(); }
  private frameInput() {
    const i = this.input, p = this.player;
    if (i.press('KeyN')) this.audio.toggleMute();
    if (this.missions.talking) { if (i.press('KeyE', 'KeyF', 'Space', 'Enter') || i.clicked) this.missions.advanceLine(); this.hud.wheel = false; return; }
    if (i.press('Escape', 'KeyP')) { this.mode = 'pause'; return; }
    if (i.press('KeyM')) { this.mode = 'map'; this.mapS = toSD(this.focusX, this.focusZ).s; return; }
    if (i.press('KeyV') && !this.over) { this.mode = 'postcard'; const s = U.uSunDir.value; this.yawView = this.dn.night > 0.9 ? -1.4 : Math.atan2(s.x, s.z); return; }
    if (this.over) return;
    if (this.marine.occupied) {
      const q = this.marine.prompt();
      this.hint = q?.text ?? '';
      if (q && i.press('KeyE', 'KeyF')) q.act();
      else if (i.press('KeyR')) this.audio.radioOn = !this.audio.radioOn;
      else if (i.press('KeyG', 'KeyT')) this.marine.freight(i.press('KeyG') ? -1 : 1);
      return;
    }
    const wheel = i.key('Tab', 'KeyQ') && !this.plane.occupied;
    if (this.hud.wheel && !wheel) this.switchTo(WEAPON_ORDER[this.hud.wheelPick]); if (!this.hud.wheel && wheel) this.hud.wheelPick = WEAPON_ORDER.indexOf(p.weapon); this.hud.wheel = wheel;
    WEAPON_ORDER.forEach((w, k) => { if (i.press(`Digit${k + 1}`)) this.switchTo(w); });
    if (i.wheel && !wheel) this.switchTo(WEAPON_ORDER[(WEAPON_ORDER.indexOf(p.weapon) + Math.sign(i.wheel) + 5) % 5]);
    if (i.press('KeyR')) { if (this.car) { this.audio.radioOn = !this.audio.radioOn; this.hud.toast(this.audio.radioOn ? 'RADIO ON' : 'RADIO OFF'); } else this.reload(); }
    if (i.press('KeyG') && !this.over) this.extras.enterRace();
    if (i.press('KeyT') && this.car?.spec.id === 'taxi' && !this.over) { if (!this.missions.active) this.missions.start(this.extras.shift()); else if (this.missions.active.id === 'taxi') this.missions.fail('You clocked off'); }
    if (i.press('KeyH') && this.car) this.audio.horn();
    if (i.press('Space') && this.plane.occupied && this.missions.cur?.type === 'aerial_drop' && this.missions.parcels > 0) { this.missions.parcels--; this.plane.drop(); }
    const q = this.entering ? null : this.interactions(); this.hint = q?.text ?? ''; if (q && i.press('KeyE', 'KeyF')) q.act();
  }
  private control(dt: number) {
    const i = this.input, p = this.player, sprint = i.key('ShiftLeft', 'ShiftRight');
    this.reloading = Math.max(0, this.reloading - dt);
    if (this.reloading === 0 && p.weapon !== 'fists' && this.pendingReload) { const w = p.weapon, n = Math.min(WEAPONS[w].clip - this.clip[w], this.ammo[w]); this.clip[w] += n; this.ammo[w] -= n; this.audio.click(); }
    this.pendingReload = this.reloading > 0;
    if (this.over) { p.vx = damp(p.vx, 0, 6, dt); p.vz = damp(p.vz, 0, 6, dt); return; }
    if (this.entering) { p.vx = p.vz = 0; if ((this.entering.t -= dt) <= 0) { const v = this.entering.v; this.entering = null; if (dist2(v.x, v.z, p.x, p.z) < 6) this.finishEnter(v); } return; }
    if (this.plane.occupied || this.marine.occupied) return;
    const a = this.aimPoint(), fire = i.lmb && !this.hud.wheel, w = WEAPONS[p.weapon];
    if (this.car) {
      const c = this.car; c.throttle = -i.y; c.steer = i.x; c.hand = i.key('Space'); c.brake = 0;
      if (c.sinking > 0.9) { this.leaveCar(true); return; }
      if (fire && p.weapon !== 'fists') this.shoot(Math.atan2(a.x - c.x, a.z - c.z), w.auto || i.clicked, c);
      p.cool -= dt; p.x = c.x; p.z = c.z; return;
    }
    const l = Math.hypot(i.x, i.y) || 1, sp = p.swim ? 2.9 : sprint && !i.rmb ? 6.6 : 4.5, wx = (i.x / l) * sp, wz = (i.y / l) * sp;
    if (p.knock <= 0) { p.vx = damp(p.vx, wx, 16, dt); p.vz = damp(p.vz, wz, 16, dt); }
    p.aimYaw = Math.atan2(a.x - p.x, a.z - p.z); p.aiming = p.weapon !== 'fists' && (!sprint || fire || i.rmb || !(i.x || i.y));
    if (p.swim) p.aiming = false;
    if (p.weapon === 'fists') { if (fire && p.cool <= 0) p.cool = this.combat.fire(p, p.aimYaw, 'fists', true); } else if (fire && !p.swim) this.shoot(p.aimYaw, w.auto || this.freshClick, undefined);
    this.freshClick = false;
  }
  private pendingReload = false; private freshClick = false;
  private shoot(yaw: number, ok: boolean, from?: Vehicle) {
    const p = this.player, w = p.weapon; if (!ok || p.cool > 0 || this.reloading > 0) return;
    if (!this.clip[w]) { if (this.ammo[w]) this.reload(); else { this.audio.click(); p.cool = 0.3; } return; }
    this.clip[w]--; p.cool = this.combat.fire(p, yaw, w, true, from); if (!this.clip[w]) this.reload();
  }
  eraseArmed = false;
  /** Move the player on foot and refill the streets around them. */
  relocate(x: number, z: number) { const p = this.player; p.x = x; p.z = z; p.vx = p.vz = 0; this.folk.npcs.length = 0; this.camX = x; this.camZ = z; this.fleet.park(); this.fleet.seed(); this.folk.seed(); }
  drop(x: number, z: number, kind: Drop['kind']) { const m = new THREE.Mesh(this.dropGeo[kind], this.mat); m.position.set(x, 0, z); this.pipe.scene.add(m); this.drops.push({ x, z, kind, mesh: m, t: 40 }); }

  // ---------- simulation ----------
  private fixed(dt: number) {
    this.time += dt; this.dn.advance(dt);
    this.control(dt);
    this.fleet.manage(dt); this.fleet.control(dt); this.law.update(dt); this.missions.update(dt); this.extras.update(dt);
    this.fleet.step(dt); this.phys.world.step(); this.fleet.after(dt);
    this.folk.update(dt);
    const p = this.player;
    this.plane.update(dt, this.plane.occupied ? this.input.x : 0, this.plane.occupied ? -this.input.y : 0);
    this.marine.update(dt);
    if (this.plane.occupied) { p.x = this.plane.x; p.z = this.plane.z; } else if (!this.car && !this.marine.occupied) {
      this.folk.body(p, dt, true);
      const land = isLand(p.x, p.z); if (!land && !p.swim) { this.fx.splash(p.x, p.z, 10); this.audio.splash(); } p.swim = !land; p.y = land ? 0 : -1.1;
    }
    this.still = Math.hypot(this.car ? this.car.vx : p.vx, this.car ? this.car.vz : p.vz) < 0.6 ? this.still + dt : 0;
    if (this.time - this.hurtAt > 9 && p.health < 50 && !p.dead) p.health = Math.min(50, p.health + dt * 3);
    const c = this.car; if (c) { if (c.slip > 4.5 && c.grounded && Math.random() < 0.6) this.fx.tyre(c.x - Math.sin(c.yaw) * 1.6, c.z - Math.cos(c.yaw) * 1.6); if (c.offroad && c.speed > 6 && Math.random() < 0.4) this.fx.dust(c.x - Math.sin(c.yaw) * 2, c.z - Math.cos(c.yaw) * 2); }
    this.isl.props.update(dt);
    for (const g of this.geysers) { g.t -= dt; if (this.distTo(g.x, g.z) < 60) for (let k = 0; k < 2; k++) this.fx.splash(g.x, g.z, 1); } this.geysers = this.geysers.filter((g) => g.t > 0);
    for (const d of this.drops) { d.t -= dt; d.mesh.rotation.y += dt * 2; if (!p.dead && this.distTo(d.x, d.z) < 1.5 && !this.plane.occupied) { d.t = 0; if (d.kind === 'cash') { const n = this.rng.int(8, 60); this.money += n; this.hud.toast(`+$${n}`); } else { for (const w of WEAPON_ORDER) this.ammo[w] += WEAPONS[w].clip; this.hud.toast('+AMMO'); } this.audio.cash(); } if (d.t <= 0) this.pipe.scene.remove(d.mesh); } this.drops = this.drops.filter((d) => d.t > 0);
    this.fx.update(dt);
    if (this.over && (this.over.t += dt) > 3.6) this.respawn();
    this.markT -= dt; this.carNameT -= dt;
  }

  private start() { this.mode = 'play'; this.dn.hour = 9.5; this.pipe.vista = false; this.audio.start(); this.audio.blip(4); this.camX = this.focusX; this.camZ = this.focusZ; }
  frame(dt: number) {
    const i = this.input; dt = Math.min(Math.max(dt, 0), 0.1);
    if (this.mode === 'title') { this.titleT += dt; this.dn.hour += dt * 0.012; if (i.press('Backspace') && this.extras.hasSave) { if (this.eraseArmed) this.extras.wipe(); this.eraseArmed = true; } else if (i.clicked || i.press('Enter', 'Space')) this.start(); }
    else if (this.mode === 'pause') { if (i.press('Escape', 'KeyP') || i.clicked) this.mode = 'play'; }
    else if (this.mode === 'map') { this.mapS = clamp(this.mapS + i.y * dt * 900, 200, CHAIN_END - 200); if (i.press('KeyM', 'Escape')) this.mode = 'play'; }
    else if (this.mode === 'postcard') { this.yawView -= i.x * dt * 0.9; if (i.press('KeyV', 'Escape')) this.mode = 'play'; }
    else { if (i.clicked) this.freshClick = true; this.frameInput(); if (this.missions.talking) { this.missions.typeText(dt); this.time += dt; } else if (this.mode === 'play') { this.acc += dt * (this.hud.wheel ? 0.22 : 1); let n = 0; while (this.acc >= STEP && n++ < 6) { this.fixed(STEP); this.acc -= STEP; } if (n > 6) this.acc = 0; } }
    this.render(dt); i.endFrame();
  }

  private vistaCamera() {
    const c = this.pipe.persp;
    if (this.mode === 'postcard') { const f = 9 + (this.plane.occupied ? this.plane.alt : 0), y = this.yawView; c.position.set(this.focusX - Math.sin(y) * 17, f, this.focusZ - Math.cos(y) * 17); c.lookAt(this.focusX + Math.sin(y) * 40, f - 2, this.focusZ + Math.cos(y) * 40); }
    else {
      // Slow drifts over the harbour, the beach and the strip.
      const shots: [number, number, number, number, number, number][] = [[352, -196, 21, 250, 8, -40], [296, 150, 13, 330, 8, -160], [410, 4, 15, 240, 9, -10], [180, -170, 26, 330, 6, -60]], n = shots.length, t = this.titleT / 13, s = shots[Math.floor(t) % n], k = t % 1, a = P(s[0] + k * 14, s[1] - (s[1] > 0 ? k * 12 : -k * 10)), b = P(s[3], s[5]);
      c.position.set(a.x, s[2] + k * 2, a.z); c.lookAt(b.x, s[4], b.z);
    }
    c.updateMatrixWorld();
    const d = new THREE.Vector3(); c.getWorldDirection(d); this.pipe.focus.set(c.position.x + d.x * 120, 0, c.position.z + d.z * 120);
  }
  private render(dt: number) {
    if (this.mode === 'play') { const k = keyAt(toSD(this.focusX, this.focusZ).s)?.name; if (k && k !== this.area) { if (this.area) this.areaT = 4; this.area = k; } this.areaT = Math.max(0, this.areaT - dt); }
    const pp = this.pipe, vista = this.mode === 'title' || this.mode === 'postcard', p = this.player, L = pp.lights; pp.vista = vista; this.dn.apply(vista); U.uTime.value += this.mode === 'pause' ? 0 : dt;
    if (vista) { this.vistaCamera(); U.uXray.value.w = 0; } else {
      const c = this.car, v = this.marine.occupied ? { x: this.marine.vx, z: this.marine.vz } : this.plane.occupied ? { x: Math.sin(this.plane.yaw) * this.plane.speed, z: Math.cos(this.plane.yaw) * this.plane.speed } : c ? { x: c.vx, z: c.vz } : { x: 0, z: 0 };
      let lx = clamp(v.x * 0.5, -13, 13), lz = clamp(v.z * 0.5, -11, 11);
      if (!c && !this.plane.occupied && !this.marine.occupied && p.weapon !== 'fists' && !this.missions.talking) { const a = this.aimPoint(); lx = clamp((a.x - this.camX) * 0.16, -4, 4); lz = clamp((a.z - this.camZ) * 0.16, -4, 4); }
      this.leadX = damp(this.leadX, lx, 2.2, dt); this.leadZ = damp(this.leadZ, lz, 2.2, dt);
      const alt = this.plane.occupied ? this.plane.alt : 0;
      this.camX = this.focusX + this.leadX; this.camZ = this.focusZ + this.leadZ + (this.missions.talking ? 4 : 0) - alt * 0.5;
      pp.setFocus(this.camX, 0, this.camZ, this.fx.shakeX, this.fx.shakeY);
      const q = pp.toScreen(this.focusX, 1, this.focusZ); U.uXray.value.set(q.x, pp.h - q.y, (q.z * 0.5 + 0.5) - (c ? 3.4 : 0.9) / 379, this.plane.occupied ? 0 : c ? 34 : 25);
    }
    L.length = 0; const night = U.uNight.value;
    const span = vista ? 260 : 110, cx = pp.focus.x, cz = pp.focus.z;
    this.isl.show(cz, vista ? 420 : 90);
    if (night > 0.02) for (const l of this.isl.lamps) if (l.k && Math.abs(l.z - cz) < span && Math.abs(l.x - cx) < span && !(l.prop !== undefined && this.isl.props.list[l.prop].broken >= 0)) L.push({ x: l.x, z: l.z, r: l.r, color: l.color, k: l.k * night });
    this.fleet.sync(this.mode === 'pause' || this.mode === 'map' ? 0 : dt, L, night, this.time, vista); for (const l of this.fx.lights) L.unshift({ ...l, k: l.k * (l.t / l.t0) });
    this.people.clear(); for (const a of this.folk.people()) if (vista || this.onScreen(a.x, a.z, 4)) a.draw(this.people); this.people.commit();
    const t = this.missions.active ? this.missions.target() : null;
    this.ring.visible = !!t && t.r > 0;
    if (t) {
      const k = t.r * (1 + Math.sin(U.uTime.value * 4) * 0.05);
      this.ring.position.set(t.x, this.marine.occupied ? -1 : 0, t.z);
      this.ring.scale.set(k, 1, k); this.ring.rotation.y = U.uTime.value;
    }
    const c = this.car, tr = this.missions.chaseTruck, jd = tr && tr.driver >= 0 ? clamp(1 - this.distTo(tr.x, tr.z) / 60, 0, 1) : 0;
    const boating = this.marine.occupied;
    this.audio.update(dt, { rpm: boating ? Math.abs(this.marine.speed) / 40 : this.plane.occupied ? this.plane.speed / 28 : c ? clamp(((c.speed / c.spec.vmax) * 4) % 1 * 0.5 + (c.speed / c.spec.vmax) * 0.5, 0, 1) : 0, load: boating ? Math.abs(this.input.y) : this.plane.occupied ? this.plane.throttle : c ? Math.abs(c.throttle) : 0, inCar: !!c || boating, plane: this.plane.occupied, slip: c?.slip ?? 0, siren: this.law.siren, sea: boating ? 1 : 0.5, night, jingle: jd, quiet: this.mode !== 'play' || this.missions.talking });
    pp.render(); this.hud.draw(dt);
    document.body.style.cursor = this.mode === 'play' && !this.missions.talking ? 'none' : 'default';
  }
}
