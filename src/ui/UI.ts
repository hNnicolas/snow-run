import { COURSES, COURSE_ORDER, type CourseId } from '../game/courses';
import { loadBest, settings, type Settings } from '../core/Settings';
import { applyI18n, getLang, t, type Key } from './i18n';

export type Screen = 'loading' | 'home' | 'rider' | 'course' | 'hud' | 'none';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Silhouettes d'aperçu des descentes (SVG inline, aucun fichier). */
const PREVIEWS: Record<CourseId, string> = {
  village: `<svg viewBox="0 0 300 100" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3f8f"/><stop offset=".75" stop-color="#ff9a62"/></linearGradient></defs><rect width="300" height="100" fill="url(#gv)"/><circle cx="70" cy="70" r="14" fill="#ffd9a0"/><path d="M0 72 60 30 110 62 170 20 240 60 300 34V100H0z" fill="#8b6d9c"/><path d="M0 84 300 78V100H0z" fill="#fff1ea"/><g fill="#5a3826"><rect x="150" y="66" width="34" height="18"/><rect x="200" y="70" width="26" height="14"/></g><g fill="#fff"><path d="M146 67h42l-21-12z"/><path d="M197 71h32l-16-9z"/></g><g fill="#ffc46b"><rect x="156" y="72" width="6" height="6"/><rect x="170" y="72" width="6" height="6"/><rect x="207" y="74" width="5" height="5"/></g><g fill="#2d4a3a"><path d="M40 86 50 60 60 86z"/><path d="M250 86 262 56 274 86z"/></g></svg>`,
  forest: `<svg viewBox="0 0 300 100" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="gf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f6fd6"/><stop offset="1" stop-color="#cfe3f7"/></linearGradient></defs><rect width="300" height="100" fill="url(#gf)"/><path d="M0 60 70 16 120 50 190 10 260 46 300 28V100H0z" fill="#e9f1fb"/><path d="M0 60 70 16 90 30 60 40z" fill="#9fb3cc"/><g fill="#1f4d3a">${Array.from({ length: 14 }, (_, i) => { const x = i * 22 + (i % 2) * 8; const h = 30 + (i % 3) * 10; return `<path d="M${x} 100 ${x + 10} ${100 - h} ${x + 20} 100z"/>`; }).join('')}</g><g fill="#fff">${Array.from({ length: 14 }, (_, i) => { const x = i * 22 + (i % 2) * 8; const h = 30 + (i % 3) * 10; return `<path d="M${x + 6} ${100 - h * 0.65} ${x + 10} ${100 - h} ${x + 14} ${100 - h * 0.65}z"/>`; }).join('')}</g></svg>`,
  arctic: `<svg viewBox="0 0 300 100" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050b24"/><stop offset="1" stop-color="#1d3466"/></linearGradient></defs><rect width="300" height="100" fill="url(#ga)"/><path d="M0 40c60-30 120 10 170-12s90-6 130 4" stroke="#36f0a0" stroke-width="7" fill="none" opacity=".55"/><circle cx="240" cy="22" r="9" fill="#eef2ff"/><g fill="#fff">${Array.from({ length: 22 }, (_, i) => `<circle cx="${(i * 47) % 300}" cy="${(i * 29) % 40 + 4}" r="${i % 3 ? 0.8 : 1.4}"/>`).join('')}</g><path d="M0 80 50 26 80 50 130 8 180 56 230 30 300 70V100H0z" fill="#9fb6e6"/><path d="M130 8 150 30 140 28 120 36z" fill="#fff"/><path d="M0 92 300 84V100H0z" fill="#dbe6ff"/></svg>`,
};

function difficultySvg(level: 1 | 2 | 3) {
  if (level === 1) return '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="#1f9d55" stroke="#fff" stroke-width="2"/></svg>';
  if (level === 2) return '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="14" height="14" fill="#1d5fd1" stroke="#fff" stroke-width="2"/></svg>';
  return '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1 19 10 10 19 1 10z" fill="#111" stroke="#fff" stroke-width="2"/></svg>';
}

const MEDALS = {
  gold: '#ffcf4d',
  silver: '#d9dee8',
  bronze: '#d99358',
};

export interface UIHandlers {
  play: () => void;
  nav: (s: Screen) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  quit: () => void;
  other: () => void;
  riderChange: (r: 'ski' | 'board') => void;
  courseChange: (c: CourseId) => void;
  settingsChange: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  interact: () => void;
}

export interface Results {
  finished: boolean;
  course: CourseId;
  score: number;
  distance: number;
  flakes: number;
  presents: number;
  tricks: number;
  close: number;
  time: number;
  best: boolean;
}

/** Contrôleur DOM : écrans, HUD, dialogues. Aucune logique de jeu ici. */
export class UI {
  screen: Screen = 'loading';
  private hudCache = { score: -1, flakes: -1, dist: -1, progress: -1 };
  private srTimer = 0;
  private settingsReturn: HTMLElement | null = null;

  constructor(private h: UIHandlers) {
    applyI18n();
    this.buildCourseCards();
    this.bind();
    this.syncSettings(settings.get());
  }

  private bind() {
    const h = this.h;
    document.addEventListener('pointerdown', () => h.interact(), { capture: true });
    document.addEventListener('keydown', () => h.interact(), { capture: true });
    $('btn-play').addEventListener('click', () => h.play());
    document.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((b) =>
      b.addEventListener('click', () => h.nav(b.dataset.nav as Screen)),
    );
    $('btn-start').addEventListener('click', () => h.start());
    $('btn-pause').addEventListener('click', () => h.pause());
    $('btn-resume').addEventListener('click', () => h.resume());
    $('btn-restart').addEventListener('click', () => h.restart());
    $('btn-quit').addEventListener('click', () => h.quit());
    $('btn-retry').addEventListener('click', () => h.restart());
    $('btn-other').addEventListener('click', () => h.other());
    $('btn-results-menu').addEventListener('click', () => h.quit());
    $('btn-settings').addEventListener('click', () => this.openSettings());
    $('btn-pause-settings').addEventListener('click', () => this.openSettings());
    $('btn-credits').addEventListener('click', () => $<HTMLDialogElement>('dlg-credits').showModal());
    $('btn-sound').addEventListener('click', () => {
      const on = !(settings.get().music || settings.get().sfx);
      h.settingsChange('music', on);
      h.settingsChange('sfx', on);
    });
    // Échap dans la pause = reprendre (comportement attendu d'une touche « pause »)
    $<HTMLDialogElement>('dlg-pause').addEventListener('cancel', (e) => {
      e.preventDefault();
      h.resume();
    });
    $<HTMLDialogElement>('dlg-results').addEventListener('cancel', (e) => e.preventDefault());
    $<HTMLDialogElement>('dlg-settings').addEventListener('close', () => this.settingsReturn?.focus());
    document.querySelectorAll<HTMLInputElement>('input[name="rider"]').forEach((i) =>
      i.addEventListener('change', () => h.riderChange(i.value as 'ski' | 'board')),
    );
    const form = $<HTMLFormElement>('settings-form');
    form.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement | HTMLSelectElement;
      const name = el.name;
      const value = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
      h.settingsChange(name as keyof Settings, value as never);
    });
  }

  private openSettings() {
    this.settingsReturn = document.activeElement as HTMLElement;
    this.syncSettings(settings.get());
    $<HTMLDialogElement>('dlg-settings').showModal();
  }

  syncSettings(s: Settings) {
    const form = $<HTMLFormElement>('settings-form');
    for (const [k, v] of Object.entries(s)) {
      const el = form.elements.namedItem(k) as HTMLInputElement | HTMLSelectElement | null;
      if (!el) continue;
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(v);
      else el.value = String(v);
    }
    const sound = $('btn-sound');
    sound.setAttribute('aria-pressed', String(s.music || s.sfx));
    document.body.classList.toggle('reduced', s.reducedMotion);
    document.body.classList.remove('touch-auto', 'touch-on', 'touch-off');
    document.body.classList.add(`touch-${s.touchButtons}`);
  }

  buildCourseCards() {
    const box = $('course-choices');
    const legend = box.querySelector('legend')!;
    const selected = (box.querySelector('input:checked') as HTMLInputElement | null)?.value ?? 'village';
    box.replaceChildren(legend);
    const best = loadBest();
    for (const id of COURSE_ORDER) {
      const c = COURSES[id];
      const label = document.createElement('label');
      label.className = 'choice course-card';
      const b = best[id];
      label.innerHTML = `
        <input type="radio" name="course" value="${id}" ${id === selected ? 'checked' : ''} />
        <span class="preview" aria-hidden="true">${PREVIEWS[id]}</span>
        <span class="body">
          <span class="choice__name">${t(`course.${id}` as Key)}</span>
          <span class="course-meta">
            <span class="diff">${difficultySvg(c.difficulty)}${t(`diff.${c.difficulty}` as Key)}</span>
            <span>${(c.length / 1000).toFixed(1)} km</span>
            ${b ? `<span>${t('best')} ${b.toLocaleString(getLang())}</span>` : ''}
          </span>
        </span>`;
      label.querySelector('input')!.addEventListener('change', () => this.h.courseChange(id));
      box.append(label);
    }
  }

  selectedCourse(): CourseId {
    return ((document.querySelector('input[name="course"]:checked') as HTMLInputElement | null)?.value ?? 'village') as CourseId;
  }

  selectedRider(): 'ski' | 'board' {
    return ((document.querySelector('input[name="rider"]:checked') as HTMLInputElement | null)?.value ?? 'ski') as 'ski' | 'board';
  }

  show(screen: Screen) {
    this.screen = screen;
    const map: Record<string, string> = { loading: 'screen-loading', home: 'screen-home', rider: 'screen-rider', course: 'screen-course' };
    for (const [k, id] of Object.entries(map)) $(id).classList.toggle('is-active', k === screen);
    $('hud').hidden = screen !== 'hud';
    $('topbar').hidden = screen === 'loading' || screen === 'hud' || screen === 'none';
    // focus sur le titre / l'action principale de l'écran affiché (lecteurs d'écran, clavier)
    const focusTarget: Record<string, string> = { home: 'btn-play', rider: 'rider-title', course: 'course-title' };
    const target = focusTarget[screen];
    if (target) {
      const el = $(target);
      if (!el.matches('button')) el.tabIndex = -1;
      requestAnimationFrame(() => el.focus({ preventScroll: true }));
    }
  }

  setLoading(ratio: number) {
    const bar = $('loading-bar');
    bar.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${ratio})`;
  }

  showError(message?: string) {
    $('screen-loading').classList.remove('is-active');
    const err = $('screen-error');
    err.hidden = false;
    err.classList.add('is-active');
    if (message) $('error-text').textContent = message;
  }

  hud(score: number, flakes: number, dist: number, progress: number) {
    const c = this.hudCache;
    const sc = Math.floor(score);
    if (sc !== c.score) {
      $('hud-score').textContent = sc.toLocaleString(getLang());
      c.score = sc;
    }
    if (flakes !== c.flakes) {
      $('hud-flakes').textContent = String(flakes);
      if (c.flakes >= 0) this.bump('hud-flakes');
      c.flakes = flakes;
    }
    const d = Math.floor(dist);
    if (d !== c.dist) {
      $('hud-distance').textContent = `${d} m`;
      c.dist = d;
    }
    const p = Math.round(progress * 100);
    if (p !== c.progress) {
      const bar = $('hud-progress');
      bar.setAttribute('aria-valuenow', String(p));
      (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${progress})`;
      c.progress = p;
    }
  }

  resetHud() {
    this.hudCache = { score: -1, flakes: -1, dist: -1, progress: -1 };
    this.hud(0, 0, 0, 0);
    this.shield(false);
  }

  private bump(id: string) {
    const el = $(id).parentElement!;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  shield(on: boolean) {
    $('hud-shield').hidden = !on;
  }

  toast(key: Key, points?: number) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = t(key);
    if (points) {
      const b = document.createElement('b');
      b.textContent = `+${points}`;
      el.append(b);
    }
    box.append(el);
    while (box.children.length > 3) box.firstElementChild!.remove();
    setTimeout(() => el.remove(), 1150);
  }

  /** Annonce pour lecteurs d'écran, limitée pour ne pas saturer. */
  announce(key: Key, force = false) {
    const now = performance.now();
    if (!force && now - this.srTimer < 2500) return;
    this.srTimer = now;
    $('sr-live').textContent = t(key);
  }

  countdown(text: string) {
    const el = $('countdown');
    el.innerHTML = text ? `<span>${text}</span>` : '';
  }

  openPause() {
    $<HTMLDialogElement>('dlg-pause').showModal();
  }

  closePause() {
    const d = $<HTMLDialogElement>('dlg-pause');
    if (d.open) d.close();
  }

  closeAllDialogs() {
    document.querySelectorAll('dialog').forEach((d) => d.open && d.close());
  }

  results(r: Results) {
    const medal = r.finished ? this.medalFor(r) : 'none';
    $('results-title').textContent = t(r.finished ? 'results.finish' : 'results.crash');
    $('results-medal-label').textContent = t(`medal.${medal}` as Key);
    $('results-medal').innerHTML = medal === 'none' ? '' : this.medalSvg(medal);
    $('results-medal').hidden = medal === 'none';
    $('results-medal-label').hidden = medal === 'none';
    $('results-best').hidden = !r.best;
    const lang = getLang();
    const rows: [Key, string][] = [
      ['results.score', Math.floor(r.score).toLocaleString(lang)],
      ['results.distance', `${Math.floor(r.distance)} m`],
      ['results.time', `${r.time.toFixed(1)} s`],
      ['results.flakes', String(r.flakes)],
      ['results.presents', String(r.presents)],
      ['results.close', String(r.close)],
      ['results.tricks', String(r.tricks)],
    ];
    $('results-stats').innerHTML = rows.map(([k, v]) => `<dt>${t(k)}</dt><dd>${v}</dd>`).join('');
    $<HTMLDialogElement>('dlg-results').showModal();
    this.buildCourseCards();
  }

  private medalFor(r: Results): 'gold' | 'silver' | 'bronze' | 'none' {
    const len = COURSES[r.course].length;
    // barème relatif à la longueur : ~1 pt/m + bonus
    const k = r.score / len;
    if (k > 2.6) return 'gold';
    if (k > 1.9) return 'silver';
    return 'bronze';
  }

  private medalSvg(m: 'gold' | 'silver' | 'bronze') {
    const c = MEDALS[m];
    const n = m === 'gold' ? 1 : m === 'silver' ? 2 : 3;
    return `<svg viewBox="0 0 84 84"><path d="M26 2h12l8 26H34zM58 2H46l-8 26h12z" fill="#c8202f"/><circle cx="42" cy="52" r="26" fill="${c}" stroke="#fff" stroke-width="3"/><text x="42" y="61" text-anchor="middle" font-size="26" font-weight="900" fill="#1b1305" font-family="system-ui">${n}</text></svg>`;
  }

  closeResults() {
    const d = $<HTMLDialogElement>('dlg-results');
    if (d.open) d.close();
  }
}
