import { App, type Button } from './ui/app';
import { SCREEN_H, SCREEN_W } from './ui/gfx';

const canvas = document.querySelector<HTMLCanvasElement>('#screen')!;
const ctx = canvas.getContext('2d')!;
const app = new App();

/** 画面に入る最大の整数倍に拡大する（端末の実ピクセル単位）。 */
function fit(): void {
  const dpr = window.devicePixelRatio || 1;
  const scale = Math.max(1, Math.floor(Math.min((innerWidth * dpr) / SCREEN_W, (innerHeight * dpr) / SCREEN_H)));
  canvas.style.width = `${(SCREEN_W * scale) / dpr}px`;
  canvas.style.height = `${(SCREEN_H * scale) / dpr}px`;
}
addEventListener('resize', fit);
fit();

function toScreen(e: MouseEvent): [number, number] {
  const r = canvas.getBoundingClientRect();
  return [Math.floor(((e.clientX - r.left) / r.width) * SCREEN_W), Math.floor(((e.clientY - r.top) / r.height) * SCREEN_H)];
}

canvas.addEventListener('pointermove', (e) => app.pointerMove(...toScreen(e)));
canvas.addEventListener('pointerleave', () => app.pointerLeave());
canvas.addEventListener('click', (e) => app.click(...toScreen(e)));
addEventListener('contextmenu', (e) => { e.preventDefault(); app.cancel(); });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  app.scrollBy(Math.sign(e.deltaX) * 10, Math.sign(e.deltaY) * 10);
}, { passive: false });

const KEYS: Record<string, Button> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'confirm', KeyZ: 'confirm', Space: 'confirm', KeyX: 'cancel', Escape: 'cancel',
  KeyN: 'next', KeyE: 'end',
};
addEventListener('keydown', (e) => {
  const button = KEYS[e.code];
  if (!button || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  // 押しっぱなしで決定が連打されないよう、繰り返しは方向キーだけ
  if (e.repeat && !button.match(/up|down|left|right/)) return;
  app.press(button);
});

if (import.meta.env.DEV) Object.assign(window, { lunawars: app });

const loop = (now: number): void => {
  app.frame(ctx, now);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
