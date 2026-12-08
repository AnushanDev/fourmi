// Le « coach » : repère ce qui coûte, ce qui dérape et ce qui peut s'éviter.
// Chaque constat porte un montant annuel estimé (`value`) qui sert à le classer. Aucun accès au DOM.

import { monthOf, addDays, addMonths, diffDays, dateShort, monthName } from './dates.js';
import { chf, num, pct, signedPct, plural } from './fmt.js';
import { round2, sum } from './text.js';
import { reference, categoryRows } from './stats.js';

const SMALL = 10; // seuil d'un « petit achat », en CHF

// Catégories « envies » qui ne reflètent pas un comportement d'achat qu'on peut réduire directement.
const NOT_A_HABIT = new Set(['cartes', 'twint-amis', 'especes', 'amendes', 'divers', 'a-classer']);

const FAMILIES = [
  { test: (s) => s.cat === 'telecom', label: 'opérateurs télécom', hint: 'Vérifie si tu as besoin de tous ces forfaits en parallèle.' },
  { test: (s) => s.tag === 'musique', label: 'abonnements musique', hint: 'Un seul service de musique suffit en général.' },
  { test: (s) => s.tag === 'video', label: 'abonnements vidéo', hint: 'Alterne-les d’un mois à l’autre plutôt que de tous les garder.' },
  { test: (s) => s.tag === 'fitness', label: 'abonnements de sport', hint: 'Deux salles en même temps : laquelle utilises-tu vraiment ?' },
  { test: (s) => s.tag === 'ia', label: 'abonnements IA', hint: 'Garde celui que tu utilises le plus.' },
  { test: (s) => s.tag === 'cloud', label: 'abonnements cloud', hint: 'Un seul espace de stockage payant suffit souvent.' },
];

const list = (names, max = 3) => {
  const shown = names.slice(0, max).join(', ');
  return names.length > max ? `${shown} +${names.length - max}` : shown;
};

/**
 * @param {object} p
 * @param {object[]} p.txs       transactions enrichies
 * @param {object}   p.stats     résultat de buildStats
 * @param {object[]} p.series    résultat de detectRecurring (séries ignorées déjà retirées)
 * @param {Function} p.catOf     id → catégorie
 * @param {string}   p.ym        mois affiché
 * @returns {{id,tone,emoji,title,text,value,scope,link?}[]}  tone : alerte | astuce | bravo | info
 */
export function buildInsights({ txs, stats, series, catOf, ym }) {
  const out = [];
  if (!txs.length) return out;
  const push = (o) => out.push({ scope: 'periode', ...o, value: round2(o.value || 0) });

  const horizon = stats.horizon;
  const since = addDays(horizon, -365);
  const period = txs.filter((t) => t.date > since);
  const firstDate = period.reduce((m, t) => (t.date < m ? t.date : m), horizon);
  const firstMonth = monthOf(firstDate);
  const nMonths = Math.min(12, Math.max(1, Math.round(diffDays(firstDate, horizon) / 30.44)));
  const perYear = 12 / nMonths;
  const span = `${nMonths} mois`;
  const kindOf = (t) => (catOf(t.c) || {}).kind;
  const natureOf = (t) => (catOf(t.c) || {}).nature;
  const expenses = period.filter((t) => kindOf(t) === 'expense');
  const totalExpense = sum(expenses, (t) => -t.amount);

  const active = series.filter((s) => s.status === 'actif' && s.sign === '-');

  // ── Abonnements résiliables ──
  const subs = active.filter((s) => ['abonnements', 'telecom'].includes(s.cat) || s.tag === 'fitness');
  if (subs.length) {
    const yearly = sum(subs, (s) => s.yearly);
    push({
      id: 'abonnements',
      tone: 'info',
      emoji: '🔁',
      title: `${plural(subs.length, 'abonnement')} : ${chf(yearly)} par an`,
      text: `Soit ${chf(yearly / 12)} par mois pour ${list(subs.map((s) => s.name), 4)}. Chaque résiliation est une économie définitive.`,
      value: yearly * 0.25,
      link: { view: 'recurrents' },
    });
  }

  // ── Services en double ──
  for (const fam of FAMILIES) {
    const members = active.filter(fam.test);
    if (members.length < 2) continue;
    const yearly = sum(members, (s) => s.yearly);
    const cheapest = Math.min(...members.map((s) => s.yearly));
    push({
      id: 'doublon-' + fam.label,
      tone: 'alerte',
      emoji: '👯',
      title: `${members.length} ${fam.label} en même temps`,
      text: `${list(members.map((s) => s.name), 4)} : ${chf(yearly)} par an au total. ${fam.hint}`,
      value: yearly - cheapest,
      link: { view: 'recurrents' },
    });
  }

  // ── Hausses de prix ──
  for (const s of active) {
    if (!s.change || s.change.diff <= 0 || !s.period) continue;
    const extra = s.change.diff * s.period.perYear;
    push({
      id: 'hausse-' + s.id,
      tone: 'alerte',
      emoji: '📈',
      title: `${s.name} a augmenté`,
      text: `De ${num(s.change.from, 2)} à ${num(s.change.to, 2)} CHF (${signedPct(s.change.pct)}), soit ${chf(extra)} de plus par an.`,
      value: extra,
      link: { view: 'recurrents' },
    });
  }

  // ── Factures annuelles qui approchent ──
  const soon = addDays(horizon, 75);
  const bills = active.filter((s) => s.period && s.period.perYear <= 4 && s.next && s.next <= soon && s.amount >= 80);
  if (bills.length) {
    const total = sum(bills, (s) => s.amount);
    push({
      id: 'provision',
      tone: 'astuce',
      emoji: '🗓️',
      title: `${chf(total)} de grosses factures d’ici 2 mois`,
      text: bills.map((s) => `${s.name} ~${chf(s.amount)} vers le ${dateShort(s.next)}`).join(' · ') + '. Mets-les de côté dès maintenant.',
      value: total,
      link: { view: 'recurrents' },
    });
  }

  // ── Frais évitables ──
  const withFee = period.filter((t) => t.x.fee > 0);
  const fees = sum(withFee, (t) => t.x.fee);
  if (fees >= 5) {
    push({
      id: 'frais-etranger',
      tone: 'astuce',
      emoji: '🌍',
      title: `${chf(fees)} de frais sur tes paiements à l’étranger`,
      text: `${plural(withFee.length, 'paiement')} en ${span} avec des frais de carte (${chf(fees / withFee.length, 2)} en moyenne). Une carte sans frais à l’étranger les supprimerait.`,
      value: fees * perYear,
      link: { view: 'transactions', params: { special: 'frais' } },
    });
  }
  const accountFees = sum(period.filter((t) => t.x.type === 'bank_fee'), (t) => -t.amount);
  if (accountFees >= 20) {
    push({
      id: 'frais-compte',
      tone: 'astuce',
      emoji: '🏦',
      title: `${chf(accountFees * perYear)} par an de frais de compte`,
      text: `Ta banque a prélevé ${chf(accountFees)} en ${span} pour la tenue du compte. Des offres sans frais existent, ou un forfait qui correspond mieux à ton usage.`,
      value: accountFees * perYear,
      link: { view: 'transactions', params: { cat: 'frais-bancaires' } },
    });
  }
  const fines = sum(period.filter((t) => t.c === 'amendes'), (t) => -t.amount);
  if (fines > 0) {
    push({
      id: 'amendes',
      tone: 'alerte',
      emoji: '🚨',
      title: `${chf(fines)} d’amendes et frais administratifs`,
      text: `En ${span}. De l’argent parti sans rien en échange.`,
      value: fines * perYear,
      link: { view: 'transactions', params: { cat: 'amendes' } },
    });
  }

  // ── Habitudes coûteuses ──
  const byTag = (tag) => expenses.filter((t) => t.tag === tag && t.amount < 0);
  const fast = byTag('fastfood');
  if (fast.length >= 6) {
    const total = sum(fast, (t) => -t.amount);
    push({
      id: 'fastfood',
      tone: 'astuce',
      emoji: '🍟',
      title: `Fast-food : ${plural(fast.length, 'passage')}, ${chf(total)}`,
      text: `En ${span}, soit ${chf(total / nMonths)} par mois (${chf(total / fast.length)} en moyenne par passage).`,
      value: total * perYear * 0.5,
      link: { view: 'transactions', params: { special: 'fastfood' } },
    });
  }
  const conv = byTag('depannage');
  if (conv.length >= 6) {
    const total = sum(conv, (t) => -t.amount);
    push({
      id: 'depannage',
      tone: 'astuce',
      emoji: '🏪',
      title: `Shops de dépannage : ${chf(total)}`,
      text: `${plural(conv.length, 'achat')} en ${span} dans des shops de station-service et kiosques, nettement plus chers qu’un supermarché pour les mêmes produits.`,
      value: total * perYear * 0.3,
      link: { view: 'transactions', params: { special: 'depannage' } },
    });
  }

  // ── Angle mort : recharges de carte ──
  const topups = period.filter((t) => t.x.type === 'card_topup' && kindOf(t) === 'expense');
  const topupTotal = sum(topups, (t) => -t.amount);
  if (totalExpense > 0 && topupTotal / totalExpense >= 0.04) {
    push({
      id: 'angle-mort',
      tone: 'info',
      emoji: '🕶️',
      title: `${pct(topupTotal / totalExpense)} de tes dépenses sont invisibles`,
      text: `${plural(topups.length, 'virement')} vers ta carte en ${span} (${chf(topupTotal)}). Ce qu’elle paie n’apparaît pas ici : c’est ton plus gros angle mort. Recatégorise les recharges dont tu connais l’usage.`,
      value: topupTotal * perYear * 0.1,
      link: { view: 'transactions', params: { cat: 'cartes' } },
    });
  }

  // ── TWINT entre amis ──
  const p2p = period.filter((t) => t.c === 'twint-amis');
  const p2pNet = -sum(p2p, (t) => t.amount);
  if (p2pNet >= 300) {
    const sent = sum(p2p.filter((t) => t.amount < 0), (t) => -t.amount);
    push({
      id: 'twint-amis',
      tone: 'info',
      emoji: '🤝',
      title: `TWINT entre amis : ${chf(p2pNet)} nets`,
      text: `${chf(sent)} envoyés, ${chf(sent - p2pNet)} reçus en ${span}. Ces virements cachent souvent des restos ou des sorties : classe les plus gros pour y voir clair.`,
      value: p2pNet * perYear * 0.1,
      link: { view: 'transactions', params: { cat: 'twint-amis' } },
    });
  }

  // ── Taux d'épargne et mois dans le rouge ──
  const full = stats.months.filter((m) => m >= firstMonth && !stats.byMonth.get(m).partial).map((m) => stats.byMonth.get(m));
  const last3 = full.slice(-3);
  if (last3.length === 3) {
    const inc = sum(last3, (M) => M.income);
    const net = sum(last3, (M) => M.net);
    if (inc > 0 && net > 0) {
      push({
        id: 'taux-epargne',
        tone: 'bravo',
        emoji: '🐜',
        title: `${pct(net / inc)} de tes revenus épargnés`,
        text: `Sur les 3 derniers mois complets : ${chf(net)} mis de côté, soit ${chf(net / 3)} par mois. ${net / inc >= 0.2 ? 'Tu dépasses la règle des 20 %, continue.' : 'Le repère classique est 20 %.'}`,
        value: net * 0.2,
        link: { view: 'analyse' },
      });
    } else if (inc > 0) {
      push({
        id: 'taux-epargne',
        tone: 'alerte',
        emoji: '⚠️',
        title: `Tu dépenses plus que tu ne gagnes`,
        text: `Sur les 3 derniers mois complets : ${chf(-net)} de plus que tes revenus. Ton solde fond de ${chf(-net / 3)} par mois.`,
        value: -net * 4,
        link: { view: 'analyse' },
      });
    }
  }
  const red = full.filter((M) => M.net < 0);
  if (full.length >= 4 && red.length >= 2) {
    push({
      id: 'mois-rouges',
      tone: 'alerte',
      emoji: '📉',
      title: `${red.length} mois sur ${full.length} dans le rouge`,
      text: `Mois où tu as dépensé plus que gagné : ${list(red.map((M) => monthName(M.ym)), 5)}.`,
      value: sum(red, (M) => -M.net) * 0.2,
      link: { view: 'analyse' },
    });
  }

  // ── Potentiel d'économie sur les envies ──
  const ref = reference(stats, ym, 6) || reference(stats, addMonths(ym, 1), 6);
  if (ref) {
    const wants = [...ref.byCat]
      .map(([id, v]) => ({ id, v, cat: catOf(id) }))
      .filter((r) => r.cat && r.cat.kind === 'expense' && r.cat.nature === 'envies' && !NOT_A_HABIT.has(r.id) && r.v >= 60)
      .sort((a, b) => b.v - a.v)
      .slice(0, 3);
    if (wants.length) {
      const saved = sum(wants, (r) => r.v) * 0.2 * 12;
      push({
        id: 'potentiel',
        tone: 'astuce',
        emoji: '💡',
        title: `${chf(saved)} par an à portée de main`,
        text: `C’est ce que rapporterait 20 % de moins sur ${list(wants.map((r) => r.cat.name))} (${wants.map((r) => chf(r.v)).join(' + ')} par mois en temps normal).`,
        value: saved * 0.6,
        link: { view: 'analyse' },
      });
    }
  }

  // ── Constats propres au mois affiché ──
  const M = stats.byMonth.get(ym);
  if (M) {
    const label = monthName(ym);
    const refM = reference(stats, ym, 6);
    // Sur un mois en cours, seuls les dépassements comptent : une catégorie « en baisse » le 5 du mois ne dit rien.
    if (refM) {
      const rows = categoryRows(M, refM, catOf)
        .filter((r) => r.cat.nature !== 'fixe' && r.id !== 'a-classer' && r.usual > 0 && r.diff >= 40 && r.amount >= r.usual * 1.3)
        .sort((a, b) => b.diff - a.diff)
        .slice(0, 3);
      for (const r of rows) {
        push({
          id: 'pic-' + r.id,
          scope: 'mois',
          tone: 'alerte',
          emoji: r.cat.emoji,
          title: `${r.cat.name} : ${chf(r.diff)} de plus que d’habitude`,
          text: `${chf(r.amount)} en ${label}${M.partial ? ' (mois en cours)' : ''} contre ${chf(r.usual)} un mois normal${r.diff / r.usual <= 3 ? ` (${signedPct(r.diff / r.usual)})` : ''}.`,
          value: r.diff * 2,
          link: { view: 'transactions', params: { cat: r.id, month: ym } },
        });
      }
      const drops = categoryRows(M, refM, catOf)
        .filter((r) => !M.partial && r.cat.nature === 'envies' && !NOT_A_HABIT.has(r.id) && r.usual >= 80 && r.diff <= -40 && r.amount <= r.usual * 0.7)
        .sort((a, b) => a.diff - b.diff)
        .slice(0, 1);
      for (const r of drops) {
        push({
          id: 'baisse-' + r.id,
          scope: 'mois',
          tone: 'bravo',
          emoji: r.cat.emoji,
          title: `${r.cat.name} : ${chf(-r.diff)} de moins que d’habitude`,
          text: `${chf(r.amount)} en ${label} contre ${chf(r.usual)} un mois normal. Bien joué.`,
          value: -r.diff * 2,
          link: { view: 'transactions', params: { cat: r.id, month: ym } },
        });
      }
    }

    const monthSpend = M.txs.filter((t) => kindOf(t) === 'expense' && t.amount < 0 && natureOf(t) !== 'fixe');
    const small = monthSpend.filter((t) => -t.amount < SMALL);
    const smallTotal = sum(small, (t) => -t.amount);
    if (small.length >= 8 && smallTotal >= 40) {
      push({
        id: 'petits-achats',
        scope: 'mois',
        tone: 'astuce',
        emoji: '🪙',
        title: `${plural(small.length, 'petit achat', 'petits achats')} = ${chf(smallTotal)}`,
        text: `Les achats de moins de ${SMALL} CHF en ${label}. Indolores un par un, ${chf(smallTotal * 12)} par an à ce rythme.`,
        value: smallTotal * 12 * 0.3,
        link: { view: 'transactions', params: { month: ym, special: 'petits' } },
      });
    }

    const visits = new Map();
    for (const t of monthSpend) {
      if (natureOf(t) !== 'envies' && t.tag !== 'depannage') continue;
      if (['card_topup', 'twint_p2p'].includes(t.x.type)) continue;
      const e = visits.get(t.x.key) || { name: t.x.name, key: t.x.key, n: 0, total: 0 };
      e.n++;
      e.total -= t.amount;
      visits.set(t.x.key, e);
    }
    const habit = [...visits.values()].filter((e) => e.n >= 4).sort((a, b) => b.total - a.total)[0];
    if (habit) {
      push({
        id: 'habitude-' + habit.key,
        scope: 'mois',
        tone: 'info',
        emoji: '🔂',
        title: `${habit.name} : ${habit.n} fois en ${label}`,
        text: `${chf(habit.total)} au total, ${chf(habit.total / habit.n)} en moyenne. À ce rythme : ${chf(habit.total * 12)} par an.`,
        value: habit.total * 12 * 0.3,
        link: { view: 'transactions', params: { month: ym, q: habit.name } },
      });
    }
  }

  return out.sort((a, b) => b.value - a.value);
}
