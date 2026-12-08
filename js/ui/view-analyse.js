// Analyse : tendances, comparaisons d'un mois à l'autre et chasse au gaspillage.

import { html, money } from './dom.js';
import { icon } from './icons.js';
import { chart, monthBars, netBars, balanceChart, legend } from './charts.js';
import { ui, go } from './nav.js';
import { insightCard, delta, selectedMonth, balanceAt } from './view-accueil.js';
import { state, derived, catOf, insightsFor } from '../store.js';
import { topMerchants, categoryRows, placedAt } from '../core/stats.js';
import { monthLabel, monthName, monthShort } from '../core/dates.js';
import { pct, plural } from '../core/fmt.js';
import { sum, median } from '../core/text.js';

const RANGES = [
  { n: 3, label: '3 mois' },
  { n: 6, label: '6 mois' },
  { n: 12, label: '12 mois' },
  { n: 0, label: 'Tout' },
];

export function render() {
  const { stats } = derived;
  if (!state.txs.length) return html`<div class="empty"><p class="lead center">Importe tes transactions pour voir l’analyse.</p></div>`;

  const months = ui.range ? stats.months.slice(-ui.range) : stats.months;
  const Ms = months.map((m) => stats.byMonth.get(m));
  const full = Ms.filter((M) => !M.partial);
  const base = full.length ? full : Ms;
  const rows = Ms.map((M) => ({ ym: M.ym, income: M.income, expense: M.expense, net: M.net, partial: M.partial, ...M.byNature }));

  const income = sum(base, (M) => M.income);
  const expense = sum(base, (M) => M.expense);
  const net = income - expense;
  const n = base.length;
  const wants = sum(base, (M) => M.byNature.envies);

  const filters = html`<div class="segmented" role="group" aria-label="Période analysée">
    ${RANGES.map((r) => html`<button class="${ui.range === r.n ? 'on' : ''}" data-act="range" data-n="${r.n}">${r.label}</button>`)}
  </div>`;

  const kpis = html`<section class="tiles four">
    <div class="tile"><span class="tile-label">Revenus / mois</span><span class="tile-value">${money(income / n)}</span><span class="tile-sub">moyenne</span></div>
    <div class="tile"><span class="tile-label">Dépenses / mois</span><span class="tile-value">${money(expense / n)}</span><span class="tile-sub">moyenne</span></div>
    <div class="tile"><span class="tile-label">Épargne / mois</span><span class="tile-value ${net >= 0 ? 'good' : 'bad'}">${money(net / n, { sign: true })}</span><span class="tile-sub">${net >= 0 ? '▲ épargne' : '▼ déficit'}</span></div>
    <div class="tile"><span class="tile-label">Taux d’épargne</span><span class="tile-value">${income > 0 ? pct(net / income) : '–'}</span><span class="tile-sub">des revenus</span></div>
  </section>`;

  const tableBtn = html`<button class="icon-btn ${ui.table ? 'on' : ''}" data-act="table" aria-pressed="${ui.table}" aria-label="Afficher en tableau">${icon('table', 20)}</button>`;

  const table = html`<div class="table-wrap">
    <table>
      <thead><tr><th>Mois</th><th>Revenus</th><th>Fixe</th><th>Essentiel</th><th>Envies</th><th>Dépenses</th><th>Épargne</th></tr></thead>
      <tbody>
        ${rows.map(
          (r) => html`<tr>
            <th>${monthShort(r.ym)} ${r.ym.slice(2, 4)}${r.partial ? '*' : ''}</th>
            <td>${money(r.income)}</td><td>${money(r.fixe)}</td><td>${money(r.essentiel)}</td><td>${money(r.envies)}</td>
            <td>${money(r.expense)}</td><td class="${r.net >= 0 ? 'good' : 'bad'}">${money(r.net, { sign: true })}</td>
          </tr>`
        )}
      </tbody>
    </table>
    ${rows.some((r) => r.partial) ? html`<p class="foot">* mois en cours, incomplet</p>` : ''}
  </div>`;

  const spending = html`<section class="card">
    <div class="card-head"><h2>Dépenses et revenus</h2>${tableBtn}</div>
    <p class="card-lead">Chaque colonne empile tes dépenses par nature. Le trait horizontal marque tes revenus : une colonne qui le dépasse est un mois en déficit.</p>
    ${ui.table
      ? table
      : html`${legend([
            { key: 'fixe', label: 'Charges fixes' },
            { key: 'essentiel', label: 'Essentiel' },
            { key: 'envies', label: 'Envies' },
            ...(rows.some((r) => r.inconnu > 0) ? [{ key: 'inconnu', label: 'À classer' }] : []),
            { key: 'ink', label: 'Revenus', line: true },
          ])}
          ${chart((w) => monthBars(w, { rows }), 210)}`}
  </section>`;

  const red = full.filter((M) => M.net < 0).length;
  const saving = html`<section class="card">
    <div class="card-head"><h2>Épargne mois par mois</h2></div>
    <p class="card-lead">
      ${full.length
        ? html`${plural(full.length - red, 'mois', 'mois')} en positif, ${red} en déficit. Épargne médiane : ${money(median(full.map((M) => M.net)), { sign: true, unit: true })}.`
        : 'Vert : tu as épargné. Rouge : tu as dépensé plus que gagné.'}
    </p>
    ${ui.table ? '' : chart((w) => netBars(w, { rows }), 186)}
  </section>`;

  // ── D'un mois à l'autre ── (le mois affiché sur l'accueil ; s'il est en cours, le dernier mois complet)
  const chosen = selectedMonth();
  const lastFull = [...stats.months].reverse().find((m) => !stats.byMonth.get(m).partial);
  const ym = stats.byMonth.get(chosen).partial && lastFull ? lastFull : chosen;
  const idx = stats.months.indexOf(ym);
  let compare = '';
  if (idx > 0) {
    const cur = stats.byMonth.get(ym);
    const prevYm = stats.months[idx - 1];
    const prev = stats.byMonth.get(prevYm);
    const prevRef = { byCat: prev.byCat };
    const moves = categoryRows(cur, prevRef, catOf)
      .filter((r) => Math.abs(r.diff) >= 20)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
      .slice(0, 7);
    compare = html`<section class="card">
      <div class="card-head"><h2>${monthLabel(ym).split(' ')[0]} face à ${monthName(prevYm)}</h2></div>
      <p class="card-lead">
        Dépenses : ${money(cur.expense, { unit: true })} contre ${money(prev.expense)} ${delta(cur.expense - prev.expense, { base: prev.expense })}
      </p>
      ${moves.length
        ? html`<div class="rows tight">
            ${moves.map(
              (r) => html`<button class="row" data-act="open-cat" data-cat="${r.id}" data-month="${ym}">
                <span class="emo">${r.cat.emoji}</span>
                <span class="grow">
                  <span class="row-top"><span class="name">${r.cat.name}</span>${delta(r.diff)}</span>
                  <span class="row-sub"><span>${money(r.usual)} → ${money(r.amount)}</span></span>
                </span>
              </button>`
            )}
          </div>`
        : html`<p class="muted">Pas d’écart notable entre ces deux mois.</p>`}
      <p class="foot">Change de mois sur l’accueil pour comparer une autre paire.</p>
    </section>`;
  }

  // ── Envies : là où se cache le gaspillage ──
  const rangeTxs = Ms.flatMap((M) => M.txs);
  const merchants = topMerchants(rangeTxs, catOf, { natures: ['envies'], limit: 8 });
  const wantsCard = html`<section class="card">
    <div class="card-head"><h2>Tes envies</h2></div>
    <p class="card-lead">
      ${money(wants / n, { unit: true })} par mois en moyenne, soit ${expense > 0 ? pct(wants / expense) : '0 %'} de tes dépenses.
      C’est la seule part que tu peux réduire du jour au lendemain.
    </p>
    <div class="rows tight">
      ${merchants.map((m) => {
        const c = catOf(m.cat) || {};
        return html`<button class="row" data-act="open-merchant" data-q="${m.name}">
          <span class="emo">${c.emoji}</span>
          <span class="grow">
            <span class="row-top"><span class="name">${m.name}</span><b>${money(m.total)}</b></span>
            <span class="row-sub"><span>${m.count} fois · ${c.name}</span><span>${money(m.total / Math.max(1, m.count))} en moyenne</span></span>
          </span>
        </button>`;
      })}
    </div>
  </section>`;

  // ── Solde du compte, et les placements par-dessus : un versement fait baisser le solde, pas le total ──
  const pl = derived.placements;
  const bal = derived.balance.series.filter((p) => !months.length || p.date >= months[0] + '-01').map((p) => ({ ...p, placed: placedAt(pl, p.date) }));
  const stacked = bal.some((p) => p.placed > 0);
  let balanceCard = '';
  if (bal.length > 2) {
    const now = bal[bal.length - 1];
    const monthEnds = months
      .map((m) => ({ ym: m, point: balanceAt(m), placed: placedAt(pl, m + '-31') }))
      .filter((r) => r.point);
    const balTable = html`<div class="table-wrap">
      <table>
        <thead><tr><th>Fin de mois</th><th>Compte</th>${stacked ? html`<th>Placés</th><th>Total</th>` : ''}</tr></thead>
        <tbody>
          ${monthEnds.map(
            (r) => html`<tr>
              <th>${monthShort(r.ym)} ${r.ym.slice(2, 4)}</th>
              <td>${money(r.point.balance)}</td>
              ${stacked ? html`<td>${money(r.placed)}</td><td>${money(r.point.balance + r.placed)}</td>` : ''}
            </tr>`
          )}
        </tbody>
      </table>
    </div>`;
    balanceCard = html`<section class="card" id="solde">
      <div class="card-head">
        <h2>${stacked ? 'Compte et placements' : 'Solde du compte'}</h2>
        <b>${money(now.balance + now.placed, { dec: stacked ? 0 : 2, unit: true })}</b>
      </div>
      ${stacked
        ? html`<p class="card-lead">${money(now.balance, { unit: true })} sur le compte et ${money(now.placed)} placés. Quand tu places de l’argent, le solde baisse mais le total ne bouge pas.</p>`
        : ''}
      ${ui.table
        ? balTable
        : html`${stacked ? legend([{ key: 'ink', label: 'Compte', line: true }, { key: 'placements', label: 'Compte + placements', line: true }]) : ''}
            ${chart((w) => balanceChart(w, { series: bal }), 172)}`}
      ${stacked ? html`<p class="foot">Placements comptés au montant versé, sans leur hausse ou leur baisse depuis.</p>` : ''}
    </section>`;
  }

  const insights = insightsFor(chosen);
  const coach = insights.length
    ? html`<section class="card">
        <div class="card-head"><h2>Tous les constats</h2><span class="muted">${insights.length}</span></div>
        <div class="insights">${insights.map(insightCard)}</div>
        <p class="foot">Classés par enjeu annuel estimé. Les constats mensuels portent sur ${monthLabel(chosen).toLowerCase()}.</p>
      </section>`
    : '';

  return html`${filters}${kpis}${spending}${saving}${compare}${wantsCard}${balanceCard}${coach}`;
}

export const actions = {
  range: (el) => ((ui.range = +el.dataset.n), 'render'),
  table: () => ((ui.table = !ui.table), 'render'),
  'open-cat': (el) => go('transactions', { cat: el.dataset.cat, month: el.dataset.month || '' }),
  'open-merchant': (el) => go('transactions', { q: el.dataset.q }),
  insight: (el) => {
    if (el.dataset.view && el.dataset.view !== 'analyse') go(el.dataset.view, el.dataset.params ? JSON.parse(el.dataset.params) : {});
  },
};

export const top = () => html`<h1 class="title">Analyse</h1>`;
