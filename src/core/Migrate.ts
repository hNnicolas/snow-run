// Imports saves handed over by the old domain in #import=…; must run before any store reads localStorage.
const PREFIX = 'snow-run:';
const BEST = 'snow-run:best:v1';
const PROFILE = 'snow-run:profile:v1';
const BOOKLET = 'snow-run:booklet:v1';

type Json = Record<string, any>;

const parse = (raw: string | null): Json | null => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const progress = (p: Json) =>
  (p.riders?.length ?? 0) +
  (p.owned?.length ?? 0) +
  Object.values<number>(p.upgrades ?? {}).reduce((a, b) => a + b, 0) +
  (p.rescues ?? 0);

function merge(key: string, incoming: string, current: string | null): string {
  const a = parse(incoming);
  const b = parse(current);
  if (!a || !b) return current ?? incoming;

  if (key === BEST) {
    const best: Json = { ...b };
    for (const [id, score] of Object.entries<number>(a)) best[id] = Math.max(best[id] ?? 0, score);
    return JSON.stringify(best);
  }
  if (key === PROFILE) {
    const [base, other] = progress(a) >= progress(b) ? [a, b] : [b, a];
    return JSON.stringify({
      ...base,
      riders: [...new Set([...(base.riders ?? []), ...(other.riders ?? [])])],
      owned: [...new Set([...(base.owned ?? []), ...(other.owned ?? [])])],
      rescues: Math.max(base.rescues ?? 0, other.rescues ?? 0),
    });
  }
  if (key === BOOKLET) {
    const rank = (s: Json) => (s.level ?? 0) * 1000 + (s.words ?? 0);
    return JSON.stringify(rank(a) >= rank(b) ? a : b);
  }
  return current ?? incoming;
}

const match = location.hash.match(/^#import=(.+)$/);
if (match) {
  const save = parse(decodeURIComponent(match[1]));
  if (save) {
    try {
      for (const [key, value] of Object.entries(save)) {
        if (!key.startsWith(PREFIX) || typeof value !== 'string') continue;
        localStorage.setItem(key, merge(key, value, localStorage.getItem(key)));
      }
    } catch {}
  }
  history.replaceState(null, '', location.pathname + location.search);
}
