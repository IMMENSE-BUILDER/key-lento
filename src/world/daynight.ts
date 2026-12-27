import { clamp, lerp, smooth } from '../core';
import { U } from '../render/shaders';
import { Pipeline } from '../render/pipeline';

type C = [number, number, number];
interface Key { h: number; lit: C; mid: C; shade: C; top: C; midSky: C; low: C; cloudL: C; cloudD: C; sun: C; water: C; night: number }
const NIGHT: Omit<Key, 'h'> = { lit: [0.34, 0.37, 0.64], mid: [0.27, 0.29, 0.56], shade: [0.19, 0.2, 0.43], top: [0.03, 0.04, 0.14], midSky: [0.09, 0.1, 0.27], low: [0.14, 0.13, 0.33], cloudL: [0.17, 0.16, 0.34], cloudD: [0.09, 0.08, 0.22], sun: [0.6, 0.7, 1], water: [0.05, 0.27, 0.42], night: 1 };
const DAY: Omit<Key, 'h'> = { lit: [1.02, 1.01, 0.97], mid: [0.84, 0.82, 0.9], shade: [0.52, 0.47, 0.74], top: [0.24, 0.52, 0.86], midSky: [0.48, 0.76, 0.94], low: [0.83, 0.93, 0.9], cloudL: [1, 0.98, 0.93], cloudD: [0.72, 0.8, 0.93], sun: [1, 0.97, 0.8], water: [0.19, 0.64, 0.61], night: 0 };
const KEYS: Key[] = [
  { h: 0, ...NIGHT }, { h: 5, ...NIGHT },
  { h: 6.4, lit: [1.16, 0.84, 0.7], mid: [0.84, 0.6, 0.7], shade: [0.42, 0.35, 0.6], top: [0.32, 0.27, 0.52], midSky: [0.88, 0.5, 0.56], low: [1, 0.84, 0.55], cloudL: [1, 0.72, 0.52], cloudD: [0.45, 0.29, 0.5], sun: [1, 0.9, 0.55], water: [0.22, 0.44, 0.5], night: 0.25 },
  { h: 8, ...DAY, lit: [1.08, 1, 0.88] }, { h: 12, ...DAY }, { h: 16, ...DAY },
  { h: 17.4, ...DAY, lit: [1.12, 0.97, 0.76], mid: [0.88, 0.75, 0.76], shade: [0.48, 0.4, 0.68], top: [0.32, 0.36, 0.7], midSky: [0.9, 0.62, 0.58], low: [1, 0.86, 0.5], cloudL: [1, 0.86, 0.6], cloudD: [0.6, 0.44, 0.64], water: [0.2, 0.55, 0.56] },
  { h: 18.5, lit: [1.26, 0.88, 0.52], mid: [0.88, 0.55, 0.6], shade: [0.4, 0.29, 0.56], top: [0.38, 0.2, 0.42], midSky: [0.93, 0.42, 0.42], low: [1.02, 0.9, 0.42], cloudL: [1.05, 0.7, 0.42], cloudD: [0.43, 0.25, 0.44], sun: [1.12, 1.06, 0.56], water: [0.19, 0.42, 0.46], night: 0.3 },
  { h: 19.3, lit: [0.86, 0.5, 0.66], mid: [0.6, 0.38, 0.62], shade: [0.34, 0.25, 0.52], top: [0.16, 0.11, 0.3], midSky: [0.45, 0.22, 0.42], low: [0.92, 0.45, 0.4], cloudL: [0.85, 0.42, 0.45], cloudD: [0.25, 0.15, 0.34], sun: [1, 0.55, 0.4], water: [0.14, 0.34, 0.45], night: 0.75 },
  { h: 20.4, ...NIGHT }, { h: 24, ...NIGHT },
];

/** One in-game day lasts twenty real minutes. */
export const DAY_SECONDS = 20 * 60;

export class DayNight {
  hour = 10;
  day = 1;
  night = 0;
  constructor(private pipe: Pipeline) {}
  get label() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60 / 10) * 10; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
  advance(dt: number) { this.hour += (dt * 24) / DAY_SECONDS; if (this.hour >= 24) { this.hour -= 24; this.day++; } }
  apply(vista: boolean) {
    const h = this.hour;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((h - a.h) / (b.h - a.h), 0, 1);
    const m = (k: keyof Key): C => { const p = a[k] as C, q = b[k] as C; return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)]; };
    U.uLit.value.set(...m('lit')); U.uMid.value.set(...m('mid')); U.uShade.value.set(...m('shade'));
    this.night = lerp(a.night, b.night, t);
    U.uNight.value = smooth(0.2, 0.75, this.night);
    U.uWaterA.value.set(...m('water'));
    const low = m('low'), mid = m('midSky');
    U.uWaterFar.value.set(lerp(low[0], mid[0], 0.45) * 0.72, lerp(low[1], mid[1], 0.45) * 0.72, lerp(low[2], mid[2], 0.45) * 0.8);
    U.uGlint.value.set(...m('sun'));
    U.uFogColor.value.set(...low); U.uFog.value = vista ? 0.0007 : 0;
    const s = this.pipe.skyUniforms;
    s.uSkyTop.value.set(...m('top')); s.uSkyMid.value.set(...mid); s.uSkyLow.value.set(...low);
    s.uCloudLit.value.set(...m('cloudL')); s.uCloudDark.value.set(...m('cloudD')); s.uSunCol.value.set(...m('sun'));
    s.uStars.value = smooth(0.7, 1, this.night);
    const up = h > 5.6 && h < 19.35;
    s.uMoon.value = up ? 0 : 1;
    if (up) {
      const q = (h - 5.6) / 13.75, el = Math.max(Math.sin(q * Math.PI) * 1.05, vista ? 0.1 : 0.46), az = Math.cos(q * Math.PI);
      const hx = az, hz = 0.62, l = Math.hypot(hx, hz);
      U.uSunDir.value.set((hx / l) * Math.cos(el), Math.sin(el), (hz / l) * Math.cos(el)).normalize();
    } else U.uSunDir.value.set(-0.42, 0.72, 0.5).normalize();
  }
}
