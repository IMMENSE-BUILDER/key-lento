import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../core';
import { worldMaterial } from '../render/pipeline';
import { SignSheet } from '../render/textures';
import { GRAVITY, GROUP, Physics, RAPIER, groups } from './physics';
import { Model, ModelId, PARTS, PartName, SPECS, Spec, buildModel } from './models';
import type { Lane } from '../world/nav';

const mats = new Map<number, THREE.ShaderMaterial>();
const paintMat = (c: number) => { let m = mats.get(c); if (!m) mats.set(c, (m = worldMaterial(c))); return m; };
const burnt = () => { let m = mats.get(-1); if (!m) { m = worldMaterial(0x5a5560); m.uniforms.uChar.value = 0.28; mats.set(-1, m); } return m; };

export type Role = 'parked' | 'traffic' | 'police' | 'player' | 'mission' | 'idle';
let nextId = 1;
const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), up = new THREE.Vector3();

/** An arcade raycast car: springs and weight transfer are physical, grip and steering are tuned. */
export class Vehicle {
  readonly id = nextId++;
  readonly spec: Spec;
  readonly model: Model;
  readonly group = new THREE.Group();
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  role: Role = 'idle';
  driver = -1;               // cast index of whoever is behind the wheel
  owned = false;             // taking an owned car is a felony
  locked = false;
  spot = -1;
  health: number;
  fuse = -1;
  dead = false;
  deadTime = 0;
  invulnerable = false;
  hitByPlayer = 0;           // seconds of blame left on the player
  lastImpact = 0;
  siren = false;
  honk = 0;
  sinking = 0;
  // Controls
  throttle = 0; steer = 0; brake = 0; hand = false;
  // Lane-following state
  lane: Lane | null = null; laneT = 0; nextLane = -1; blocked = 0; ghost = 0; stuck = 0; reverse = 0; cruise = 1; offroad = 0;
  // Pose cache
  x = 0; y = 0; z = 0; yaw = 0; vx = 0; vz = 0; speed = 0; fwd = 0; slip = 0; upY = 1; grounded = 0;
  private preV = { x: 0, y: 0, z: 0 };
  private parts = new Map<PartName, THREE.Mesh>();
  private core: THREE.Mesh;
  private wheels: THREE.Mesh[] = [];
  private spin = 0; private steerVis = 0; private flip = 0; private still = 0;

  constructor(private phys: Physics, private scene: THREE.Object3D, signs: SignSheet, id: ModelId, readonly color: number, x: number, z: number, yaw: number, y = 0.05) {
    const s = (this.spec = SPECS[id]);
    this.model = buildModel(id, signs);
    this.health = s.health;
    const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    this.body = phys.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setLinearDamping(0.05).setAngularDamping(1.1).setCanSleep(true));
    const hh = (Math.min(s.top, 1.9) - 0.4) / 2;
    this.collider = phys.world.createCollider(RAPIER.ColliderDesc.cuboid(s.W / 2, hh, s.L / 2).setTranslation(0, 0.4 + hh, 0).setDensity(0).setFriction(0.25).setRestitution(0.18).setCollisionGroups(groups(GROUP.CAR, GROUP.STATIC | GROUP.CAR | GROUP.DEBRIS)), this.body);
    const m = s.mass, a = s.W * s.W, b = 1.3, c = s.L * s.L;
    this.body.setAdditionalMassProperties(m, { x: 0, y: 0.42, z: 0 }, { x: (m * (b + c)) / 10, y: (m * (a + c)) / 11, z: (m * (a + b)) / 6 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    const mat = paintMat(color);
    this.core = new THREE.Mesh(this.model.core, mat);
    this.group.add(this.core);
    for (const n of PARTS) { const g = this.model.parts[n]; if (g) { const p = new THREE.Mesh(g, mat); this.parts.set(n, p); this.group.add(p); } }
    for (let i = 0; i < 4; i++) { const w = new THREE.Mesh(this.model.wheel, mat); w.position.set((i % 2 ? 1 : -1) * this.model.track, this.model.wheelR, (i < 2 ? 1 : -1) * this.model.axle); this.wheels.push(w); this.group.add(w); }
    scene.add(this.group);
    this.read();
    this.sync(0);
  }

  read() {
    const p = this.body.translation(), r = this.body.rotation(), v = this.body.linvel();
    this.x = p.x; this.y = p.y; this.z = p.z; this.vx = v.x; this.vz = v.z;
    tmpQ.set(r.x, r.y, r.z, r.w);
    const f = tmpV.set(0, 0, 1).applyQuaternion(tmpQ);
    this.yaw = Math.atan2(f.x, f.z);
    this.upY = up.set(0, 1, 0).applyQuaternion(tmpQ).y;
    this.speed = Math.hypot(v.x, v.z);
    this.fwd = v.x * Math.sin(this.yaw) + v.z * Math.cos(this.yaw);
  }
  get smoking() { return !this.dead && this.health < this.spec.health * 0.42; }
  get active() { return this.role === 'player' || this.role === 'traffic' || this.role === 'police' || this.role === 'mission'; }

  /** One physics step of springs, grip, drive and steering. */
  step(dt: number, inWater: boolean) {
    const b = this.body;
    if (inWater && this.y < 0.2) { this.sinkStep(dt); return; }
    if (!this.active && b.isSleeping()) { this.preV.x = this.preV.y = this.preV.z = 0; return; }
    this.read();
    const s = this.spec, m = s.mass, r = b.rotation(), q = tmpQ.set(r.x, r.y, r.z, r.w).clone(), pos = b.translation(), lv = b.linvel(), av = b.angvel();
    const uw = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const k = (m * GRAVITY) / (4 * 0.14), c = (2 * Math.sqrt(k * (m / 4))) * 0.42, com = { x: pos.x + uw.x * 0.42, y: pos.y + uw.y * 0.42, z: pos.z + uw.z * 0.42 };
    let grounded = 0;
    if (uw.y > 0.35) for (let i = 0; i < 4; i++) {
      const o = new THREE.Vector3((i % 2 ? 1 : -1) * this.model.track, 0.7, (i < 2 ? 1 : -1) * this.model.axle).applyQuaternion(q);
      o.x += pos.x; o.y += pos.y; o.z += pos.z;
      const h = this.phys.ray(o.x, o.y, o.z, -uw.x, -uw.y, -uw.z, 0.84, GROUP.STATIC, b);
      if (!h) continue;
      grounded++;
      const x = 0.84 - h.timeOfImpact;
      const rx = o.x - com.x, ry = o.y - com.y, rz = o.z - com.z;
      const vp = (lv.x + av.y * rz - av.z * ry) * uw.x + (lv.y + av.z * rx - av.x * rz) * uw.y + (lv.z + av.x * ry - av.y * rx) * uw.z;
      const f = clamp(k * x - c * vp, 0, m * GRAVITY * 1.4) * dt;
      b.applyImpulseAtPoint({ x: uw.x * f, y: uw.y * f, z: uw.z * f }, o, true);
      this.wheels[i].position.y = this.model.wheelR + clamp(x - 0.14, -0.12, 0.12);
    }
    this.grounded = grounded;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), vf = this.fwd, vl = this.vx * cy - this.vz * sy;
    this.slip = Math.abs(vl);
    if (grounded >= 2 && !this.dead) {
      const wear = this.smoking ? 0.6 : 1, vmax = s.vmax * wear, dirt = this.offroad ? 0.86 : 1;
      let a = 0;
      if (this.throttle > 0) a = this.throttle * s.accel * wear * clamp(1.05 - Math.pow(Math.max(0, vf) / (vmax * dirt), 2.2), -0.4, 1) * (vf < 0 ? 1.8 : 1);
      else if (this.throttle < 0) a = vf > 1 ? this.throttle * 24 : this.throttle * s.accel * 0.65 * clamp(1 + vf / 10, 0, 1);
      a -= vf * 0.22 + Math.sign(vf) * Math.min(Math.abs(vf) * 3, 0.9);
      if (this.brake > 0) a -= clamp(vf * 9, -26, 26) * this.brake;
      if (this.hand) a -= clamp(vf * 2.2, -9, 9);
      // Grip bleeds sideways speed; past its limit the tail steps out and the car drifts.
      const grip = s.grip * (this.hand ? 0.22 : this.offroad ? 0.7 : 1), max = (this.hand ? 7 : 21) * (s.grip / 8);
      const lat = clamp(-vl * grip, -max, max);
      const ix = (sy * a + cy * lat) * m * dt, iz = (cy * a - sy * lat) * m * dt;
      // Pushed slightly below the centre of mass so the body squats, dives and leans.
      b.applyImpulseAtPoint({ x: ix, y: 0, z: iz }, { x: com.x - uw.x * 0.13, y: com.y - uw.y * 0.13, z: com.z - uw.z * 0.13 }, true);
      const turn = clamp(Math.abs(vf) / 5.5, 0, 1) * Math.sign(vf || 1), rate = (2.75 - clamp(Math.abs(vf) / 38, 0, 1) * 1.45) * (this.hand ? 1.4 : 1);
      const want = -this.steer * rate * turn, ay = b.angvel().y;
      b.applyTorqueImpulse({ x: 0, y: (damp(ay, want, 11, dt) - ay) * m * (s.W * s.W + s.L * s.L) / 11, z: 0 }, true);
    }
    // Land back on the wheels after a tumble.
    if (uw.y < 0.45 && this.speed < 3 && !this.dead) { if ((this.flip += dt) > 1.6) { this.flip = 0; b.setTranslation({ x: pos.x, y: pos.y + 0.9, z: pos.z }, true); b.setRotation({ x: 0, y: Math.sin(this.yaw / 2), z: 0, w: Math.cos(this.yaw / 2) }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); } } else this.flip = 0;
    const v = b.linvel();
    this.preV = { x: v.x, y: v.y, z: v.z };
    if (!this.active) { this.throttle = 0; this.steer = 0; this.brake = 1; this.still = this.speed < 0.12 && Math.abs(av.y) < 0.05 ? this.still + dt : 0; if (this.still > 0.6) { b.setLinvel({ x: 0, y: 0, z: 0 }, false); b.setAngvel({ x: 0, y: 0, z: 0 }, false); b.sleep(); this.still = 0; } }
  }
  private sinkStep(dt: number) {
    this.sinking += dt;
    const v = this.body.linvel(), av = this.body.angvel();
    const f = Math.exp(-2.4 * dt);
    this.body.setLinvel({ x: v.x * f, y: Math.max(v.y, -1.1 - this.sinking * 0.3) * 0.96, z: v.z * f }, true);
    this.body.setAngvel({ x: av.x * 0.95, y: av.y * f, z: av.z * 0.95 }, true);
    this.read();
    const w = this.body.linvel();
    this.preV = { x: w.x, y: w.y, z: w.z };
  }

  /** Speed lost to contacts during the last step, plus its direction in the car's own frame. */
  impact(): { dv: number; lx: number; lz: number } {
    if (this.body.isSleeping()) return { dv: 0, lx: 0, lz: 0 };
    const v = this.body.linvel(), dx = v.x - this.preV.x, dz = v.z - this.preV.z;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return { dv: Math.hypot(dx, dz), lx: dx * cy - dz * sy, lz: dx * sy + dz * cy };
  }

  hasPart(n: PartName) { return this.parts.has(n); }
  takePart(n: PartName): THREE.Mesh | null {
    const p = this.parts.get(n);
    if (!p) return null;
    this.parts.delete(n); this.group.remove(p);
    return p;
  }
  char() {
    const m = burnt();
    this.core.material = m;
    for (const w of this.wheels) w.material = m;
    for (const p of this.parts.values()) p.material = m;
  }
  sync(dt: number) {
    const p = this.body.translation(), r = this.body.rotation();
    this.group.position.set(p.x, p.y, p.z); this.group.quaternion.set(r.x, r.y, r.z, r.w);
    this.spin += (this.fwd / this.model.wheelR) * dt; this.steerVis = damp(this.steerVis, -this.steer * 0.5, 14, dt);
    this.wheels.forEach((w, i) => { w.rotation.set(this.spin, i < 2 ? this.steerVis : 0, 0, 'YXZ'); });
  }
  /** Is a ground point inside this car's footprint, grown by `pad`? */
  contains(x: number, z: number, pad: number) {
    const dx = x - this.x, dz = z - this.z, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return Math.abs(dx * cy - dz * sy) < this.spec.W / 2 + pad && Math.abs(dx * sy + dz * cy) < this.spec.L / 2 + pad;
  }
  /** Steer towards a point at a target speed. */
  driveTo(tx: number, tz: number, speed: number) {
    const err = wrapAngle(Math.atan2(tx - this.x, tz - this.z) - this.yaw);
    if (this.reverse > 0) { this.throttle = -0.8; this.steer = clamp(err * 1.4, -1, 1); this.brake = 0; return; }
    this.steer = clamp(-err * 2.3, -1, 1);
    const slow = Math.abs(err) > 0.9 ? Math.min(speed, 8) : speed, e = slow - this.fwd;
    this.throttle = e > 0 ? clamp(e * 0.5, 0.15, 1) : 0;
    this.brake = e < -1 ? clamp(-e * 0.14, 0, 1) : 0;
  }
  dispose() { this.scene.remove(this.group); this.phys.world.removeRigidBody(this.body); }
}
