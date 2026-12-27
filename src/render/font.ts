// 5x7 bitmap font, one string of 7 base-32 rows per glyph.
const G: Record<string, string> = {
  A: 'EHHVHHH', B: 'UHHUHHU', C: 'EHGGGHE', D: 'UHHHHHU', E: 'VGGUGGV', F: 'VGGUGGG', G: 'EHGNHHF', H: 'HHHVHHH', I: 'E44444E', J: '72222IC',
  K: 'HIKOKIH', L: 'GGGGGGV', M: 'HRLLHHH', N: 'HPLJHHH', O: 'EHHHHHE', P: 'UHHUGGG', Q: 'EHHHLID', R: 'UHHUKIH', S: 'FGGE11U', T: 'V444444',
  U: 'HHHHHHE', V: 'HHHHHA4', W: 'HHHLLRH', X: 'HHA4AHH', Y: 'HHA4444', Z: 'V1248GV',
  a: '00E1FHF', b: 'GGUHHHU', c: '00FGGGF', d: '11FHHHF', e: '00EHVGE', f: '698S888', g: '0FHHF1E', h: 'GGUHHHH', i: '40C444E', j: '20622IC',
  k: 'GGIKOKI', l: 'C44444E', m: '00QLLLL', n: '00UHHHH', o: '00EHHHE', p: '00UHHUG', q: '00FHHF1', r: '00MPGGG', s: '00FGE1U', t: '88S8896',
  u: '00HHHHF', v: '00HHHA4', w: '00HLLLA', x: '00HA4AH', y: '0HHHF1E', z: '00V248V',
  0: 'EHJLPHE', 1: '4C4444E', 2: 'EH1248V', 3: 'V2421HE', 4: '26AIV22', 5: 'VGU11HE', 6: '68GUHHE', 7: 'V124888', 8: 'EHHEHHE', 9: 'EHHF12C',
  '.': '00000CC', ',': '0000448', '!': '4444404', '?': 'EH12404', "'": '4480000', '"': 'AA00000', '-': '000V000', ':': '0CC0CC0', '/': '1122488', '(': '2488842', ')': '8422248',
  '&': 'CIIKLID', '$': '4FKE5U4', '%': 'OP248JJ', '+': '044V440', '#': 'AAVAVAA', '*': '04LEL40', '=': '00V0V00', '[': 'E88888E', ']': 'E22222E', '<': '248G842', '>': '8421248', ';': '0CC0448', '_': '000000V',
};
const B32 = '0123456789ABCDEFGHIJKLMNOPQRSTUV';
export const textWidth = (s: string, k = 1) => (s.length * 6 - 1) * k;

export function drawText(c: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, k = 1) {
  c.fillStyle = color;
  for (let i = 0; i < s.length; i++) {
    const g = G[s[i]] ?? (s[i] === ' ' ? '' : G['?']);
    for (let r = 0; r < g.length; r++) {
      const bits = B32.indexOf(g[r]);
      for (let b = 0; b < 5; b++) if (bits & (16 >> b)) c.fillRect(x + (i * 6 + b) * k, y + r * k, k, k);
    }
  }
}
export function drawTextO(c: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, k = 1, ink = '#120d1c') {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) drawText(c, s, x + dx * k, y + dy * k, ink, k);
  drawText(c, s, x, y, color, k);
}
