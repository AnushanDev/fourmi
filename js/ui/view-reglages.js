// Réglages : données, rappel, objectif, catégories, apparence.

import { html, money, $, isIOS, isStandalone } from './dom.js';
import { icon } from './icons.js';
import { pickFile, exportBackup, reminderHref, markReminderAdded, DAYS, catGrid } from './flows.js';
import { openSheet, closeSheet, refreshSheet, toast, confirmSheet } from './sheet.js';
import { state, derived, catOf, updateSettings, deleteRule, setRule, saveCategory, deleteCategory, resetCategory, wipeAll, daysSinceImport } from '../store.js';
import { NATURES, UNSORTED } from '../core/categories.js';
import { dateShort, dateNum } from '../core/dates.js';
import { num, plural } from '../core/fmt.js';
import { stripAccents } from '../core/text.js';
import { VERSION } from '../version.js';

const KIND_LABELS = { expense: 'Dépense', income: 'Revenu', saving: 'Épargne', transfer: 'Transfert (ignoré)' };

const item = (act, ico, title, sub, extra = '') => html`<button class="row" data-act="${act}">
  <span class="emo plain">${ico}</span>
  <span class="grow"><span class="row-top"><span class="name">${title}</span>${extra}</span>${sub ? html`<span class="row-sub"><span>${sub}</span></span>` : ''}</span>
  ${icon('right', 18)}
</button>`;

export function render() {
  const s = state.settings;
  const age = daysSinceImport();
  const lastImport = state.imports[0];
  const nRules = Object.keys(state.rules).length;

  return html`<section class="card">
      <div class="card-head"><h2>Mes données</h2></div>
      <div class="rows">
        ${item('import', icon('import'), 'Importer un fichier CSV', lastImport ? `Dernier import ${age === 0 ? 'aujourd’hui' : `il y a ${plural(age, 'jour')}`}` : 'Export UBS e-banking')}
        ${item('backup', icon('upload'), 'Exporter une sauvegarde', s.lastBackup ? `Dernière le ${dateNum(s.lastBackup.slice(0, 10))}` : 'Jamais sauvegardé pour l’instant')}
        ${item('import', icon('download'), 'Restaurer une sauvegarde', 'Pour changer de téléphone')}
        ${state.imports.length ? item('history', icon('list'), 'Historique des imports', plural(state.imports.length, 'import')) : ''}
      </div>
      <p class="foot">${plural(state.txs.length, 'transaction')} sur cet appareil${derived.stats.first ? html`, du ${dateNum(derived.stats.first)} au ${dateNum(derived.stats.horizon)}` : ''}. Rien ne quitte ton téléphone.</p>
    </section>

    <section class="card" id="rappel">
      <div class="card-head"><h2>Rappel hebdomadaire</h2>${s.reminder.added ? html`<span class="tag good">✓ ajouté</span>` : ''}</div>
      <p class="card-lead">Un événement récurrent dans ton calendrier, avec alerte, pour penser à importer tes transactions.</p>
      <div class="selects two">
        <select data-change="rem-day" aria-label="Jour du rappel">
          ${DAYS.map((d, i) => html`<option value="${i}" ${i === s.reminder.day ? html`selected` : ''}>Chaque ${d}</option>`)}
        </select>
        <select data-change="rem-hour" aria-label="Heure du rappel">
          ${Array.from({ length: 18 }, (_, i) => i + 6).map((h) => html`<option value="${h}" ${h === s.reminder.hour ? html`selected` : ''}>à ${h} h 00</option>`)}
        </select>
      </div>
      <div class="stack">
        <a class="btn primary" href="${reminderHref()}" target="_blank" rel="noopener" data-act="rem-add">${icon('calendar', 18)} Ajouter à mon calendrier</a>
      </div>
      <p class="foot">Sur iPhone, une fiche s’ouvre : touche « Ajouter au calendrier ». Changer le jour ou l’heure puis rajouter remplace l’ancien rappel. Si rien ne s’ouvre, crée à la main un événement hebdomadaire « Importer mes transactions ».</p>
    </section>

    <section class="card">
      <div class="card-head"><h2>Budget</h2></div>
      <div class="rows">
        ${item('goal', '🎯', 'Objectif d’épargne mensuel', s.goal ? '' : 'Aucun objectif fixé', s.goal ? html`<b>${money(s.goal, { unit: true })}</b>` : '')}
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Catégorisation</h2></div>
      <div class="rows">
        ${item('cats', '🏷️', 'Catégories', `${derived.cats.length - 1} catégories · fixe, essentiel ou envie`)}
        ${item('rules', '🧠', 'Règles apprises', nRules ? plural(nRules, 'marchand mémorisé', 'marchands mémorisés') : 'Aucune pour l’instant')}
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Apparence</h2></div>
      <div class="segmented" role="group" aria-label="Thème">
        ${[['auto', 'Automatique'], ['clair', 'Clair'], ['sombre', 'Sombre']].map(([v, l]) => html`<button class="${s.theme === v ? 'on' : ''}" data-act="theme" data-v="${v}">${l}</button>`)}
      </div>
      <label class="check">
        <input type="checkbox" data-change="discret" ${s.discret ? html`checked` : ''} />
        <span>Masquer les montants (pratique dans le train)</span>
      </label>
    </section>

    ${isIOS() && !isStandalone()
      ? html`<section class="card">
          <div class="card-head"><h2>Installer sur l’écran d’accueil</h2></div>
          <p class="card-lead">Dans Safari : ${icon('share', 16)} Partager → « Sur l’écran d’accueil ». L’app s’ouvre alors en plein écran et fonctionne hors ligne.</p>
          <p class="foot">Safari et l’app installée ont chacun leur stockage. Après l’installation, importe ton CSV (ou une sauvegarde) depuis l’app installée.</p>
        </section>`
      : ''}

    <section class="card">
      <div class="card-head"><h2>À propos</h2></div>
      <p class="card-lead">Fourmi ${VERSION}. Base de données locale (IndexedDB), aucun compte, aucun serveur, aucun traceur. La politique de sécurité de la page interdit toute connexion vers l’extérieur.</p>
      <div class="rows">
        ${item('update', icon('repeat'), 'Rechercher une mise à jour', 'Recharge la dernière version de l’app')}
        ${item('wipe', icon('trash'), 'Effacer toutes mes données', 'Sur cet appareil uniquement')}
      </div>
    </section>`;
}

// ── Catégories ──────────────────────────────────────────────────────────────

function catsSheet() {
  openSheet({
    title: 'Catégories',
    tall: true,
    body: () => html`<p class="muted">La nature d’une catégorie (fixe, essentiel, envie) pilote toutes les analyses. Ajuste-la à ta réalité.</p>
      <div class="rows">
        ${derived.cats
          .filter((c) => c.id !== UNSORTED)
          .map(
            (c) => html`<button class="row" data-act="cat-edit" data-id="${c.id}">
              <span class="emo">${c.emoji}</span>
              <span class="grow">
                <span class="row-top"><span class="name">${c.name}</span></span>
                <span class="row-sub"><span>${c.kind === 'expense' ? NATURES[c.nature].label : KIND_LABELS[c.kind]}${c.builtin ? '' : ' · ajoutée par toi'}</span></span>
              </span>
              ${icon('right', 18)}
            </button>`
          )}
      </div>
      <div class="stack"><button class="btn primary" data-act="cat-new">${icon('plus', 18)} Nouvelle catégorie</button></div>`,
    actions: {
      'cat-edit': (el) => catEditSheet(el.dataset.id),
      'cat-new': () => catEditSheet(''),
    },
  });
}

function catEditSheet(id) {
  const existing = id ? catOf(id) : null;
  const draft = existing ? { ...existing } : { id: '', name: '', emoji: '🏷️', kind: 'expense', nature: 'envies' };
  const edited = existing && existing.builtin && state.catEdits[id];
  openSheet({
    title: existing ? 'Modifier la catégorie' : 'Nouvelle catégorie',
    tall: true,
    body: () => html`<div class="form">
        <label class="input-row"><span>Icône</span><input type="text" maxlength="4" value="${draft.emoji}" data-input="cat-emoji" class="emoji-input" aria-label="Emoji" /></label>
        <label class="input-row"><span>Nom</span><input type="text" maxlength="40" value="${draft.name}" data-input="cat-name" placeholder="Ex. Animaux" /></label>
      </div>
      ${existing
        ? ''
        : html`<h3 class="grid-h">Type</h3>
            <div class="segmented wrap">
              ${Object.entries(KIND_LABELS).map(([k, l]) => html`<button class="${draft.kind === k ? 'on' : ''}" data-act="cat-kind" data-v="${k}">${l}</button>`)}
            </div>`}
      ${draft.kind === 'expense'
        ? html`<h3 class="grid-h">Nature</h3>
            <div class="choices">
              ${['fixe', 'essentiel', 'envies'].map(
                (n) => html`<button class="choice ${draft.nature === n ? 'on' : ''}" data-act="cat-nature" data-v="${n}">
                  <i class="key-box bg-${n}"></i>
                  <span class="grow"><b>${NATURES[n].label}</b><span>${NATURES[n].hint}</span></span>
                  ${draft.nature === n ? icon('check', 18) : ''}
                </button>`
              )}
            </div>`
        : ''}
      <div class="stack">
        <button class="btn primary" data-act="cat-save">Enregistrer</button>
        ${edited ? html`<button class="btn ghost" data-act="cat-reset">Rétablir les valeurs d’origine</button>` : ''}
        ${existing && !existing.builtin ? html`<button class="btn ghost danger-text" data-act="cat-delete">Supprimer cette catégorie</button>` : ''}
        <button class="btn ghost" data-act="cat-back">Retour</button>
      </div>`,
    actions: {
      'cat-emoji': (el) => {
        draft.emoji = el.value;
      },
      'cat-name': (el) => {
        draft.name = el.value;
      },
      'cat-kind': (el) => {
        draft.kind = el.dataset.v;
        refreshSheet();
      },
      'cat-nature': (el) => {
        draft.nature = el.dataset.v;
        refreshSheet();
      },
      'cat-save': async () => {
        const name = draft.name.trim();
        if (!name) return toast('Donne un nom à la catégorie', 'bad');
        const cat = { id: draft.id, name, emoji: draft.emoji.trim() || '🏷️', kind: draft.kind };
        if (cat.kind === 'expense') cat.nature = draft.nature || 'envies';
        if (!cat.id) {
          const slug = stripAccents(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'categorie';
          let candidate = 'perso-' + slug;
          for (let i = 2; catOf(candidate); i++) candidate = `perso-${slug}-${i}`;
          cat.id = candidate;
        }
        await saveCategory(cat);
        toast('Catégorie enregistrée');
        catsSheet();
      },
      'cat-reset': async () => {
        await resetCategory(id);
        catsSheet();
      },
      'cat-delete': async () => {
        const used = state.txs.filter((t) => t.c === id).length;
        const ok = await confirmSheet({
          title: 'Supprimer la catégorie ?',
          text: used ? `${plural(used, 'transaction')} repasseront en catégorisation automatique.` : 'Aucune transaction ne l’utilise.',
          yes: 'Supprimer',
          danger: true,
        });
        if (ok) await deleteCategory(id);
        catsSheet();
      },
      'cat-back': () => catsSheet(),
    },
  });
}

// ── Règles apprises ─────────────────────────────────────────────────────────

function rulesSheet() {
  let editing = '';
  openSheet({
    title: 'Règles apprises',
    tall: true,
    body: () => {
      const ids = Object.keys(state.rules).sort((a, b) => a.slice(1).localeCompare(b.slice(1)));
      if (!ids.length) {
        return html`<p class="lead">Aucune règle pour l’instant.</p>
          <p class="muted">Quand tu changes la catégorie d’une transaction « pour tout le marchand », l’app s’en souvient ici et l’applique aux prochains imports.</p>`;
      }
      return html`<p class="muted">Ces marchands sont toujours rangés dans la catégorie que tu as choisie.</p>
        <div class="rows">
          ${ids.map((id) => {
            const c = catOf(state.rules[id]) || { emoji: '❓', name: 'Catégorie supprimée' };
            const n = state.txs.filter((t) => (t.amount < 0 ? '-' : '+') + t.x.key === id).length;
            return html`<div class="row static">
                <span class="emo">${c.emoji}</span>
                <span class="grow">
                  <span class="row-top"><span class="name">${id.slice(1)}</span></span>
                  <span class="row-sub"><span>${id[0] === '-' ? 'Sorties' : 'Entrées'} → ${c.name} · ${plural(n, 'transaction')}</span></span>
                </span>
                <button class="icon-btn" data-act="rule-edit" data-id="${id}" aria-label="Changer la catégorie">${icon('filter', 18)}</button>
                <button class="icon-btn" data-act="rule-del" data-id="${id}" aria-label="Supprimer la règle">${icon('trash', 18)}</button>
              </div>
              ${editing === id ? catGrid(state.rules[id]) : ''}`;
          })}
        </div>`;
    },
    actions: {
      'rule-edit': (el) => {
        editing = editing === el.dataset.id ? '' : el.dataset.id;
        refreshSheet();
      },
      'pick-cat': async (el) => {
        if (!editing) return;
        await setRule(editing, el.dataset.cat);
        editing = '';
        refreshSheet();
      },
      'rule-del': async (el) => {
        await deleteRule(el.dataset.id);
        refreshSheet();
        toast('Règle supprimée');
      },
    },
  });
}

function historySheet() {
  openSheet({
    title: 'Historique des imports',
    tall: true,
    body: () => html`<div class="rows">
      ${state.imports.map(
        (i) => html`<div class="row static">
          <span class="emo plain">${icon('import')}</span>
          <span class="grow">
            <span class="row-top"><span class="name">${new Date(i.at).toLocaleDateString('fr-CH', { day: 'numeric', month: 'long', year: 'numeric' })}</span><b>+${num(i.added)}</b></span>
            <span class="row-sub"><span>${i.from ? `du ${dateShort(i.from)} au ${dateShort(i.to)}` : ''} · ${plural(i.known, 'doublon ignoré', 'doublons ignorés')}</span></span>
          </span>
        </div>`
      )}
    </div>`,
  });
}

function goalSheet() {
  let value = state.settings.goal || '';
  openSheet({
    title: 'Objectif d’épargne',
    body: () => html`<p class="lead">Combien veux-tu mettre de côté chaque mois ? Ce montant est retiré de ton « reste à dépenser ».</p>
      <label class="input-row">
        <input type="number" inputmode="numeric" min="0" step="50" placeholder="0" value="${value}" data-input="goal-value" />
        <span>CHF / mois</span>
      </label>
      <div class="stack"><button class="btn primary" data-act="goal-save">Enregistrer</button></div>`,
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

async function checkUpdate() {
  toast('Recherche d’une mise à jour…');
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    }
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
  } catch {
    /* hors ligne : on recharge quand même */
  }
  location.reload();
}

export const actions = {
  import: () => pickFile(),
  backup: () => exportBackup(),
  history: historySheet,
  goal: goalSheet,
  cats: catsSheet,
  rules: rulesSheet,
  update: checkUpdate,
  theme: (el) => updateSettings({ theme: el.dataset.v }),
  discret: (el) => updateSettings({ discret: el.checked }),
  'rem-day': (el) => updateSettings({ reminder: { ...state.settings.reminder, day: +el.value, added: false } }),
  'rem-hour': (el) => updateSettings({ reminder: { ...state.settings.reminder, hour: +el.value, added: false } }),
  // Lien normal vers le fichier .ics : on laisse le navigateur l'ouvrir, on note juste que c'est fait.
  'rem-add': () => {
    setTimeout(markReminderAdded, 800);
    return 'default';
  },
  wipe: async () => {
    const ok = await confirmSheet({
      title: 'Tout effacer ?',
      text: `Les ${num(state.txs.length)} transactions, tes catégories, règles et réglages seront supprimés de cet appareil. Exporte une sauvegarde avant si tu veux pouvoir revenir en arrière.`,
      yes: 'Tout effacer définitivement',
      danger: true,
    });
    if (!ok) return;
    await wipeAll();
    toast('Données effacées');
  },
};

export function after() {
  if (location.hash.includes('focus=rappel')) {
    const el = $('#rappel');
    if (el) el.scrollIntoView({ block: 'start' });
  }
}

export const top = () => html`<h1 class="title">Réglages</h1>`;
