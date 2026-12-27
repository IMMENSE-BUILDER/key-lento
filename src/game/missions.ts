import { dist2 } from '../core';
import { Actor } from './actor';
import { HERO, Person, STORY, castIndex } from './cast';
import type { Game } from './game';
import type { Vehicle } from './vehicle';
import type { SeaGate } from './marine';
import type { ModelId } from './models';
import type { WeaponId } from './weapons';
import { clearSpot } from './extras';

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
  | { type: 'aerial_drop'; text: string; at: string; r: number; count: number }
  | { type: 'steal'; text: string }
  | { type: 'deliver'; text: string; at: string; time?: number }
  | { type: 'collect'; text: string; at: string[]; time?: number }
  | { type: 'fight'; text: string; at: string; count: number; arms: WeaponId[] }
  | { type: 'wreck'; text: string }
  | { type: 'lose_law'; text: string; stars: number }
  | { type: 'race'; text: string; gates: { x: number; z: number }[] }
  | { type: 'freight'; text: string; gates: SeaGate[]; limit: number }
  | { type: 'fare'; text: string };
export interface Mission { id: string; title: string; reward: number; giver?: keyof typeof STORY; side?: boolean; finish?: (m: Missions) => void; steps: Step[]; start?: (m: Missions) => void; cleanup?: (m: Missions) => void }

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
  {
    id: 'wheels', title: 'Valet Service', reward: 1500, giver: 'marisol', start: (m) => m.placeCar('exotic', 'exotic'), cleanup: (m) => m.clearRent(),
    steps: [
      { type: 'dialogue', lines: [['marisol', "You're the one Brian sends when he wants something done badly."], ['jason', 'I prefer "with enthusiasm".'], ['marisol', 'A man parked his Veloce behind my club and forgot to pay his tab. Two years of tab.'], ['marisol', "Bring it to the west waterfront. If it's scratched, I'll cry. If it's burning, you will."]] },
      { type: 'steal', text: 'Take the Veloce from the car park behind the shops' },
      { type: 'lose_law', text: 'The alarm called the police. Lose them', stars: 2 },
      { type: 'deliver', text: 'Bring the Veloce to the west waterfront', at: 'sombraDrop' },
    ],
  },
  {
    id: 'debt', title: 'Neon Debt', reward: 2200, giver: 'marisol',
    steps: [
      { type: 'dialogue', lines: [['marisol', 'Some out-of-towners took my takings. All of it, in a briefcase, like a film.'], ['jason', 'And they are where?'], ['marisol', 'Counting it in the car park west of the highway. Take a gun. They did.']] },
      { type: 'fight', text: 'Take out the crew in the car park', at: 'debt', count: 5, arms: ['pistol', 'pistol', 'smg'] },
      { type: 'collect', text: 'Grab the briefcase', at: ['debt'] },
      { type: 'lose_law', text: 'Somebody heard that. Lose the police', stars: 3 },
      { type: 'go_to', text: 'Take the briefcase back to Marisol', at: 'marisol', r: 5 },
      { type: 'dialogue', lines: [['marisol', "It's all here. Even the coat-check money."], ['jason', "I counted it. Twice. For safety."]] },
    ],
  },
  {
    id: 'swamp', title: 'Swamp Run', reward: 1400, giver: 'ray',
    steps: [
      { type: 'dialogue', lines: [['ray', "Got five crates of fireworks sat out by the dirt roads. Rain's comin'."], ['jason', "There isn't a cloud up there."], ['ray', "My knee says rain. You gonna argue with the knee?"]] },
      { type: 'collect', text: 'Collect the fireworks before the rain', at: ['crate0', 'crate1', 'crate2', 'crate3', 'crate4'], time: 170 },
      { type: 'go_to', text: 'Take the crates back to Ray', at: 'ray', r: 8 },
      { type: 'dialogue', lines: [['ray', "All five, dry as a cracker. Told ya it'd be close."], ['jason', 'It never rained, Ray.'], ['ray', "'Cause you hurried."]] },
    ],
  },
  {
    id: 'still', title: 'Bad Neighbours', reward: 2000, giver: 'ray', start: (m) => m.placeWrecks(['still0', 'still1', 'still2']), cleanup: (m) => { for (const v of m.wrecks) if (!v.dead) v.role = 'idle'; m.wrecks = []; },
    steps: [
      { type: 'dialogue', lines: [['ray', "Cousin Lyle's sellin' moonshine outta three vans. MY recipe."], ['jason', 'You want the recipe back?'], ['ray', "I want the vans in the sky."]] },
      { type: 'wreck', text: "Blow up Lyle's vans" },
      { type: 'lose_law', text: 'Lose the police', stars: 2 },
    ],
  },
  {
    id: 'container', title: 'Wrong Container', reward: 2600, giver: 'olga',
    steps: [
      { type: 'dialogue', lines: [['olga', 'Is simple job. Container is mine. Men beside container do not agree.'], ['jason', 'How many men?'], ['olga', 'Six. Maybe is less simple job.']] },
      { type: 'fight', text: "Clear Olga's container yard", at: 'yard', count: 6, arms: ['pistol', 'smg', 'shotgun'] },
      { type: 'collect', text: 'Take the shipping papers', at: ['yard'] },
      { type: 'lose_law', text: 'Port police are coming. Lose them', stars: 2 },
      { type: 'go_to', text: 'Bring the papers to Olga', at: 'olga', r: 6 },
      { type: 'dialogue', lines: [['olga', 'Good. Now container is mine on paper also.'], ['jason', "What's in it?"], ['olga', 'Garden gnomes. Four thousand.']] },
    ],
  },
  {
    id: 'haul', title: 'Fragile Goods', reward: 2400, giver: 'olga', start: (m) => m.placeCar('boxtruck', 'truckLoad'), cleanup: (m) => m.clearRent(),
    steps: [
      { type: 'dialogue', lines: [['olga', 'Gnomes are sold. Rich man, Isla Dorada, yacht club. He waits.'], ['jason', 'How long does he wait?'], ['olga', 'Three minutes. Rich, but not patient.']] },
      { type: 'steal', text: "Get in Olga's truck" },
      { type: 'deliver', text: 'Deliver the gnomes to the yacht club on Isla Dorada', at: 'haulEnd', time: 180 },
    ],
  },
  {
    id: 'air', title: 'Air Mail', reward: 3500, giver: 'sterling', start: (m) => { if (!m.g.plane.occupied) m.g.plane.reset('planeD'); },
    steps: [
      { type: 'dialogue', lines: [['sterling', 'The gnomes are divine. Now, my golf club has a policy against deliveries.'], ['jason', 'So?'], ['sterling', 'So it has no policy against the sky. One parcel on the green, one on the Cargo Key runway.'], ['jason', 'What is in the parcels?'], ['sterling', 'Smaller gnomes.']] },
      { type: 'interact', text: 'Board the seaplane at the end of the yacht pier', at: 'dockD', prompt: 'Board seaplane', r: 13, act: (m) => m.g.boardPlane() },
      { type: 'fly_to', text: 'Take off and fly to the golf course', at: 'golf', r: 120 },
      { type: 'aerial_drop', text: 'Drop a parcel on the green', at: 'golf', r: 12, count: 3 },
      { type: 'fly_to', text: 'Fly north to the Cargo Key runway', at: 'strip', r: 120 },
      { type: 'aerial_drop', text: 'Drop a parcel on the runway', at: 'strip', r: 12, count: 3 },
    ],
  },
  {
    id: 'light', title: 'Last Light', reward: 10000, giver: 'sterling',
    steps: [
      { type: 'dialogue', lines: [['sterling', 'Someone has been keeping a ledger. Brian, Marisol, Ray, Olga, me. You, Jason.'], ['jason', 'Who?'], ['sterling', 'The lighthouse keeper. One does get bored up there. He has hired rather a lot of friends.']] },
      { type: 'fight', text: 'Storm the lighthouse', at: 'beacon', count: 8, arms: ['smg', 'shotgun', 'rifle', 'pistol'] },
      { type: 'collect', text: 'Take the ledger', at: ['beacon'] },
      { type: 'lose_law', text: 'Every deputy on the chain is coming. Lose them', stars: 4 },
      { type: 'go_to', text: 'Bring the ledger to Sterling', at: 'sterling', r: 6 },
      { type: 'dialogue', lines: [['sterling', "Splendid. Shall we burn it?"], ['jason', "Page forty's just a drawing of a flamingo."], ['sterling', 'Then keep page forty.']] },
    ],
  },
];
const GIVERS = ['brian', 'marisol', 'ray', 'olga', 'sterling'] as const;

export class Missions {
  active: Mission | null = null; step = 0; done = new Set<string>();
  lines: Line[] = []; line = 0; chars = 0;
  resist = 0; parcels = 0; truck: Vehicle | null = null; dale: Actor | null = null; brian: Actor; roxanne: Actor;
  givers: { who: (typeof GIVERS)[number]; a: Actor }[]; clock = 0; got = new Set<number>(); gate = 0; wrecks: Vehicle[] = []; goons: Actor[] = []; rider = false; fare = { x: 0, z: 0 }; private farePay = 0;
  carrying = ''; flash = 0;
  private lost = 0; private ramT = 0; private afterLines: (() => void) | null = null; private typeT = 0; private phase: 'run' | 'drive' | 'stop' = 'run'; private stopT = 0;

  constructor(readonly g: Game) {
    const b = g.isl.places.brian, r = g.isl.places.pickup;
    this.brian = this.person('brian', b.x, b.z); this.roxanne = this.person('roxanne', r.x + 0.4, r.z - 1.6);
    this.givers = GIVERS.map((who) => { const q = g.isl.places[who]; const a = who === 'brian' ? this.brian : this.person(who, q.x, q.z); return { who, a }; });
  }
  private person(who: keyof typeof STORY, x: number, z: number) { const a = new Actor(castIndex(STORY[who]), x, z, 'story', 999); a.script = true; a.state = 'stand'; this.g.folk.story.push(a); return a; }
  get cur(): Step | null { return this.active?.steps[this.step] ?? null; }
  get talking() { return this.lines.length > 0; }
  /** Story moments where nobody calls the police. */
  get lawless() { return (this.cur?.type === 'chase_and_ram' && this.phase === 'stop') || this.cur?.type === 'fight' || this.cur?.type === 'race'; }
  /** What a character offers: their first unfinished job, then replays in turn. */
  offer(who: string): Mission { const l = MISSIONS.filter((m) => (m.giver ?? 'brian') === who); return l.find((m) => !this.done.has(m.id)) ?? l[(l.findIndex((m) => m.id === this.last) + 1) % l.length]; }
  open(who: string) { return !this.done.has(this.offer(who).id); }
  get chaseTruck() { return this.cur?.type === 'chase_and_ram' ? this.truck : null; }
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
    if ((s.type === 'collect' || s.type === 'deliver') && s.time) this.clock = s.time;
    if (s.type === 'collect') this.got.clear();
    if (s.type === 'race') { this.clock = -3; this.gate = 0; }
    if (s.type === 'freight') { this.clock = s.limit; this.gate = 0; }
    if (s.type === 'lose_law' && this.g.law.stars < s.stars) this.g.law.setStars(s.stars);
    if (s.type === 'fare') { this.rider = false; this.fare = this.g.extras.nextFare(false); }
    if (s.type === 'fight') { const p = this.g.isl.places[s.at]; for (let i = 0; i < s.count; i++) { const q = clearSpot(this.g, p.x, p.z, i, s.count, 4 + (i % 3) * 2), a = new Actor(castIndex(STORY.goon), q.x, q.z, 'npc', 70); a.script = true; a.state = 'stand'; a.yaw = i * 2; a.weapon = s.arms[i % s.arms.length]; a.cool = 0.6 + i * 0.25; this.goons.push(a); } }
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
    const m = this.active!; if (m.finish) { this.finish(); m.finish(this); this.g.extras.save(); return; }
    this.done.add(m.id); this.finish();
    this.g.money += m.reward; this.g.audio.pass(); this.g.hud.banner('MISSION COMPLETE', `${m.title}  +$${m.reward.toLocaleString('en-US')}`, '#8fe04a'); this.g.extras.save();
  }
  fail(why: string) {
    if (!this.active) return;
    const m = this.active; this.finish();
    this.g.audio.fail(); this.g.hud.banner('MISSION FAILED', `${why}  (${m.title})`, '#f0524a');
  }
  private finish() { this.active?.cleanup?.(this); this.active = null; this.lines = []; this.afterLines = null; this.carrying = ''; this.parcels = 0; for (const a of this.goons) { a.script = false; if (!a.dead) { a.state = 'flee'; a.timer = 12; } this.g.folk.npcs.push(a); } this.goons = []; this.rider = false; }
  placeCar(id: ModelId, at: string) { this.clearRent(true); const p = this.g.isl.places[at], v = this.g.fleet.nearest(p.x, p.z, 4); if (v && v !== this.g.car) this.g.fleet.remove(v); this.truck = this.g.fleet.spawn(id, p.x, p.z, p.yaw); this.truck.role = 'mission'; this.truck.health = this.truck.spec.health * 2; }
  placeWrecks(at: string[]) { this.wrecks = at.map((n) => { const p = this.g.isl.places[n], v = this.g.fleet.spawn('van', p.x, p.z, p.yaw, 0x8c3b34); v.role = 'mission'; return v; }); }
  keeps(v: Vehicle) { return v === this.truck || this.wrecks.includes(v); }

  // ---------- Rent Collection ----------
  placeTruck() {
    this.clearRent(true);
    const p = this.g.isl.places.truck, v = this.g.fleet.nearest(p.x, p.z, 4); if (v && v !== this.g.car) this.g.fleet.remove(v);
    this.truck = this.g.fleet.spawn('icecream', p.x, p.z, p.yaw); this.truck.role = 'idle'; this.truck.invulnerable = true; this.truck.locked = true; this.truck.role = 'mission';
  }
  showDale() { const p = this.g.isl.places.tenant; this.dale = this.person('dale', p.x + Math.sin(p.yaw) * -1.1, p.z + Math.cos(p.yaw) * -1.1); this.dale.yaw = p.yaw; }
  clearRent(now = false) {
    const t = this.truck, d = this.dale; this.truck = null; this.dale = null;
    if (t) { if (t !== this.g.car) { t.role = 'idle'; t.driver = -1; } t.locked = false; t.invulnerable = false; if (now) this.g.fleet.remove(t); }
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
    if (s?.type === 'freight') return s.gates[this.gate];
    if (g.marine.occupied) return null;
    if (!this.active) { const l = this.givers.filter((q) => this.open(q.who)).sort((a, b) => g.distTo(a.a.x, a.a.z) - g.distTo(b.a.x, b.a.z)); return l[0] ? { x: l[0].a.x, z: l[0].a.z, r: 0 } : null; }
    if (!s || s.type === 'dialogue') return null;
    if (s.type === 'chase_and_ram') return this.truck ? { x: this.truck.x, z: this.truck.z, r: 0 } : null;
    if (s.type === 'steal') return this.truck ? { x: this.truck.x, z: this.truck.z, r: 0 } : null;
    if (s.type === 'lose_law') return null;
    if (s.type === 'race') return { ...s.gates[this.gate], r: 8 };
    if (s.type === 'fare') return { ...this.fare, r: 5 };
    if (s.type === 'deliver' && this.truck && g.car !== this.truck) return { x: this.truck.x, z: this.truck.z, r: 0 };
    const near = <T extends { x: number; z: number }>(l: T[]) => l.sort((a, b) => g.distTo(a.x, a.z) - g.distTo(b.x, b.z))[0];
    if (s.type === 'wreck') { const v = near(this.wrecks.filter((q) => !q.dead)); return v ? { x: v.x, z: v.z, r: 0 } : null; }
    if (s.type === 'fight') { const a = near(this.goons.filter((q) => !q.dead)); return a ? { x: a.x, z: a.z, r: 0 } : null; }
    if (s.type === 'collect') { const p = near(s.at.filter((_, i) => !this.got.has(i)).map((n) => g.isl.places[n])); return p ? { x: p.x, z: p.z, r: 2.4 } : null; }
    const p = g.isl.places[s.at];
    return { x: p.x, z: p.z, r: s.type === 'aerial_drop' || s.type === 'fly_to' ? 11 : s.type === 'pickup' || s.type === 'interact' ? 1.6 : s.type === 'deliver' ? 5 : Math.min(s.r, 3) };
  }
  get text(): string {
    const s = this.cur; if (!s || s.type === 'dialogue') return '';
    if (s.type === 'freight') return this.gate === s.gates.length - 1
      ? `Stop at ${s.text} pier` : `${s.text}   BUOY ${this.gate + 1}/${s.gates.length - 1}`;
    return s.type === 'aerial_drop' ? `${s.text} with SPACE (${this.parcels} left)`
      : s.type === 'fight' ? `${s.text} (${this.goons.filter((a) => !a.dead).length} left)` : s.type === 'wreck' ? `${s.text} (${this.wrecks.filter((v) => !v.dead).length} left)`
      : s.type === 'collect' && s.at.length > 1 ? `${s.text} (${this.got.size}/${s.at.length})` : s.type === 'race' ? `${s.text}  ${this.gate}/${s.gates.length}`
      : s.type === 'deliver' && this.g.car !== this.truck ? 'Get back in the vehicle' : s.type === 'fare' ? (this.rider ? 'Drive the passenger to the marker and stop' : 'Stop next to the passenger') : s.text;
  }
  /** Seconds for the on-screen clock, or null when nothing is timed. */
  get time(): number | null { const s = this.cur; return s && (s.type === 'race' || s.type === 'freight' || ((s.type === 'collect' || s.type === 'deliver') && s.time)) || s?.type === 'fare' && this.rider ? this.clock : null;
  }
  /** The mission's own use for the interact key, if any. */
  prompt(): { text: string; act: () => void } | null {
    const g = this.g, s = this.cur;
    if (g.plane.occupied || g.car) return null;
    const who = this.active ? null : this.givers.find((q) => dist2(g.player.x, g.player.z, q.a.x, q.a.z) < 3);
    if (who) {
      const m = this.offer(who.who); return { text: this.done.has(m.id) ? `Replay: ${m.title}` : `Talk to ${STORY[who.who].name}`, act: () => this.start(m) };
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
      if (s.type === 'fly_to' && !g.plane.occupied) this.reboard();
    } else if (s.type === 'chase_and_ram') this.chase(s, dt);
    else if (s.type === 'aerial_drop' && !g.plane.occupied && !g.plane.parcels.length) this.reboard();
    else if (s.type === 'steal') { if (!this.truck || this.truck.dead || this.truck.sinking) this.fail('The vehicle was destroyed'); else if (g.car === this.truck) this.advance(); }
    else if (s.type === 'deliver') {
      const t = this.truck, p = g.isl.places[s.at];
      if (!t || t.dead || t.sinking) return this.fail('The vehicle was destroyed');
      if (s.time && (this.clock -= dt) <= 0) return this.fail('Too slow');
      if (g.car === t && dist2(t.x, t.z, p.x, p.z) < 7 && t.speed < 3) { g.leaveCar(true); this.advance(); }
    } else if (s.type === 'collect') {
      if (s.time && (this.clock -= dt) <= 0) return this.fail('Too slow');
      s.at.forEach((n, i) => { const p = g.isl.places[n]; if (!this.got.has(i) && g.distTo(p.x, p.z) < (g.car ? 5 : 2.8)) { this.got.add(i); g.audio.cash(); if (s.at.length > 1) g.hud.toast(`${this.got.size} OF ${s.at.length}`); } });
      if (this.got.size >= s.at.length) this.advance();
    } else if (s.type === 'lose_law') { if (!g.law.stars) this.advance(); }
    else if (s.type === 'wreck') { if (this.wrecks.every((v) => v.dead || v.sinking)) this.advance(); }
    else if (s.type === 'fight') { this.brawl(dt); if (this.goons.every((a) => a.dead)) this.advance(); }
    else if (s.type === 'race') {
      if (!g.car) return this.fail('You left the car');
      const was = this.clock; this.clock += dt; if (Math.ceil(-was) !== Math.ceil(-this.clock) && this.clock < 1) g.audio.blip(this.clock > 0 ? 8 : 2);
      if (this.clock < 0) { const v = g.car.body.linvel(); g.car.body.setLinvel({ x: 0, y: v.y, z: 0 }, true); return; }
      const p = s.gates[this.gate]; if (g.distTo(p.x, p.z) < 12) { this.gate++; g.audio.blip(5); if (this.gate >= s.gates.length) this.advance(); }
    } else if (s.type === 'freight') {
      if (g.over) return;
      if ((this.clock -= dt) <= 0) return this.fail('Delivery too late');
      const p = s.gates[this.gate];
      if (g.distTo(p.x, p.z) >= p.r) return;
      if (this.gate < s.gates.length - 1) { this.gate++; g.audio.blip(5); }
      else if (Math.abs(g.marine.speed) < 3) this.advance();
    } else if (s.type === 'fare') this.drive(dt);
  }
  /** Back to the last boarding step after leaving the plane early. */
  private reboard() { while (this.step > 0 && this.cur!.type !== 'interact') this.step--; }
  private brawl(dt: number) {
    const g = this.g, p = g.player;
    for (const a of this.goons) {
      if (!a.dead) {
        const dx = g.focusX - a.x, dz = g.focusZ - a.z, d = Math.hypot(dx, dz) || 1, sees = d < 34 && g.phys.sees(a.x, a.z, g.focusX, g.focusZ), up = d < 34 || a.health < 70;
        a.state = 'stand'; a.aimYaw = Math.atan2(dx, dz); a.aiming = sees && !p.dead; let sp = up && !p.dead && (d > 11 || !sees) ? 3.6 : 0, ux = dx / d, uz = dz / d;
        if (a.stuck > 0.25) { const q = a.cool > 0.5 ? 1 : -1; [ux, uz] = [ux * 0.2 - uz * q, uz * 0.2 + ux * q]; }
        if (d > 60) sp = 0; if (a.knock <= 0) { a.vx = ux * sp; a.vz = uz * sp; }
        a.cool -= dt; if (a.aiming && a.cool <= 0 && d < 26) a.cool = g.combat.fire(a, a.aimYaw + g.rng.range(-0.13, 0.13), a.weapon, false) * g.rng.range(4, 9) + 0.35;
      }
      g.folk.body(a, dt, true);
    }
  }
  private drive(dt: number) {
    const g = this.g, c = g.car; if (!c || c.spec.id !== 'taxi') { if (this.active) { const n = g.extras.fares; this.finish(); g.hud.toast(`SHIFT OVER  ${n} FARES TOTAL`); } return; }
    if (this.rider && (this.clock -= dt) <= 0) { this.rider = false; this.fare = g.extras.nextFare(false); g.hud.toast('THE PASSENGER GAVE UP'); g.audio.fail(); return; }
    if (g.distTo(this.fare.x, this.fare.z) > 11 || c.speed > 1.5) return;
    g.audio.door(); this.rider = !this.rider;
    if (this.rider) { this.fare = g.extras.nextFare(true); const d = g.distTo(this.fare.x, this.fare.z); this.farePay = Math.round(40 + d * 0.45); this.clock = 25 + d / 7; g.hud.toast('PASSENGER ON BOARD'); }
    else { const tip = Math.round(Math.max(0, this.clock) * 2); g.money += this.farePay + tip; g.extras.fares++; g.audio.cash(); g.hud.toast(`FARE $${this.farePay}  TIP $${tip}`); this.fare = g.extras.nextFare(false); }
  }
}
