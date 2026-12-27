/** Keyboard and mouse state, with one-frame edges. */
export class Input {
  private down = new Set<string>(); private hit = new Set<string>();
  mx = 0; my = 0; lmb = false; rmb = false; clicked = false; wheel = 0;
  constructor() {
    addEventListener('keydown', (e) => { if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (!e.repeat) this.hit.add(e.code); this.down.add(e.code); });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('mousemove', (e) => { this.mx = e.clientX; this.my = e.clientY; });
    addEventListener('mousedown', (e) => { this.mx = e.clientX; this.my = e.clientY; if (e.button === 0) { this.lmb = true; this.clicked = true; } if (e.button === 2) this.rmb = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.lmb = false; if (e.button === 2) this.rmb = false; });
    addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => { this.down.clear(); this.lmb = this.rmb = false; });
  }
  key(...c: string[]) { return c.some((k) => this.down.has(k)); }
  press(...c: string[]) { return c.some((k) => this.hit.has(k)); }
  get x() { return (this.key('KeyD', 'ArrowRight') ? 1 : 0) - (this.key('KeyA', 'ArrowLeft') ? 1 : 0); }
  get y() { return (this.key('KeyS', 'ArrowDown') ? 1 : 0) - (this.key('KeyW', 'ArrowUp') ? 1 : 0); }
  endFrame() { this.hit.clear(); this.clicked = false; this.wheel = 0; }
}
