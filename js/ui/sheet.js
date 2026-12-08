// Feuilles modales (montent du bas de l'écran) et messages éphémères.

import { html, $ } from './dom.js';
import { icon } from './icons.js';
import { mountCharts } from './charts.js';

let current = null; // { el, actions, onClose }

export const sheetActions = () => (current ? current.actions : {});
export const sheetOpen = () => !!current;

/**
 * @param {object} o
 * @param {string} o.title
 * @param {() => Safe} o.body  rendu du contenu (rappelé par `refreshSheet`)
 * @param {Record<string, Function>} [o.actions]  gestionnaires des [data-act] du contenu
 * @param {boolean} [o.tall]  occupe presque tout l'écran
 */
export function openSheet({ title, body, actions = {}, onClose = null, tall = false }) {
  closeSheet(true);
  const root = $('#sheet-root');
  root.innerHTML = html`<div class="backdrop" data-act="sheet-close"></div>
    <section class="sheet ${tall ? 'tall' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
      <header class="sheet-head">
        <h2>${title}</h2>
        <button class="icon-btn" data-act="sheet-close" aria-label="Fermer">${icon('close')}</button>
      </header>
      <div class="sheet-body"></div>
    </section>`.toString();
  current = { el: root, body, actions, onClose };
  refreshSheet();
  document.body.classList.add('sheet-on');
  requestAnimationFrame(() => root.classList.add('in'));
}

export function refreshSheet() {
  if (!current) return;
  const box = $('.sheet-body', current.el);
  const top = box.scrollTop;
  box.innerHTML = current.body().toString();
  box.scrollTop = top;
  mountCharts(box);
}

export function closeSheet(silent = false) {
  if (!current) return;
  const { el, onClose } = current;
  current = null;
  el.classList.remove('in');
  el.innerHTML = '';
  document.body.classList.remove('sheet-on');
  if (!silent && onClose) onClose();
}

let toastTimer = 0;
export function toast(message, tone = '') {
  const root = $('#toast-root');
  root.textContent = '';
  const el = document.createElement('div');
  el.className = 'toast ' + tone;
  el.setAttribute('role', 'status');
  el.textContent = message;
  root.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (el.parentNode === root) root.textContent = '';
  }, 3600);
}

/** Demande de confirmation dans une feuille. Renvoie une promesse de booléen. */
export function confirmSheet({ title, text, yes, danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const done = (v) => {
      if (answered) return;
      answered = true;
      closeSheet(true);
      resolve(v);
    };
    openSheet({
      title,
      body: () => html`<p class="lead">${text}</p>
        <div class="stack">
          <button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${yes}</button>
          <button class="btn ghost" data-act="confirm-no">Annuler</button>
        </div>`,
      actions: { 'confirm-yes': () => done(true), 'confirm-no': () => done(false) },
      onClose: () => done(false),
    });
  });
}
