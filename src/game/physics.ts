import RAPIER from '@dimforge/rapier3d-compat';
import { Island } from '../world/island';

export { RAPIER };
export const GROUP = { STATIC: 1, CAR: 2, DEBRIS: 4 } as const;
export const groups = (member: number, filter: number) => (member << 16) | filter;
export const GRAVITY = 19;

export class Physics {
  world!: RAPIER.World;
  private kcc!: RAPIER.KinematicCharacterController;
  async init(island: Island) {
    await RAPIER.init();
    const w = (this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 }));
    w.timestep = 1 / 60;
    const g = new Float32Array(island.ground), idx = new Uint32Array(g.length / 3).map((_, i) => i);
    // Reverse any clockwise triangles so the walkable side always faces up.
    for (let i = 0; i < g.length; i += 9) {
      const c = (g[i + 5] - g[i + 2]) * (g[i + 6] - g[i]) - (g[i + 3] - g[i]) * (g[i + 8] - g[i + 2]);
      if (c < 0) { const k = i / 3; idx[k + 1] = k + 2; idx[k + 2] = k + 1; }
    }
    const all = groups(GROUP.STATIC, 0xffff);
    w.createCollider(RAPIER.ColliderDesc.trimesh(g, idx).setFriction(0.6).setCollisionGroups(all));
    for (const b of island.boxes) w.createCollider(RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }).setFriction(0.3).setRestitution(0.1).setCollisionGroups(all));
    for (const t of island.trunks) w.createCollider(RAPIER.ColliderDesc.cylinder(2, t.r).setTranslation(t.x, 2, t.z).setFriction(0.2).setCollisionGroups(all));
    this.kcc = w.createCharacterController(0.03);
    this.kcc.setSlideEnabled(true);
    this.shape = w.createCollider(RAPIER.ColliderDesc.capsule(0.4, 0.38).setSensor(true).setCollisionGroups(groups(0, 0)));
    w.step();
  }
  private shape!: RAPIER.Collider;

  /** Slide a walking body against walls and cars; height is handled by the caller. */
  slide(x: number, z: number, dx: number, dz: number, ignore?: RAPIER.RigidBody): { x: number; z: number } {
    this.shape.setTranslation({ x, y: 1.05, z });
    this.kcc.computeColliderMovement(this.shape, { x: dx, y: 0, z: dz }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, GROUP.STATIC | GROUP.CAR), (c) => !ignore || c.parent()?.handle !== ignore.handle);
    const m = this.kcc.computedMovement();
    return { x: x + m.x, z: z + m.z };
  }
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, mask: number, ignore?: RAPIER.RigidBody) {
    return this.world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx, y: dy, z: dz }), max, true, undefined, groups(0xffff, mask), undefined, ignore);
  }
  /** True when no building stands between two points. */
  sees(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.5) return true;
    return !this.ray(ax, 1.7, az, dx / l, 0, dz / l, l, GROUP.STATIC);
  }
}
