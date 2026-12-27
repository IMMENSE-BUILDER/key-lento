import { TAU, wrapAngle } from '../core';
import { SpriteBatch } from '../render/pipeline';
import { DIRS, FH, FW, ROW, SHEET_H, SHEET_W } from '../render/people';
import { WeaponId } from './weapons';
import type { Vehicle } from './vehicle';

export type NpcState = 'walk' | 'cross' | 'enter' | 'inside' | 'dodge' | 'flee' | 'cower' | 'down' | 'stand' | 'chase' | 'ride';
export const dirOf = (yaw: number) => ((Math.round((yaw / TAU) * DIRS) % DIRS) + DIRS) % DIRS;
const LEG = 11;

/** Anyone on foot: the player, townspeople, police and story characters. */
export class Actor {
  y = 0; yaw = 0; vx = 0; vz = 0; health: number; dead = false; downT = 0; hurtT = 0; walk = 0; punchT = 0; swim = false; hidden = false;
  weapon: WeaponId = 'fists'; cool = 0; aiming = false; aimYaw = 0;
  state: NpcState = 'walk'; node = -1; prev = -1; timer = 0; dodgeX = 0; dodgeZ = 0; fearX = 0; fearZ = 0; pace = 1.5; stuck = 0; script = false; vehicle: Vehicle | null = null; knock = 0;
  constructor(readonly cast: number, public x: number, public z: number, readonly kind: 'player' | 'npc' | 'cop' | 'story', health = 60) { this.health = health; }

  move(dt: number) { this.walk += Math.hypot(this.vx, this.vz) * dt; }
  draw(b: SpriteBatch) {
    if (this.hidden || this.vehicle) return;
    const l = this.cast, uw = FW / SHEET_W, moving = Math.hypot(this.vx, this.vz) > 0.4, fl = this.hurtT > 0 ? 1.7 : 1;
    const cell = (row: number, d: number, y0: number, h: number, foot: number) => b.add(this.x, this.y, this.z, d * uw, (row * FH + y0) / SHEET_H, uw, h / SHEET_H, FW, h, foot, l, fl, fl > 1 ? 1.1 : 1, fl > 1 ? 1.1 : 1, 0);
    const face = dirOf(this.aiming ? this.aimYaw : this.yaw), stride = ROW.walk + (Math.floor(this.walk / 0.62) % 4), legs = moving ? stride : ROW.idle;
    if (this.dead || this.state === 'down') return cell(ROW.fall, dirOf(this.yaw), 0, FH, 4);
    if (this.swim) return cell(this.aiming ? ROW.aim : ROW.idle, face, 0, FH - 13, 3);
    if (this.punchT > 0.12) return cell(ROW.punch, face, 0, FH, 1);
    if (this.state === 'cower') return cell(ROW.hands, face, 0, FH, 1);
    if (this.aiming && this.weapon !== 'fists') {
      // Upper body faces the target while the legs keep walking in the direction of travel.
      let ly = this.yaw; if (moving && Math.abs(wrapAngle(ly - this.aimYaw)) > 1.9) ly += Math.PI;
      cell(legs, moving ? dirOf(ly) : face, FH - LEG, LEG, 1);
      return cell(this.weapon === 'pistol' ? ROW.aim : ROW.aimLong, face, 0, FH - LEG, 1 - LEG);
    }
    cell(legs, face, 0, FH, 1);
  }
}
