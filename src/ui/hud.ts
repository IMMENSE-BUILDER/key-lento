import { clamp, dist2 } from '../core';
import { drawText, drawTextO, textWidth } from '../render/font';
import { portrait } from '../render/people';
import { WEAPONS, WEAPON_ORDER, WeaponId } from '../game/weapons';
import { MISSIONS } from '../game/missions';
import type { Game } from '../game/game';
import { Island } from '../world/island';
import { CHAIN_END, KEYS, P as at } from '../world/path';

const INK = '#14101e', CREAM = '#ece5d6', PINK = '#ea4f93', GREEN = '#8fe04a', RED = '#d8402f', GOLD = '#f6cf4e';
const ICON: Record<WeaponId, string[]> = {
  fists: ['..kkkkkkk..', '.kbbkbbkbbk', '.kbbkbbkbbk', 'kkbbkbbkbbk', 'kbkkkkkkkbk', 'kbbbbbbbbbk', 'kbbbbbbbbk.', '.kbbbbbbk..', '..kkkkkk...'],
  pistol: ['.............', 'kkkkkkkkkkkk.', 'kgggggggggwk.', 'kkkggkkkkkkk.', '..kddkgk.....', '..kddkkk.....', '.kddk........', '.kddk........', '.kkkk........'],
  smg: ['...kkkkkkkkkk..', 'kkkkggggggggkkk', 'kgggggggggggwwk', 'kkkgkddkkkkkkkk', '..kkkddkgk.....', '....kddkgk.....', '....kkkkgk.....', '.......kgk.....', '.......kkk.....'],
  shotgun: ['..................', 'kkkkkkkkkkkkkkkkkk', 'kddkkgggggggggggwk', 'kdddddkkkddddkkkkk', 'kddddkgk.kkkk.....', 'kkddk.kk..........', '.kkk..............', '..................'],
  rifle: ['.....kkkk.........', 'kkk..kggk...kk....', 'kdkkkkkkkkkkkkkkkk', 'kddggggggggdddggwk', 'kddkkkgkkgkkkkkkkk', 'kkk..kdkkgk.......', '.....kdk.kgk......', '.....kkk.kkk......'],
};
const COL: Record<string, string> = { k: INK, b: '#c08a58', g: '#6a7484', d: '#8a5a34', w: '#c8d2dc' };
const px = (c: CanvasRenderingContext2D, a: string[], x: number, y: number, k = 1) => a.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (COL[r[i]]) { c.fillStyle = COL[r[i]]; c.fillRect(x + i * k, y + j * k, k, k); } });

/** The whole interface is one pixel canvas laid over the game. */
export class Hud {
  readonly cv = document.getElementById('hud') as HTMLCanvasElement;
  private c = this.cv.getContext('2d')!;
  w = 0; h = 0; k = 2;
  wheel = false; wheelPick = 0;
  private toastS = ''; private toastT = 0; private ban: { a: string; b: string; col: string; t: number } | null = null;
  private faces = new Map<object, HTMLCanvasElement>();
  constructor(private g: Game) { this.resize(); addEventListener('resize', () => this.resize()); }
  resize() { const d = devicePixelRatio || 1, W = innerWidth * d, H = innerHeight * d; this.k = Math.max(1, Math.round(H / 460)); this.w = Math.ceil(W / this.k); this.h = Math.ceil(H / this.k); this.cv.width = this.w; this.cv.height = this.h; this.cv.style.width = `${(this.w * this.k) / d}px`; this.cv.style.height = `${(this.h * this.k) / d}px`; }
  toast(s: string) { this.toastS = s; this.toastT = 2.4; }
  banner(a: string, b: string, col: string) { this.ban = { a, b, col, t: 4.6 }; }
  get mouse() { const d = devicePixelRatio || 1; return { x: (this.g.input.mx * d) / this.k, y: (this.g.input.my * d) / this.k }; }
  /** World point to HUD pixels. */
  at(x: number, y: number, z: number) { const p = this.g.pipe.toScreen(x, y, z), q = this.g.pipe.scale / this.k; return { x: Math.round(p.x * q), y: Math.round(p.y * q) }; }
  private mid(s: string, y: number, col: string, k = 1, o = true) { const x = Math.round((this.w - textWidth(s, k)) / 2); if (o) drawTextO(this.c, s, x, y, col, k, INK); else drawText(this.c, s, x, y, col, k); }
  private wrap(s: string, n: number) { const out: string[] = []; let l = ''; for (const w of s.split(' ')) { if ((l + ' ' + w).trim().length > n) { out.push(l); l = w; } else l = (l + ' ' + w).trim(); } out.push(l); return out; }
  private box(x: number, y: number, w: number, h: number, fill = CREAM) { const c = this.c; c.fillStyle = INK; c.fillRect(x - 2, y - 1, w + 4, h + 2); c.fillRect(x - 1, y - 2, w + 2, h + 4); c.fillStyle = fill; c.fillRect(x, y, w, h); }

  draw(dt: number) {
    const c = this.c, g = this.g;
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false; c.clearRect(0, 0, this.w, this.h);
    if (g.mode === 'title') return this.title();
    if (g.mode === 'postcard') { drawTextO(c, 'V: BACK   A/D: LOOK AROUND', 10, this.h - 16, CREAM); this.mid(`${g.extras.where}  ${g.dn.label}`, 12, CREAM); return; }
    if (g.mode === 'map') return this.bigMap();
    this.toastT -= dt;
    if (!g.missions.talking) this.markers();
    this.vitals(); this.minimap(); this.objective();
    if (g.missions.talking) this.dialogue(); else { this.prompt(); if (!this.wheel && !g.marine.occupied) this.crosshair(); }
    if (this.wheel) this.radial();
    if (this.toastT > 0) this.mid(this.toastS, 58, GOLD, 2);
    if (this.ban) { const b = this.ban; b.t -= dt; const s = clamp((4.6 - b.t) * 5, 0, 1), y = Math.round(this.h * 0.32), H = Math.round(48 * s); c.fillStyle = 'rgba(20,16,30,.78)'; c.fillRect(0, y + 24 - H / 2, this.w, H); if (s === 1) { this.mid(b.a, y + 8, b.col, 3); this.mid(b.b, y + 34, CREAM); } if (b.t <= 0) this.ban = null; }
    if (g.over) { c.fillStyle = `rgba(${g.over.kind === 'busted' ? '20,30,70' : '60,8,16'},${clamp(g.over.t * 0.5, 0, 0.62)})`; c.fillRect(0, 0, this.w, this.h); if (g.over.t > 0.5) { this.mid(g.over.kind === 'busted' ? 'BUSTED' : 'WASTED', Math.round(this.h * 0.4), g.over.kind === 'busted' ? '#7fb2ff' : '#f0524a', 6); this.mid(g.over.why, Math.round(this.h * 0.4) + 54, CREAM); } }
    if (g.law.bust > 0.02 && !g.over) { const w = 90, x = (this.w - w) >> 1, y = this.h - 74; this.box(x, y, w, 7, INK); c.fillStyle = '#5a92f0'; c.fillRect(x, y, w * g.law.bust, 7); this.mid('BEING ARRESTED', y - 12, CREAM); }
    if (g.mode === 'pause') this.pause();
  }

  private vitals() {
    const c = this.c, g = this.g, R = this.w - 9;
    const hp = clamp(g.player.health / 100, 0, 1), low = hp < 0.3 && Math.floor(g.time * 4) % 2;
    this.box(R - 78, 9, 78, 8, INK); c.fillStyle = low ? '#ff8a7a' : RED; c.fillRect(R - 78, 9, 78 * hp, 8); c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(R - 78, 9, 78 * hp, 2);
    const H = ['.kk.kk.', 'krrkrrk', 'krrrrrk', '.krrrk.', '..krk..', '...k...']; H.forEach((r, j) => [...r].forEach((q, i) => { if (q !== '.') { c.fillStyle = q === 'k' ? INK : RED; c.fillRect(R - 100 + i * 2, 7 + j * 2, 2, 2); } }));
    const m = '$' + g.money.toLocaleString('en-US'); drawTextO(c, m, R - textWidth(m, 2), 24, GREEN, 2, INK);
    const w = g.player.weapon, ic = ICON[w], iw = ic[0].length, bx = R - 162;
    if (g.marine.occupied) {
      const boat = g.marine;
      const speed = `${Math.round(Math.abs(boat.speed) * 1.944)} KT`;
      this.box(bx, 9, 48, 26, INK);
      drawText(c, speed, bx + ((48 - textWidth(speed)) >> 1), 12, '#70ecda');
      drawText(c, 'BOOST', bx + 9, 23, CREAM);
      c.fillStyle = boat.boosting ? GOLD : '#70ecda'; c.fillRect(bx, 32, Math.round(48 * boat.boost), 3);
      if (boat.offers) this.mid(`CARGO   ${boat.offers}`, this.h - 22, '#70ecda');
      if (g.missions.cur?.type === 'freight') {
        drawTextO(c, `CRATES ${boat.intact}/3`, 9, 23, boat.intact === 1 ? RED : GOLD);
        if (g.hint) this.mid('EXIT CANCELS DELIVERY', this.h - 22, GOLD);
      }
    } else {
      this.box(bx, 9, 48, 26); px(c, ic, bx + ((48 - iw * 2) >> 1), 13, 2);
      if (w !== 'fists') { const s = g.reloading > 0 ? 'RELOAD' : `${g.clip[w]}/${g.ammo[w]}`; drawTextO(c, s, bx + ((48 - textWidth(s)) >> 1), 41, g.clip[w] ? CREAM : '#f0524a'); }
    }
    // Six stars; earned ones blink while the police have lost you.
    const L = g.law, S = ['....k....', '...kyk...', 'kkkkykkkk', 'kyyyyyyyk', '.kyyyyyk.', '.kyykyyk.', '.kyk.kyk.', '.kk...kk.'];
    if (L.stars) for (let i = 0; i < 6; i++) { const on = i < L.stars && !(L.blink && Math.floor(g.time * 5) % 2); S.forEach((r, j) => [...r].forEach((q, n) => { if (q !== '.') { c.fillStyle = q === 'k' ? INK : on ? (L.stars === 6 ? '#ff5a4a' : GOLD) : 'rgba(60,52,76,.75)'; c.fillRect(R - 78 + i * 13 + n, 44 + j, 1, 1); } })); }
    drawTextO(c, g.dn.label, 9, 9, CREAM);
    const tm = g.missions.time; if (tm !== null) this.mid(tm < 0 ? String(Math.ceil(-tm)) : `${Math.floor(tm / 60)}:${(tm % 60).toFixed(1).padStart(4, '0')}`, 34, g.missions.cur?.type !== 'race' && tm < 15 ? '#f0524a' : GOLD, 2);
    const rc = g.extras.raceHere; if (rc) this.mid(`G: RACE ${rc.name.toUpperCase()}  GOLD ${g.extras.medals(rc)[0]}S`, this.h - 42, '#d8b8ff');
    if (g.car?.spec.id === 'taxi' && !g.missions.active) this.mid('T: START TAXI SHIFT', this.h - 30, CREAM);
    if (g.areaT > 0) this.mid(g.area, this.h - 74, '#fff3d0', 3);
    if (g.missions.carrying) drawTextO(c, `CARRYING: ${g.missions.carrying.toUpperCase()}`, 9, 21, '#fff');
    if (g.car && g.carNameT > 0) { const s = g.car.spec.label; drawTextO(c, s, this.w - 9 - textWidth(s, 2), this.h - 24, CREAM, 2); }
    if (g.car) { const q = clamp(g.car.health / g.car.spec.health, 0, 1); this.box(R - 78, this.h - 36, 78, 4, INK); c.fillStyle = q < 0.42 ? '#f08a3a' : '#c8d2dc'; c.fillRect(R - 78, this.h - 36, 78 * q, 4); }
    if (g.plane.occupied) { const p = g.plane; drawTextO(c, `ALT ${Math.round(p.alt * 6)}ft  SPD ${Math.round(p.speed * 2.2)}`, R - 122, this.h - 20, CREAM); this.box(R - 78, this.h - 36, 78, 4, INK); c.fillStyle = GOLD; c.fillRect(R - 78, this.h - 36, 78 * p.throttle, 4); }
    const t = g.missions; if (t.cur?.type === 'chase_and_ram') { const q = t.resist / 100, w2 = 160, x = (this.w - w2) >> 1; this.box(x, 44, w2, 7, INK); c.fillStyle = PINK; c.fillRect(x, 44, w2 * q, 7); drawTextO(c, "DALE'S NERVE", x + 44, 55, CREAM); }
  }
  private objective() {
    const s = this.g.missions.text; if (!s) return;
    const L = this.wrap(s, Math.floor((this.w - 440) / 12)), k = this.w > 700 ? 2 : 1;
    L.forEach((l, i) => this.mid(l, 10 + i * 9 * k, this.g.missions.flash > 0 && Math.floor(this.g.missions.flash * 8) % 2 ? GOLD : '#fffaf0', L.length > 1 ? 1 : k));
  }
  private minimap() {
    const c = this.c, g = this.g, S = 88, x0 = 9, y0 = this.h - S - 9, m = g.isl.map, z = g.marine.occupied ? 0.31 : 1.725;
    c.fillStyle = INK; c.fillRect(x0 - 3, y0 - 3, S + 6, S + 6); c.fillStyle = '#fbf6ea'; c.fillRect(x0 - 2, y0 - 2, S + 4, S + 4);
    c.save(); c.beginPath(); c.rect(x0, y0, S, S); c.clip(); c.fillStyle = '#2f9f98'; c.fillRect(x0, y0, S, S);
    const cx = x0 + S / 2, cy = y0 + S / 2;
    c.translate(cx, cy); c.scale(z, z); c.drawImage(m, -Math.round(Island.mapX(g.focusX)), -Math.round(Island.mapZ(g.focusZ))); c.restore();
    const blip = (x: number, zz: number, col: string, s = 3, edge = false) => { let dx = (x - g.focusX) * Island.mapScale * z, dy = (zz - g.focusZ) * Island.mapScale * z; const M = S / 2 - 4; if (Math.abs(dx) > M || Math.abs(dy) > M) { if (!edge) return; const q = M / Math.max(Math.abs(dx), Math.abs(dy)); dx *= q; dy *= q; } c.fillStyle = INK; c.fillRect(Math.round(cx + dx - s / 2) - 1, Math.round(cy + dy - s / 2) - 1, s + 2, s + 2); c.fillStyle = col; c.fillRect(Math.round(cx + dx - s / 2), Math.round(cy + dy - s / 2), s, s); };
    for (const k2 of ['ammo', 'clinic', 'home']) { const p = g.isl.nearestPlace(k2, g.focusX, g.focusZ); if (p) blip(p.x, p.z, k2 === 'ammo' ? '#f08a3a' : k2 === 'clinic' ? '#fff' : '#7fd06a', 2); }
    for (const u of g.law.units) blip(u.v.x, u.v.z, Math.floor(g.time * 6) % 2 ? '#ff4a4a' : '#4a7aff', 3); for (const o of g.law.officers) if (!o.dead) blip(o.x, o.z, '#6a9aff', 2);
    if (g.heroCar && g.heroCar !== g.car && !g.heroCar.dead) blip(g.heroCar.x, g.heroCar.z, '#f59a1f', 3);
    if (!g.missions.active) { for (const q of g.missions.givers) if (g.missions.open(q.who)) blip(q.a.x, q.a.z, GOLD, 3); for (const r of g.extras.races) blip(r.start.x, r.start.z, '#c9a0ff', 3); } for (const s of g.extras.stops) blip(s.x, s.z, '#7fe0d8', 2);
    for (const port of g.marine.ports) blip(port.x, port.z, '#58eaff', 4);
    const step = g.missions.cur;
    if (step?.type === 'freight') {
      const next = step.gates[g.missions.gate + 1];
      if (next) blip(next.x, next.z, '#ffafd0', 2);
    } else if (g.marine.occupied) {
      const nearest = g.marine.ports.reduce((a, b) => g.distTo(a.x, a.z) < g.distTo(b.x, b.z) ? a : b);
      blip(nearest.x, nearest.z, '#58eaff', 4, true);
    }
    const t = g.missions.target(); if (t) blip(t.x, t.z, g.missions.active ? PINK : GOLD, 4, true);
    const a = g.car?.yaw ?? (g.marine.occupied ? g.marine.yaw : g.plane.occupied ? g.plane.yaw : g.player.aiming ? g.player.aimYaw : g.player.yaw);
    for (let i = 5; i >= -3; i--) { const w = i > 3 ? 0 : i > 1 ? 1 : i > -1 ? 2 : i === -1 ? 3 : 0; for (let j = -w - 1; j <= w + 1; j++) { const inn = Math.abs(j) <= w && i < 5 && i > -3; c.fillStyle = inn ? '#fff' : INK; c.fillRect(Math.round(cx + Math.sin(a) * i + Math.cos(a) * j), Math.round(cy + Math.cos(a) * i - Math.sin(a) * j), 1, 1); } }
    c.fillStyle = INK; c.fillRect(cx - 5, y0 - 5, 10, 11); drawText(c, 'N', cx - 2, y0 - 3, '#fbf6ea');
  }
  private markers() {
    const c = this.c, g = this.g, t = g.missions.target(); if (!t) return;
    const chase = g.missions.cur?.type === 'chase_and_ram', p = this.at(t.x, chase ? 4 : 2.6, t.z), M = 26, bob = Math.round(Math.sin(g.time * 5) * 3), col = g.missions.active ? PINK : GOLD;
    if (p.x > M && p.x < this.w - M && p.y > M && p.y < this.h - M) {
      const y = p.y - 26 + bob;
      for (let i = 0; i < 9; i++) { const w = i < 4 ? 2 : 9 - i; c.fillStyle = INK; c.fillRect(p.x - w - 1, y + i * 2 - 1, w * 2 + 2, 4); }
      for (let i = 0; i < 9; i++) { const w = i < 4 ? 2 : 9 - i; c.fillStyle = col; c.fillRect(p.x - w, y + i * 2, w * 2, 2); }
      return;
    }
    const cx = this.w / 2, cy = this.h / 2, dx = p.x - cx, dy = p.y - cy, q = Math.min((cx - 118) / Math.abs(dx || 1), (cy - 58) / Math.abs(dy || 1)), x = cx + dx * q, y = cy + dy * q, a = Math.atan2(dy, dx);
    for (const [o, f] of [[2, INK], [0, col]] as const) for (let i = -4 - o; i <= 7 + o; i++) { const w = ((7 + o - i) / (11 + o * 2)) * (6 + o); for (let j = -w; j <= w; j += 0.7) { c.fillStyle = f; c.fillRect(Math.round(x + Math.cos(a) * i - Math.sin(a) * j), Math.round(y + Math.sin(a) * i + Math.cos(a) * j), 1, 1); } }
    const s = `${Math.round(dist2(t.x, t.z, g.focusX, g.focusZ))}m`; drawTextO(c, s, Math.round(x - Math.cos(a) * 20 - textWidth(s) / 2), Math.round(y - Math.sin(a) * 16 - 3), CREAM);
  }
  private crosshair() {
    const c = this.c, g = this.g, { x, y } = this.mouse, X = Math.round(x), Y = Math.round(y), armed = g.player.weapon !== 'fists' && !g.plane.occupied, r = armed ? 4 + Math.round(g.fx.shake) : 2;
    for (const [q, col] of [[1, INK], [0, '#fff']] as const) { c.fillStyle = col; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = r; i < r + (armed ? 5 : 2); i++) c.fillRect(X + a * i - q, Y + b * i - q, 1 + q * 2, 1 + q * 2); }
    if (g.markT > 0) { c.fillStyle = g.markKill ? '#ff4a3a' : '#fff'; const o = g.markKill ? 3 : 2; for (const a of [-1, 1]) for (const b of [-1, 1]) for (let i = o; i < o + 6; i++) c.fillRect(X + a * i, Y + b * i, 2, 2); }
  }
  private prompt() { const p = this.g.hint; if (!p) return; const s = p.toUpperCase(), w = textWidth(s) + 28, x = (this.w - w) >> 1, y = this.h - 46; this.box(x, y, w, 15); this.c.fillStyle = PINK; this.c.fillRect(x + 3, y + 2, 11, 11); drawText(this.c, 'E', x + 6, y + 4, '#fff'); drawText(this.c, s, x + 20, y + 4, INK); }
  private face(who: { look: Parameters<typeof portrait>[0] }) { let f = this.faces.get(who); if (!f) this.faces.set(who, (f = portrait(who.look))); return f; }
  private dialogue() {
    const c = this.c, m = this.g.missions, l = m.lines[m.line], w = Math.min(540, this.w - 24), x = (this.w - w) >> 1, h = 66, y = this.h - h - 26;
    this.box(x, y, w, h);
    const f = this.face(l.who), left = l.who.name === 'Jason'; const fx = left ? x + 9 : x + w - 53;
    c.fillStyle = INK; c.fillRect(fx - 1, y + 10, 46, 46); c.drawImage(f, fx + 1, y + 12, 42, 42);
    const nw = textWidth(l.who.name, 1) + 16, nx = left ? x + 8 : x + w - nw - 8;
    this.box(nx, y - 13, nw, 13); ['#ea4f93', '#2fb0a6'].forEach((q, i) => { c.fillStyle = q; for (let j = i * 6; j < nw; j += 12) c.fillRect(nx + j, y - 13, Math.min(6, nw - j), 2); });
    drawText(c, l.who.name, nx + 8, y - 9, INK);
    const tx = left ? x + 64 : x + 12, all = this.wrap(l.text, Math.floor((w - 82) / 6)); let n = Math.floor(m.chars);
    all.forEach((r, i) => { if (n > 0) drawText(c, r.slice(0, n), tx, y + 11 + i * 13, INK); n -= r.length + 1; });
    if (m.chars >= l.text.length && Math.floor(this.g.time * 3) % 2) { c.fillStyle = PINK; for (let i = 0; i < 4; i++) c.fillRect(tx + (w - 90) - 4 + i, y + h - 12 + i, 8 - i * 2, 1); }
  }
  private radial() {
    const c = this.c, g = this.g, cx = this.w >> 1, cy = this.h >> 1, R = 88, r0 = 34, n = WEAPON_ORDER.length;
    c.fillStyle = 'rgba(20,16,30,.45)'; c.fillRect(0, 0, this.w, this.h);
    const { x, y } = this.mouse, d = Math.hypot(x - cx, y - cy);
    if (d > 16) this.wheelPick = ((Math.round((Math.atan2(y - cy, x - cx) + Math.PI / 2) / (Math.PI * 2) * n) % n) + n) % n;
    for (let j = -R; j <= R; j += 2) for (let i = -R; i <= R; i += 2) { const q = Math.hypot(i, j); if (q > R || q < r0) continue; const f = ((Math.atan2(j, i) + Math.PI / 2) / (Math.PI * 2) * n + n + 0.5) % n, k = Math.floor(f), e = Math.min(f - k, 1 - f + k) * q; c.fillStyle = q > R - 3 || q < r0 + 3 || e < 1.3 ? INK : k === this.wheelPick ? PINK : CREAM; c.fillRect(cx + i, cy + j, 2, 2); }
    WEAPON_ORDER.forEach((w, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2, X = cx + Math.cos(a) * 62, Y = cy + Math.sin(a) * 62, ic = ICON[w]; px(c, ic, Math.round(X - ic[0].length), Math.round(Y - ic.length - 4), 2); if (w !== 'fists') { const s = String(g.clip[w] + g.ammo[w]); drawText(c, s, Math.round(X - textWidth(s) / 2), Math.round(Y + 10), i === this.wheelPick ? '#fff' : INK); } });
    const w = WEAPONS[WEAPON_ORDER[this.wheelPick]]; this.mid(w.name.toUpperCase(), cy - 4, CREAM);
  }
  private bigMap() {
    const c = this.c, g = this.g, m = g.isl.map; c.fillStyle = '#2f9f98'; c.fillRect(0, 0, this.w, this.h);
    const ov = (this.h - 34) / (at(CHAIN_END, 0).z + 480), O = Math.round((at(CHAIN_END, 170).x + 500) * ov) + 8, f = at(g.mapS, 0), k = 0.42, ox = Math.round(O + (this.w - O) / 2 - Island.mapX(f.x) * k), oy = Math.round(this.h / 2 - Island.mapZ(f.z) * k), q = (x: number, z: number): [number, number] => [Math.round(ox + Island.mapX(x) * k), Math.round(oy + Island.mapZ(z) * k)];
    c.drawImage(m, ox, oy, m.width * k, m.height * k);
    const dot = (x: number, z: number, col: string, s: string, left = false) => { const [a, b] = q(x, z); c.fillStyle = INK; c.fillRect(a - 3, b - 3, 7, 7); c.fillStyle = col; c.fillRect(a - 2, b - 2, 5, 5); if (s) drawTextO(c, s, left ? a - 7 - textWidth(s) : a + 7, b - 3, CREAM); };
    const step = g.missions.cur;
    if (step?.type === 'freight') {
      c.save(); c.strokeStyle = PINK; c.lineWidth = 2; c.setLineDash([4, 4]); c.beginPath();
      c.moveTo(...q(g.focusX, g.focusZ));
      for (const gate of step.gates.slice(g.missions.gate)) c.lineTo(...q(gate.x, gate.z));
      c.stroke(); c.restore();
    }
    for (const port of g.marine.ports) dot(port.x, port.z, '#58eaff', 'SPEEDBOAT', true);
    const P = g.isl.places; for (const v of g.missions.givers) dot(v.a.x, v.a.z, g.missions.open(v.who) ? GOLD : '#8a8794', v.who.toUpperCase()); for (const r of g.extras.races) dot(r.start.x, r.start.z, '#c9a0ff', 'RACE'); for (const s of g.extras.stops) dot(s.x, s.z, '#7fe0d8', 'BUS'); g.extras.trades.forEach((t, i) => dot(t.x, t.z, g.extras.owned.has(i) ? '#8fe04a' : '#e8e0c8', t.name.toUpperCase())); dot(g.extras.dealer.x, g.extras.dealer.z, '#f08434', 'CAR DEALER'); for (const n in P) { const [t, id] = [n.split(':')[0], P[n]]; if (t === 'ammo') dot(id.x, id.z, '#f08a3a', 'AMMO'); if (t === 'clinic') dot(id.x, id.z, '#fff', 'CLINIC'); if (t === 'police') dot(id.x, id.z, '#5a92f0', 'POLICE'); } dot(P.home.x, P.home.z, '#7fd06a', 'HOME'); dot(P.lighthouse.x, P.lighthouse.z, RED, 'LIGHTHOUSE'); dot(P.planeDock.x, P.planeDock.z, '#7fe0d8', 'SEAPLANE', true); dot(P.pickup.x, P.pickup.z, '#e0a0d0', 'TRAILER PARK'); dot(P.drop.x, P.drop.z, RED, 'BEACH');
    if (g.heroCar && !g.heroCar.dead) dot(g.heroCar.x, g.heroCar.z, '#f59a1f', ''); const t = g.missions.target(); if (t && g.missions.active) dot(t.x, t.z, PINK, 'OBJECTIVE'); if (Math.floor(performance.now() / 250) % 2) dot(g.focusX, g.focusZ, '#fff', 'YOU');
    for (const n of KEYS.slice(1)) { const [a, b] = q(at((n.s0 + n.s1) / 2, -n.west - 60).x, at((n.s0 + n.s1) / 2, 0).z); drawTextO(c, n.name, Math.max(O + 6, a - textWidth(n.name, 2)), b, '#fff3d0', 2); }
    // Whole chain down the left, with the part on show outlined.
    this.box(0, 0, O, this.h, INK); c.fillStyle = '#2f9f98'; c.fillRect(0, 0, O - 2, this.h); c.drawImage(m, 4, 10, m.width * ov, m.height * ov);
    const my = (z: number) => 10 + Island.mapZ(z) * ov, half = this.h / 2 / k; c.strokeStyle = '#fff3d0'; c.lineWidth = 1; c.strokeRect(2.5, Math.round(my(f.z - half)) + 0.5, O - 8, Math.round(half * 2 * ov));
    for (const n of KEYS) drawTextO(c, n.name, 6, Math.round(my(at(n.s0, 0).z)) + 4, CREAM); c.fillStyle = PINK; c.fillRect(Math.round(4 + Island.mapX(g.focusX) * ov) - 2, Math.round(my(g.focusZ)) - 2, 5, 5);
    this.mid('W/S: SCROLL   M: CLOSE', this.h - 16, CREAM);
  }
  private static KEYS = [['WASD', 'WALK / DRIVE / FLY'], ['SHIFT', 'SPRINT'], ['MOUSE', 'AIM AND SHOOT / PUNCH'], ['E OR F', 'ENTER, EXIT, INTERACT'], ['TAB OR Q', 'WEAPON WHEEL (HOLD)'], ['1-5, WHEEL', 'QUICK SWITCH'], ['R', 'RELOAD / RADIO'], ['SPACE', 'HANDBRAKE / DROP / BOAT BOOST'], ['H', 'HORN'], ['T / G', 'START TAXI SHIFT / RACE'], ['T / G AT PIER', 'CARGO SOUTH / NORTH'], ['M', 'MAP'], ['V', 'POSTCARD VIEW'], ['N', 'MUTE'], ['ESC OR P', 'PAUSE']];
  private pause() {
    const c = this.c, w = 330, h = 40 + Hud.KEYS.length * 13 + 66, x = (this.w - w) >> 1, y = (this.h - h) >> 1; c.fillStyle = 'rgba(20,16,30,.6)'; c.fillRect(0, 0, this.w, this.h); this.box(x, y, w, h); this.mid('PAUSED', y + 10, INK, 2, false);
    Hud.KEYS.forEach(([a, b], i) => { drawText(c, a, x + 24, y + 36 + i * 13, '#c03a78'); drawText(c, b, x + 118, y + 36 + i * 13, INK); });
    const g = this.g, X = g.extras, n = MISSIONS.filter((m) => g.missions.done.has(m.id)).length, y2 = y + 44 + Hud.KEYS.length * 13;
    this.mid(`${X.percent(n, MISSIONS.length)}% COMPLETE`, y2, '#c03a78', 1, false);
    this.mid(`MISSIONS ${n}/${MISSIONS.length}   FLAMINGOS ${X.found.size}/50`, y2 + 13, INK, 1, false);
    this.mid(`FARES ${X.fares}   SEA DELIVERIES ${X.deliveries}`, y2 + 26, INK, 1, false);
    this.mid('CLICK OR PRESS ESC TO RESUME', y + h - 15, '#6a5c78', 1, false);
  }
  private title() {
    const c = this.c, k = this.w > 640 ? 9 : 6, s = 'KEY LENTO', w = textWidth(s, k), x = (this.w - w) >> 1, y = Math.round(this.h * 0.16);
    drawText(c, s, x + k, y + k, '#7a2a5e', k); drawTextO(c, s, x, y, '#fff3d0', k, INK); c.save(); c.beginPath(); c.rect(0, y + k * 4, this.w, k * 4); c.clip(); drawText(c, s, x, y, '#ffb84a', k); c.restore(); c.save(); c.beginPath(); c.rect(0, y + k * 5, this.w, k * 3); c.clip(); drawText(c, s, x, y, '#ff6f7d', k); c.restore();
    this.mid('FIVE SMALL ISLANDS WITH A LARGE CRIME PROBLEM', y + k * 9 + 4, CREAM);
    if (Math.floor(performance.now() / 500) % 3) this.mid('CLICK OR PRESS ENTER', this.h - 74, '#fff', 2);
    if (this.g.extras?.hasSave) this.mid(this.g.eraseArmed ? 'PRESS BACKSPACE AGAIN TO ERASE EVERYTHING' : 'PROGRESS SAVED   BACKSPACE: ERASE AND START OVER', this.h - 54, '#ffd9a0');
    this.mid('WASD MOVE   MOUSE AIM   E ENTER / TALK   TAB WEAPONS   ESC ALL CONTROLS', this.h - 40, CREAM);
  }
}
