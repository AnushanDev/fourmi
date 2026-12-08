// Accueil : le mois en un coup d'œil.

import { html, money, isIOS, isStandalone } from './dom.js';
import { icon } from './icons.js';
import { chart, paceChart, segBar, meter, legend } from './charts.js';
import { ui, go } from './nav.js';
import { pickFile, triExpress, infoSheet } from './flows.js';
import { openSheet, closeSheet, refreshSheet } from './sheet.js';
import { state, derived, catOf, referenceFor, forecastNow, insightsFor, placementsAt, currentMonth, daysSinceImport, updateSettings } from '../store.js';
import { cumulative, categoryRows } from '../core/stats.js';
import { NATURES } from '../core/categories.js';
import { monthLabel, monthName, monthShort, dayOf, daysInMonth, dateShort, dateFull, dateNum, addMonths } from '../core/dates.js';
import { num, pct, plural } from '../core/fmt.js';
import { sum } from '../core/text.js';

const VISIBLE_CATS = 6;

export const selectedMonth = () => (ui.month && derived.stats.byMonth.has(ui.month) ? ui.month : currentMonth());

/** Écart par rapport à l'habitude : ▲ rouge quand on dépense plus, ▼ vert quand on dépense moins. */
export function delta(diff, { goodWhenUp = false, suffix = '', base = 0 } = {}) {
  // Un écart de moins de 2 % n'est pas une information : on ne le colore pas.
  if (Math.abs(diff) < Math.max(1, Math.abs(base) * 0.02)) return html`<span class="delta">≈ habituel</span>`;
  const up = diff > 0;
  const good = up === goodWhenUp;
  return html`<span class="delta ${good ? 'good' : 'bad'}">${up ? '▲' : '▼'} ${money(Math.abs(diff), { sign: false })}${suffix}</span>`;
}

function insightCard(i) {
  return html`<button class="insight ${i.tone}" data-act="insight" data-view="${i.link ? i.link.view : ''}" data-params="${i.link && i.link.params ? JSON.stringify(i.link.params) : ''}">
    <span class="emo">${i.emoji}</span>
    <span class="grow">
      <span class="insight-title">${i.title}</span>
      <span class="insight-text">${i.text}</span>
    </span>
    ${i.link ? icon('right', 18) : ''}
  </button>`;
}

export { insightCard };

function emptyState() {
  const needInstall = isIOS() && !isStandalone();
  return html`<div class="welcome">
    <img class="logo" src="icons/icon.svg" alt="" width="84" height="84" />
    <h1>Fourmi</h1>
    <p class="lead center">Tes finances, claires en un coup d’œil. Tout reste sur ton téléphone : aucun compte, aucun serveur.</p>

    ${needInstall
      ? html`<div class="card step">
          <div class="step-n">1</div>
          <div>
            <b>Installe d’abord l’app</b>
            <p>Dans Safari : ${icon('share', 16)} Partager, puis « Sur l’écran d’accueil ». Ouvre ensuite Fourmi depuis l’icône.</p>
            <p class="muted small">Important : sur iPhone, Safari et l’app installée ne partagent pas leurs données. Importe ton fichier depuis l’app installée.</p>
          </div>
        </div>`
      : ''}

    <button class="dropzone" data-act="import">
      ${icon('import', 34)}
      <b>Importer mon fichier CSV</b>
      <span>Export UBS e-banking · touche ici ou glisse le fichier</span>
    </button>

    <div class="card howto">
      <b>Obtenir le fichier</b>
      <p>E-banking UBS → ton compte → Transactions → Exporter → CSV. Choisis la période la plus longue possible pour le premier import.</p>
    </div>
    <button class="link" data-act="import">J’ai une sauvegarde Fourmi à restaurer</button>
  </div>`;
}

function banners() {
  const out = [];
  const age = daysSinceImport();
  if (age !== null && age >= 7) {
    out.push(html`<button class="banner" data-act="import">
      ${icon('import', 20)}
      <span class="grow"><b>Dernier import il y a ${plural(age, 'jour')}</b><span>Exporte tes transactions récentes et importe-les ici.</span></span>
      ${icon('right', 18)}
    </button>`);
  }
  if (derived.unsorted.length) {
    const total = sum(derived.unsorted, (g) => g.total);
    out.push(html`<button class="banner" data-act="tri">
      <span class="emo-s">🗂️</span>
      <span class="grow"><b>${plural(derived.unsorted.length, 'marchand')} à classer</b><span>${money(total, { unit: true })} sans catégorie. Une minute suffit.</span></span>
      ${icon('right', 18)}
    </button>`);
  }
  if (isIOS() && !isStandalone() && !state.settings.installHintDismissed) {
    out.push(html`<div class="banner">
      ${icon('share', 20)}
      <span class="grow"><b>Installe Fourmi sur l’écran d’accueil</b><span>Partager → « Sur l’écran d’accueil ». Les données de Safari ne suivent pas : réimporte depuis l’app installée.</span></span>
      <button class="icon-btn" data-act="dismiss-install" aria-label="Masquer">${icon('close', 18)}</button>
    </div>`);
  }
  return out;
}

/** Solde du compte à la fin du mois affiché. */
export function balanceAt(ym) {
  const end = ym + '-31';
  let found = null;
  for (const p of derived.balance.series) {
    if (p.date <= end) found = p;
    else break;
  }
  return found;
}

export function render() {
  if (!state.txs.length) return emptyState();
  const { stats } = derived;
  const ym = selectedMonth();
  const M = stats.byMonth.get(ym);
  const ref = referenceFor(ym);
  const live = ym === currentMonth() && M.partial;
  const fc = live ? forecastNow() : null;
  const day = live ? dayOf(stats.horizon) : daysInMonth(ym);
  const name = monthName(ym);
  const bal = balanceAt(ym);

  // ── Chiffre vedette : l'épargne du mois (projetée tant que le mois n'est pas fini) ──
  const projected = live && fc && fc.hasRef;
  const net = projected ? fc.projectedNet : M.net;
  const income = projected ? fc.expectedIncome : M.income;
  const goal = state.settings.goal || 0;
  const hero = html`<section class="hero">
    <div class="hero-label">
      ${projected ? `Épargne projetée fin ${name}` : `Épargne de ${name}`}
      ${projected ? html`<button class="info-btn" data-act="info-projection" aria-label="Comment c’est calculé">${icon('info', 16)}</button>` : ''}
    </div>
    <div class="hero-value ${net >= 0 ? 'good' : 'bad'}">${money(net, { sign: true })}<span class="unit"> CHF</span></div>
    <div class="hero-sub">
      <span class="tag ${net >= 0 ? 'good' : 'bad'}">${net >= 0 ? '▲ épargne' : '▼ déficit'}</span>
      ${income > 0 && net > 0 ? html`<span>${pct(net / income)} de tes revenus</span>` : ''}
      ${goal ? html`<span>objectif ${money(goal)} ${net >= goal ? '✓' : ''}</span>` : ''}
    </div>
    ${projected ? html`<div class="hero-note">À ce jour : ${money(M.income)} reçus, ${money(M.expense)} dépensés.</div>` : ''}
  </section>`;

  // Chaque tuile ouvre son détail : les écritures qui composent le chiffre, ou la courbe du solde.
  const pl = placementsAt(ym);
  const go1 = icon('right', 13);
  const tiles = html`<section class="tiles">
    <button class="tile" data-act="open-kind" data-kind="revenus" aria-label="Revenus de ${name} : voir les transactions">
      <span class="tile-label">Revenus${go1}</span>
      <span class="tile-value">${money(M.income)}</span>
      <span class="tile-sub">${live && fc && fc.upcomingIn > 0 ? html`+${money(fc.upcomingIn)} à venir` : ref ? delta(M.income - ref.income, { goodWhenUp: true, base: ref.income }) : 'CHF'}</span>
    </button>
    <button class="tile" data-act="open-kind" data-kind="depenses" aria-label="Dépenses de ${name} : voir les transactions">
      <span class="tile-label">Dépenses${go1}</span>
      <span class="tile-value">${money(M.expense)}</span>
      <span class="tile-sub">${live ? `au ${dateShort(stats.horizon)}` : ref ? delta(M.expense - ref.expense, { base: ref.expense }) : 'CHF'}</span>
    </button>
    <button class="tile" data-act="open-balance" aria-label="Solde du compte : voir son évolution">
      <span class="tile-label">Solde${go1}</span>
      <span class="tile-value">${bal ? money(bal.balance) : '–'}</span>
      <span class="tile-sub">${pl.total > 0 ? html`${pl.total >= 100000 ? html`<span class="amt">${num(Math.round(pl.total / 1000))}k</span>` : money(pl.total)} placés` : bal ? `au ${dateNum(bal.date).slice(0, 5)}` : 'inconnu'}</span>
    </button>
  </section>`;

  // ── Placement (ou retrait) du mois : explique un solde qui bouge sans dépense ni revenu ──
  let moved = '';
  if (M.saving) {
    const names = [...new Set(M.txs.filter((t) => (catOf(t.c) || {}).kind === 'saving').map((t) => t.x.name))];
    const where = names.slice(0, 2).join(', ') + (names.length > 2 ? '…' : '');
    moved = html`<button class="banner" data-act="open-kind" data-kind="placements">
      <span class="emo-s">📈</span>
      <span class="grow">
        <b>${money(Math.abs(M.saving), { unit: true })} ${M.saving > 0 ? 'placés' : 'retirés de tes placements'} en ${name}</b>
        <span>${where} · ${M.saving > 0 ? 'compté à part, pas dans tes dépenses' : 'compté à part, pas dans tes revenus'}</span>
      </span>
      ${icon('right', 18)}
    </button>`;
  }

  // ── Budget du mois en cours ──
  let budget = '';
  if (live && fc) {
    const over = fc.left < 0;
    const used = fc.budget > 0 ? fc.variableSpent / fc.budget : 1;
    budget = html`<section class="card">
      <div class="card-head">
        <h2>Reste à dépenser</h2>
        <button class="info-btn" data-act="info-budget" aria-label="Comment c’est calculé">${icon('info', 16)}</button>
      </div>
      <div class="big-row">
        <span class="big ${over ? 'bad' : ''}">${money(fc.left)}<span class="unit"> CHF</span></span>
        ${fc.daysLeft > 0 && !over ? html`<span class="muted">soit ${money(fc.perDay)} par jour jusqu’au ${dateShort(fc.until)}</span>` : ''}
        ${over ? html`<span class="tag bad">▲ budget dépassé</span>` : ''}
      </div>
      ${meter(fc.variableSpent, Math.max(fc.budget, fc.variableSpent, 1), { key: over ? 'bad' : used > 0.85 ? 'warn' : 'ink' })}
      <div class="meter-cap">
        <span>${money(fc.variableSpent)} dépensés hors charges fixes</span>
        <span>sur ${money(Math.max(0, fc.budget))}</span>
      </div>
      <button class="link" data-act="goal">${goal ? html`Objectif d’épargne : ${money(goal, { unit: true })} par mois · modifier` : 'Fixer un objectif d’épargne mensuel'}</button>
    </section>`;
  }

  // ── Rythme de dépense ──
  const cur = cumulative(M, day);
  let paceText;
  if (ref) {
    const usual = live ? ref.cum[day] : ref.expense;
    const diff = usual > 0 ? (cur[day] - usual) / usual : 0;
    const how = Math.abs(diff) < 0.03 ? 'comme d’habitude' : html`<b class="${diff > 0 ? 'bad' : 'good'}">${pct(Math.abs(diff))} de ${diff > 0 ? 'plus' : 'moins'}</b> que d’habitude`;
    paceText = live
      ? html`Au ${dateShort(stats.horizon)} : ${money(cur[day], { unit: true })} dépensés, ${how} à cette date (${money(usual)}).`
      : html`${money(M.expense, { unit: true })} dépensés, ${how} (${money(usual)}).`;
  } else {
    paceText = html`${money(cur[day], { unit: true })} dépensés. La comparaison apparaîtra dès qu’un mois complet précède celui-ci.`;
  }
  const pace = html`<section class="card">
    <div class="card-head"><h2>Rythme de dépense</h2></div>
    <p class="card-lead">${paceText}</p>
    ${ref ? legend([{ key: 'ink', label: monthLabel(ym), line: true }, { key: 'muted', label: `Mois habituel (${ref.months.length} derniers)`, line: true }]) : ''}
    ${chart((w) => paceChart(w, { ym, cur, ref: ref ? ref.cum : null, day }), 176)}
  </section>`;

  // ── Où part l'argent ──
  const rows = categoryRows(M, ref, catOf);
  const shown = ui.showAllCats ? rows : rows.slice(0, VISIBLE_CATS);
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.amount, r.usual || 0)));
  const natures = ['fixe', 'essentiel', 'envies', 'inconnu'].map((k) => ({ key: k, label: NATURES[k].label, value: Math.max(0, M.byNature[k]) })).filter((p) => p.value > 0);
  const natTotal = sum(natures, (p) => p.value) || 1;
  const where = html`<section class="card">
    <div class="card-head"><h2>Où part l’argent</h2></div>
    ${natures.length
      ? html`${segBar(natures)}
          <div class="nat-list">
            ${natures.map(
              (p) => html`<div class="nat">
                <i class="key-box bg-${p.key}"></i>
                <span class="grow">${p.label}</span>
                <span class="muted">${pct(p.value / natTotal)}</span>
                <b>${money(p.value)}</b>
              </div>`
            )}
          </div>`
      : html`<p class="muted">Aucune dépense ce mois-ci.</p>`}
    <div class="rows">
      ${shown.map(
        (r) => html`<button class="row" data-act="open-cat" data-cat="${r.id}">
          <span class="emo">${r.cat.emoji}</span>
          <span class="grow">
            <span class="row-top"><span class="name">${r.cat.name}</span><b>${money(r.amount)}</b></span>
            ${meter(Math.max(0, r.amount), scale, { key: r.cat.nature || 'inconnu', marker: r.usual })}
            <span class="row-sub">
              ${r.usual === null ? '' : html`<span>habituel ${money(r.usual)}</span>`}
              ${r.usual === null || (live && r.diff <= 0) ? '' : delta(r.diff, { base: r.usual })}
            </span>
          </span>
        </button>`
      )}
    </div>
    ${rows.length > VISIBLE_CATS
      ? html`<button class="link" data-act="toggle-cats">${ui.showAllCats ? 'Réduire' : `Voir les ${rows.length - VISIBLE_CATS} autres catégories`}</button>`
      : ''}
    ${ref ? html`<p class="foot">Le petit trait sur chaque barre marque ton niveau habituel (médiane des ${ref.months.length} derniers mois complets).</p>` : ''}
  </section>`;

  // ── À venir ce mois-ci ──
  let coming = '';
  if (live && fc && (fc.dueOut.length || fc.dueIn.length)) {
    const items = [...fc.dueOut, ...fc.dueIn].sort((a, b) => (a.date < b.date ? -1 : 1));
    coming = html`<section class="card">
      <div class="card-head"><h2>Attendu d’ici fin ${name}</h2></div>
      <div class="rows tight">
        ${items.map((u) => {
          const c = catOf(u.series.cat) || {};
          return html`<div class="row static">
            <span class="emo">${c.emoji}</span>
            <span class="grow">
              <span class="row-top"><span class="name">${u.series.name}</span><b class="${u.series.sign === '+' ? 'good' : ''}">${money(u.series.sign === '+' ? u.amount : -u.amount, { sign: true })}</b></span>
              <span class="row-sub"><span>${u.late ? 'attendu, pas encore vu' : `vers le ${dateShort(u.date)}`}</span></span>
            </span>
          </div>`;
        })}
      </div>
      <p class="foot">Encore ${money(fc.upcomingOut, { unit: true })} de charges récurrentes prévues ce mois.</p>
    </section>`;
  }

  // ── Placements : ce qui a quitté le compte sans être dépensé, à la fin du mois affiché ──
  let placed = '';
  if (pl.total > 0) {
    const active = pl.dests.filter((d) => d.net > 0);
    const total = (bal ? bal.balance : 0) + pl.total;
    const parts = [
      { key: 'ink', label: 'Sur le compte', value: Math.max(0, bal ? bal.balance : 0) },
      { key: 'placements', label: 'Placés', value: pl.total },
    ];
    const whole = sum(parts, (p) => p.value) || 1;
    const times = (d) => (d.count === 1 ? `un versement, le ${dateShort(d.first)}` : `${plural(d.count, 'mouvement')} · dernier le ${dateShort(d.last)}`);
    placed = html`<section class="card">
      <div class="card-head">
        <h2>Placements</h2>
        <button class="info-btn" data-act="info-placements" aria-label="Comment c’est calculé">${icon('info', 16)}</button>
      </div>
      <div class="big-row">
        <span class="big">${money(pl.total)}<span class="unit"> CHF</span></span>
        <span class="muted">${active.length === 1 ? 'placés' : `placés, à ${active.length} endroits`}</span>
      </div>
      ${active.length === 1
        ? html`<p class="card-lead">Chez ${active[0].name} : ${active[0].count === 1 ? `un versement, le ${dateFull(active[0].first)}.` : `${plural(active[0].count, 'mouvement')} depuis le ${dateFull(active[0].first)}, le dernier le ${dateShort(active[0].last)}.`}</p>`
        : html`<div class="rows tight">
            ${active.map(
              (d) => html`<button class="row" data-act="open-placement" data-q="${d.name}">
                <span class="emo">${(catOf(d.cat) || {}).emoji || '📈'}</span>
                <span class="grow">
                  <span class="row-top"><span class="name">${d.name}</span><b>${money(d.net)}</b></span>
                  <span class="row-sub"><span>${times(d)}</span></span>
                </span>
              </button>`
            )}
          </div>`}
      ${bal
        ? html`<div class="split-head"><span>Patrimoine estimé${live ? '' : ` à fin ${name}`}</span><b>${money(total, { unit: true })}</b></div>
            ${segBar(parts)}
            <div class="nat-list last">
              ${parts.map(
                (p) => html`<div class="nat">
                  <i class="key-box bg-${p.key}"></i>
                  <span class="grow">${p.label}</span>
                  <span class="muted">${pct(p.value / whole)}</span>
                  <b>${money(p.value)}</b>
                </div>`
              )}
            </div>`
        : ''}
      <p class="foot">Montants versés, sans la hausse ou la baisse de tes placements depuis.</p>
      <button class="link" data-act="open-placements">Voir les versements</button>
    </section>`;
  }

  // ── Coach ──
  const all = insightsFor(ym);
  const top = [...all.filter((i) => i.scope === 'mois').slice(0, 2), ...all.filter((i) => i.scope !== 'mois')].slice(0, 4);
  const coach = top.length
    ? html`<section class="card">
        <div class="card-head"><h2>Le coach</h2></div>
        <div class="insights">${top.map(insightCard)}</div>
        ${all.length > top.length ? html`<button class="link" data-act="all-insights">Voir les ${all.length} constats</button>` : ''}
      </section>`
    : '';

  return html`${banners()}${hero}${tiles}${moved}${budget}${pace}${where}${coming}${placed}${coach}
    <p class="foot center">Données jusqu’au ${dateNum(stats.horizon)} · ${plural(state.txs.length, 'transaction')}</p>`;
}

function shift(n) {
  const { months } = derived.stats;
  const next = addMonths(selectedMonth(), n);
  if (next < months[0] || next > months[months.length - 1]) return;
  ui.month = next === currentMonth() ? '' : next;
  ui.showAllCats = false;
}

export function top() {
  if (!state.txs.length) return html`<h1 class="title">Fourmi</h1>`;
  const { months } = derived.stats;
  const ym = selectedMonth();
  return html`<div class="month-nav">
    <button class="icon-btn" data-act="month-prev" aria-label="Mois précédent" ${ym <= months[0] ? html`disabled` : ''}>${icon('left')}</button>
    <button class="month-label" data-act="month-pick" aria-haspopup="dialog" aria-label="${monthLabel(ym)} : choisir un autre mois">${monthLabel(ym)}</button>
    <button class="icon-btn" data-act="month-next" aria-label="Mois suivant" ${ym >= months[months.length - 1] ? html`disabled` : ''}>${icon('right')}</button>
  </div>`;
}

/**
 * Calendrier des mois : une année à la fois, une pastille par mois (verte = épargne, rouge = déficit),
 * le montant en dessous pour ne pas dépendre de la seule couleur. Les flèches changent d'année.
 */
function monthSheet() {
  const { stats } = derived;
  const firstYear = +stats.months[0].slice(0, 4);
  const lastYear = +stats.months[stats.months.length - 1].slice(0, 4);
  const now = currentMonth();
  let year = +selectedMonth().slice(0, 4);
  const pick = (ym) => {
    ui.month = ym === now ? '' : ym;
    ui.showAllCats = false;
    closeSheet(true);
    return 'render';
  };
  openSheet({
    title: 'Choisir un mois',
    body: () => {
      const chosen = selectedMonth();
      const cells = Array.from({ length: 12 }, (_, i) => {
        const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
        const M = stats.byMonth.get(ym);
        // en cours : le mois n'est pas fini, son résultat ne dit encore rien ; vide : aucune écriture
        const state = !M ? 'none' : ym === now && M.partial ? 'live' : !M.txs.length ? 'empty' : M.net >= 0 ? 'good' : 'bad';
        return { ym, M, state };
      });
      const closed = cells.filter((c) => c.state === 'good' || c.state === 'bad');
      const up = closed.filter((c) => c.state === 'good').length;
      const total = sum(closed, (c) => c.M.net);
      const spoken = { good: 'épargne de', bad: 'déficit de' };
      return html`<div class="year-nav">
          <button class="icon-btn" data-act="year-prev" aria-label="Année précédente" ${year <= firstYear ? html`disabled` : ''}>${icon('left')}</button>
          <b class="year" aria-live="polite">${year}</b>
          <button class="icon-btn" data-act="year-next" aria-label="Année suivante" ${year >= lastYear ? html`disabled` : ''}>${icon('right')}</button>
        </div>
        <p class="year-sum">
          ${closed.length
            ? html`<b class="${total >= 0 ? 'good' : 'bad'}">${money(total, { sign: true, unit: true })}</b> sur ${plural(closed.length, 'mois', 'mois')} · ${up} en positif, ${closed.length - up} en déficit`
            : 'Aucun mois terminé cette année.'}
        </p>
        <div class="month-grid">
          ${cells.map(({ ym, M, state }) => {
            const label = `${monthLabel(ym)}${spoken[state] ? ` : ${spoken[state]} ${Math.abs(Math.round(M.net))} francs` : state === 'live' ? ' : mois en cours' : state === 'none' ? ' : pas de données' : ''}`;
            return html`<button class="mcell ${ym === chosen ? 'on' : ''}" data-act="pick-month" data-ym="${ym}" aria-label="${label}" ${ym === chosen ? html`aria-current="true"` : ''} ${state === 'none' ? html`disabled` : ''}>
              <span class="mname">${monthShort(ym)}</span>
              <i class="pastille ${state}"></i>
              <span class="mnet ${state}">${state === 'good' || state === 'bad' ? money(M.net, { sign: true }) : state === 'live' ? 'en cours' : state === 'empty' ? '0' : '–'}</span>
            </button>`;
          })}
        </div>
        <div class="legend month-legend">
          <span><i class="pastille good"></i>épargne</span>
          <span><i class="pastille bad"></i>déficit</span>
          <span><i class="pastille live"></i>en cours</span>
        </div>
        ${chosen !== now ? html`<button class="link" data-act="pick-now">Revenir au mois en cours</button>` : ''}`;
    },
    actions: {
      'year-prev': () => {
        if (year > firstYear) year--;
        refreshSheet();
      },
      'year-next': () => {
        if (year < lastYear) year++;
        refreshSheet();
      },
      'pick-month': (el) => pick(el.dataset.ym),
      'pick-now': () => pick(now),
    },
  });
}

function goalSheet() {
  const refNow = referenceFor(currentMonth());
  let value = state.settings.goal || '';
  openSheet({
    title: 'Objectif d’épargne',
    body: () => html`<p class="lead">Combien veux-tu mettre de côté chaque mois ? Ce montant est retiré de ton « reste à dépenser ».</p>
      ${refNow ? html`<p class="muted">Repère : ces derniers mois, tu as épargné ${money(refNow.net, { unit: true })} par mois (médiane) pour ${money(refNow.income, { unit: true })} de revenus.</p>` : ''}
      <label class="input-row">
        <input id="goal-input" type="number" inputmode="numeric" min="0" step="50" placeholder="0" value="${value}" data-input="goal-value" />
        <span>CHF / mois</span>
      </label>
      <div class="stack">
        <button class="btn primary" data-act="goal-save">Enregistrer</button>
      </div>`,
    actions: {
      'goal-value': (el) => {
        value = el.value;
      },
      'goal-save': async () => {
        await updateSettings({ goal: Math.max(0, Math.round(Number(value) || 0)) });
        closeSheet(true);
      },
    },
  });
}

export const actions = {
  import: () => pickFile(),
  tri: () => triExpress(),
  goal: goalSheet,
  'dismiss-install': () => updateSettings({ installHintDismissed: true }),
  'month-prev': () => (shift(-1), 'render'),
  'month-next': () => (shift(1), 'render'),
  'month-pick': monthSheet,
  'toggle-cats': () => ((ui.showAllCats = !ui.showAllCats), 'render'),
  'open-cat': (el) => go('transactions', { cat: el.dataset.cat, month: selectedMonth() }),
  'open-kind': (el) => go('transactions', { month: selectedMonth(), kind: el.dataset.kind }),
  'open-balance': () => go('analyse', { focus: 'solde' }),
  'open-placements': () => go('transactions', { kind: 'placements' }),
  'open-placement': (el) => go('transactions', { kind: 'placements', q: el.dataset.q }),
  'all-insights': () => go('analyse'),
  insight: (el) => {
    if (!el.dataset.view) return;
    go(el.dataset.view, el.dataset.params ? JSON.parse(el.dataset.params) : {});
  },
  'info-projection': () =>
    infoSheet('Épargne projetée', [
      'Tant que le mois n’est pas terminé, l’app estime où tu vas atterrir.',
      'Revenus attendus = ce que tu as déjà reçu + tes revenus réguliers pas encore arrivés (ton salaire, par exemple).',
      'Dépenses projetées = ce que tu as déjà dépensé + tes charges récurrentes encore à venir ce mois + ce que tu dépenses d’habitude (hors charges récurrentes) entre aujourd’hui et la fin du mois.',
      'C’est une estimation basée sur tes 6 derniers mois complets. Elle se précise à chaque import.',
    ]),
  'info-placements': () =>
    infoSheet('Placements', [
      'Un virement vers un courtier, un 3e pilier ou un compte d’épargne n’est ni une dépense ni un revenu : l’argent change seulement de poche. L’app le range dans « Épargne & placements » et le compte à part.',
      'Montant placé = tes versements, moins ce que tu as retiré. C’est ce que tu as mis, pas ce que ça vaut aujourd’hui : l’app ne lit que ton relevé bancaire et ne connaît pas la performance de tes placements.',
      'Patrimoine estimé = solde du compte + montant placé. Il ne comprend ni tes autres comptes ni ce que l’app ne voit pas passer.',
      'Un virement mal rangé ? Ouvre la transaction et choisis la catégorie « Épargne & placements » : il rejoint cette carte.',
    ]),
  'info-budget': () =>
    infoSheet('Reste à dépenser', [
      'C’est ce que tu peux encore dépenser ce mois sans toucher à ton objectif d’épargne.',
      'Calcul : revenus attendus − objectif d’épargne − charges récurrentes du mois (déjà payées et à venir) − dépenses courantes déjà faites.',
      'Divisé par le nombre de jours restants, cela donne ton budget par jour.',
      'Le nombre de jours part de la date de ta dernière transaction importée : importe régulièrement pour garder ce chiffre juste.',
    ]),
};

