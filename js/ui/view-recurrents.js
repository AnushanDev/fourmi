// Récurrents : abonnements, factures, loyer, salaire. Ce qui part (ou arrive) tout seul.

import { html, money } from './dom.js';
import { icon } from './icons.js';
import { miniBars } from './charts.js';
import { ui, go } from './nav.js';
import { openSheet, closeSheet, refreshSheet, toast } from './sheet.js';
import { state, derived, catOf, flagSeries, referenceFor, currentMonth } from '../store.js';
import { upcoming } from '../core/recurring.js';
import { addDays, dateShort, dateFull } from '../core/dates.js';
import { num, pct, plural } from '../core/fmt.js';
import { sum } from '../core/text.js';

const cadence = (s) => (s.period ? s.period.label : 'Sans rythme fixe');

function badges(s) {
  return html`${s.cancel ? html`<span class="tag bad">à résilier</span>` : ''}
    ${s.guess ? html`<span class="tag">à confirmer</span>` : ''}
    ${s.change && s.change.diff > 0 ? html`<span class="tag bad">▲ +${num(s.change.diff, 2)}</span>` : ''}
    ${s.change && s.change.diff < 0 ? html`<span class="tag good">▼ ${num(s.change.diff, 2)}</span>` : ''}
    ${s.isNew && !s.guess ? html`<span class="tag">nouveau</span>` : ''}`;
}

function row(s) {
  const c = catOf(s.cat) || {};
  const perMonth = s.period && s.period.id === 'mensuel';
  const tiny = s.period ? s.period.tiny : 'Irrégulier';
  const sub =
    s.status === 'termine'
      ? `Dernier paiement le ${dateShort(s.last)}`
      : s.next
        ? `${tiny} · prochain ~${dateShort(s.next)}`
        : `${tiny} · dernier le ${dateShort(s.last)}`;
  return html`<button class="row" data-act="rec-open" data-id="${s.id}">
    <span class="emo">${c.emoji}</span>
    <span class="grow">
      <span class="row-top">
        <span class="name">${s.name}</span>
        <b class="${s.sign === '+' ? 'good' : ''}">${s.kind === 'irregulier' ? '~' : ''}${money(s.kind === 'irregulier' ? s.monthly : s.amount, { dec: s.amount % 1 ? 2 : 0 })}</b>
      </span>
      <span class="row-sub">
        <span>${sub}</span>
        <span>${perMonth || s.kind === 'irregulier' ? '/mois' : html`${money(s.monthly)}/mois`}</span>
      </span>
      ${s.cancel || s.guess || s.change || s.isNew ? html`<span class="row-tags">${badges(s)}</span>` : ''}
    </span>
  </button>`;
}

export function render() {
  const all = derived.series;
  if (!all.length) {
    return html`<div class="empty">
      <p class="lead center">Aucun paiement récurrent détecté pour l’instant.</p>
      <p class="muted center">Il faut au moins trois échéances d’un même marchand pour reconnaître un rythme. Importe quelques mois d’historique.</p>
    </div>`;
  }
  const active = all.filter((s) => s.status === 'actif');
  const out = active.filter((s) => s.sign === '-' && !s.guess);
  const guesses = active.filter((s) => s.sign === '-' && s.guess);
  const incomes = active.filter((s) => s.sign === '+');
  const ended = all.filter((s) => s.status === 'termine');
  const ignored = derived.allSeries.length - all.length;

  const monthly = sum([...out, ...guesses], (s) => s.monthly);
  const incomeMonthly = sum(incomes, (s) => s.monthly) || (referenceFor(currentMonth()) || {}).income || 0;
  const toCancel = out.filter((s) => s.cancel);

  const horizon = derived.stats.horizon;
  const next = upcoming(all, addDays(horizon, 1), addDays(horizon, 35)).filter((u) => u.series.sign === '-').slice(0, 6);

  return html`<section class="hero">
      <div class="hero-label">Charges récurrentes</div>
      <div class="hero-value">${money(monthly)}<span class="unit"> CHF / mois</span></div>
      <div class="hero-sub">
        <span>${money(monthly * 12, { unit: true })} par an</span>
        ${incomeMonthly > 0 ? html`<span>${pct(monthly / incomeMonthly)} de tes revenus</span>` : ''}
      </div>
      ${toCancel.length ? html`<div class="hero-note">Résilier ce que tu as marqué t’économiserait ${money(sum(toCancel, (s) => s.yearly), { unit: true })} par an.</div>` : ''}
    </section>

    ${next.length
      ? html`<section class="card">
          <div class="card-head"><h2>Prochaines échéances</h2></div>
          <div class="timeline">
            ${next.map(
              (u) => html`<div class="tl">
                <span class="tl-date">${dateShort(u.date)}</span>
                <span class="grow">${u.series.name}</span>
                <b>${money(u.amount, { dec: u.amount % 1 ? 2 : 0 })}</b>
              </div>`
            )}
          </div>
        </section>`
      : ''}

    <section class="card">
      <div class="card-head"><h2>Abonnements et factures</h2><span class="muted">${out.length}</span></div>
      <div class="rows">${out.map(row)}</div>
    </section>

    ${guesses.length
      ? html`<section class="card">
          <div class="card-head"><h2>Probablement annuels</h2><span class="muted">${guesses.length}</span></div>
          <p class="card-lead">Vus une seule fois, mais ce type de facture revient en général chaque année. Ouvre-les pour confirmer ou écarter.</p>
          <div class="rows">${guesses.map(row)}</div>
          <p class="foot">Pour ne pas être surpris : mets de côté ${money(sum(guesses, (s) => s.monthly), { unit: true })} par mois.</p>
        </section>`
      : ''}

    ${incomes.length
      ? html`<section class="card">
          <div class="card-head"><h2>Revenus réguliers</h2></div>
          <div class="rows">${incomes.map(row)}</div>
        </section>`
      : ''}

    ${ended.length
      ? html`<section class="card">
          <button class="card-head as-btn" data-act="rec-ended" aria-expanded="${ui.showEnded}">
            <h2>Terminés</h2><span class="muted">${ended.length} ${icon(ui.showEnded ? 'close' : 'down', 16)}</span>
          </button>
          ${ui.showEnded ? html`<div class="rows">${ended.map(row)}</div>` : ''}
        </section>`
      : ''}

    ${ignored ? html`<button class="link" data-act="rec-restore">${plural(ignored, 'paiement écarté', 'paiements écartés')} · tout rétablir</button>` : ''}
    <p class="foot center">Détection automatique à partir du rythme et du montant de tes paiements.</p>`;
}

function seriesSheet(id) {
  const find = () => derived.allSeries.find((s) => s.id === id);
  openSheet({
    title: 'Paiement récurrent',
    tall: true,
    body: () => {
      const s = find();
      if (!s) return html`<p class="lead">Ce paiement n’est plus détecté.</p>`;
      const flags = state.recFlags[s.id] || {};
      const c = catOf(s.cat) || {};
      const months = Math.max(1, Math.round((Date.parse(s.last) - Date.parse(s.first)) / 864e5 / 30.44) + 1);
      return html`<div class="tx-head">
          <div class="emo big">${c.emoji}</div>
          <div class="tx-name">${s.name}</div>
          <div class="tx-amount">${money(s.monthly, { dec: 2, unit: true })} <span class="muted">/ mois</span></div>
          <div class="muted">${cadence(s)} · ${c.name}</div>
        </div>
        ${s.history.length > 1
          ? html`${miniBars(s.history.slice(-18).map((h) => h.amount))}
              <div class="meter-cap"><span>${dateShort(s.history[Math.max(0, s.history.length - 18)].date)}</span><span>${dateShort(s.last)}</span></div>`
          : ''}
        <dl class="details">
          <div><dt>Coût annuel</dt><dd><b>${money(s.yearly, { unit: true })}</b></dd></div>
          <div><dt>${s.kind === 'fixe' ? 'Montant' : 'Montant habituel'}</dt><dd>${money(s.amount, { dec: 2, unit: true })}</dd></div>
          ${s.change ? html`<div><dt>Changement</dt><dd class="${s.change.diff > 0 ? 'bad' : 'good'}">${num(s.change.from, 2)} → ${num(s.change.to, 2)} CHF</dd></div>` : ''}
          <div><dt>Payé depuis le ${dateShort(s.first)}</dt><dd>${money(s.total, { dec: 2, unit: true })} en ${plural(s.count, 'échéance')}${s.count > 1 ? html` (${plural(months, 'mois', 'mois')})` : ''}</dd></div>
          ${s.next ? html`<div><dt>Prochaine échéance</dt><dd>vers le ${dateFull(s.next)}</dd></div>` : ''}
          ${s.status === 'termine' ? html`<div><dt>État</dt><dd>Plus de paiement depuis le ${dateFull(s.last)}</dd></div>` : ''}
        </dl>
        ${s.guess ? html`<p class="muted">Une seule échéance connue : la périodicité est une supposition. Elle se confirmera avec les prochains imports.</p>` : ''}
        <div class="stack">
          ${s.sign === '-' && s.status === 'actif'
            ? html`<button class="btn ${flags.cancel ? '' : 'primary'}" data-act="rec-cancel">${flags.cancel ? 'Je le garde finalement' : 'Marquer « à résilier »'}</button>`
            : ''}
          <button class="btn" data-act="rec-txs">Voir les paiements</button>
          <button class="btn ghost" data-act="rec-ignore">${flags.ignore ? 'Rétablir dans la liste' : 'Ce n’est pas un paiement récurrent'}</button>
        </div>`;
    },
    actions: {
      'rec-cancel': async () => {
        const s = find();
        const on = !(state.recFlags[id] || {}).cancel;
        await flagSeries(id, { cancel: on });
        refreshSheet();
        if (on) toast(`« ${s.name} » marqué à résilier : ${num(s.yearly)} CHF par an à gagner`);
      },
      'rec-ignore': async () => {
        const on = !(state.recFlags[id] || {}).ignore;
        await flagSeries(id, { ignore: on });
        closeSheet(true);
        toast(on ? 'Écarté des paiements récurrents' : 'Rétabli');
      },
      'rec-txs': () => {
        const s = find();
        closeSheet(true);
        go('transactions', { q: s.name });
      },
    },
  });
}

export const actions = {
  'rec-open': (el) => seriesSheet(el.dataset.id),
  'rec-ended': () => ((ui.showEnded = !ui.showEnded), 'render'),
  'rec-restore': async () => {
    for (const id of Object.keys(state.recFlags)) if (state.recFlags[id].ignore) await flagSeries(id, { ignore: false });
    toast('Paiements rétablis');
  },
};

export const top = () => html`<h1 class="title">Récurrents</h1>`;
