// Agrégats mensuels, mois de référence, rythme de dépense et projection de fin de mois.
// Entrée : transactions enrichies { date, amount, c (catégorie), x }. Aucun accès au DOM.
//
// Définitions utilisées partout dans l'app :
//   revenus   = somme des catégories « revenu »
//   dépenses  = somme des catégories « dépense », remboursements déduits
//   épargne   = revenus − dépenses (ce qui reste, placé ou non)
//   placé     = virements vers des catégories « épargne & placements » : ni un revenu ni une dépense,
//               l'argent change seulement de poche (du compte vers les placements)
//   les transferts internes ne comptent nulle part

import { monthOf, dayOf, daysInMonth, monthRange, addDays } from './dates.js';
import { median, round2 } from './text.js';
import { upcoming } from './recurring.js';

const NATURE_KEYS = ['fixe', 'essentiel', 'envies', 'inconnu'];

/** Ordre du plus récent au plus ancien : date, puis import le plus récent, puis rang dans le fichier. */
export const byRecency = (a, b) =>
  a.date < b.date ? 1 : a.date > b.date ? -1 : (b.imp || 0) - (a.imp || 0) || (a.pos || 0) - (b.pos || 0);

function emptyMonth(ym) {
  return {
    ym,
    income: 0,
    expense: 0,
    saving: 0,
    net: 0,
    byCat: new Map(),
    byNature: { fixe: 0, essentiel: 0, envies: 0, inconnu: 0 },
    daily: new Array(32).fill(0),
    txs: [],
    partial: false,
  };
}

const bump = (map, k, v) => map.set(k, (map.get(k) || 0) + v);

export function buildStats(txs, catOf) {
  if (!txs.length) return { months: [], byMonth: new Map(), horizon: '', first: '' };
  let first = txs[0].date;
  let horizon = txs[0].date;
  for (const t of txs) {
    if (t.date < first) first = t.date;
    if (t.date > horizon) horizon = t.date;
  }
  const months = monthRange(monthOf(first), monthOf(horizon));
  const byMonth = new Map(months.map((ym) => [ym, emptyMonth(ym)]));

  for (const t of txs) {
    const M = byMonth.get(monthOf(t.date));
    const cat = catOf(t.c);
    const kind = cat ? cat.kind : 'expense';
    M.txs.push(t);
    if (kind === 'transfer') continue;
    if (kind === 'income') {
      M.income += t.amount;
      bump(M.byCat, t.c, t.amount);
    } else if (kind === 'saving') {
      M.saving -= t.amount;
      bump(M.byCat, t.c, -t.amount);
    } else {
      M.expense -= t.amount;
      bump(M.byCat, t.c, -t.amount);
      M.byNature[(cat && cat.nature) || 'inconnu'] -= t.amount;
      M.daily[dayOf(t.date)] -= t.amount;
    }
  }

  for (const M of byMonth.values()) {
    M.income = round2(M.income);
    M.expense = round2(M.expense);
    M.saving = round2(M.saving);
    M.net = round2(M.income - M.expense);
    for (const k of NATURE_KEYS) M.byNature[k] = round2(M.byNature[k]);
  }
  const lastM = byMonth.get(monthOf(horizon));
  lastM.partial = dayOf(horizon) < daysInMonth(lastM.ym);
  if (dayOf(first) > 7) byMonth.get(monthOf(first)).partial = true;

  return { months, byMonth, horizon, first };
}

/** Cumul des dépenses jour après jour (index 1..31 ; au-delà de la fin du mois, la valeur est prolongée). */
export function cumulative(M, lastDay = 31) {
  const out = new Array(32).fill(0);
  let run = 0;
  for (let d = 1; d <= 31; d++) {
    if (d <= lastDay) run += M.daily[d];
    out[d] = round2(run);
  }
  return out;
}

/**
 * « Ton mois habituel » : médiane des `n` derniers mois complets précédant `ym`.
 * La médiane ignore naturellement un mois exceptionnel (gros achat, facture annuelle).
 */
export function reference(stats, ym, n = 6) {
  const idx = stats.months.indexOf(ym);
  if (idx < 0) return null;
  const ref = stats.months
    .slice(0, idx)
    .filter((m) => !stats.byMonth.get(m).partial)
    .slice(-n);
  if (!ref.length) return null;
  const Ms = ref.map((m) => stats.byMonth.get(m));
  const cats = new Set();
  for (const M of Ms) for (const c of M.byCat.keys()) cats.add(c);
  const byCat = new Map();
  for (const c of cats) byCat.set(c, round2(median(Ms.map((M) => M.byCat.get(c) || 0))));
  const byNature = {};
  for (const k of NATURE_KEYS) byNature[k] = round2(median(Ms.map((M) => M.byNature[k])));
  const curves = Ms.map((M) => cumulative(M));
  const cum = new Array(32).fill(0).map((_, d) => round2(median(curves.map((c) => c[d]))));
  return {
    months: ref,
    income: round2(median(Ms.map((M) => M.income))),
    expense: round2(median(Ms.map((M) => M.expense))),
    net: round2(median(Ms.map((M) => M.net))),
    byCat,
    byNature,
    cum,
  };
}

/** Lignes « catégorie » d'un mois, comparées au mois habituel. Dépenses uniquement, les plus fortes d'abord. */
export function categoryRows(M, ref, catOf) {
  const ids = new Set(M.byCat.keys());
  if (ref) for (const [c, v] of ref.byCat) if (v > 0) ids.add(c);
  const rows = [];
  for (const id of ids) {
    const cat = catOf(id);
    if (!cat || cat.kind !== 'expense') continue;
    const amount = round2(M.byCat.get(id) || 0);
    const usual = ref ? ref.byCat.get(id) || 0 : null;
    if (amount === 0 && !usual) continue;
    rows.push({ id, cat, amount, usual, diff: usual === null ? null : round2(amount - usual) });
  }
  return rows.sort((a, b) => b.amount - a.amount || (b.usual || 0) - (a.usual || 0));
}

/** Marchands où part l'argent, sur une liste de transactions. */
export function topMerchants(txs, catOf, { natures = null, limit = 10 } = {}) {
  const map = new Map();
  for (const t of txs) {
    const cat = catOf(t.c);
    if (!cat || cat.kind !== 'expense') continue;
    if (natures && !natures.includes(cat.nature)) continue;
    const e = map.get(t.x.key) || { key: t.x.key, name: t.x.name, cat: t.c, total: 0, count: 0 };
    e.total -= t.amount;
    if (t.amount < 0) e.count++;
    map.set(t.x.key, e);
  }
  return [...map.values()]
    .filter((e) => e.total > 0)
    .map((e) => ({ ...e, total: round2(e.total) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

/** Solde du compte : dernière écriture connue, et courbe du solde de fin de journée. */
export function balanceInfo(txs) {
  const sorted = [...txs].filter((t) => typeof t.balance === 'number').sort(byRecency);
  if (!sorted.length) return { current: null, date: '', series: [] };
  const seen = new Set();
  const series = [];
  for (const t of sorted) {
    if (seen.has(t.date)) continue;
    seen.add(t.date);
    series.push({ date: t.date, balance: t.balance });
  }
  return { current: sorted[0].balance, date: sorted[0].date, series: series.reverse() };
}

/**
 * Placements : versements vers les catégories « épargne & placements », nets des retraits.
 * Ce sont les montants versés, pas la valeur du jour : l'app ne connaît pas la performance.
 * Par destination, le net ne descend pas sous zéro : un retrait supérieur aux versements
 * (plus-value comprise) ne crée pas un placement négatif.
 * `steps` donne le total placé à la fin de chaque jour où il a bougé, du plus ancien au plus récent.
 */
export function placements(txs, catOf) {
  const list = txs.filter((t) => (catOf(t.c) || {}).kind === 'saving').sort(byRecency).reverse();
  const dests = new Map();
  const steps = [];
  let total = 0;
  for (const t of list) {
    let d = dests.get(t.x.key);
    if (!d) {
      d = { key: t.x.key, name: t.x.name, cat: t.c, paid: 0, back: 0, net: 0, count: 0, first: t.date, last: t.date };
      dests.set(t.x.key, d);
    }
    const before = d.net;
    if (t.amount < 0) d.paid = round2(d.paid - t.amount);
    else d.back = round2(d.back + t.amount);
    d.net = Math.max(0, round2(d.net - t.amount));
    d.count++;
    d.last = t.date;
    total = round2(total + d.net - before);
    const prev = steps[steps.length - 1];
    if (prev && prev.date === t.date) prev.total = total;
    else steps.push({ date: t.date, total });
  }
  const all = [...dests.values()].sort((a, b) => b.net - a.net || (a.last < b.last ? 1 : -1));
  return {
    total,
    paid: round2(all.reduce((a, d) => a + d.paid, 0)),
    back: round2(all.reduce((a, d) => a + d.back, 0)),
    count: list.length,
    first: list.length ? list[0].date : '',
    last: list.length ? list[list.length - 1].date : '',
    dests: all,
    steps,
  };
}

/** Total placé à la fin du jour `date` (0 avant le premier versement). */
export function placedAt(pl, date) {
  let value = 0;
  for (const s of pl.steps) {
    if (s.date > date) break;
    value = s.total;
  }
  return value;
}

/**
 * Projection de fin de mois pour le mois en cours (celui de la dernière transaction connue).
 * dépenses projetées = déjà dépensé + échéances récurrentes à venir + dépenses courantes habituelles d'ici la fin du mois
 * reste à dépenser   = revenus attendus − objectif d'épargne − charges récurrentes du mois − dépenses courantes déjà faites
 */
export function forecast(stats, series, catOf, goal = 0) {
  const ym = monthOf(stats.horizon);
  const M = stats.byMonth.get(ym);
  if (!M) return null;
  const day = dayOf(stats.horizon);
  const dim = daysInMonth(ym);
  const daysLeft = dim - day;
  const recurringIds = new Set(series.flatMap((s) => s.txIds));
  const isExpense = (t) => (catOf(t.c) || {}).kind === 'expense';

  const due = upcoming(series, `${ym}-01`, `${ym}-${String(dim).padStart(2, '0')}`).map((u) => ({
    ...u,
    late: u.date <= stats.horizon,
  }));
  const dueOut = due.filter((u) => u.series.sign === '-' && (catOf(u.series.cat) || {}).kind === 'expense');
  const dueIn = due.filter((u) => u.series.sign === '+');
  const upcomingOut = round2(dueOut.reduce((a, u) => a + u.amount, 0));
  const upcomingIn = round2(dueIn.reduce((a, u) => a + u.amount, 0));

  const fixedPaid = round2(M.txs.filter((t) => isExpense(t) && recurringIds.has(t.id)).reduce((a, t) => a - t.amount, 0));
  const variableSpent = round2(M.expense - fixedPaid);

  // Dépenses courantes (hors récurrent) habituellement faites entre ce jour du mois et la fin du mois.
  const ref = reference(stats, ym, 6);
  let usualRest = 0;
  let usualVariable = 0;
  if (ref) {
    const rest = [];
    const whole = [];
    for (const m of ref.months) {
      let r = 0;
      let w = 0;
      for (const t of stats.byMonth.get(m).txs) {
        if (!isExpense(t) || recurringIds.has(t.id)) continue;
        w -= t.amount;
        if (dayOf(t.date) > day) r -= t.amount;
      }
      rest.push(r);
      whole.push(w);
    }
    usualRest = round2(median(rest));
    usualVariable = round2(median(whole));
  }

  const expectedIncome = round2(M.income + upcomingIn);
  const projectedExpense = round2(M.expense + upcomingOut + usualRest);
  const committed = round2(fixedPaid + upcomingOut);
  const budget = round2(expectedIncome - goal - committed);
  const left = round2(budget - variableSpent);
  return {
    ym,
    day,
    daysLeft,
    dueOut,
    dueIn,
    upcomingOut,
    upcomingIn,
    fixedPaid,
    variableSpent,
    usualRest,
    usualVariable,
    expectedIncome,
    projectedExpense,
    projectedNet: round2(expectedIncome - projectedExpense),
    committed,
    budget,
    left,
    perDay: daysLeft > 0 ? round2(left / daysLeft) : left,
    hasRef: !!ref,
    until: addDays(stats.horizon, daysLeft),
  };
}
