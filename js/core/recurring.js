// Détection des paiements récurrents (abonnements, factures, loyer, salaire…).
// Entrée : transactions enrichies { id, date, amount, c (catégorie), x: { key, name, type } }.
// Aucun accès au DOM.

import { addDays, diffDays, monthOf, dayOf, addMonths, dateInMonth, monthDiff } from './dates.js';
import { median, round2 } from './text.js';
import { BILL_TYPES } from './merchant.js';

export const PERIODS = [
  { id: 'hebdo', label: 'Chaque semaine', tiny: 'Hebdo', short: '/sem.', days: 7, tol: 2, perYear: 52 },
  { id: 'quinzaine', label: 'Toutes les 2 semaines', tiny: '2 semaines', short: '/2 sem.', days: 14, tol: 3, perYear: 26 },
  { id: 'mensuel', label: 'Chaque mois', tiny: 'Mensuel', short: '/mois', days: 30.44, tol: 6, tolBill: 10, perYear: 12 },
  { id: 'bimestriel', label: 'Tous les 2 mois', tiny: 'Bimestriel', short: '/2 mois', days: 60.9, tol: 9, perYear: 6 },
  { id: 'trimestriel', label: 'Chaque trimestre', tiny: 'Trimestriel', short: '/trim.', days: 91.3, tol: 13, perYear: 4 },
  { id: 'semestriel', label: 'Chaque semestre', tiny: 'Semestriel', short: '/sem.', days: 182.6, tol: 20, perYear: 2 },
  { id: 'annuel', label: 'Chaque année', tiny: 'Annuel', short: '/an', days: 365.25, tol: 25, perYear: 1 },
];

// Catégories et étiquettes où une facture isolée est très probablement périodique.
const GUESS_CATEGORIES = new Set(['assurances', 'assurance-maladie', 'energie', 'abonnements', 'telecom']);
const GUESS_TAGS = new Set(['cotisation', 'fitness']);

// Écritures qui ne sont jamais des engagements : recharges de carte, bancomat.
const EXCLUDED_TYPES = new Set(['card_topup', 'atm_out', 'atm_in', 'refund']);

/** Regroupe les écritures d'un même marchand tombées à ≤ 2 jours d'écart (ex. deux primes le même jour). */
function toOccurrences(list) {
  const occ = [];
  for (const t of list) {
    const last = occ[occ.length - 1];
    if (last && diffDays(last.date, t.date) <= 2) {
      last.amount = round2(last.amount + Math.abs(t.amount));
      last.txs.push(t);
    } else occ.push({ date: t.date, amount: Math.abs(t.amount), txs: [t] });
  }
  return occ;
}

/**
 * Cherche la périodicité d'une suite de dates. Un écart double (une échéance sautée) reste cohérent.
 * @returns {null | {period: object, score: number}}
 */
export function findPeriod(dates, billish) {
  if (dates.length < 3) return null;
  const gaps = [];
  for (let i = 1; i < dates.length; i++) gaps.push(diffDays(dates[i - 1], dates[i]));
  let best = null;
  for (const p of PERIODS) {
    const tol = billish && p.tolBill ? p.tolBill : p.tol;
    const exact = gaps.filter((g) => Math.abs(g - p.days) <= tol).length;
    const skipped = gaps.filter((g) => Math.abs(g - 2 * p.days) <= tol * 1.4).length;
    const score = (exact + skipped) / gaps.length;
    if (exact < 2 || exact / gaps.length < 0.5 || score < 0.75) continue;
    if (!best || score > best.score || (score === best.score && exact > best.exact)) best = { period: p, score, exact };
  }
  return best;
}

const spread = (amounts) => {
  const m = median(amounts);
  return m ? (Math.max(...amounts) - Math.min(...amounts)) / m : 0;
};
const flat = (list) => list.length < 2 || spread(list) <= 0.05 || Math.max(...list) - Math.min(...list) <= 1;

/**
 * Montant « fixe » : constant sur les 6 dernières échéances, ou constant avant et après un unique
 * changement de prix (un abonnement qui augmente reste un abonnement à montant fixe).
 */
const isStable = (amounts) => {
  if (flat(amounts.slice(-6))) return true;
  // Deux paliers : il faut au moins trois échéances identiques d'un côté du changement pour y croire.
  const recent = amounts.slice(-8);
  for (let cut = 1; cut < recent.length; cut++) {
    const before = recent.slice(0, cut);
    const after = recent.slice(cut);
    if (Math.max(before.length, after.length) >= 3 && flat(before) && flat(after)) return true;
  }
  return false;
};

/** Regroupe des occurrences par montant voisin (±3 % ou ±0.50). */
function amountClusters(occ) {
  const sorted = [...occ].sort((a, b) => a.amount - b.amount);
  const clusters = [];
  for (const o of sorted) {
    const c = clusters[clusters.length - 1];
    if (c && o.amount - c[0].amount <= Math.max(0.5, c[0].amount * 0.03)) c.push(o);
    else clusters.push([o]);
  }
  return clusters.map((c) => c.sort((a, b) => (a.date < b.date ? -1 : 1)));
}

function buildSeries({ id, key, name, sign, cat, kind, period, occ, horizon, tag = null }) {
  const amounts = occ.map((o) => o.amount);
  const last = occ[occ.length - 1];
  const first = occ[0];
  const total = round2(amounts.reduce((a, b) => a + b, 0));

  // Changement de montant : dernière échéance comparée aux précédentes.
  let change = null;
  if (kind === 'fixe' && occ.length >= 3) {
    const before = median(amounts.slice(-4, -1));
    const diff = last.amount - before;
    if (Math.abs(diff) > 0.5 && Math.abs(diff) / before > 0.02) {
      change = { from: round2(before), to: last.amount, diff: round2(diff), pct: diff / before };
    }
  }
  // Après un changement de prix, le montant qui compte est le nouveau.
  const typical = round2(change ? last.amount : kind === 'fixe' ? median(amounts.slice(-3)) : median(amounts.slice(-6)));

  let monthly;
  let next = null;
  let status;
  let dom = null;
  if (period) {
    monthly = round2((typical * period.perYear) / 12);
    if (period.id === 'mensuel') {
      dom = Math.round(median(occ.slice(-6).map((o) => dayOf(o.date))));
      // Un paiement du 31 pour l'échéance du 1er compte pour le mois suivant.
      const lastMonth = dayOf(last.date) - dom > 15 ? addMonths(monthOf(last.date), 1) : monthOf(last.date);
      next = dateInMonth(addMonths(lastMonth, 1), dom);
      if (diffDays(last.date, next) < 12) next = dateInMonth(addMonths(lastMonth, 2), dom);
    } else next = addDays(last.date, Math.round(period.days));
    status = diffDays(last.date, horizon) <= period.days * 1.6 + 5 ? 'actif' : 'termine';
  } else {
    // Facture sans rythme net : coût mensuel moyen sur la période observée (12 mois au plus).
    const since = addDays(horizon, -365);
    const recent = occ.filter((o) => o.date >= since);
    const months = Math.min(12, Math.max(1, monthDiff(monthOf(recent[0]?.date || first.date), monthOf(horizon)) + 1));
    monthly = round2(recent.reduce((a, o) => a + o.amount, 0) / months);
    const gaps = occ.slice(1).map((o, i) => diffDays(occ[i].date, o.date));
    status = diffDays(last.date, horizon) <= Math.max(75, median(gaps) * 2.5) ? 'actif' : 'termine';
  }

  return {
    id,
    key,
    name,
    sign,
    cat,
    tag,
    kind,
    period,
    amount: typical,
    monthly,
    yearly: round2(monthly * 12),
    first: first.date,
    last: last.date,
    lastAmount: last.amount,
    count: occ.length,
    total,
    next: status === 'actif' ? next : null,
    dom,
    status,
    change,
    isNew: diffDays(first.date, horizon) <= 100,
    history: occ.map((o) => ({ date: o.date, amount: o.amount })),
    txIds: occ.flatMap((o) => o.txs.map((t) => t.id)),
  };
}

/**
 * @param {object[]} txs  transactions enrichies
 * @param {(catId:string)=>{kind:string,nature?:string}|undefined} catOf
 * @param {string} horizon  dernière date connue dans les données (AAAA-MM-JJ)
 * @returns {object[]} séries, les plus coûteuses d'abord
 */
export function detectRecurring(txs, catOf, horizon) {
  const groups = new Map();
  for (const t of txs) {
    if (EXCLUDED_TYPES.has(t.x.type)) continue;
    const cat = catOf(t.c);
    if (!cat || cat.kind === 'transfer') continue;
    if (t.amount > 0 && cat.kind !== 'income') continue; // les remboursements ne sont pas des revenus récurrents
    if (t.amount < 0 && cat.kind === 'income') continue;
    const id = (t.amount < 0 ? '-' : '+') + t.x.key;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(t);
  }

  const out = [];
  for (const [id, list] of groups) {
    if (list.length < 3) continue;
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const occ = toOccurrences(list);
    if (occ.length < 3) continue;

    // Catégorie et nom dominants du groupe.
    const tally = new Map();
    for (const t of list) tally.set(t.c, (tally.get(t.c) || 0) + 1);
    const cat = [...tally].sort((a, b) => b[1] - a[1])[0][0];
    const meta = catOf(cat) || {};
    const name = list[list.length - 1].x.name;
    const sign = id[0];
    const key = id.slice(1);
    const billish = list.filter((t) => BILL_TYPES.has(t.x.type)).length >= list.length / 2;
    const committed = meta.nature === 'fixe' || meta.kind === 'income' || meta.kind === 'saving';
    const base = { key, name, sign, cat, horizon, tag: list[list.length - 1].tag || null };

    // 1. Le marchand entier suit un rythme.
    const whole = findPeriod(occ.map((o) => o.date), billish || committed);
    if (whole) {
      const stable = isStable(occ.map((o) => o.amount));
      if (stable || billish || committed) {
        out.push(buildSeries({ ...base, id, kind: stable ? 'fixe' : 'variable', period: whole.period, occ }));
        continue;
      }
    }

    // 2. Un abonnement à montant fixe caché parmi d'autres achats chez le même marchand.
    let found = false;
    for (const cluster of amountClusters(occ)) {
      if (cluster.length < 3) continue;
      const p = findPeriod(cluster.map((o) => o.date), false);
      if (!p || p.score < 0.8) continue;
      if (!billish && !committed && cluster.length < 4) continue; // prudence sur les achats ordinaires
      const amt = Math.round(median(cluster.map((o) => o.amount)) * 100);
      out.push(buildSeries({ ...base, id: `${id}@${amt}`, kind: 'fixe', period: p.period, occ: cluster }));
      found = true;
    }
    if (found) continue;

    // 3. Facture d'une catégorie « charges fixes » payée sans rythme net (ex. opérateur réglé à la main).
    if (committed && sign === '-' && meta.kind === 'expense') {
      const months = new Set(occ.map((o) => monthOf(o.date)));
      if (months.size >= 3) out.push(buildSeries({ ...base, id, kind: 'irregulier', period: null, occ }));
    }
  }

  // 4. Factures vues une ou deux fois seulement (assurance annuelle, redevance, cotisation) :
  //    trop peu pour prouver un rythme, mais assez typiques pour être signalées « à confirmer ».
  const taken = new Set(out.map((s) => s.id.split('@')[0]));
  for (const [id, list] of groups) {
    if (taken.has(id) || id[0] !== '-') continue;
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const occ = toOccurrences(list);
    if (occ.length > 2) continue;
    const last = list[list.length - 1];
    const guessable = GUESS_CATEGORIES.has(last.c) || GUESS_TAGS.has(last.tag);
    if (!guessable || occ[occ.length - 1].amount < 50) continue;
    let period = PERIODS[PERIODS.length - 1];
    if (occ.length === 2) {
      const gap = diffDays(occ[0].date, occ[1].date);
      period = PERIODS.slice(2).find((p) => Math.abs(gap - p.days) <= p.tol * 1.5);
      if (!period) continue;
    }
    const s = buildSeries({ key: id.slice(1), name: last.x.name, sign: '-', cat: last.c, tag: last.tag || null, horizon, id, kind: 'fixe', period, occ });
    s.guess = true;
    out.push(s);
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}

/**
 * Échéances attendues entre deux dates (bornes incluses) pour les séries actives périodiques.
 * @returns {{date:string, amount:number, series:object}[]}
 */
export function upcoming(series, from, to) {
  const out = [];
  for (const s of series) {
    if (s.status !== 'actif' || !s.next || !s.period) continue;
    let d = s.next;
    let guard = 0;
    while (d <= to && guard++ < 60) {
      if (d >= from) out.push({ date: d, amount: s.amount, series: s });
      d = s.period.id === 'mensuel' ? dateInMonth(addMonths(monthOf(d), 1), s.dom) : addDays(d, Math.round(s.period.days));
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.amount - a.amount));
}
