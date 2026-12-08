// Point d'entrée : démarrage, navigation, rendu, gestes et installation hors ligne.

import { html, $, isStandalone } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { ui, readHash } from './ui/nav.js';
import { mountCharts, bindCharts } from './ui/charts.js';
import { closeSheet, sheetActions, sheetOpen } from './ui/sheet.js';
import { pickFile, handleFile } from './ui/flows.js';
import * as accueil from './ui/view-accueil.js';
import * as transactions from './ui/view-transactions.js';
import * as recurrents from './ui/view-recurrents.js';
import * as analyse from './ui/view-analyse.js';
import * as reglages from './ui/view-reglages.js';
import { state, subscribe, load, updateSettings } from './store.js';
import { persist } from './db.js';

const VIEWS = { accueil, transactions, recurrents, analyse, reglages };
const TABS = [
  { view: 'accueil', label: 'Accueil', ico: 'home' },
  { view: 'transactions', label: 'Transactions', ico: 'list' },
  null, // bouton Importer, au centre
  { view: 'recurrents', label: 'Récurrents', ico: 'repeat' },
  { view: 'analyse', label: 'Analyse', ico: 'chart' },
];

// ── Rendu ───────────────────────────────────────────────────────────────────

function applyTheme() {
  const { theme, discret } = state.settings;
  const root = document.documentElement;
  if (theme === 'clair') root.dataset.theme = 'light';
  else if (theme === 'sombre') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  document.body.classList.toggle('discret', !!discret);
}

function render() {
  if (!state.ready) return;
  applyTheme();
  const view = VIEWS[ui.view] || accueil;
  const hasData = state.txs.length > 0;

  $('#topbar').innerHTML = html`<div class="bar">
    <div class="bar-main">${view.top()}</div>
    <div class="bar-actions">
      ${hasData
        ? html`<button class="icon-btn" data-act="toggle-discret" aria-pressed="${!!state.settings.discret}" aria-label="${state.settings.discret ? 'Afficher les montants' : 'Masquer les montants'}">${icon(state.settings.discret ? 'eyeOff' : 'eye')}</button>`
        : ''}
      <a class="icon-btn ${ui.view === 'reglages' ? 'on' : ''}" href="${ui.view === 'reglages' ? '#/accueil' : '#/reglages'}" aria-label="${ui.view === 'reglages' ? 'Fermer les réglages' : 'Réglages'}">${icon(ui.view === 'reglages' ? 'close' : 'gear')}</a>
    </div>
  </div>`.toString();

  $('#view').innerHTML = state.error
    ? html`<div class="empty">
        <p class="lead center">Le stockage local est indisponible.</p>
        <p class="muted center">${state.error}</p>
        <p class="muted center">Quitte la navigation privée, ou ouvre l’app depuis l’icône de l’écran d’accueil.</p>
      </div>`.toString()
    : view.render().toString();

  $('#tabbar').innerHTML = html`${TABS.map((t) =>
    t
      ? html`<a class="tab ${ui.view === t.view ? 'on' : ''}" href="#/${t.view}" ${ui.view === t.view ? html`aria-current="page"` : ''}>${icon(t.ico, 24)}<span>${t.label}</span></a>`
      : html`<button class="tab tab-import" data-act="import" aria-label="Importer un fichier CSV"><span class="fab">${icon('import', 24)}</span><span>Importer</span></button>`
  )}`.toString();

  mountCharts($('#view'));
  if (view.after) view.after();
}

// ── Actions ─────────────────────────────────────────────────────────────────

const globalActions = {
  import: () => pickFile(),
  'sheet-close': () => closeSheet(),
  'toggle-discret': () => updateSettings({ discret: !state.settings.discret }),
};

function dispatch(name, el, event) {
  const inSheet = !!el.closest('#sheet-root');
  const view = VIEWS[ui.view] || accueil;
  const handler = (inSheet && sheetActions()[name]) || (!inSheet && view.actions && view.actions[name]) || globalActions[name];
  if (!handler) return;
  const res = handler(el, event);
  if (res === 'render') render();
  else if (res !== 'default' && event.type === 'click' && el.tagName === 'A') event.preventDefault();
}

document.addEventListener('click', (e) => {
  const el = e.target instanceof Element ? e.target.closest('[data-act]') : null;
  if (el && !el.disabled) dispatch(el.dataset.act, el, e);
});
document.addEventListener('input', (e) => {
  const el = e.target instanceof Element ? e.target.closest('[data-input]') : null;
  if (el) dispatch(el.dataset.input, el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target instanceof Element ? e.target.closest('[data-change]') : null;
  if (el) dispatch(el.dataset.change, el, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheetOpen()) closeSheet();
});

// ── Fichiers : sélecteur et glisser-déposer ─────────────────────────────────

$('#file-input').addEventListener('change', (e) => handleFile(e.target.files[0]));

let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  document.body.classList.add('dragging');
});
window.addEventListener('dragover', (e) => {
  if (hasFiles(e)) e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) document.body.classList.remove('dragging');
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  handleFile(e.dataTransfer.files[0]);
});

// ── Balayage horizontal sur l'accueil : mois précédent / suivant ────────────

let swipe = null;
document.addEventListener(
  'touchstart',
  (e) => {
    swipe = null;
    if (ui.view !== 'accueil' || sheetOpen() || e.touches.length !== 1) return;
    if (e.target instanceof Element && e.target.closest('.chart, select, input, .table-wrap')) return;
    swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  },
  { passive: true }
);
document.addEventListener(
  'touchend',
  (e) => {
    if (!swipe) return;
    const dx = e.changedTouches[0].clientX - swipe.x;
    const dy = e.changedTouches[0].clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
    const res = accueil.actions[dx > 0 ? 'month-prev' : 'month-next']();
    if (res === 'render') render();
  },
  { passive: true }
);

// ── Navigation ──────────────────────────────────────────────────────────────

let lastView = '';
function onRoute() {
  readHash();
  if (sheetOpen()) closeSheet(true);
  render();
  if (ui.view !== lastView) {
    window.scrollTo(0, 0);
    lastView = ui.view;
  }
  // #/vue?focus=id : amène directement sur une carte précise de la vue.
  const target = ui.focus ? document.getElementById(ui.focus) : null;
  if (target) target.scrollIntoView({ block: 'start' });
}
window.addEventListener('hashchange', onRoute);

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => mountCharts(), 120);
});

// ── Hors ligne ──────────────────────────────────────────────────────────────

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  try {
    await navigator.serviceWorker.register('sw.js');
    const reg = await navigator.serviceWorker.ready;
    // On confie au service worker la liste exacte des fichiers réellement chargés :
    // pas de liste à maintenir à la main, et l'app marche hors ligne dès la première visite.
    const urls = performance
      .getEntriesByType('resource')
      .map((r) => r.name)
      .filter((u) => u.startsWith(location.origin) && !u.includes('/ics/'));
    reg.active && reg.active.postMessage({ type: 'precache', urls: [location.href.split('#')[0], ...urls] });
  } catch {
    /* l'app fonctionne aussi sans, simplement pas hors ligne */
  }
}

// ── Démarrage ───────────────────────────────────────────────────────────────

bindCharts();
subscribe(render);
readHash();
lastView = ui.view;
load().then(() => {
  document.body.classList.add('ready');
  if (isStandalone()) persist();
});
registerServiceWorker();
