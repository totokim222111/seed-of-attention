import { Application } from 'pixi.js';
import './ui.css';
import './title.css';
import './ink.css';
import './landscape.css';
import { mountLettering } from './lettering';
import { installLandscape } from './landscape';
import { guardTouch } from './touchguard';
import { Art } from './view/art';
import { Stage } from './view/stage';
import { Look } from './view/look';
import { Hud } from './game/hud';
import { Input, mountTouch } from './game/input';
import { Panel } from './game/panel';
import { Sound } from './game/sound';
import { Feel } from './game/feel';
import { loadSettings } from './game/save';
import type { Ctx } from './game/loop';
import { Shell } from './game/shell';

async function boot() {
  guardTouch();
  mountLettering();
  const mount = document.getElementById('canvas-mount')!;
  const app = new Application();
  const coarse = matchMedia('(pointer: coarse)').matches;
  await app.init({ preference: 'webgl', background: 0x030c14, antialias: false, resolution: Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2), autoDensity: true, width: innerWidth, height: innerHeight, powerPreference: 'high-performance' });
  mount.append(app.canvas);
  const art = new Art();
  const stage = new Stage(app, art);
  const look = new Look(app, stage, app.renderer.resolution);
  const input = new Input(app.canvas);
  const snd = new Sound();
  const set = loadSettings();
  snd.levels(set.music, set.fx, set.muted);
  const hud = new Hud();
  const panel = new Panel(input);
  const ctx: Ctx = { app, art, stage, input, snd, feel: new Feel(stage, snd), hud, panel, set };
  stage.shakeK = input.rumbleK = set.shake;
  ctx.feel.hands = (low, high, ms) => input.rumble(low, high, ms);
  const fit = () => {
    const w = mount.clientWidth || innerWidth,
      h = mount.clientHeight || innerHeight;
    app.renderer.resize(w, h);
    stage.baseH = h < 520 ? 610 : 720;
    stage.resize(w, h);
    look.resize(w, h);
  };
  window.addEventListener('resize', fit);
  const land = installLandscape(fit);
  fit();
  mountTouch(input, document.getElementById('touch')!);
  hud.setDevice(coarse ? 'touch' : 'key');
  if (coarse) input.touchUsed();
  input.onDevice = (d) => hud.setDevice(d);
  const wake = () => snd.unlock();
  // A phone lets sound begin when a finger lifts, not when it lands.
  for (const type of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(type, wake);
  const shell = new Shell(ctx, land);
  let last = performance.now(),
    bad = 0;
  app.ticker.add(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    input.poll();
    // One bad frame must never stop the clock: an error here would otherwise end the ticker for good.
    try {
      if (!land.blocked()) {
        shell.update(dt);
        if (shell.playing) look.render(dt);
      }
    } catch (e) {
      if (bad++ < 5) console.error(e);
    }
  });
  document.addEventListener('visibilitychange', () => {
    snd.pause(document.hidden);
    if (document.hidden) shell.hidden();
    last = performance.now();
  });
  if (import.meta.env.DEV) (window as unknown as { game: unknown }).game = { ctx, shell, look };
  await shell.start();
}
void boot();
