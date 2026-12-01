import { COURSES, COURSE_ORDER, type CourseId } from '../game/courses';
import { loadBest, settings, type Settings } from '../core/Settings';
import { applyI18n, fmt, getLang, t, type Key } from './i18n';
import { booklet, LEVELS, WORD, type Level, type Mission } from '../game/Booklet';
import { DAILY_REWARD, ITEMS, profile, type ItemKind, type Reward } from '../game/Profile';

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
  /** Achète ou équipe un article ; false si pas assez de flocons. */
  buy: (id: string) => boolean;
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

export class UI {
  screen: Screen = 'loading';
  private hudCache = { score: -1, flakes: -1, dist: -1, progress: -1 };
  private srTimer = 0;
  private settingsReturn: HTMLElement | null = null;
  private dialogReturn: HTMLElement | null = null;
  private lettersCache = -1;
  private multCache = -1;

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
    for (const id of ['btn-booklet', 'btn-pause-booklet', 'btn-results-booklet']) $(id).addEventListener('click', () => this.openBooklet());
    $('btn-booklet-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-booklet').close());
    $('btn-shop').addEventListener('click', () => this.openShop());
    $('btn-shop-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-shop').close());
    for (const id of ['dlg-booklet', 'dlg-shop']) $<HTMLDialogElement>(id).addEventListener('close', () => this.dialogReturn?.focus());
    $('shop-list').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-item]');
      if (!b) return;
      const id = b.dataset.item!;
      const name = t(`item.${id}` as Key);
      const ok = h.buy(id);
      $('shop-status').textContent = ok ? fmt('shop.done', { item: name }) : fmt('shop.poor', { item: name });
      this.renderShop();
      $('shop-list').querySelector<HTMLButtonElement>(`button[data-item="${id}"]`)?.focus();
    });
    $('btn-sound').addEventListener('click', () => {
      const on = !(settings.get().music || settings.get().sfx);
      h.settingsChange('music', on);
      h.settingsChange('sfx', on);
    });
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
    this.lettersCache = this.multCache = -1;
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

  multiplier(m: number) {
    if (m === this.multCache) return;
    this.multCache = m;
    $('hud-mult').textContent = `x${m}`;
  }

  /** Les 7 lettres sous la barre de progression, en rouge une fois trouvées. */
  letters(found: number) {
    if (found === this.lettersCache) return;
    this.lettersCache = found;
    const box = $('hud-letters');
    box.setAttribute('aria-label', fmt('hud.letters', { n: found }));
    box.innerHTML = [...WORD].map((ch, i) => `<li class="${i < found ? 'is-found' : ''}" aria-hidden="true">${ch}</li>`).join('');
  }

  powers(p: { magnet: number; double: number; sleigh: number; boots: number }) {
    const items = (['magnet', 'double', 'sleigh', 'boots'] as const).filter((k) => p[k] > 0);
    $('hud-powers').innerHTML = items.map((k) => `<li class="power power--${k}">${t(`power.${k}`)} <b>${Math.ceil(p[k])}</b></li>`).join('');
  }

  letterFound(letter: string) {
    this.toastText(fmt('toast.letter', { l: letter }));
    this.announceText(fmt('sr.letter', { l: letter, n: booklet.lettersFound }));
  }

  wordDone(points: number) {
    const n = points.toLocaleString('en');
    this.toastText(fmt('toast.word', { n }), true);
    this.announceText(fmt('sr.word', { n }));
  }

  dailyDone() {
    const text = fmt('toast.daily', { n: DAILY_REWARD });
    this.toastText(text, true);
    this.announceText(text);
  }

  get saveMeOpen() {
    return $<HTMLDialogElement>('dlg-saveme').open;
  }

  /** « Save me » : 5 secondes pour dépenser des luges de secours. */
  openSaveMe(cost: number, have: number, done: (yes: boolean) => void) {
    const dlg = $<HTMLDialogElement>('dlg-saveme');
    $('saveme-text').textContent = fmt('saveme.text', { have });
    $('btn-saveme-yes').textContent = fmt(cost > 1 ? 'saveme.yesMany' : 'saveme.yes', { n: cost });
    let settled = false;
    const finish = (yes: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (dlg.open) dlg.close();
      done(yes);
    };
    const timer = setTimeout(() => finish(false), 5000);
    $('btn-saveme-yes').onclick = () => finish(true);
    $('btn-saveme-no').onclick = () => finish(false);
    dlg.oncancel = (e) => {
      e.preventDefault();
      finish(false);
    };
    dlg.showModal();
  }

  /** Cadeaux mystère à ouvrir un par un avant le bilan. */
  openGifts(count: number, open: () => Reward, done: () => void) {
    const dlg = $<HTMLDialogElement>('dlg-gift');
    const btn = $('btn-gift');
    const box = $('gift-box');
    let left = count;
    let opened = false;
    const show = () => {
      opened = false;
      box.classList.remove('is-open');
      $('gift-reward').textContent = '';
      $('gift-left').textContent = giftsLeft(left);
      btn.textContent = t('gift.open');
    };
    btn.onclick = () => {
      if (!opened) {
        const r = open();
        opened = true;
        left--;
        $('gift-left').textContent = giftsLeft(left);
        box.classList.add('is-open');
        audioCue();
        $('gift-reward').textContent =
          r.kind === 'flakes' ? fmt('gift.flakes', { n: r.n }) : r.kind === 'rescue' ? t('gift.rescue') : fmt('gift.item', { item: t(`item.${r.id}` as Key) });
        btn.textContent = t(left > 0 ? 'gift.next' : 'gift.done');
        return;
      }
      if (left > 0) show();
      else {
        dlg.close();
        done();
      }
    };
    dlg.oncancel = (e) => e.preventDefault();
    show();
    dlg.showModal();
  }

  private openDialog(id: string) {
    this.dialogReturn = document.activeElement as HTMLElement;
    $<HTMLDialogElement>(id).showModal();
  }

  openBooklet() {
    const lvl = booklet.levelIndex;
    const current = booklet.current;
    $('booklet-mult').textContent = `x${booklet.multiplier}`;
    $('booklet-levels').innerHTML = LEVELS.map((l, i) => {
      const state = i < lvl ? 'done' : i === lvl ? 'current' : 'locked';
      return `<li class="lvl is-${state}" style="--c:${l.color}">
        <svg class="lvl__star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.6 7L12 17.5 5.8 21.2l1.6-7L2 9.5l7.1-.6z"/></svg>
        ${state === 'done' ? `<span class="lvl__stamp" aria-hidden="true">${t('booklet.stamp')}</span>` : ''}
        <span class="lvl__name">${t(`level.${l.id}`)}</span>
        <span class="sr-only">, ${t(state === 'done' ? 'booklet.done' : state === 'current' ? 'booklet.current' : 'booklet.locked')}</span>
      </li>`;
    }).join('');
    const working = $('booklet-working');
    if (current) {
      working.innerHTML = `${t('booklet.working')}: <span style="color:${current.color}">${t(`level.${current.id}`)}</span>`;
      $('booklet-missions').innerHTML = current.missions.map((m, i) => {
        const v = Math.floor(booklet.progress(i));
        const done = booklet.isDone(i);
        const label = missionLabel(m);
        return `<li class="mission${done ? ' is-done' : ''}">
          <span class="mission__num" aria-hidden="true">${done ? '✓' : i + 1}</span>
          <span class="mission__body">
            <span class="mission__label">${label}<span class="sr-only">, ${t(done ? 'booklet.done' : 'booklet.todo')}</span></span>
            <span class="mission__bar" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${m.goal}" aria-valuenow="${v}"><i style="transform:scaleX(${v / m.goal})"></i></span>
          </span>
          <span class="mission__count" aria-hidden="true">${v.toLocaleString('en')} / ${m.goal.toLocaleString('en')}</span>
        </li>`;
      }).join('');
      $('booklet-hint').textContent = t('booklet.hint');
    } else {
      working.textContent = t('booklet.complete');
      $('booklet-missions').innerHTML = '';
      $('booklet-hint').textContent = '';
    }
    const d = profile.daily;
    const daily = $('booklet-daily');
    daily.textContent = `${missionLabel(d)} — ${profile.dailyDone ? t('home.dailyDone') : `${Math.floor(profile.dailyProgress).toLocaleString('en')} / ${d.goal.toLocaleString('en')} · ${fmt('home.reward', { n: DAILY_REWARD })}`}`;
    daily.classList.toggle('is-done', profile.dailyDone);
    const found = booklet.lettersFound;
    $('booklet-word').innerHTML = [...WORD].map((ch, i) => `<li class="${i < found ? 'is-found' : ''}">${ch}${i < found ? `<span class="lvl__stamp" aria-hidden="true">${t('booklet.stamp')}</span>` : ''}<span class="sr-only">, ${t(i < found ? 'booklet.done' : 'booklet.todo')}</span></li>`).join('');
    $('booklet-word-hint').textContent = `${t('booklet.wordHint')} ${fmt('booklet.words', { n: booklet.words })}`;
    this.openDialog('dlg-booklet');
  }

  openShop() {
    $('shop-status').textContent = '';
    this.renderShop();
    this.openDialog('dlg-shop');
  }

  private renderShop() {
    $('shop-bank').textContent = profile.bank.toLocaleString('en');
    const groups: ItemKind[] = ['beanie', 'gear', 'rescue'];
    $('shop-list').innerHTML = groups.map((kind) => {
      const items = ITEMS.filter((i) => i.kind === kind).map((item) => {
        const name = t(`item.${item.id}` as Key);
        const owned = item.kind !== 'rescue' && profile.owns(item.id);
        const worn = item.kind !== 'rescue' && profile.equipped(item.kind) === item.id;
        const label = worn ? t('shop.worn') : owned ? t('shop.wear') : profile.bank >= item.price ? fmt('shop.buy', { n: item.price }) : fmt('shop.need', { n: item.price });
        const swatch = item.color === null ? (item.kind === 'gear' ? '#d8282f' : '#c8202f') : `#${item.color.toString(16).padStart(6, '0')}`;
        const extra = item.kind === 'rescue' ? `<span class="shop__desc">${t('item.rescue.desc')} ${fmt('shop.owned', { n: profile.rescues })}</span>` : '';
        return `<li class="shop__item${worn ? ' is-worn' : ''}">
          <span class="shop__swatch" style="background:${swatch}" aria-hidden="true"></span>
          <span class="shop__name">${name}${extra}</span>
          <button type="button" class="btn shop__btn" data-item="${item.id}" ${worn ? 'aria-pressed="true"' : item.kind !== 'rescue' ? 'aria-pressed="false"' : ''} aria-label="${name}: ${label}">${label}</button>
        </li>`;
      }).join('');
      return `<section class="shop__group"><h3>${t(`shop.${kind}` as Key)}</h3><ul>${items}</ul></section>`;
    }).join('');
  }

  /** Toast libre ; « big » pour les passages de niveau du carnet. */
  toastText(text: string, big = false) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = big ? 'toast toast--big' : 'toast';
    el.textContent = text;
    box.append(el);
    while (box.children.length > 3) box.firstElementChild!.remove();
    setTimeout(() => el.remove(), big ? 2200 : 1400);
  }

  missionDone(m: Mission) {
    const label = missionLabel(m);
    this.toastText(`${t('toast.mission')} · ${label}`);
    this.announceText(fmt('sr.mission', { mission: label }));
  }

  levelUp(level: Level, mult: number) {
    const name = t(`level.${level.id}`);
    this.toastText(fmt('toast.levelUp', { level: name, mult }), true);
    this.announceText(fmt('sr.levelUp', { level: name, mult }));
  }

  private announceText(text: string) {
    this.srTimer = performance.now();
    $('sr-live').textContent = text;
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

const giftsLeft = (n: number) => (n > 1 ? fmt('gift.left', { n }) : n === 1 ? t('gift.leftOne') : '');

/** Petit signal sonore d'ouverture, sans dépendre du moteur audio du jeu. */
function audioCue() {
  document.dispatchEvent(new CustomEvent('snowrun:gift'));
}

export function missionLabel(m: Mission) {
  const n = m.goal.toLocaleString('en');
  const text = m.stat === 'finish' ? fmt('mission.finish', { course: t(`course.${m.course ?? 'village'}`) }) : fmt(`mission.${m.stat}`, { n });
  return m.scope === 'run' ? fmt('mission.inRun', { text }) : text;
}
