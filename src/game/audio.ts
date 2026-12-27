import { clamp } from '../core';

/** Every sound is synthesised: noise bursts, square blips and filtered saws. */
export class Audio {
  ctx: AudioContext | null = null;
  muted = false;
  radioOn = true;
  private master!: GainNode; private noise!: AudioBuffer;
  private engine?: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode };
  private skid?: GainNode; private siren?: { o: OscillatorNode; g: GainNode }; private sea?: GainNode; private bugs?: GainNode;
  private radioGain?: GainNode; private nextBeat = 0; private beat = 0; private jingleT = 0; private jingleI = 0;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor(); comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(comp);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, f: number, q: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const bf = c.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(bf).connect(g).connect(this.master); s.start(); return g; };
    this.sea = loop('lowpass', 420, 0.4); this.skid = loop('bandpass', 1500, 3); this.bugs = loop('bandpass', 5200, 24);
    const a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0;
    a.connect(f); b.connect(f); f.connect(g).connect(this.master); a.start(); b.start(); this.engine = { a, b, f, g };
    const so = c.createOscillator(), sg = c.createGain(); so.type = 'triangle'; sg.gain.value = 0; so.connect(sg).connect(this.master); so.start(); this.siren = { o: so, g: sg };
    this.radioGain = c.createGain(); this.radioGain.gain.value = 0; this.radioGain.connect(this.master);
  }
  toggleMute() { this.muted = !this.muted; if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03); }
  private tone(type: OscillatorType, f0: number, f1: number, t: number, v: number, delay = 0, out: AudioNode = this.master) {
    const c = this.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain(), s = c.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), s + t);
    g.gain.setValueAtTime(v, s); g.gain.exponentialRampToValueAtTime(0.0008, s + t);
    o.connect(g).connect(out); o.start(s); o.stop(s + t + 0.02);
  }
  private burst(type: BiquadFilterType, f0: number, f1: number, t: number, v: number, delay = 0, out: AudioNode = this.master) {
    const c = this.ctx; if (!c) return;
    const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), at = c.currentTime + delay;
    s.buffer = this.noise; b.type = type; b.frequency.setValueAtTime(f0, at); b.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + t);
    g.gain.setValueAtTime(v, at); g.gain.exponentialRampToValueAtTime(0.0008, at + t);
    s.connect(b).connect(g).connect(out); s.start(at, Math.random()); s.stop(at + t + 0.02);
  }
  /** Distance falloff in metres. */
  private near = (d: number) => clamp(1 - d / 60, 0, 1) ** 1.6;
  gun(kind: string, d = 0) {
    const v = this.near(d); if (v < 0.02) return;
    const p = ({ pistol: [2600, 0.16, 0.5], smg: [3200, 0.1, 0.38], shotgun: [1500, 0.34, 0.8], rifle: [3600, 0.22, 0.62] } as Record<string, number[]>)[kind] ?? [2600, 0.15, 0.4];
    this.burst('lowpass', p[0], 180, p[1], p[2] * v); this.tone('square', 210, 45, 0.08, 0.3 * v);
  }
  boom(d = 0) { const v = this.near(d * 0.6); this.burst('lowpass', 900, 50, 1.3, 1.1 * v); this.tone('sine', 120, 28, 0.9, 0.9 * v); this.burst('highpass', 1800, 700, 0.3, 0.25 * v, 0.02); }
  crash(k: number, d = 0) { const v = this.near(d) * clamp(k, 0.1, 1); this.burst('lowpass', 2400, 150, 0.32, 0.7 * v); this.tone('square', 170, 60, 0.13, 0.22 * v); this.burst('bandpass', 4200, 2600, 0.25, 0.3 * v, 0.04); }
  punch(hit: boolean) { if (hit) { this.burst('lowpass', 700, 90, 0.12, 0.7); this.tone('sine', 150, 55, 0.1, 0.5); } else this.burst('bandpass', 900, 1700, 0.09, 0.14); }
  hurt() { this.tone('sawtooth', 240, 130, 0.14, 0.14); }
  yelp(d: number) { const v = this.near(d); this.tone('square', 420 + Math.random() * 260, 300, 0.16, 0.06 * v); }
  door() { this.burst('lowpass', 500, 120, 0.1, 0.45); this.tone('square', 120, 70, 0.06, 0.12); }
  knock() { for (const t of [0, 0.17, 0.34]) { this.burst('lowpass', 420, 150, 0.07, 0.8, t); this.tone('sine', 190, 120, 0.06, 0.4, t); } }
  horn(d = 0) { const v = this.near(d) * 0.12; this.tone('square', 392, 388, 0.32, v); this.tone('square', 494, 490, 0.32, v); }
  blip(i = 0) { this.tone('square', 620 + i * 130, 620 + i * 130, 0.035, 0.05); }
  type() { this.tone('square', 260 + Math.random() * 60, 240, 0.022, 0.035); }
  cash() { this.tone('square', 880, 880, 0.07, 0.11); this.tone('square', 1320, 1320, 0.2, 0.11, 0.07); }
  star() { this.tone('sawtooth', 300, 640, 0.16, 0.12); this.tone('sawtooth', 640, 300, 0.2, 0.12, 0.16); }
  splash() { this.burst('bandpass', 1200, 300, 0.6, 0.6); }
  pass() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { this.tone('square', f, f, 0.24, 0.12, i * 0.13); this.tone('triangle', f / 2, f / 2, 0.24, 0.2, i * 0.13); }); }
  fail() { [392, 330, 277, 196].forEach((f, i) => this.tone('sawtooth', f, f * 0.96, 0.42, 0.13, i * 0.24)); }
  click() { this.tone('square', 1200, 800, 0.03, 0.08); }

  update(dt: number, s: { rpm: number; load: number; inCar: boolean; plane: boolean; slip: number; siren: number; sea: number; night: number; jingle: number; quiet: boolean }) {
    const c = this.ctx; if (!c || !this.engine) return;
    const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.06) => p.setTargetAtTime(v, t, k), on = !s.quiet;
    const f = s.plane ? 62 + s.rpm * 46 : 38 + s.rpm * 92;
    set(this.engine.a.frequency, f); set(this.engine.b.frequency, f * 0.502); set(this.engine.f.frequency, 240 + s.load * 700 + s.rpm * 500);
    set(this.engine.g.gain, on && (s.inCar || s.plane) ? 0.1 + s.load * 0.06 : 0);
    set(this.skid!.gain, on && s.inCar ? clamp((s.slip - 3) / 12, 0, 0.2) : 0);
    set(this.siren!.o.frequency, 760 + Math.sin(t * 5.2) * 260, 0.02); set(this.siren!.g.gain, on ? s.siren * 0.07 : 0);
    set(this.sea!.gain, on ? 0.03 + s.sea * 0.14 * (0.7 + 0.3 * Math.sin(t * 0.7)) : 0.03, 0.4); set(this.bugs!.gain, on ? s.night * 0.05 * (Math.sin(t * 22) > 0 ? 1 : 0.2) : 0, 0.02);
    set(this.radioGain!.gain, on && s.inCar && this.radioOn ? 0.34 : 0, 0.15);
    this.radio(t);
    if (s.jingle > 0 && on && (this.jingleT -= dt) <= 0) { const n = [67, 67, 67, 72, 76, 72, 67, 64, 65, 65, 65, 69, 72, 69, 65, 0][this.jingleI++ % 16]; if (n) this.tone('sine', 440 * 2 ** ((n + 3 - 69) / 12), 440 * 2 ** ((n + 3 - 69) / 12), 0.22, 0.13 * s.jingle); this.jingleT = 0.17; }
  }
  /** A small looping synthwave station. */
  private radio(t: number) {
    if (this.nextBeat < t - 0.3) this.nextBeat = t + 0.05;
    const step = 60 / 108 / 4;
    while (this.nextBeat < t + 0.12) {
      const i = this.beat++, q = i % 16, bar = Math.floor(i / 16) % 8, root = [45, 45, 41, 41, 48, 48, 43, 40][bar], hz = (n: number) => 440 * 2 ** ((n - 69) / 12), d = this.nextBeat - t, o = this.radioGain!;
      if (q % 4 === 0) this.tone('sine', 130, 38, 0.16, 0.8, d, o);
      if (q % 8 === 4) this.burst('highpass', 1600, 900, 0.15, 0.4, d, o);
      if (q % 2 === 0) this.burst('highpass', 7000, 6000, 0.035, 0.14, d, o);
      if (q % 4 !== 0) this.tone('sawtooth', hz(root - 12), hz(root - 12), 0.12, 0.26, d, o);
      const minor = root === 45 || root === 40, chord = [0, minor ? 3 : 4, 7, 12];
      this.tone('square', hz(root + 24 + chord[(i * 3) % 4]), hz(root + 24 + chord[(i * 3) % 4]), 0.1, 0.07, d, o);
      const lead = [12, -1, -1, 14, -1, -1, 15, -1, 12, -1, 10, -1, 7, -1, -1, -1][q];
      if (bar % 4 >= 2 && lead >= 0) this.tone('triangle', hz(57 + lead), hz(57 + lead), 0.26, 0.24, d, o);
      this.nextBeat += step;
    }
  }
}
