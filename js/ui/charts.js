// Graphiques SVG dessinés à la main (aucune bibliothèque).
// Règles suivies : marques fines, grille en filets pleins, une seule échelle par graphique,
// libellés directs parcimonieux, texte toujours en couleur de texte, infobulle au toucher,
// et chaque graphique a un tableau équivalent (bouton « Tableau »).

import { html, $$ } from './dom.js';
import { num } from '../core/fmt.js';
import { monthShort, monthLabel, dateShort, daysInMonth } from '../core/dates.js';

// ── Emplacements : le graphique est dessiné une fois la largeur réelle connue ──

const slots = new Map();
let seq = 0;

export function chart(render, height) {
  if (slots.size > 300) slots.clear();
  const id = 'c' + ++seq;
  slots.set(id, render);
  return html`<div class="chart" data-chart="${id}" style="min-height:${height}px"></div>`;
}

export function mountCharts(root = document) {
  for (const el of $$('[data-chart]', root)) {
    const render = slots.get(el.dataset.chart);
    if (!render) continue;
    const w = Math.max(220, Math.floor(el.clientWidth));
    if (el.dataset.w === String(w)) continue;
    el.dataset.w = String(w);
    el.innerHTML = render(w).toString() + '<div class="tip" hidden></div>';
  }
}

// ── Infobulles ──────────────────────────────────────────────────────────────

let activeHit = null;

function hideTip() {
  if (!activeHit) return;
  const box = activeHit.closest('.chart');
  activeHit.parentNode.classList.remove('on');
  if (box) box.querySelector('.tip').hidden = true;
  activeHit = null;
}

function showTip(hit) {
  if (hit === activeHit) return;
  hideTip();
  const box = hit.closest('.chart');
  if (!box) return;
  activeHit = hit;
  hit.parentNode.classList.add('on');
  const tip = box.querySelector('.tip');
  tip.textContent = '';
  // Format : « titre \n libellé \t valeur \t couleur? ». Tout passe par textContent.
  hit.dataset.tip.split('\n').forEach((line, i) => {
    const [label, value, color] = line.split('\t');
    const row = document.createElement('div');
    row.className = i === 0 ? 'tip-title' : 'tip-row';
    if (i > 0 && color) {
      const key = document.createElement('i');
      key.className = 'tip-key';
      key.style.background = `var(--${color})`;
      row.appendChild(key);
    }
    const l = document.createElement('span');
    l.textContent = label;
    row.appendChild(l);
    if (value !== undefined) {
      const v = document.createElement('b');
      v.className = 'amt';
      v.textContent = value;
      row.appendChild(v);
    }
    tip.appendChild(row);
  });
  tip.hidden = false;
  const boxRect = box.getBoundingClientRect();
  const hitRect = hit.getBoundingClientRect();
  const center = hitRect.left + hitRect.width / 2 - boxRect.left;
  const half = tip.offsetWidth / 2;
  tip.style.left = Math.max(half, Math.min(boxRect.width - half, center)) + 'px';
}

export function bindCharts() {
  const pick = (e) => (e.target instanceof Element ? e.target.closest('.hit') : null);
  document.addEventListener('pointermove', (e) => {
    const hit = pick(e);
    if (hit) showTip(hit);
    else if (e.pointerType === 'mouse') hideTip();
  });
  document.addEventListener('pointerdown', (e) => {
    const hit = pick(e);
    if (hit) showTip(hit);
    else hideTip();
  });
  document.addEventListener('focusin', (e) => {
    const hit = pick(e);
    if (hit) showTip(hit);
  });
  document.addEventListener('focusout', hideTip);
  window.addEventListener('scroll', hideTip, { passive: true });
}

// ── Échelles ────────────────────────────────────────────────────────────────

/** Graduations « rondes » couvrant [0, max] : 2 à 5 pas, le plus petit dépassement possible. */
function ticks(max) {
  if (!(max > 0)) return [0, 1];
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  let best = null;
  for (const p of [pow / 10, pow, pow * 10]) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * p;
      const n = Math.ceil(max / step - 1e-9);
      if (n < 2 || n > 5) continue;
      const over = n * step - max;
      const better = !best || over < best.over - 1e-9 || (Math.abs(over - best.over) < 1e-9 && Math.abs(n - 4) < Math.abs(best.n - 4));
      if (better) best = { step, n, over };
    }
  }
  return Array.from({ length: best.n + 1 }, (_, i) => Math.round(i * best.step * 100) / 100);
}

const axisNum = (v, top) => (top >= 10000 ? (v === 0 ? '0' : num(v / 1000, v % 1000 ? 1 : 0) + 'k') : num(v));
const f = (n) => Math.round(n * 10) / 10;

/** Largeur de la marge gauche nécessaire aux libellés de l'axe vertical. */
const gutter = (tks) => {
  const top = tks[tks.length - 1];
  return Math.max(...tks.map((v) => axisNum(v, top).length)) * 6.2 + 10;
};

function grid(tks, y, x0, x1) {
  const top = tks[tks.length - 1];
  return tks.map(
    (v) => html`<line class="${v === 0 ? 'axis' : 'grid'}" x1="${f(x0)}" x2="${x1}" y1="${f(y(v))}" y2="${f(y(v))}" />
      <text class="tick amt" x="${f(x0 - 6)}" y="${f(y(v) + 3.5)}" text-anchor="end">${axisNum(v, top)}</text>`
  );
}

// ── Rythme du mois : cumul des dépenses, ce mois contre le mois habituel ──

export function paceChart(w, { ym, cur, ref, day }) {
  const dim = daysInMonth(ym);
  const H = 176;
  const top = Math.max(cur[day] || 0, ref ? ref[dim] : 0, 1);
  const tks = ticks(top);
  const max = tks[tks.length - 1];
  const pad = { t: 18, r: 10, b: 22, l: gutter(tks) };
  const pw = w - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const x = (d) => pad.l + ((d - 1) / (dim - 1)) * pw;
  const y = (v) => pad.t + ph - (Math.max(0, v) / max) * ph;
  const path = (arr, last) => {
    let d = '';
    for (let i = 1; i <= last; i++) d += `${i === 1 ? 'M' : 'L'}${f(x(i))} ${f(y(arr[i]))}`;
    return d;
  };
  const curPath = path(cur, day);
  const area = `${curPath}L${f(x(day))} ${f(y(0))}L${f(x(1))} ${f(y(0))}Z`;
  const days = [1, 8, 15, 22, dim];
  const bands = [];
  for (let d = 1; d <= dim; d++) {
    const iso = `${ym}-${String(d).padStart(2, '0')}`;
    const lines = [dateShort(iso)];
    if (d <= day) lines.push(`Ce mois\t${num(cur[d])}\tink`);
    if (ref) lines.push(`Habituel\t${num(ref[d])}\tmuted`);
    bands.push(html`<g class="band">
      <line class="cross" x1="${f(x(d))}" x2="${f(x(d))}" y1="${pad.t}" y2="${pad.t + ph}" />
      ${ref ? html`<circle class="dot dot-ref" cx="${f(x(d))}" cy="${f(y(ref[d]))}" r="4" />` : ''}
      ${d <= day ? html`<circle class="dot dot-cur" cx="${f(x(d))}" cy="${f(y(cur[d]))}" r="4" />` : ''}
      <rect class="hit" tabindex="-1" x="${f(x(d) - pw / (dim - 1) / 2)}" y="0" width="${f(pw / (dim - 1))}" height="${H}" data-tip="${lines.join('\n')}" />
    </g>`);
  }
  // Libellé direct à la fin de la courbe du mois, placé du côté où il y a de la place.
  const endX = x(day);
  const anchor = endX > w - 70 ? 'end' : 'start';
  const lx = anchor === 'end' ? endX - 9 : endX + 9;
  return html`<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Cumul des dépenses du mois comparé au mois habituel">
    ${grid(tks, y, pad.l, w - pad.r)}
    ${days.map((d) => html`<text class="tick" x="${f(x(d))}" y="${H - 5}" text-anchor="${d === 1 ? 'start' : d === dim ? 'end' : 'middle'}">${d}</text>`)}
    ${ref ? html`<path class="line line-ref" d="${path(ref, dim)}" />` : ''}
    <path class="area" d="${area}" />
    <path class="line line-cur" d="${curPath}" />
    <circle class="end" cx="${f(endX)}" cy="${f(y(cur[day]))}" r="4.5" />
    <text class="lbl amt" x="${f(lx)}" y="${f(Math.max(12, y(cur[day]) - 8))}" text-anchor="${anchor}">${num(cur[day])}</text>
    ${bands}
  </svg>`;
}

// ── Dépenses par mois, empilées par nature, avec le niveau des revenus ──

const NATURE_ORDER = ['fixe', 'essentiel', 'envies', 'inconnu'];
const NATURE_NAMES = { fixe: 'Charges fixes', essentiel: 'Essentiel', envies: 'Envies', inconnu: 'À classer' };

export function monthBars(w, { rows }) {
  const H = 210;
  const top = Math.max(1, ...rows.map((r) => Math.max(r.expense, r.income)));
  const tks = ticks(top);
  const max = tks[tks.length - 1];
  const pad = { t: 12, r: 2, b: 22, l: gutter(tks) };
  const pw = w - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const slot = pw / rows.length;
  const bw = Math.max(6, Math.min(24, slot * 0.56));
  const y = (v) => pad.t + ph - (Math.max(0, v) / max) * ph;
  const every = rows.length > 12 ? Math.ceil(rows.length / 8) : 1;

  const cols = rows.map((r, i) => {
    const cx = pad.l + slot * (i + 0.5);
    const x0 = cx - bw / 2;
    let acc = 0;
    const parts = NATURE_ORDER.filter((k) => r[k] > 0);
    const segs = parts.map((k, j) => {
      const y1 = y(acc);
      acc += r[k];
      const y0 = y(acc);
      const h = Math.max(0, y1 - y0 - (j < parts.length - 1 ? 2 : 0)); // filet de surface de 2 px entre segments
      const isTop = j === parts.length - 1;
      const yy = y1 - h;
      const rr = isTop ? Math.min(4, h) : 0;
      const d = `M${f(x0)} ${f(y1)}V${f(yy + rr)}a${rr} ${rr} 0 0 1 ${rr} ${-rr}h${f(bw - 2 * rr)}a${rr} ${rr} 0 0 1 ${rr} ${rr}V${f(y1)}Z`;
      return html`<path class="seg seg-${k}" d="${d}" />`;
    });
    const tip = [
      monthLabel(r.ym) + (r.partial ? ' (en cours)' : ''),
      `Revenus\t${num(r.income)}\tink`,
      ...parts.map((k) => `${NATURE_NAMES[k]}\t${num(r[k])}\t${k}`),
      `Dépenses\t${num(r.expense)}`,
    ].join('\n');
    return html`<g class="band ${r.partial ? 'partial' : ''}">
      <rect class="hover" x="${f(cx - slot / 2 + 1)}" y="${pad.t}" width="${f(slot - 2)}" height="${ph}" rx="4" />
      ${segs}
      ${r.income > 0 ? html`<line class="mark" x1="${f(cx - bw / 2 - 4)}" x2="${f(cx + bw / 2 + 4)}" y1="${f(y(r.income))}" y2="${f(y(r.income))}" />` : ''}
      ${i % every === 0 ? html`<text class="tick" x="${f(cx)}" y="${H - 5}" text-anchor="middle">${monthShort(r.ym)}</text>` : ''}
      <rect class="hit" tabindex="-1" x="${f(cx - slot / 2)}" y="0" width="${f(slot)}" height="${H}" data-tip="${tip}" />
    </g>`;
  });

  return html`<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Dépenses par mois réparties par nature, avec le niveau des revenus">
    ${grid(tks, y, pad.l, w - pad.r)}
    ${cols}
  </svg>`;
}

// ── Épargne par mois : au-dessus ou au-dessous de zéro ──

export function netBars(w, { rows }) {
  const H = 186;
  const pad = { t: 20, r: 4, b: 38, l: 2 };
  const pw = w - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const hi = Math.max(1, ...rows.map((r) => r.net));
  const lo = Math.min(0, ...rows.map((r) => r.net));
  const span = hi - lo || 1;
  const slot = pw / rows.length;
  const bw = Math.max(6, Math.min(24, slot * 0.56));
  const y = (v) => pad.t + ((hi - v) / span) * ph;
  const every = rows.length > 12 ? Math.ceil(rows.length / 8) : 1;
  const full = rows.filter((r) => !r.partial);
  const best = full.reduce((a, r) => (!a || r.net > a.net ? r : a), null);
  const worst = full.reduce((a, r) => (!a || r.net < a.net ? r : a), null);

  const cols = rows.map((r, i) => {
    const cx = pad.l + slot * (i + 0.5);
    const x0 = cx - bw / 2;
    const up = r.net >= 0;
    const h = Math.max(1, Math.abs(y(r.net) - y(0)));
    const rr = Math.min(4, h);
    const d = up
      ? `M${f(x0)} ${f(y(0))}V${f(y(0) - h + rr)}a${rr} ${rr} 0 0 1 ${rr} ${-rr}h${f(bw - 2 * rr)}a${rr} ${rr} 0 0 1 ${rr} ${rr}V${f(y(0))}Z`
      : `M${f(x0)} ${f(y(0))}V${f(y(0) + h - rr)}a${rr} ${rr} 0 0 0 ${rr} ${rr}h${f(bw - 2 * rr)}a${rr} ${rr} 0 0 0 ${rr} ${-rr}V${f(y(0))}Z`;
    const labelled = r === best || (r === worst && worst.net < 0);
    const tip = [
      monthLabel(r.ym) + (r.partial ? ' (en cours)' : ''),
      `${up ? '▲ Épargné' : '▼ Déficit'}\t${num(Math.abs(r.net))}`,
      `Revenus\t${num(r.income)}`,
      `Dépenses\t${num(r.expense)}`,
    ].join('\n');
    return html`<g class="band ${r.partial ? 'partial' : ''}">
      <rect class="hover" x="${f(cx - slot / 2 + 1)}" y="${pad.t - 16}" width="${f(slot - 2)}" height="${ph + 32}" rx="4" />
      <path class="${up ? 'seg-good' : 'seg-bad'}" d="${d}" />
      ${labelled ? html`<text class="lbl amt" x="${f(cx)}" y="${f(up ? y(r.net) - 5 : y(r.net) + 13)}" text-anchor="middle">${(up ? '+' : '') + num(r.net)}</text>` : ''}
      ${i % every === 0 ? html`<text class="tick" x="${f(cx)}" y="${H - 5}" text-anchor="middle">${monthShort(r.ym)}</text>` : ''}
      <rect class="hit" tabindex="-1" x="${f(cx - slot / 2)}" y="0" width="${f(slot)}" height="${H}" data-tip="${tip}" />
    </g>`;
  });

  return html`<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Épargne ou déficit par mois">
    ${cols}
    <line class="axis" x1="${pad.l}" x2="${w - pad.r}" y1="${f(y(0))}" y2="${f(y(0))}" />
  </svg>`;
}

// ── Solde du compte dans le temps, et les placements par-dessus quand il y en a ──

export function balanceChart(w, { series }) {
  const H = 172;
  const stacked = series.some((p) => p.placed > 0);
  const total = (p) => p.balance + (p.placed || 0);
  const tks = ticks(Math.max(1, ...series.map(total)));
  const max = tks[tks.length - 1];
  const last = series[series.length - 1];
  // Avec deux courbes, chaque fin de courbe porte sa valeur : on leur réserve une marge à droite.
  const labelW = stacked ? Math.max(num(total(last)).length, num(last.balance).length) * 7 + 10 : 0;
  const pad = { t: 12, r: 10 + labelW, b: 22, l: gutter(tks) };
  const pw = w - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const t0 = Date.parse(series[0].date);
  const t1 = Date.parse(series[series.length - 1].date);
  const x = (iso) => pad.l + (t1 === t0 ? 0.5 : (Date.parse(iso) - t0) / (t1 - t0)) * pw;
  const y = (v) => pad.t + ph - (Math.max(0, v) / max) * ph;
  // Courbes en escalier : une valeur reste constante entre deux écritures.
  const steps = (val) => series.map((p, i) => (i === 0 ? `M${f(x(p.date))} ${f(y(val(p)))}` : `H${f(x(p.date))}V${f(y(val(p)))}`)).join('');
  const d = steps((p) => p.balance);
  const dTotal = stacked ? steps(total) : '';
  const area = `${d}V${f(y(0))}H${f(x(series[0].date))}Z`;
  // Bande des placements : le long du total à l'aller, le long du solde au retour.
  let band = '';
  if (stacked) {
    band = dTotal;
    for (let i = series.length - 2; i >= 0; i--) band += `V${f(y(series[i].balance))}H${f(x(series[i].date))}`;
    band += 'Z';
  }
  // Une bande tactile par point, élargie jusqu'aux voisins. Les jours où les placements bougent sont toujours gardés.
  const step = Math.max(1, Math.ceil(series.length / 70));
  const pts = series.filter((p, i) => i % step === 0 || i === series.length - 1 || (i > 0 && (p.placed || 0) !== (series[i - 1].placed || 0)));
  const bands = pts.map((p, i) => {
    const xa = i === 0 ? pad.l : (x(pts[i - 1].date) + x(p.date)) / 2;
    const xb = i === pts.length - 1 ? w - pad.r : (x(p.date) + x(pts[i + 1].date)) / 2;
    const tip = stacked
      ? [dateShort(p.date), `Compte\t${num(p.balance)}\tink`, `Placements\t${num(p.placed || 0)}\tplacements`, `Total\t${num(total(p))}`].join('\n')
      : `${dateShort(p.date)}\nSolde\t${num(p.balance)}`;
    return html`<g class="band">
      <line class="cross" x1="${f(x(p.date))}" x2="${f(x(p.date))}" y1="${pad.t}" y2="${pad.t + ph}" />
      ${stacked ? html`<circle class="dot dot-placed" cx="${f(x(p.date))}" cy="${f(y(total(p)))}" r="4" />` : ''}
      <circle class="dot dot-cur" cx="${f(x(p.date))}" cy="${f(y(p.balance))}" r="4" />
      <rect class="hit" tabindex="-1" x="${f(xa)}" y="0" width="${f(Math.max(1, xb - xa))}" height="${H}" data-tip="${tip}" />
    </g>`;
  });
  const months = [];
  const seen = new Set();
  for (const p of series) {
    const ym = p.date.slice(0, 7);
    if (!seen.has(ym)) {
      seen.add(ym);
      months.push({ ym, x: x(ym + '-01') });
    }
  }
  const everyM = Math.max(1, Math.ceil(months.length / 6));
  // Libellés directs à droite de chaque fin de courbe, écartés l'un de l'autre s'ils se touchent.
  const ex = x(last.date);
  const yT = y(total(last));
  const yB = y(last.balance);
  const mid = (yT + yB) / 2;
  const labels = stacked
    ? html`<text class="lbl amt" x="${f(ex + 9)}" y="${f(Math.min(yT, mid - 7) + 4)}">${num(total(last))}</text>
        <text class="lbl amt" x="${f(ex + 9)}" y="${f(Math.max(yB, mid + 7) + 4)}">${num(last.balance)}</text>`
    : '';
  return html`<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="${stacked ? 'Évolution du solde du compte et des montants placés' : 'Évolution du solde du compte'}">
    ${grid(tks, y, pad.l, w - pad.r)}
    ${months.filter((_, i) => i % everyM === 0).map((m) => html`<text class="tick" x="${f(Math.max(pad.l, m.x))}" y="${H - 5}">${monthShort(m.ym)}</text>`)}
    ${stacked ? html`<path class="area-placed" d="${band}" />` : ''}
    <path class="area" d="${area}" />
    ${stacked ? html`<path class="line line-placed" d="${dTotal}" />` : ''}
    <path class="line line-cur" d="${d}" />
    ${stacked ? html`<circle class="end end-placed" cx="${f(ex)}" cy="${f(yT)}" r="4.5" />` : ''}
    <circle class="end" cx="${f(ex)}" cy="${f(yB)}" r="4.5" />
    ${labels}
    ${bands}
  </svg>`;
}

// ── Petites formes HTML ─────────────────────────────────────────────────────

/** Barre segmentée fine : la part de chaque nature dans un tout. Les montants sont listés à côté. */
export function segBar(parts) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  return html`<div class="segbar" role="img" aria-label="${parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)} %`).join(', ')}">
    ${parts.filter((p) => p.value > 0).map((p) => html`<i class="bg-${p.key}" style="flex:${Math.max(0.01, p.value / total)}"></i>`)}
  </div>`;
}

/** Jauge : valeur contre un plafond, avec un repère optionnel (le niveau habituel). */
export function meter(value, max, { key = 'ink', marker = null } = {}) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) * 100 : 0;
  return html`<div class="meter">
    <i class="bg-${key}" style="width:${f(pct)}%"></i>
    ${marker !== null && max > 0 ? html`<b style="left:${f(Math.max(0, Math.min(1, marker / max)) * 100)}%"></b>` : ''}
  </div>`;
}

/** Mini-histogramme (historique d'un paiement récurrent). */
export function miniBars(values) {
  const max = Math.max(1, ...values);
  return html`<div class="minibars" aria-hidden="true">
    ${values.map((v) => html`<i style="height:${f(Math.max(4, (v / max) * 100))}%"></i>`)}
  </div>`;
}

export const legend = (items) =>
  html`<div class="legend">${items.map((it) => html`<span><i class="${it.line ? 'key-line' : 'key-box'} bg-${it.key}"></i>${it.label}</span>`)}</div>`;
