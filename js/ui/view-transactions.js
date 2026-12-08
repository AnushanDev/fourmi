// Transactions : recherche, filtres, détail.

import { html, money, $ } from './dom.js';
import { icon } from './icons.js';
import { ui } from './nav.js';
import { txSheet, triExpress } from './flows.js';
import { state, derived, catOf } from '../store.js';
import { UNSORTED } from '../core/categories.js';
import { TYPE_LABELS } from '../core/merchant.js';
import { norm, sum } from '../core/text.js';
import { monthShort, dayLabel } from '../core/dates.js';
import { num, plural } from '../core/fmt.js';

const SPECIAL = {
  frais: { label: 'Avec frais de carte', test: (t) => t.x.fee > 0 },
  fastfood: { label: 'Fast-food', test: (t) => t.tag === 'fastfood' },
  depannage: { label: 'Shops de dépannage', test: (t) => t.tag === 'depannage' },
  petits: {
    label: 'Petits achats (< 10 CHF)',
    test: (t) => {
      const c = catOf(t.c) || {};
      return c.kind === 'expense' && c.nature !== 'fixe' && t.amount < 0 && t.amount > -10;
    },
  },
};

// Type d'écriture, d'après la catégorie : exactement les définitions des totaux de l'accueil.
// « Dépenses » contient donc aussi les remboursements (en positif), qui viennent en déduction.
const KINDS = [
  { id: 'depenses', label: 'Dépenses', kind: 'expense' },
  { id: 'revenus', label: 'Revenus', kind: 'income' },
  { id: 'placements', label: 'Placements', kind: 'saving' },
  { id: 'transferts', label: 'Transferts', kind: 'transfer' },
];
const KIND_OF = Object.fromEntries(KINDS.map((k) => [k.id, k.kind]));
const kindOf = (t) => (catOf(t.c) || {}).kind || 'expense';

const haystack = (t) => {
  if (!t._h) t._h = norm([t.x.name, t.d1, t.x.memo, t.x.place, (catOf(t.c) || {}).name, Math.abs(t.amount).toFixed(2)].join(' '));
  return t._h;
};

function filtered() {
  const f = ui.tx;
  const words = norm(f.q).split(' ').filter(Boolean);
  const special = SPECIAL[f.special];
  return state.txs.filter((t) => {
    if (f.month && !t.date.startsWith(f.month)) return false;
    if (f.cat && t.c !== f.cat) return false;
    if (KIND_OF[f.kind] && kindOf(t) !== KIND_OF[f.kind]) return false;
    if (special && !special.test(t)) return false;
    if (words.length) {
      const h = haystack(t);
      if (!words.every((w) => h.includes(w))) return false;
    }
    return true;
  });
}

function results() {
  const list = filtered();
  const shown = list.slice(0, ui.tx.limit);
  const total = sum(list, (t) => t.amount);
  if (!list.length) {
    return html`<div class="empty">
      <p>Aucune transaction ne correspond.</p>
      <button class="btn" data-act="tx-reset">Effacer les filtres</button>
    </div>`;
  }
  const groups = [];
  for (const t of shown) {
    const g = groups[groups.length - 1];
    if (g && g.date === t.date) g.txs.push(t);
    else groups.push({ date: t.date, txs: [t] });
  }
  return html`<p class="tx-summary">${plural(list.length, 'transaction')} · ${money(total, { dec: 2, sign: true, unit: true })}</p>
    ${groups.map(
      (g) => html`<div class="day">
        <div class="day-head"><span>${dayLabel(g.date)}</span><span>${money(sum(g.txs, (t) => t.amount), { dec: 2, sign: true })}</span></div>
        <div class="rows tight card flat">
          ${g.txs.map((t) => {
            const c = catOf(t.c) || {};
            const hint = ['card_topup', 'refund', 'standing', 'atm_out', 'atm_in'].includes(t.x.type) ? ' · ' + TYPE_LABELS[t.x.type] : '';
            return html`<button class="row" data-act="tx-open" data-id="${t.id}">
              <span class="emo">${c.emoji || '❓'}</span>
              <span class="grow">
                <span class="row-top"><span class="name">${t.x.name}</span><b class="${t.amount > 0 ? 'good' : ''}">${money(t.amount, { dec: 2, sign: true })}</b></span>
                <span class="row-sub"><span class="${t.c === UNSORTED ? 'bad' : ''}">${c.name}${hint}</span>${t.x.fee ? html`<span class="bad">frais ${num(t.x.fee, 2)}</span>` : ''}</span>
              </span>
            </button>`;
          })}
        </div>
      </div>`
    )}
    ${list.length > shown.length ? html`<button class="btn wide" data-act="tx-more">Afficher plus (${num(list.length - shown.length)} restantes)</button>` : ''}`;
}

export function render() {
  const f = ui.tx;
  const months = [...derived.stats.months].reverse();
  const cats = derived.cats.filter((c) => state.txs.some((t) => t.c === c.id));
  const present = new Set(cats.map((c) => c.kind));
  const kinds = KINDS.filter((k) => k.kind === 'expense' || k.kind === 'income' || present.has(k.kind) || k.id === f.kind);
  return html`<div class="filters">
      <label class="search">
        ${icon('search', 18)}
        <input id="tx-q" type="search" placeholder="Marchand, montant, catégorie…" value="${f.q}" data-input="tx-q" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" />
      </label>
      <div class="selects">
        <select data-change="tx-month" aria-label="Mois" class="${f.month ? 'on' : ''}">
          <option value="">Mois</option>
          ${months.map((m) => html`<option value="${m}" ${m === f.month ? html`selected` : ''}>${monthShort(m)} ${m.slice(0, 4)}</option>`)}
        </select>
        <select data-change="tx-cat" aria-label="Catégorie" class="${f.cat ? 'on' : ''}">
          <option value="">Catégorie</option>
          ${cats.map((c) => html`<option value="${c.id}" ${c.id === f.cat ? html`selected` : ''}>${c.emoji} ${c.name}</option>`)}
        </select>
      </div>
      <div class="segmented fit" role="group" aria-label="Type d’écriture">
        <button class="${KIND_OF[f.kind] ? '' : 'on'}" data-act="tx-kind" data-kind="" aria-pressed="${!KIND_OF[f.kind]}">Tout</button>
        ${kinds.map((k) => html`<button class="${k.id === f.kind ? 'on' : ''}" data-act="tx-kind" data-kind="${k.id}" aria-pressed="${k.id === f.kind}">${k.label}</button>`)}
      </div>
      ${SPECIAL[f.special] ? html`<button class="chip on" data-act="tx-special-off">${SPECIAL[f.special].label} ${icon('close', 14)}</button>` : ''}
      ${f.cat === UNSORTED && derived.unsorted.length ? html`<button class="btn primary wide" data-act="tri">Classer ces marchands en une fois</button>` : ''}
    </div>
    <div id="tx-results">${results()}</div>`;
}

const refresh = () => {
  const box = $('#tx-results');
  if (box) box.innerHTML = results().toString();
};

const setFilter = (patch) => {
  ui.tx = { ...ui.tx, ...patch, limit: 60 };
  // L'ancre garde les filtres : le bouton retour et le rechargement les retrouvent.
  const p = {};
  for (const k of ['q', 'month', 'cat', 'kind', 'special']) if (ui.tx[k]) p[k] = ui.tx[k];
  const qs = new URLSearchParams(p).toString();
  history.replaceState(null, '', `#/transactions${qs ? '?' + qs : ''}`);
};

export const actions = {
  'tx-q': (el) => {
    setFilter({ q: el.value });
    refresh();
  },
  'tx-month': (el) => (setFilter({ month: el.value }), 'render'),
  'tx-cat': (el) => (setFilter({ cat: el.value }), 'render'),
  'tx-kind': (el) => (setFilter({ kind: el.dataset.kind }), 'render'),
  'tx-special-off': () => (setFilter({ special: '' }), 'render'),
  'tx-reset': () => (setFilter({ q: '', month: '', cat: '', kind: '', special: '' }), 'render'),
  'tx-more': () => {
    ui.tx.limit += 120;
    refresh();
  },
  'tx-open': (el) => txSheet(el.dataset.id),
  tri: () => triExpress(),
};

export const top = () => html`<h1 class="title">Transactions</h1>`;
