import { GiftViewer } from './GiftViewer';
import { TryOn } from './TryOn';
import { riderShot } from './RiderShot';
import type { Action } from '../core/Input';
import type { Rig } from '../game/Rig';
import { isIOS, isStandalone } from '../core/MobileLock';
import { COURSES, COURSE_ORDER, PISTE_COLOR, type CourseId, type Difficulty } from '../game/courses';
import { loadBest, settings, type Settings } from '../core/Settings';
import { applyI18n, fmt, getLang, t, type Key } from './i18n';
import { booklet, LEVELS, WORD, type Level, type Mission } from '../game/Booklet';
import {
  ADVENT,
  type AdventReward,
  DAILY_REWARD,
  GIFT_ODDS,
  GIFT_PRICE,
  HEADSTART_PRICE,
  MAX_UPGRADE,
  POWER_STEP,
  profile,
  RESCUE_PRICE,
  STREAK,
  SWAP_FLAKES,
  SWAP_GEMS,
  UPGRADE_COSTS,
  type Power,
  type Reward,
} from '../game/Profile';
import { RIDERS, type Perk } from '../game/Riders';
import { GEAR, gearItem, NO_HAT, onSale, RARITY_COLOR, type BonusStat, type GearItem, type Slot } from '../game/Gear';
import { GEM_PACKS, store } from '../core/Store';
import { gearPreview } from './GearPreview';

const POWERS: Power[] = ['magnet', 'sleigh', 'boots', 'double'];
type ShopTab = 'riders' | 'gear' | 'upgrades' | 'items' | 'gems';
const SHOP_TABS: ShopTab[] = ['riders', 'gear', 'upgrades', 'items', 'gems'];
const GEAR_SLOTS: Slot[] = ['skis', 'board', 'suit', 'goggles', 'beanie'];
/** The rider's own perk, in a few words. */
const perkLabel = (p: Perk) => fmt(`perk.${p.kind}` as Key, { n: p.kind === 'magnet' ? p.value : Math.round(p.value * 100) });

const BONUS_STATS: BonusStat[] = ['score', 'flakes', 'agility', 'tricks', 'clarity'];

export type Screen = 'loading' | 'home' | 'rider' | 'course' | 'hud' | 'none';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const previewUrl = (id: CourseId) => `${import.meta.env.BASE_URL}assets/previews/${id}.jpg`;

function difficultySvg(level: Difficulty) {
  const fill = `#${PISTE_COLOR[level].toString(16).padStart(6, '0')}`;
  const shape =
    level === 1 ? '<circle cx="10" cy="10" r="8"/>'
    : level === 2 ? '<rect x="3" y="3" width="14" height="14"/>'
    : level === 3 ? '<path d="M10 1 19 10 10 19 1 10z"/>'
    : '<path d="M6 3 11 10 6 17 1 10zM14 3 19 10 14 17 9 10z"/>';
  return `<svg viewBox="0 0 20 20" aria-hidden="true"><g fill="${fill}" stroke="#fff" stroke-width="2" stroke-linejoin="round">${shape}</g></svg>`;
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
  buy: (id: string) => boolean;
  openAdvent: () => AdventReward | null;
  chooseRider: (id: string) => Promise<boolean>;
  upgrade: (p: Power) => boolean;
  buyItem: (id: 'rescue' | 'headstart' | 'gift') => boolean;
  swapGems: () => boolean;
  buyPack: (id: string) => Promise<boolean>;
  headstart: () => void;
  action: (a: Action) => void;
  claimStreak: () => AdventReward | null;
  dress: (id: string) => Rig;
  riderRig: (id: string) => Promise<Rig>;
  disciplineRig: (d: 'ski' | 'board') => Rig;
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
  earnedFlakes: number;
  earnedGems: number;
}

export class UI {
  screen: Screen = 'loading';
  private hudCache = { score: -1, flakes: -1, dist: -1, progress: -1 };
  private avalancheTimer = 0;
  private giftViewer: GiftViewer | null = null;
  private srTimer = 0;
  private settingsReturn: HTMLElement | null = null;
  private dialogReturn: HTMLElement | null = null;
  private shopTab: ShopTab = 'riders';
  private lettersCache = -1;
  private multCache = -1;
  private tryOn: TryOn | null = null;
  private tryOnId = '';
  /** Rider shown in the 3D viewer ('' when trying gear on). */
  private viewRider = '';
  private streakAsked = '';
  private tutorialTimer = 0;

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
    $('btn-streak').addEventListener('click', () => {
      if (profile.streakClaimed) {
        $<HTMLDialogElement>('dlg-streak').close();
        return;
      }
      const r = h.claimStreak();
      if (r) $('streak-status').textContent = fmt('streak.got', { n: profile.streakDay, reward: rewardLabel(r) });
      this.renderStreak();
      this.refreshHome();
    });
    $('btn-tryon-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-tryon').close());
    $<HTMLDialogElement>('dlg-tryon').addEventListener('close', () => {
      this.tryOn?.stop();
      const back = this.viewRider ? `[data-view="${this.viewRider}"]` : `[data-tryon="${this.tryOnId}"]`;
      this.viewRider = '';
      if ($<HTMLDialogElement>('dlg-shop').open) $('shop-list').querySelector<HTMLButtonElement>(back)?.focus();
    });
    $('btn-tryon-buy').addEventListener('click', async () => {
      if (this.viewRider) {
        const id = this.viewRider;
        const buy = $<HTMLButtonElement>('btn-tryon-buy');
        buy.setAttribute('aria-busy', 'true');
        const ok = await h.chooseRider(id);
        buy.removeAttribute('aria-busy');
        const name = t(`rider.${id}` as Key);
        $('tryon-status').textContent = ok ? fmt('shop.done', { item: name }) : fmt('shop.poor', { item: name });
        this.renderShop();
        if (ok) $<HTMLDialogElement>('dlg-tryon').close();
        return;
      }
      const id = this.tryOnId;
      const ok = h.buy(id);
      const name = t(`gear.${id}` as Key);
      $('tryon-status').textContent = ok ? fmt('shop.done', { item: name }) : fmt('shop.poor', { item: name });
      this.renderShop();
      if (ok) $<HTMLDialogElement>('dlg-tryon').close();
    });
    // pointerdown for latency, click for keyboard.
    $('touchpad').querySelectorAll<HTMLButtonElement>('[data-action]').forEach((b) => {
      const a = b.dataset.action as Action;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        h.action(a);
      });
      b.addEventListener('click', (e) => e.detail === 0 && h.action(a));
    });
    // iOS Safari: no page fullscreen, home-screen app instead.
    $('btn-install').hidden = !isIOS || isStandalone;
    $('btn-install').addEventListener('click', () => this.openDialog('dlg-install'));
    $('btn-install-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-install').close());
    $('btn-advent').addEventListener('click', () => this.openAdvent());
    $('btn-advent-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-advent').close());
    $('advent-grid').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-day]');
      if (!b) return;
      const r = h.openAdvent();
      if (!r) return;
      $('advent-status').textContent = fmt('advent.got', { n: b.dataset.day!, reward: rewardLabel(r) });
      this.renderAdvent();
      this.refreshHome();
      $('advent-grid').querySelector<HTMLElement>(`[data-cell="${b.dataset.day}"]`)?.focus();
    });
    $('btn-headstart').addEventListener('click', () => h.headstart());
    $('btn-shop-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-shop').close());
    for (const id of ['dlg-booklet', 'dlg-shop', 'dlg-advent', 'dlg-install', 'dlg-streak']) $<HTMLDialogElement>(id).addEventListener('close', () => this.dialogReturn?.focus());
    $('shop-list').addEventListener('click', async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      const d = b.dataset;
      let ok = false;
      let name = '';
      let selector = '';
      if (d.tryon) {
        this.openTryOn(d.tryon);
        return;
      }
      if (d.view) {
        void this.openRiderView(d.view);
        return;
      }
      if (d.item) {
        name = t(`gear.${d.item}` as Key);
        ok = h.buy(d.item);
        selector = `[data-item="${d.item}"]`;
      } else if (d.rider) {
        name = t(`rider.${d.rider}` as Key);
        b.setAttribute('aria-busy', 'true');
        ok = await h.chooseRider(d.rider);
        selector = `[data-rider="${d.rider}"]`;
      } else if (d.upgrade) {
        name = t(`power.${d.upgrade}.name` as Key);
        ok = h.upgrade(d.upgrade as Power);
        selector = `[data-upgrade="${d.upgrade}"]`;
      } else if (d.swap) {
        name = t('shop.tab.gems');
        ok = h.swapGems();
        selector = '[data-swap]';
      } else if (d.pack) {
        name = t('shop.tab.gems');
        ok = await h.buyPack(d.pack);
        selector = `[data-pack="${d.pack}"]`;
      } else if (d.consumable) {
        name = t(`item.${d.consumable}` as Key);
        ok = h.buyItem(d.consumable as 'rescue' | 'headstart' | 'gift');
        selector = `[data-consumable="${d.consumable}"]`;
      } else return;
      $('shop-status').textContent = ok ? fmt('shop.done', { item: name }) : fmt('shop.poor', { item: name });
      this.renderShop();
      $('shop-list').querySelector<HTMLButtonElement>(selector)?.focus();
    });
    const tabs = $('shop-tabs');
    tabs.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
      if (!tab) return;
      this.shopTab = tab.dataset.tab as ShopTab;
      this.renderShop();
    });
    tabs.addEventListener('keydown', (e) => {
      const i = SHOP_TABS.indexOf(this.shopTab);
      const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? SHOP_TABS.length - 1 : null;
      if (next === null) return;
      e.preventDefault();
      this.shopTab = SHOP_TABS[(next + SHOP_TABS.length) % SHOP_TABS.length];
      this.renderShop();
      tabs.querySelector<HTMLButtonElement>(`[data-tab="${this.shopTab}"]`)?.focus();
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
    this.touchpad();
  }

  private touchpad() {
    $('touchpad').hidden = !(settings.get().touchButtons && this.screen === 'hud');
  }

  tutorial(ms: number) {
    const el = $('tutorial');
    el.hidden = false;
    this.announceText(t('tutorial.sr'));
    clearTimeout(this.tutorialTimer);
    this.tutorialTimer = window.setTimeout(() => (el.hidden = true), ms);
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
        <span class="preview" aria-hidden="true"><img src="${previewUrl(id)}" alt="" width="640" height="256" loading="lazy" decoding="async" /></span>
        <span class="body">
          <span class="choice__name">${t(`course.${id}` as Key)}</span>
          <span class="course-meta">
            <span class="diff">${difficultySvg(c.difficulty)}${t(`diff.${c.difficulty}` as Key)}</span>
            ${c.endless ? `<span><span aria-hidden="true">∞</span><span class="sr-only">${t('course.endless.sr')}</span></span>` : `<span>${(c.length / 1000).toFixed(1)} km</span>`}
            ${b ? `<span>${t('best')} ${b.toLocaleString(getLang())}</span>` : ''}
          </span>
        </span>`;
      label.querySelector('input')!.addEventListener('change', () => this.h.courseChange(id));
      box.append(label);
    }
  }

  setBusy(on: boolean) {
    document.body.classList.toggle('is-busy', on);
    document.body.setAttribute('aria-busy', String(on));
    if (on) this.announce('loading', true);
  }

  /** Real rider + gear renders on the Ski / Snowboard cards; the SVG stays without WebGL. */
  private riderShots() {
    for (const d of ['ski', 'board'] as const) {
      const url = riderShot(this.h.disciplineRig(d));
      const art = document.querySelector(`input[name="rider"][value="${d}"]`)?.closest('.choice')?.querySelector('.choice__art');
      if (!url || !art) continue;
      art.classList.add('choice__art--shot');
      art.innerHTML = `<img src="${url}" alt="" width="240" height="200" />`;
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
    this.touchpad();
    if (screen !== 'hud') {
      $('tutorial').hidden = true;
      this.forkSign(null, null, false);
    }
    if (screen === 'home') {
      this.refreshHome();
      this.maybeStreak();
    }
    if (screen === 'rider') this.riderShots();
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
    $('hud-progress').hidden = progress < 0;
    const p = Math.round(Math.max(0, progress) * 100);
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

  /** On screen: points only; event text goes to screen readers. */
  toast(key: Key, points?: number) {
    this.announce(key);
    if (!points) return;
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = `+${points}`;
    box.append(el);
    while (box.children.length > 3) box.firstElementChild!.remove();
    setTimeout(() => el.remove(), 1150);
  }

  showHeadstart(count: number) {
    const b = $<HTMLButtonElement>('btn-headstart');
    b.hidden = count <= 0;
    $('headstart-count').textContent = count > 1 ? `×${count}` : '';
  }

  multiplier(m: number) {
    if (m === this.multCache) return;
    this.multCache = m;
    $('hud-mult').textContent = `x${m}`;
  }

  letters(found: number) {
    if (found === this.lettersCache) return;
    this.lettersCache = found;
    const box = $('hud-letters');
    box.setAttribute('aria-label', fmt('hud.letters', { n: found }));
    box.innerHTML = [...WORD].map((ch, i) => `<li class="${i < found ? 'is-found' : ''}" aria-hidden="true">${ch}</li>`).join('');
  }

  powers(p: { magnet: number; double: number; sleigh: number; boots: number }) {
    const items = (['magnet', 'double', 'sleigh', 'boots'] as const).filter((k) => p[k] > 0);
    $('hud-powers').innerHTML = items
      .map((k) => `<li class="power power--${k}" aria-label="${t(`power.${k}`)}"><span class="shop__icon shop__icon--${k}" aria-hidden="true"></span><b>${Math.ceil(p[k])}</b></li>`)
      .join('');
  }

  letterFound(letter: string) {
    this.announceText(fmt('sr.letter', { l: letter, n: booklet.lettersFound }));
  }

  wordDone(points: number) {
    const n = points.toLocaleString('en');
    this.toastText(`+${n}`, true);
    this.announceText(fmt('sr.word', { n }));
  }

  dailyDone() {
    const text = fmt('toast.daily', { n: DAILY_REWARD });
    this.toastText(`+${DAILY_REWARD.toLocaleString('en')}`, true);
    this.announceText(text);
  }

  get saveMeOpen() {
    return $<HTMLDialogElement>('dlg-saveme').open;
  }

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

  openGifts(count: number, open: () => Reward, done: () => void) {
    const dlg = $<HTMLDialogElement>('dlg-gift');
    const btn = $('btn-gift');
    const box = $('gift-box');
    this.giftViewer ??= new GiftViewer($('gift-stage'), () => document.body.classList.contains('reduced'));
    const viewer = this.giftViewer;
    const has3d = viewer.start();
    let left = count;
    let opened = false;
    const show = () => {
      opened = false;
      box.classList.remove('is-open');
      viewer.reset();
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
        if (has3d) viewer.pop(() => undefined);
        audioCue();
        $('gift-reward').textContent =
          r.kind === 'flakes'
            ? fmt('gift.flakes', { n: r.n })
            : r.kind === 'gems'
              ? fmt('gift.gems', { n: r.n })
              : r.kind === 'rescue'
                ? t('gift.rescue')
                : fmt('gift.item', { item: t(`gear.${r.id}` as Key) });
        btn.textContent = t(left > 0 ? 'gift.next' : 'gift.done');
        return;
      }
      if (left > 0) show();
      else {
        viewer.stop();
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
      $('booklet-hint').textContent = `${t('booklet.hint')} ${t('booklet.weekly')}`;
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

  refreshHome() {
    const day = profile.adventDay;
    $('btn-advent').hidden = day === null;
    const waiting = day !== null && !profile.adventOpened.includes(day);
    $('advent-badge').hidden = !waiting;
    $('btn-advent').setAttribute('aria-label', waiting ? `${t('advent.title')}, ${t('advent.badge')}` : t('advent.title'));
    const shop = profile.canBuySomething;
    $('shop-badge').hidden = !shop;
    $('btn-shop').setAttribute('aria-label', shop ? `${t('shop.open')}, ${t('shop.badge')}` : t('shop.open'));
  }

  private maybeStreak() {
    const day = new Date().toDateString();
    if (profile.streakClaimed || this.streakAsked === day || document.querySelector('dialog[open]')) return;
    this.streakAsked = day;
    $('streak-status').textContent = '';
    this.renderStreak();
    this.openDialog('dlg-streak');
  }

  private renderStreak() {
    const today = profile.streakDay;
    const claimed = profile.streakClaimed;
    $('streak-grid').innerHTML = STREAK.map((r, i) => {
      const n = i + 1;
      const state = n < today || (n === today && claimed) ? 'claimed' : n === today ? 'today' : 'locked';
      const status = state === 'claimed' ? t('streak.claimed') : state === 'today' ? t('streak.today') : '';
      return `<li class="streak__cell is-${state}${n === STREAK.length ? ' is-big' : ''}">
        <span class="streak__day">${fmt('streak.day', { n })}</span>
        <span class="shop__icon shop__icon--${rewardIcon(r)}" aria-hidden="true"></span>
        <span class="streak__reward">${rewardLabel(r)}</span>
        ${status ? `<span class="sr-only">, ${status}</span>` : ''}
        ${state === 'claimed' ? '<svg class="streak__check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17l9-10" /></svg>' : ''}
      </li>`;
    }).join('');
    $('btn-streak').textContent = t(claimed ? 'close' : 'streak.claim');
    if (claimed && today < STREAK.length && !$('streak-status').textContent) $('streak-status').textContent = fmt('streak.next', { n: today + 1 });
  }

  private openTryOn(id: string) {
    const g = gearItem(id);
    if (!g) return;
    this.tryOnId = id;
    this.viewRider = '';
    const name = t(`gear.${id}` as Key);
    $('tryon-title').textContent = name;
    $('tryon-status').textContent = '';
    $('tryon-stage').setAttribute('aria-label', name);
    const buy = $<HTMLButtonElement>('btn-tryon-buy');
    const label = this.buyLabel(g);
    buy.textContent = label;
    buy.disabled = !onSale(g) && !profile.owns(id);
    this.dialogReturn = document.activeElement as HTMLElement;
    $<HTMLDialogElement>('dlg-tryon').showModal();
    this.tryOn ??= new TryOn($('tryon-stage'), () => document.body.classList.contains('reduced'));
    this.tryOn.start(this.h.dress(id));
  }

  /** Rider on the studio turntable, in their own suit, from the shop's rider cards. */
  private async openRiderView(id: string) {
    const r = RIDERS.find((x) => x.id === id);
    if (!r) return;
    this.viewRider = id;
    const name = t(`rider.${id}` as Key);
    $('tryon-title').textContent = name;
    $('tryon-status').textContent = t('loading');
    const stage = $('tryon-stage');
    stage.setAttribute('aria-label', fmt('shop.view3d', { name }));
    stage.setAttribute('aria-busy', 'true');
    const current = profile.rider === id;
    const owned = profile.ownsRider(id);
    const buy = $<HTMLButtonElement>('btn-tryon-buy');
    buy.textContent = current ? t('shop.selected') : owned ? t('shop.select') : profile.bank >= r.price ? fmt('shop.buy', { n: r.price.toLocaleString('en') }) : fmt('shop.need', { n: r.price.toLocaleString('en') });
    buy.disabled = current;
    this.dialogReturn = document.activeElement as HTMLElement;
    $<HTMLDialogElement>('dlg-tryon').showModal();
    this.tryOn ??= new TryOn(stage, () => document.body.classList.contains('reduced'));
    try {
      const rig = await this.h.riderRig(id);
      if (this.viewRider !== id) return rig.dispose();
      this.tryOn.start(rig, true);
      $('tryon-status').textContent = '';
    } catch {
      $('tryon-status').textContent = t('error.load');
    } finally {
      stage.removeAttribute('aria-busy');
    }
  }

  openAdvent() {
    $('advent-status').textContent = '';
    this.renderAdvent();
    this.openDialog('dlg-advent');
    requestAnimationFrame(() => ($('advent-grid').querySelector<HTMLElement>('.is-today button') ?? $('btn-advent-close')).focus());
  }

  private renderAdvent() {
    const today = profile.adventDay ?? 0;
    const opened = profile.adventOpened;
    $('advent-grid').innerHTML = ADVENT.map((r, i) => {
      const day = i + 1;
      const done = opened.includes(day);
      const state = done ? 'opened' : day === today ? 'today' : day < today ? 'missed' : 'locked';
      const exclusive = r.kind === 'item';
      const label = done ? `${t('advent.opened')}: ${rewardLabel(r)}` : state === 'today' ? t('advent.today') : state === 'missed' ? t('advent.missed') : fmt('advent.locked', { n: day });
      const inner = `<span class="advent__day">${day}</span>${done ? `<span class="advent__reward">${rewardLabel(r)}</span>` : exclusive ? '<span class="advent__star" aria-hidden="true">★</span>' : ''}`;
      return state === 'today'
        ? `<li class="advent__cell is-today${exclusive ? ' is-exclusive' : ''}" data-cell="${day}"><button type="button" data-day="${day}" aria-label="${day}: ${label}">${inner}</button></li>`
        : `<li class="advent__cell is-${state}${exclusive ? ' is-exclusive' : ''}" data-cell="${day}" tabindex="-1" aria-label="${day}: ${label}">${inner}</li>`;
    }).join('');
  }

  openShop() {
    $('shop-status').textContent = '';
    this.renderShop();
    this.openDialog('dlg-shop');
  }

  refreshShop() {
    if ($<HTMLDialogElement>('dlg-shop').open) this.renderShop();
  }

  private renderShop(): void {
    $('shop-bank').textContent = profile.bank.toLocaleString('en');
    $('shop-gems').textContent = profile.gems.toLocaleString('en');
    const panel = $('shop-list');
    document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((tab) => {
      const on = tab.dataset.tab === this.shopTab;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on) panel.setAttribute('aria-labelledby', tab.id);
    });
    const bank = profile.bank;
    const price = (n: number) => (bank >= n ? fmt('shop.buy', { n: n.toLocaleString('en') }) : fmt('shop.need', { n: n.toLocaleString('en') }));
    if (this.shopTab === 'riders') {
      panel.innerHTML = `<ul class="shop__riders">${RIDERS.map((r) => {
        const name = t(`rider.${r.id}` as Key);
        const owned = profile.ownsRider(r.id);
        const current = profile.rider === r.id;
        const label = current ? t('shop.selected') : owned ? t('shop.select') : price(r.price);
        const perk = perkLabel(r.perk);
        return `<li class="rider-card${current ? ' is-current' : ''}${owned ? '' : ' is-locked'}">
          <button type="button" class="rider-card__view" data-view="${r.id}" aria-label="${fmt('shop.view3d', { name })}" title="${fmt('shop.view3d', { name })}">
            <img src="${import.meta.env.BASE_URL}assets/riders/${r.id}.webp" alt="" width="512" height="512" loading="lazy" decoding="async" />
            <span class="rider-card__3d" aria-hidden="true">3D</span>
          </button>
          <span class="rider-card__name">${name}</span>
          <span class="rider-card__perk">${perk}</span>
          <button type="button" class="btn shop__btn" data-rider="${r.id}" aria-pressed="${current}" aria-label="${name}, ${perk}: ${label}">${label}</button>
        </li>`;
      }).join('')}</ul>`;
      return;
    }
    if (this.shopTab === 'upgrades') {
      panel.innerHTML = `<ul class="shop__list">${POWERS.map((p) => {
        const lvl = profile.level(p);
        const name = t(`power.${p}.name` as Key);
        const cost = UPGRADE_COSTS[lvl];
        const label = cost === undefined ? t('shop.max') : price(cost);
        const pips = Array.from({ length: MAX_UPGRADE }, (_, i) => `<i class="${i < lvl ? 'is-on' : ''}"></i>`).join('');
        return `<li class="shop__item shop__item--upgrade">
          <span class="shop__icon shop__icon--${p}" aria-hidden="true"></span>
          <span class="shop__name">${name}
            <span class="shop__desc">${fmt('shop.lasts', { n: profile.duration(p) })}${cost === undefined ? '' : ` → ${fmt('shop.lasts', { n: profile.duration(p) + POWER_STEP[p] })}`}</span>
            <span class="shop__pips" role="img" aria-label="${fmt('shop.level', { n: lvl, max: MAX_UPGRADE })}">${pips}</span>
          </span>
          <button type="button" class="btn shop__btn" data-upgrade="${p}" ${cost === undefined ? 'disabled' : ''} aria-label="${name}: ${label}">${label}</button>
        </li>`;
      }).join('')}</ul>`;
      return;
    }
    if (this.shopTab === 'items') {
      const items: { id: 'rescue' | 'headstart' | 'gift'; cost: number; stock: number | null }[] = [
        { id: 'rescue', cost: RESCUE_PRICE, stock: profile.rescues },
        { id: 'headstart', cost: HEADSTART_PRICE, stock: profile.headstarts },
        { id: 'gift', cost: GIFT_PRICE, stock: null },
      ];
      panel.innerHTML = `<ul class="shop__list">${items.map((it) => {
        const name = t(`item.${it.id}` as Key);
        const label = price(it.cost);
        return `<li class="shop__item">
          <span class="shop__icon shop__icon--${it.id}" aria-hidden="true"></span>
          <span class="shop__name">${name}<span class="shop__desc">${t(`item.${it.id}.desc` as Key)}${it.stock === null ? '' : ` ${fmt('shop.owned', { n: it.stock })}`}${it.id === 'gift' ? ` ${giftOdds()}` : ''}</span></span>
          <button type="button" class="btn shop__btn" data-consumable="${it.id}" aria-label="${name}: ${label}">${label}</button>
        </li>`;
      }).join('')}</ul>`;
      return;
    }
    if (this.shopTab === 'gems') {
      const packs = store.available
        ? GEM_PACKS.map((pk) => {
            const label = store.price(pk.id) ?? '';
            return `<li class="shop__item">
          <span class="shop__icon shop__icon--gems" aria-hidden="true"></span>
          <span class="shop__name">${fmt('shop.gems.pack', { n: pk.gems })}${pk.extra ? `<span class="shop__desc">${fmt('shop.gems.extra', { n: pk.extra })}</span>` : ''}</span>
          <button type="button" class="btn shop__btn" data-pack="${pk.id}" aria-label="${fmt('shop.gems.pack', { n: pk.gems })}: ${label}">${label}</button>
        </li>`;
          }).join('')
        : '';
      const swap = profile.gems >= SWAP_GEMS ? fmt('shop.gems.swapBtn', { n: SWAP_GEMS }) : fmt('shop.gems.need', { n: SWAP_GEMS });
      panel.innerHTML = `<ul class="shop__list">
          <li class="shop__item">
            <span class="shop__icon shop__icon--swap" aria-hidden="true"></span>
            <span class="shop__name">${fmt('shop.gems.swap', { gems: SWAP_GEMS, flakes: SWAP_FLAKES.toLocaleString('en') })}</span>
            <button type="button" class="btn shop__btn" data-swap="1" aria-label="${fmt('shop.gems.swap', { gems: SWAP_GEMS, flakes: SWAP_FLAKES })}: ${swap}">${swap}</button>
          </li>
          ${packs}
        </ul>`;
      return;
    }
    if (!gearPreview.ready) void gearPreview.load().then(() => gearPreview.renderAll(GEAR) && this.refreshShop());
    else gearPreview.renderAll(GEAR);
    const total = profile.bonus(this.discipline());
    const active = BONUS_STATS.filter((k) => total[k] > 0).map((k) => `<li>${fmt(`bonus.${k}` as Key, { n: Math.round(total[k] * 100) })}</li>`);
    panel.innerHTML = (active.length ? `<div class="gear__summary"><h3>${t('gear.yourBonus')}</h3><ul>${active.join('')}</ul></div>` : '') +
      GEAR_SLOTS.map((slot) => {
        const cards = GEAR.filter((g) => g.slot === slot).map((g) => this.gearCard(g)).join('');
        return `<section class="shop__group"><h3>${t(`slot.${slot}` as Key)}</h3><ul class="gear__grid">${cards}</ul></section>`;
      }).join('');
  }

  private discipline(): 'ski' | 'board' {
    return this.selectedRider();
  }

  private gearCard(g: GearItem) {
    const name = t(`gear.${g.id}` as Key);
    const owned = profile.owns(g.id);
    const worn = profile.equipped(g.slot).id === g.id;
    const label = this.buyLabel(g);
    const bonus = BONUS_STATS.filter((k) => g.bonus[k]).map((k) => `<li>${fmt(`bonus.${k}` as Key, { n: Math.round((g.bonus[k] ?? 0) * 100) })}</li>`).join('');
    const preview = gearPreview.url(g.id);
    const swatch = `#${g.color.toString(16).padStart(6, '0')}`;
    const accent = g.accent ? `#${g.accent.toString(16).padStart(6, '0')}` : swatch;
    return `<li class="gear-card${worn ? ' is-worn' : ''}" style="--rarity:${RARITY_COLOR[g.rarity]}">
      ${preview ? `<img class="gear-card__img" src="${preview}" alt="" width="96" height="96" />` : `<span class="gear-card__art gear-card__art--${g.id === NO_HAT ? 'none' : g.slot}" style="--c:${g.slot === 'suit' && g.price === 0 ? '#5b6b88' : swatch};--a:${accent}" aria-hidden="true"></span>`}
      ${owned ? '' : `<button type="button" class="gear-card__try" data-tryon="${g.id}" aria-label="${t('shop.tryOn')}: ${name}" title="${t('shop.tryOn')}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 6a2 2 0 1 1 2 2c-1 0-2 .8-2 2v1M12 11 3 17.5c-.9.7-.4 2 .7 2h16.6c1.1 0 1.6-1.3.7-2z" /></svg></button>`}
      <span class="gear-card__rarity">${t(`rarity.${g.rarity}` as Key)}</span>
      ${g.december ? `<span class="gear-card__season">${t('shop.december')}</span>` : ''}
      <span class="gear-card__name">${name}</span>
      <ul class="gear-card__bonus">${bonus}</ul>
      <button type="button" class="btn shop__btn" data-item="${g.id}" aria-pressed="${worn}" ${!owned && !onSale(g) ? 'disabled' : ''} aria-label="${name}: ${label}">${label}</button>
    </li>`;
  }

  private buyLabel(g: GearItem) {
    if (profile.equipped(g.slot).id === g.id) return t('shop.worn');
    if (profile.owns(g.id)) return t('shop.wear');
    if (g.advent) return t('advent.exclusive');
    if (!onSale(g)) return t('shop.december');
    const wallet = g.currency === 'gems' ? profile.gems : profile.bank;
    const cost = g.currency === 'gems' ? fmt('shop.gemsPrice', { n: g.price }) : g.price.toLocaleString('en');
    return wallet >= g.price ? fmt('shop.buy', { n: cost }) : fmt('shop.need', { n: cost });
  }

  avalancheWarning(side: number) {
    const el = $('hud-avalanche');
    el.dataset.side = side > 0 ? 'right' : 'left';
    el.hidden = false;
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    clearTimeout(this.avalancheTimer);
    this.avalancheTimer = window.setTimeout(() => (el.hidden = true), 2400);
  }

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
    this.toastText('✓');
    this.announceText(fmt('sr.mission', { mission: label }));
  }

  levelUp(level: Level, mult: number) {
    const name = t(`level.${level.id}`);
    this.toastText(`x${mult}`, true);
    this.announceText(fmt('sr.levelUp', { level: name, mult }));
  }

  announceText(text: string) {
    this.srTimer = performance.now();
    $('sr-live').textContent = text;
  }

  /** Leaving / rejoining the marked piste: screen readers only, nothing on screen. */
  private forkState = '';
  private forkTimer = 0;

  /** Fork pictogram: `ahead` m before the split, then `left` m until the lanes merge again. */
  forkSign(ahead: number | null, left: number | null, off: boolean) {
    const el = $('hud-fork');
    const state = ahead !== null ? 'ahead' : left !== null ? (off ? 'off' : 'piste') : '';
    const m = Math.max(0, Math.ceil((ahead ?? left ?? 0) / 10) * 10);
    const key = `${state}:${m}`;
    if (key === this.forkState) return;
    if (state === 'ahead' && !this.forkState.startsWith('ahead')) this.announceText(fmt('sr.forkAhead', { n: m }));
    this.forkState = key;
    el.hidden = !state;
    if (!state) return;
    el.dataset.state = state;
    $('hud-fork-dist').textContent = `${m} m`;
  }

  forkBlocked(_dir: number) {
    const el = $('hud-fork');
    el.classList.remove('is-blocked');
    void el.offsetWidth;
    el.classList.add('is-blocked');
    clearTimeout(this.forkTimer);
    this.forkTimer = window.setTimeout(() => el.classList.remove('is-blocked'), 400);
    this.announce('sr.forkLocked');
  }

  offPiste(on: boolean) {
    this.announceText(t(on ? 'sr.offPiste' : 'sr.onPiste'));
  }

  /** Throttled so screen readers aren't flooded. */
  announce(key: Key, force = false) {
    const now = performance.now();
    if (!force && now - this.srTimer < 2500) return;
    this.srTimer = now;
    $('sr-live').textContent = t(key);
  }

  private countdownTimer = 0;

  countdown(text: string) {
    const el = $('countdown');
    el.innerHTML = text ? `<span>${text}</span>` : '';
    // Faded-out digit removed: no invisible leftover text.
    clearTimeout(this.countdownTimer);
    if (text) this.countdownTimer = window.setTimeout(() => (el.innerHTML = ''), 950);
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
    const medal = r.finished && !COURSES[r.course].endless ? this.medalFor(r) : 'none';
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
      ...([
        ['results.flakes', r.flakes],
        ['results.presents', r.presents],
        ['results.close', r.close],
        ['results.tricks', r.tricks],
      ] as [Key, number][])
        .filter(([, n]) => n > 0)
        .map(([k, n]): [Key, string] => [k, String(n)]),
    ];
    $('results-stats').innerHTML = rows.map(([k, v]) => `<dt>${t(k)}</dt><dd>${v}</dd>`).join('');
    $('results-goals').innerHTML = this.goals(r);
    $<HTMLDialogElement>('dlg-results').showModal();
    this.buildCourseCards();
  }

  private goals(r: Results) {
    const chips = r.earnedFlakes ? [`<li class="goal goal--flakes">+${r.earnedFlakes.toLocaleString('en')} <span>${t('home.bank')}</span></li>`] : [];
    if (r.earnedGems) chips.push(`<li class="goal goal--gems">+${r.earnedGems} <span>${t('shop.tab.gems')}</span></li>`);
    const lines: string[] = [];
    const level = booklet.current;
    if (level) {
      const done = level.missions.filter((_, i) => booklet.isDone(i)).length;
      lines.push(fmt('results.booklet', { level: t(`level.${level.id}` as Key), n: done }));
    }
    const targets = [
      ...RIDERS.filter((x) => !profile.ownsRider(x.id) && x.price > 0).map((x) => ({ name: t(`rider.${x.id}` as Key), price: x.price })),
      ...GEAR.filter((g) => g.currency === 'flakes' && g.price > 0 && !g.advent && !profile.owns(g.id)).map((g) => ({ name: t(`gear.${g.id}` as Key), price: g.price })),
    ].sort((a, b) => a.price - b.price);
    const next = targets.find((x) => x.price > profile.bank) ?? targets[0];
    if (next) lines.push(next.price <= profile.bank ? fmt('results.canBuy', { item: next.name }) : fmt('results.toGo', { n: (next.price - profile.bank).toLocaleString('en'), item: next.name }));
    return `${chips.length ? `<ul class="results__earned">${chips.join('')}</ul>` : ''}${lines.map((l) => `<p class="results__goal">${l}</p>`).join('')}`;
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

function rewardIcon(r: AdventReward) {
  return r.kind === 'flakes' ? 'flakes' : r.kind === 'gems' ? 'gems' : r.kind === 'item' ? 'gift' : r.kind;
}

function rewardLabel(r: AdventReward) {
  return r.kind === 'item' ? t(`gear.${r.id}` as Key) : fmt(`reward.${r.kind}` as Key, { n: r.n });
}

const giftOdds = () =>
  fmt('gift.odds', { item: Math.round(GIFT_ODDS.item * 100), gems: Math.round(GIFT_ODDS.gems * 100), rescue: Math.round(GIFT_ODDS.rescue * 100), flakes: Math.round(GIFT_ODDS.flakes * 100) });

const giftsLeft = (n: number) => (n > 1 ? fmt('gift.left', { n }) : n === 1 ? t('gift.leftOne') : '');

function audioCue() {
  document.dispatchEvent(new CustomEvent('snowrun:gift'));
}

export function missionLabel(m: Mission) {
  const n = m.goal.toLocaleString('en');
  const text = m.stat === 'finish' ? fmt('mission.finish', { course: t(`course.${m.course ?? 'village'}`) }) : fmt(`mission.${m.stat}`, { n });
  return m.scope === 'run' ? fmt('mission.inRun', { text }) : text;
}
