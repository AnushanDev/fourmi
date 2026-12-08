// Parcours transverses : import d'un fichier, tri express, détail d'une transaction,
// sauvegarde / restauration, rappel hebdomadaire.

import { html, money, $ } from './dom.js';
import { icon } from './icons.js';
import { openSheet, closeSheet, refreshSheet, toast, confirmSheet } from './sheet.js';
import { go } from './nav.js';
import { state, derived, catOf, importCsv, setCategory, setRule, clearManual, makeBackup, markBackupDone, restoreBackup, updateSettings } from '../store.js';
import { decodeBytes, CsvFormatError } from '../core/csv.js';
import { checkBackup } from '../core/merge.js';
import { TYPE_LABELS } from '../core/merchant.js';
import { UNSORTED } from '../core/categories.js';
import { dateShort, dateFull, dateNum, todayIso } from '../core/dates.js';
import { num, plural } from '../core/fmt.js';

// ── Sélecteur de catégorie ──────────────────────────────────────────────────

const GROUPS = [
  { label: 'Charges fixes', test: (c) => c.kind === 'expense' && c.nature === 'fixe' },
  { label: 'Essentiel', test: (c) => c.kind === 'expense' && c.nature === 'essentiel' },
  { label: 'Envies', test: (c) => c.kind === 'expense' && c.nature === 'envies' },
  { label: 'Revenus', test: (c) => c.kind === 'income' },
  { label: 'Épargne et transferts', test: (c) => c.kind === 'saving' || c.kind === 'transfer' },
];

/** Grille de toutes les catégories ; chaque bouton porte data-act="pick-cat" data-cat="…". */
export function catGrid(selected = '') {
  return html`<div class="cat-grid">
    ${GROUPS.map((g) => {
      const cats = derived.cats.filter((c) => c.id !== UNSORTED && g.test(c));
      if (!cats.length) return '';
      return html`<h3 class="grid-h">${g.label}</h3>
        <div class="chips">
          ${cats.map(
            (c) => html`<button class="chip ${c.id === selected ? 'on' : ''}" data-act="pick-cat" data-cat="${c.id}">
              <span class="emo-s">${c.emoji}</span>${c.name}
            </button>`
          )}
        </div>`;
    })}
  </div>`;
}

// ── Import d'un fichier (CSV UBS ou sauvegarde) ─────────────────────────────

export function pickFile() {
  const input = $('#file-input');
  input.value = '';
  input.click();
}

export async function handleFile(file) {
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) return errorSheet('Fichier trop volumineux', 'Ce fichier dépasse 30 Mo : ce n’est sûrement pas un export de transactions.');
  let text;
  try {
    text = decodeBytes(await file.arrayBuffer());
  } catch {
    return errorSheet('Fichier illisible', 'Impossible de lire ce fichier. Réessaie de l’exporter depuis l’e-banking.');
  }
  if (text.replace(/^﻿/, '').trimStart().startsWith('{')) return restoreFlow(text);
  try {
    const summary = await importCsv(text, file.name);
    importResult(summary);
  } catch (e) {
    errorSheet(
      'Import impossible',
      e instanceof CsvFormatError
        ? e.message + ' Dans l’e-banking UBS : compte → Transactions → Exporter au format CSV.'
        : (e && e.message) || 'Erreur inattendue pendant l’import.'
    );
  }
}

function errorSheet(title, text) {
  openSheet({
    title,
    body: () => html`<p class="lead">${text}</p>
      <div class="stack"><button class="btn primary" data-act="sheet-close">Compris</button></div>`,
  });
}

function importResult(s) {
  const nothing = s.added === 0;
  openSheet({
    title: nothing ? 'Déjà à jour' : 'Import réussi',
    body: () => html`<div class="result">
        <div class="result-badge ${nothing ? '' : 'ok'}">${nothing ? icon('check', 30) : html`+${num(s.added)}`}</div>
        <p class="result-title">
          ${nothing
            ? html`Les ${num(s.known)} transactions de ce fichier étaient déjà là.`
            : html`${plural(s.added, 'nouvelle transaction', 'nouvelles transactions')}`}
        </p>
        ${nothing ? '' : html`<p class="muted">du ${dateShort(s.newFrom)} au ${dateShort(s.newTo)}</p>`}
      </div>
      <ul class="facts">
        ${s.known && !nothing ? html`<li>${icon('check', 18)}<span>${plural(s.known, 'doublon ignoré', 'doublons ignorés')} (déjà importés)</span></li>` : ''}
        ${s.check === 'ok' ? html`<li>${icon('check', 18)}<span>Fichier cohérent : solde initial + mouvements = solde final</span></li>` : ''}
        ${s.check === 'ecart' ? html`<li class="warn">${icon('alert', 18)}<span>Les soldes du fichier ne tombent pas juste : vérifie que l’export est complet.</span></li>` : ''}
        ${s.unreadable ? html`<li class="warn">${icon('alert', 18)}<span>${plural(s.unreadable, 'écriture non importée', 'écritures non importées')} : date illisible. Réexporte le fichier depuis l’e-banking.</span></li>` : ''}
        ${s.skipped ? html`<li>${icon('info', 18)}<span>${plural(s.skipped, 'ligne ignorée', 'lignes ignorées')} (sous-détails sans montant)</span></li>` : ''}
        ${typeof s.balance === 'number' ? html`<li>${icon('check', 18)}<span>Solde du compte : ${money(s.balance, { dec: 2, unit: true })}</span></li>` : ''}
      </ul>
      <div class="stack">
        ${derived.unsorted.length
          ? html`<button class="btn primary" data-act="tri">Classer ${plural(derived.unsorted.length, 'marchand')} (1 min)</button>`
          : ''}
        ${!state.settings.reminder.added ? html`<button class="btn ${derived.unsorted.length ? '' : 'primary'}" data-act="rappel">${icon('calendar', 18)} Programmer le rappel hebdomadaire</button>` : ''}
        <button class="btn ${derived.unsorted.length || !state.settings.reminder.added ? 'ghost' : 'primary'}" data-act="sheet-close">Voir mon tableau de bord</button>
      </div>`,
    actions: {
      tri: () => triExpress(),
      rappel: () => {
        closeSheet(true);
        go('reglages', { focus: 'rappel' });
      },
    },
    onClose: () => go('accueil'),
  });
}

// ── Tri express : une décision par marchand ─────────────────────────────────

export function triExpress() {
  const skipped = new Set();
  let done = 0;
  const total = derived.unsorted.length;
  const next = () => derived.unsorted.find((g) => !skipped.has(g.id));

  openSheet({
    title: 'Tri express',
    tall: true,
    body: () => {
      const g = next();
      if (!g) {
        return html`<div class="result">
            <div class="result-badge ok">${icon('check', 30)}</div>
            <p class="result-title">${done ? html`${plural(done, 'marchand classé', 'marchands classés')}` : 'Rien à classer'}</p>
            <p class="muted">L’app s’en souviendra pour les prochains imports.</p>
          </div>
          <div class="stack"><button class="btn primary" data-act="sheet-close">Terminer</button></div>`;
      }
      const sample = g.txs[0];
      return html`<p class="muted small">Encore ${plural(derived.unsorted.length - skipped.size, 'marchand')} sur ${total}</p>
        <div class="tri-card">
          <div class="tri-name">${g.name}</div>
          <div class="tri-meta">
            ${g.sign === '-' ? 'Dépensé' : 'Reçu'} : ${money(g.total, { dec: 2, unit: true })} · ${plural(g.count, 'transaction')}
          </div>
          <div class="tri-meta">Dernière le ${dateShort(sample.date)}${sample.x.place ? html` · ${sample.x.place}` : ''}</div>
          <div class="tri-raw">${sample.d1}</div>
        </div>
        <p class="grid-lead">Où ranger ce marchand ?</p>
        ${catGrid()}
        <div class="stack"><button class="btn ghost" data-act="tri-skip">Passer</button></div>`;
    },
    actions: {
      'pick-cat': async (el) => {
        const g = next();
        if (!g) return;
        done++;
        await setRule(g.id, el.dataset.cat);
        refreshSheet();
        $('.sheet-body').scrollTop = 0;
      },
      'tri-skip': () => {
        const g = next();
        if (g) skipped.add(g.id);
        refreshSheet();
        $('.sheet-body').scrollTop = 0;
      },
    },
  });
}

// ── Détail d'une transaction ────────────────────────────────────────────────

export function txSheet(id) {
  let picking = false;
  let whole = true;
  const find = () => state.txs.find((t) => t.id === id);

  openSheet({
    title: 'Transaction',
    tall: true,
    body: () => {
      const t = find();
      if (!t) return html`<p class="lead">Transaction introuvable.</p>`;
      const cat = catOf(t.c) || {};
      const same = state.txs.filter((o) => o.x.key === t.x.key && o.amount < 0 === t.amount < 0).length;
      const src = { manuel: 'choisie à la main', regle: 'règle que tu as créée', auto: 'reconnue automatiquement', aucune: 'pas encore classée' }[t.src];
      return html`<div class="tx-head">
          <div class="emo big">${cat.emoji || '❓'}</div>
          <div class="tx-name">${t.x.name}</div>
          <div class="tx-amount ${t.amount > 0 ? 'pos' : ''}">${money(t.amount, { dec: 2, sign: true, unit: true })}</div>
          <div class="muted">${dateFull(t.date)}${t.time ? ' · ' + t.time.slice(0, 5) : ''}</div>
        </div>

        <button class="field" data-act="toggle-pick" aria-expanded="${picking}">
          <span class="field-label">Catégorie</span>
          <span class="field-value">${cat.emoji} ${cat.name}</span>
          <span class="field-hint">${src}</span>
          ${icon(picking ? 'close' : 'down', 18)}
        </button>
        ${picking
          ? html`<label class="check">
                <input type="checkbox" data-change="toggle-whole" ${whole ? html`checked` : ''} />
                <span>Appliquer à tout « ${t.x.name} » (${plural(same, 'transaction')}) et aux prochains imports</span>
              </label>
              ${catGrid(t.c)}`
          : ''}
        ${t.src === 'manuel' && !picking ? html`<button class="link" data-act="tx-auto">Revenir à la catégorie automatique</button>` : ''}

        <dl class="details">
          <div><dt>Type</dt><dd>${TYPE_LABELS[t.x.type] || t.x.type}</dd></div>
          ${t.x.place ? html`<div><dt>Lieu</dt><dd>${t.x.place}</dd></div>` : ''}
          ${t.x.memo ? html`<div><dt>Motif</dt><dd>${t.x.memo}</dd></div>` : ''}
          ${t.x.fx ? html`<div><dt>Montant d’origine</dt><dd>${num(t.x.fx.amount, 2)} ${t.x.fx.currency}${t.x.fx.rate ? html` · taux ${t.x.fx.rate}` : ''}</dd></div>` : ''}
          ${t.x.fee ? html`<div><dt>Frais inclus</dt><dd class="bad">${num(t.x.fee, 2)} CHF${t.x.feeLabel ? html` · ${t.x.feeLabel}` : ''}</dd></div>` : ''}
          ${t.booked && t.booked !== t.date ? html`<div><dt>Comptabilisée le</dt><dd>${dateNum(t.booked)}</dd></div>` : ''}
          ${typeof t.balance === 'number' ? html`<div><dt>Solde après</dt><dd>${money(t.balance, { dec: 2, unit: true })}</dd></div>` : ''}
          <div><dt>Libellé bancaire</dt><dd class="mono">${t.d1}${t.d2 ? html`<br />${t.d2}` : ''}</dd></div>
          <div><dt>N° de transaction</dt><dd class="mono">${t.id}</dd></div>
        </dl>
        <div class="stack">
          <button class="btn ghost" data-act="tx-merchant">Toutes les transactions « ${t.x.name} »</button>
        </div>`;
    },
    actions: {
      'toggle-pick': () => {
        picking = !picking;
        refreshSheet();
      },
      'toggle-whole': (el) => {
        whole = el.checked;
      },
      'pick-cat': async (el) => {
        const t = find();
        await setCategory(id, el.dataset.cat, whole);
        picking = false;
        refreshSheet();
        const cat = catOf(el.dataset.cat);
        toast(whole ? `« ${t.x.name} » → ${cat.name}` : `Classée dans ${cat.name}`);
      },
      'tx-auto': async () => {
        await clearManual(id);
        refreshSheet();
      },
      'tx-merchant': () => {
        const t = find();
        closeSheet(true);
        go('transactions', { q: t.x.name });
      },
    },
  });
}

// ── Sauvegarde complète ─────────────────────────────────────────────────────

export async function exportBackup() {
  const name = `fourmi-sauvegarde-${todayIso()}.json`;
  const data = JSON.stringify(makeBackup());
  const file = new File([data], name, { type: 'application/json' });
  // Sur iPhone : feuille de partage → « Enregistrer dans Fichiers » ou AirDrop vers le nouveau téléphone.
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Sauvegarde Fourmi' });
      await markBackupDone();
      toast('Sauvegarde exportée');
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  await markBackupDone();
  toast('Sauvegarde téléchargée');
}

async function restoreFlow(text) {
  let obj;
  try {
    obj = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return errorSheet('Sauvegarde illisible', 'Ce fichier JSON est incomplet ou endommagé.');
  }
  const problem = checkBackup(obj);
  if (problem) return errorSheet('Restauration impossible', problem);
  const when = obj.exportedAt ? dateFull(String(obj.exportedAt).slice(0, 10)) : 'date inconnue';
  const ok = await confirmSheet({
    title: 'Restaurer cette sauvegarde ?',
    text: `Sauvegarde du ${when} : ${plural(obj.txs.length, 'transaction')}. ${
      state.txs.length
        ? `Elle remplacera entièrement les ${num(state.txs.length)} transactions, catégories et réglages actuels de cet appareil.`
        : 'Tes catégories, règles et réglages seront restaurés avec.'
    }`,
    yes: 'Restaurer',
    danger: state.txs.length > 0,
  });
  if (!ok) return;
  try {
    const res = await restoreBackup(obj);
    toast(`${plural(res.count, 'transaction restaurée', 'transactions restaurées')}`);
    go('accueil');
  } catch (e) {
    errorSheet('Restauration impossible', (e && e.message) || 'Erreur inattendue.');
  }
}

// ── Rappel hebdomadaire ─────────────────────────────────────────────────────

export const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Fichier calendrier statique correspondant au jour et à l'heure choisis. */
export const reminderHref = () => {
  const { day, hour } = state.settings.reminder;
  return `ics/rappel-${day}-${String(hour).padStart(2, '0')}.ics`;
};

export const markReminderAdded = () => updateSettings({ reminder: { ...state.settings.reminder, added: true } });

// ── Explications ────────────────────────────────────────────────────────────

export function infoSheet(title, paragraphs) {
  openSheet({
    title,
    body: () => html`${paragraphs.map((p) => html`<p class="lead">${p}</p>`)}
      <div class="stack"><button class="btn primary" data-act="sheet-close">Compris</button></div>`,
  });
}

