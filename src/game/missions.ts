import { dist2 } from '../core';
import { Actor } from './actor';
import { HERO, Person, STORY, castIndex } from './cast';
import type { Game } from './game';
import type { Vehicle } from './vehicle';

type Who = 'jason' | keyof typeof STORY;
const PEOPLE: Record<Who, Person> = { jason: HERO, ...STORY };
export interface Line { who: Person; text: string }
type Say = [Who, string][];

/** The vocabulary missions are written in. `at` names a place on the island. */
type Step =
  | { type: 'dialogue'; lines: Say; enter?: (m: Missions) => void }
  | { type: 'go_to'; text: string; at: string; r: number; enter?: (m: Missions) => void }
  | { type: 'interact'; text: string; at: string; prompt: string; r?: number; act?: (m: Missions) => void }
  | { type: 'pickup'; text: string; at: string; item: string }
  | { type: 'chase_and_ram'; text: string; resist: number; escape: number }
  | { type: 'fly_to'; text: string; at: string; r: number }
  | { type: 'aerial_drop'; text: string; at: string; r: number; count: number };
export interface Mission { id: string; title: string; reward: number; steps: Step[]; start?: (m: Missions) => void; cleanup?: (m: Missions) => void }

export const MISSIONS: Mission[] = [
  {
    id: 'rent', title: 'Rent Collection', reward: 800,
    start: (m) => m.placeTruck(),
    cleanup: (m) => m.clearRent(),
    steps: [
      { type: 'dialogue', lines: [
        ['brian', "Jason! You're living in my boathouse for free, so today you earn it."],
        ['jason', 'What do you need, Brian?'],
        ['brian', "Dale. South end, by the water. Three months behind on rent and he's ducking my calls."],
        ['brian', "Go knock. Be polite. Then stop being polite."],
      ] },
      { type: 'go_to', text: "Drive to Dale's house", at: 'tenant', r: 16 },
      { type: 'interact', text: "Knock on Dale's door", at: 'tenant', prompt: 'Knock', act: (m) => { m.g.audio.knock(); m.showDale(); } },
      { type: 'dialogue', lines: [
        ['dale', 'Whoever it is, I already found Jesus!'],
        ['jason', "Brian wants his rent, Dale."],
        ['dale', "Rent? Ha! Funny story. It's all tied up in... frozen assets!"],
      ], enter: () => {} },
      { type: 'chase_and_ram', text: 'Ram the ice cream truck until Dale gives up', resist: 100, escape: 170 },
      { type: 'dialogue', lines: [
        ['dale', "Okay! Okay! You're denting the freezer, man!"],
        ['jason', 'The rent.'],
        ['dale', "It's in the sprinkles tub. All of it. Just... leave me the fudge bars."],
      ] },
    ],
  },
  {
    id: 'sugar', title: 'Powdered Sugar', reward: 2500,
    start: (m) => { if (!m.g.plane.occupied) m.g.plane.reset(); },
    steps: [
      { type: 'dialogue', lines: [
        ['brian', 'You ever fly a seaplane?'],
        ['jason', 'No.'],
        ['brian', "Great. It's just a boat that gets ideas. Roxanne at the trailer park has a load of powdered sugar for me."],
        ['jason', 'Powdered sugar.'],
        ['brian', "For baking, Jason. Drop it on the red X on the beach. And let go early, it keeps moving after you do."],
      ] },
      { type: 'pickup', text: 'Collect the "powdered sugar" at the trailer park', at: 'pickup', item: 'Powdered sugar' },
      { type: 'dialogue', lines: [['roxanne', "Three bags. Don't sneeze near 'em."], ['jason', "It's for baking."], ['roxanne', 'Sure it is, hon.']] },
      { type: 'go_to', text: 'Take the sugar to the seaplane at the end of the pier', at: 'planeDock', r: 7 },
      { type: 'interact', text: 'Board the seaplane', at: 'planeDock', prompt: 'Board seaplane', r: 11, act: (m) => m.g.boardPlane() },
      { type: 'fly_to', text: 'Hold W to take off, then fly to the south beach', at: 'drop', r: 120 },
      { type: 'aerial_drop', text: 'Drop the sugar on the red X', at: 'drop', r: 11, count: 3 },
    ],
  },
];

export class Missions {
  active: Mission | null = null; step = 0; done = new Set<string>();
  lines: Line[] = []; line = 0; chars = 0;
  resist = 0; parcels = 0; truck: Vehicle | null = null; dale: Actor | null = null; brian: Actor; roxanne: Actor;
  carrying = ''; flash = 0;
  private lost = 0; private ramT = 0; private afterLines: (() => void) | null = null; private typeT = 0; private phase: 'run' | 'drive' | 'stop' = 'run'; private stopT = 0;

  constructor(readonly g: Game) {
    const b = g.isl.places.brian, r = g.isl.places.pickup;
    this.brian = this.person('brian', b.x, b.z); this.roxanne = this.person('roxanne', r.x + 0.4, r.z - 1.6);
  }
  private person(who: keyof typeof STORY, x: number, z: number) { const a = new Actor(castIndex(STORY[who]), x, z, 'story', 999); a.script = true; a.state = 'stand'; this.g.folk.story.push(a); return a; }
  get cur(): Step | null { return this.active?.steps[this.step] ?? null; }
  get talking() { return this.lines.length > 0; }
  /** Story moments where nobody calls the police. */
  get lawless() { return this.cur?.type === 'chase_and_ram' && this.phase === 'stop'; }
  get next(): Mission { return MISSIONS.find((m) => !this.done.has(m.id)) ?? MISSIONS[this.done.size && this.last === 'rent' ? 1 : 0]; }
  private last = '';

  say(lines: Say | Line[], then?: () => void) { this.lines = lines.map((l) => (Array.isArray(l) ? { who: PEOPLE[l[0]], text: l[1] } : l)); this.line = 0; this.chars = 0; this.afterLines = then ?? null; }
  advanceLine() {
    const l = this.lines[this.line];
    if (this.chars < l.text.length) { this.chars = l.text.length; return; }
    this.line++; this.chars = 0; this.g.audio.blip();
    if (this.line >= this.lines.length) { this.lines = []; const f = this.afterLines; this.afterLines = null; f?.(); }
  }
  start(m: Mission) { this.active = m; this.step = 0; this.last = m.id; m.start?.(this); this.enter(); }
  private enter() {
    const s = this.cur!; this.flash = 1.2;
    if (s.type === 'dialogue') { s.enter?.(this); this.say(s.lines, () => this.advance()); }
    if (s.type === 'chase_and_ram') { this.resist = s.resist; this.lost = 0; this.phase = 'run'; if (this.dale) this.dale.state = 'walk'; }
    if (s.type === 'aerial_drop') this.parcels = s.count;
    if (s.type === 'go_to') s.enter?.(this);
  }
  advance() {
    if (!this.active) return;
    this.step++;
    if (this.step >= this.active.steps.length) return this.pass();
    this.g.audio.blip(3); this.enter();
  }
  private pass() {
    const m = this.active!; this.done.add(m.id); this.finish();
    this.g.money += m.reward; this.g.audio.pass(); this.g.hud.banner('MISSION COMPLETE', `${m.title}  +$${m.reward.toLocaleString('en-US')}`, '#8fe04a');
  }
  fail(why: string) {
    if (!this.active) return;
    const m = this.active; this.finish();
    this.g.audio.fail(); this.g.hud.banner('MISSION FAILED', `${why}  (${m.title})`, '#f0524a');
  }
  private finish() { this.active?.cleanup?.(this); this.active = null; this.lines = []; this.afterLines = null; this.carrying = ''; this.parcels = 0; }

  // ---------- Rent Collection ----------
  placeTruck() {
    this.clearRent(true);
    const p = this.g.isl.places.truck, v = this.g.fleet.nearest(p.x, p.z, 4); if (v && v !== this.g.car) this.g.fleet.remove(v);
    this.truck = this.g.fleet.spawn('icecream', p.x, p.z, p.yaw); this.truck.role = 'idle'; this.truck.invulnerable = true; this.truck.locked = true; this.truck.role = 'mission';
  }
  showDale() { const p = this.g.isl.places.tenant; this.dale = this.person('dale', p.x + Math.sin(p.yaw) * -1.1, p.z + Math.cos(p.yaw) * -1.1); this.dale.yaw = p.yaw; }
  clearRent(now = false) {
    const t = this.truck, d = this.dale; this.truck = null; this.dale = null;
    if (t) { t.role = 'idle'; t.locked = false; t.driver = -1; t.invulnerable = false; if (now) this.g.fleet.remove(t); }
    if (d) { this.g.folk.story = this.g.folk.story.filter((a) => a !== d); if (!now && !d.vehicle) { const n = this.g.folk.spawn(d.x, d.z, d.cast); n.state = 'flee'; n.timer = 14; n.fearX = this.g.player.x; n.fearZ = this.g.player.z; } }
  }
  onRam(v: Vehicle, dv: number) {
    if (v !== this.truck || this.cur?.type !== 'chase_and_ram' || this.phase !== 'drive' || this.ramT > 0 || dv < 1.4) return;
    this.ramT = 0.4; this.resist = Math.max(0, this.resist - (5 + dv * 3)); this.g.hitMark(false); this.g.audio.cash();
  }
  private chase(s: Extract<Step, { type: 'chase_and_ram' }>, dt: number) {
    const t = this.truck!, d = this.dale!, g = this.g;
    this.ramT -= dt;
    if (this.phase === 'run') {
      const dx = t.x - d.x, dz = t.z - d.z, l = Math.hypot(dx, dz) || 1;
      d.vx = (dx / l) * 5.4; d.vz = (dz / l) * 5.4; this.lost += dt;
      if (l < 2.8 || this.lost > 5) { d.vehicle = t; t.driver = d.cast; t.lane = null; t.cruise = 1.45; this.phase = 'drive'; this.lost = 0; g.audio.door(); }
    } else if (this.phase === 'drive') {
      g.fleet.followLane(t, dt, false); d.x = t.x; d.z = t.z;
      const far = g.distTo(t.x, t.z);
      t.cruise = far > 70 ? 0.95 : far > 42 ? 1.2 : 1.5;
      this.lost = far > s.escape ? this.lost + dt : 0;
      if (this.lost > 7) return this.fail('Dale got away');
      if (t.sinking > 0) this.resist = 0;
      if (this.resist <= 0) { this.phase = 'stop'; this.stopT = 0; }
    } else {
      t.throttle = 0; t.brake = 1; t.steer = 0; this.stopT += dt;
      if (d.vehicle && (t.speed < 1 || this.stopT > 2.5)) { const p = t.sinking > 0 ? { x: g.player.x + 1.5, z: g.player.z } : g.fleet.exitSpot(t); d.vehicle = null; t.driver = -1; d.x = p.x; d.z = p.z; d.vx = d.vz = 0; d.state = 'cower'; d.yaw = 0; g.audio.door(); this.stopT = 0; }
      if (!d.vehicle && this.stopT > 1.1) this.advance();
    }
  }

  // ---------- Powdered Sugar ----------
  onParcel(x: number, z: number) {
    const s = this.cur; if (s?.type !== 'aerial_drop') return;
    const p = this.g.isl.places[s.at], d = dist2(x, z, p.x, p.z);
    if (d <= s.r) { this.g.hud.toast(d < 4 ? 'BULLSEYE!' : 'ON TARGET!'); return this.advance(); }
    this.g.hud.toast(`MISSED BY ${Math.round(d)}m`);
    if (this.parcels <= 0 && !this.g.plane.parcels.length) this.fail('All the sugar missed the X');
  }

  /** Where the arrow, blip and ground ring should point. */
  target(): { x: number; z: number; r: number } | null {
    const s = this.cur, g = this.g;
    if (!this.active) { return { x: this.brian.x, z: this.brian.z, r: 0 }; }
    if (!s || s.type === 'dialogue') return null;
    if (s.type === 'chase_and_ram') return this.truck ? { x: this.truck.x, z: this.truck.z, r: 0 } : null;
    const p = g.isl.places[s.at];
    return { x: p.x, z: p.z, r: s.type === 'aerial_drop' || s.type === 'fly_to' ? 11 : s.type === 'pickup' || s.type === 'interact' ? 1.6 : Math.min(s.r, 3) };
  }
  get text(): string {
    const s = this.cur; if (!s || s.type === 'dialogue') return '';
    return s.type === 'aerial_drop' ? `${s.text} with SPACE (${this.parcels} left)` : s.text;
  }
  /** The mission's own use for the interact key, if any. */
  prompt(): { text: string; act: () => void } | null {
    const g = this.g, s = this.cur;
    if (g.plane.occupied || g.car) return null;
    if (!this.active && dist2(g.player.x, g.player.z, this.brian.x, this.brian.z) < 3) {
      const m = this.next; return { text: this.done.has(m.id) ? `Replay: ${m.title}` : 'Talk to Brian', act: () => this.start(m) };
    }
    if (s?.type === 'interact' || s?.type === 'pickup') {
      const p = g.isl.places[s.at];
      if (dist2(g.player.x, g.player.z, p.x, p.z) < (s.type === 'interact' ? s.r ?? 2.8 : 3)) return s.type === 'interact' ? { text: s.prompt, act: () => { s.act?.(this); this.advance(); } } : { text: 'Pick up the sugar', act: () => { this.carrying = s.item; g.audio.cash(); this.advance(); } };
    }
    return null;
  }
  typeText(dt: number) {
    if (!this.talking) return;
    const l = this.lines[this.line];
    if (this.chars < l.text.length) { this.chars = Math.min(l.text.length, this.chars + dt * 46); if ((this.typeT -= dt) <= 0) { this.typeT = 0.06; this.g.audio.type(); } }
  }
  update(dt: number) {
    this.flash = Math.max(0, this.flash - dt);
    const s = this.cur, g = this.g; if (!s) return;
    if (s.type === 'go_to' || s.type === 'fly_to') {
      const p = g.isl.places[s.at];
      if (g.distTo(p.x, p.z) < s.r && (s.type === 'go_to' || g.plane.flying)) this.advance();
      if (s.type === 'fly_to' && !g.plane.occupied) this.step--;
    } else if (s.type === 'chase_and_ram') this.chase(s, dt);
    else if (s.type === 'aerial_drop' && !g.plane.occupied && !g.plane.parcels.length) { this.step -= 2; }
  }
}
