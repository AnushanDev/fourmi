// Dates manipulées comme chaînes ISO « AAAA-MM-JJ » ; calculs en UTC pour ignorer l'heure d'été.

const DAY = 864e5;

export const toDate = (iso) => new Date(iso + 'T00:00:00Z');
export const toIso = (d) => d.toISOString().slice(0, 10);
export const addDays = (iso, n) => toIso(new Date(toDate(iso).getTime() + n * DAY));
export const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY);
export const monthOf = (iso) => iso.slice(0, 7);
export const dayOf = (iso) => +iso.slice(8, 10);

export const daysInMonth = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();

export function addMonths(ym, n) {
  const t = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export const monthDiff = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));

/** Liste continue des mois de `from` à `to` inclus. */
export function monthRange(from, to) {
  const out = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

/** Date du jour dans le fuseau du téléphone. */
export function todayIso(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Jour `day` du mois `ym`, ramené au dernier jour si le mois est plus court. */
export const dateInMonth = (ym, day) => `${ym}-${String(Math.min(day, daysInMonth(ym))).padStart(2, '0')}`;

const fmtCache = new Map();
function fmt(opts) {
  const k = JSON.stringify(opts);
  if (!fmtCache.has(k)) fmtCache.set(k, new Intl.DateTimeFormat('fr-CH', { timeZone: 'UTC', ...opts }));
  return fmtCache.get(k);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const monthLabel = (ym) => cap(fmt({ month: 'long', year: 'numeric' }).format(toDate(ym + '-01')));
export const monthShort = (ym) => fmt({ month: 'short' }).format(toDate(ym + '-01')).replace('.', '');
export const monthName = (ym) => fmt({ month: 'long' }).format(toDate(ym + '-01'));
export const dayLabel = (iso) => cap(fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(toDate(iso)));
export const dateShort = (iso) => fmt({ day: 'numeric', month: 'short' }).format(toDate(iso)).replace('.', '');
export const dateFull = (iso) => fmt({ day: 'numeric', month: 'long', year: 'numeric' }).format(toDate(iso));
export const dateNum = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
