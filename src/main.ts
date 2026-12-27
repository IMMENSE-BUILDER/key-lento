import { Game } from './game/game';

const boot = async () => {
  const game = new Game(document.getElementById('game') as HTMLCanvasElement);
  await game.init();
  let last = performance.now();
  const loop = (now: number) => { requestAnimationFrame(loop); game.frame((now - last) / 1000); last = now; };
  requestAnimationFrame(loop);
  if (import.meta.env.DEV) Object.assign(window, { game });
};
boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;inset:0;margin:auto;height:4em;text-align:center;color:#ece5d6;font:16px monospace">Key Lento needs a browser with WebGL2 enabled.</p>');
});
