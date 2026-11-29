// Deterministic random helpers for the full sample data (same seed = same data).

export function makeRandom(seed = 20261130) {
  let a = seed >>> 0;
  const next = () => {
    // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
    shuffle(list) {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    sample: (list, n) => r.shuffle(list).slice(0, n),
    // Normal distribution (Box–Muller).
    normal(mean, sd) {
      const u = 1 - next();
      const v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    weighted(entries) {
      const total = entries.reduce((s, [, w]) => s + w, 0);
      let x = next() * total;
      for (const [value, w] of entries) {
        x -= w;
        if (x <= 0) return value;
      }
      return entries.at(-1)[0];
    },
  };
  return r;
}

// ---------- dates (Vietnam time, written as text so PostgreSQL reads them in Asia/Ho_Chi_Minh) ----------
const pad = (n) => String(n).padStart(2, '0');

export function parseDate(text) {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export const fmtDate = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
export const addDays = (text, n) => {
  const d = parseDate(text);
  d.setUTCDate(d.getUTCDate() + n);
  return fmtDate(d);
};
export const isoWeekday = (text) => ((parseDate(text).getUTCDay() + 6) % 7) + 1; // 1 = Monday
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
export const ts = (date, time = '07:00') => {
  const [h, m, s = '00'] = time.split(':');
  return `${date} ${pad(Number(h))}:${pad(Number(m))}:${pad(Number(s))}+07`;
};
export const dmy = (text) => text.split('-').reverse().join('/');
export const minutesToTime = (mins) => `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;
export const timeToMinutes = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
