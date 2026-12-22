import './core/Migrate';
import { profile } from './game/Profile';
import { renderModelIcons } from './ui/ModelIcons';
import './style.css';
import { Engine } from './core/Engine';
import { assets } from './core/Assets';
import { detectTier } from './core/Quality';
import { settings } from './core/Settings';
import { Game } from './game/Game';
import { PISTE_RIDERS } from './game/Riders';
import { applyI18n } from './ui/i18n';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function showError() {
  document.getElementById('screen-loading')?.classList.remove('is-active');
  const err = document.getElementById('screen-error');
  if (!err) return;
  err.hidden = false;
  err.classList.add('is-active');
}

async function main() {
  applyI18n();
  const bar = document.getElementById('loading-bar')!;
  const setProgress = (r: number) => {
    bar.setAttribute('aria-valuenow', String(Math.round(r * 100)));
    (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${r})`;
  };
  if (!webglAvailable()) return showError();
  const q = settings.get().quality;
  document.getElementById('nojs')?.remove();
  const engine = new Engine(document.getElementById('scene') as HTMLCanvasElement, q === 'auto' ? detectTier() : q);
  await assets.loadAll(setProgress);
  // Current rider ready before the first frame: no placeholder swap on the menu.
  await assets.loadRider(profile.rider).catch(() => undefined);
  renderModelIcons();
  const game = new Game(engine);
  game.boot();
  engine.start();
  void assets.loadInstructors().then(() => assets.loadPisteRiders(PISTE_RIDERS.map(([id]) => id)));
  (window as unknown as { __game: Game }).__game = game;
}

main().catch((e) => {
  console.error(e);
  showError();
});
