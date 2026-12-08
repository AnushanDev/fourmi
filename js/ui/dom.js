// Gabarits HTML sûrs : toute valeur interpolée est échappée, sauf si elle vient elle-même de html`…`.
// Les libellés bancaires sont des données non fiables ; ils ne passent jamais par innerHTML sans échappement.

import { num } from '../core/fmt.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

class Safe {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

/** À réserver au balisage écrit dans le code (icônes SVG), jamais aux données. */
export const raw = (s) => new Safe(String(s));

function render(v) {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Safe(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Montant masquable (mode discret). `sign` : affiche + devant les positifs. */
export function money(n, { dec = 0, sign = false, unit = false, cls = '' } = {}) {
  const text = (sign && n > 0 && Number(n.toFixed(dec)) !== 0 ? '+' : '') + num(n, dec);
  return html`<span class="amt ${cls}">${text}${unit ? html`<span class="unit"> CHF</span>` : ''}</span>`;
}

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
