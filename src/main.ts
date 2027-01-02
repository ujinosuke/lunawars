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

/** 画面に触れている指の位置。 */
const touches = new Map<number, [number, number]>();
/** 2本指で触れたら、すべての指が離れるまで選択や決定をしない。 */
let gesture = false;
/** 最後に触れたのが指か。 */
let lastTouch = false;
/** 1本指で触れ始めた位置。大きく動いたらタップとみなさない。 */
let tapStart: [number, number] = [0, 0];
const TAP_SLOP = 12;
const isTouch = (e: PointerEvent): boolean => e.pointerType === 'touch';
const center = (): [number, number] => {
  const all = [...touches.values()];
  return [all.reduce((sum, p) => sum + p[0], 0) / all.length, all.reduce((sum, p) => sum + p[1], 0) / all.length];
};
/** CSSピクセルの動きを、ゲーム画面のドット数に直して地図を送る。 */
const pan = (dx: number, dy: number): void => {
  const scale = canvas.getBoundingClientRect().width / SCREEN_W;
  app.pan(dx / scale, dy / scale);
};

addEventListener('pointerdown', (e) => {
  lastTouch = isTouch(e);
  if (!lastTouch) { gesture = false; return; }
  if (e.isPrimary) { touches.clear(); gesture = false; tapStart = [e.clientX, e.clientY]; }
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size > 1) gesture = true;
});
addEventListener('pointermove', (e) => {
  if (!isTouch(e)) { if (e.target === canvas) app.pointerMove(...toScreen(e)); return; }
  if (!touches.has(e.pointerId)) return;
  const [x0, y0] = center();
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size > 1) {
    const [x1, y1] = center();
    pan(x0 - x1, y0 - y1);
  } else if (!gesture) app.pointerMove(...toScreen(e), true);
});
addEventListener('pointerup', (e) => {
  if (!touches.delete(e.pointerId) || gesture) return;
  // iPhone の Safari は、canvas や余白のタップで window に click を送らないので、指を離した時点で決定する
  if (Math.hypot(e.clientX - tapStart[0], e.clientY - tapStart[1]) <= TAP_SLOP) app.click(...toScreen(e), true);
});
addEventListener('pointercancel', (e) => touches.delete(e.pointerId));
canvas.addEventListener('pointerleave', () => app.pointerLeave());
// 上の帯のボタンは、画面のすぐ外を触っても押せるように、ページ全体で受け取る
addEventListener('click', (e) => {
  if (!lastTouch) app.click(...toScreen(e)); // 指のタップは pointerup で処理ずみ
});
addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (touches.size === 0) app.cancel(); // 指の長押しでは取り消さない
});
addEventListener('wheel', (e) => {
  e.preventDefault();
  const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
  pan(e.deltaX * unit, e.deltaY * unit);
}, { passive: false });
// iPhone と iPad で、2本指の操作がページの拡大にならないようにする
document.addEventListener('gesturestart', (e) => e.preventDefault());

// 音は操作のなかでしか鳴らし始められない。iPhone は touchend、ほかは click とキーで受け取る。
// 操作そのものの処理より先に済むよう、capture で登録する
for (const type of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(type, () => app.sound.unlock(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  app.sound.setVisible(!document.hidden);
  if (document.hidden) app.flush();
});

const KEYS: Record<string, Button> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'confirm', KeyZ: 'confirm', Space: 'confirm', KeyX: 'cancel', Escape: 'cancel',
  KeyN: 'next', KeyE: 'end', KeyD: 'debug', KeyH: 'tip',
};
/** 押しても始めないキー。Esc はブラウザが操作とみなさず、音を鳴らせない。 */
const NOT_START = ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock'];
addEventListener('keydown', (e) => {
  if (app.waiting) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || NOT_START.includes(e.key)) return;
    e.preventDefault();
    return app.start();
  }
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
