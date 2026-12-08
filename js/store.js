// État de l'app en mémoire + persistance. Les vues lisent `state` et `derived`,
// et passent par les fonctions exportées ici pour toute modification.

import * as db from './db.js';
import { parseUbsCsv } from './core/csv.js';
import { describe } from './core/merchant.js';
import { categorize, ruleId } from './core/categorize.js';
import { DEFAULT_CATEGORIES, UNSORTED } from './core/categories.js';
import { detectRecurring } from './core/recurring.js';
import { buildStats, balanceInfo, byRecency, forecast, reference, placements } from './core/stats.js';
import { buildInsights } from './core/insights.js';
import { mergeImport, toStored, checkBackup, BACKUP_APP, BACKUP_FORMAT } from './core/merge.js';
import { todayIso, monthOf } from './core/dates.js';
import { round2 } from './core/text.js';

const DEFAULT_SETTINGS = {
  goal: 0, // objectif d'épargne mensuel, en CHF
  theme: 'auto', // auto | clair | sombre
  discret: false, // masquer les montants
  reminder: { day: 0, hour: 19, added: false }, // 0 = dimanche
  installHintDismissed: false,
  lastBackup: '',
};

export const state = {
  ready: false,
  error: '',
  txs: [],
  rules: {},
  settings: structuredCloneSafe(DEFAULT_SETTINGS),
  imports: [],
  recFlags: {}, // id de série → { ignore?: true, cancel?: true }
  customCats: [], // catégories ajoutées
  catEdits: {}, // id → { name?, emoji?, nature? } sur les catégories par défaut
};

export const derived = {
  cats: [],
  catMap: new Map(),
  stats: { months: [], byMonth: new Map(), horizon: '', first: '' },
  allSeries: [],
  series: [],
  balance: { current: null, date: '', series: [] },
  placements: { total: 0, paid: 0, back: 0, count: 0, first: '', last: '', dests: [], steps: [] },
  unsorted: [],
  rev: 0,
};

const listeners = new Set();
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const notify = () => listeners.forEach((fn) => fn());

function structuredCloneSafe(o) {
  return JSON.parse(JSON.stringify(o));
}

export const catOf = (id) => derived.catMap.get(id);

// ── Calculs dérivés ─────────────────────────────────────────────────────────

const memo = new Map();
function cached(key, fn) {
  const k = derived.rev + '|' + key;
  if (!memo.has(k)) {
    if (memo.size > 60) memo.clear();
    memo.set(k, fn());
  }
  return memo.get(k);
}

function rebuildCats() {
  const cats = DEFAULT_CATEGORIES.map((c) => ({ ...c, ...(state.catEdits[c.id] || {}), builtin: true }));
  // Les catégories ajoutées s'insèrent avant « Épargne », « Transferts » et « À classer ».
  const tail = cats.findIndex((c) => c.id === 'epargne');
  cats.splice(tail, 0, ...state.customCats.map((c) => ({ ...c, builtin: false })));
  derived.cats = cats;
  derived.catMap = new Map(cats.map((c) => [c.id, c]));
}

function enrich(list) {
  for (const t of list) t.x = describe(t);
}

/** Un même marchand porte un seul nom d'affichage, le plus fréquent. */
function unifyNames(txs) {
  const names = new Map();
  for (const t of txs) {
    if (!names.has(t.x.key)) names.set(t.x.key, new Map());
    const m = names.get(t.x.key);
    m.set(t.x.name, (m.get(t.x.name) || 0) + 1);
  }
  const best = new Map();
  for (const [key, m] of names) {
    if (m.size > 1) best.set(key, [...m].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0]);
  }
  for (const t of txs) if (best.has(t.x.key)) t.x.name = best.get(t.x.key);
}

export function recompute() {
  rebuildCats();
  const exists = (id) => derived.catMap.has(id);
  for (const t of state.txs) {
    const r = categorize(t, state.rules, exists);
    t.c = r.cat;
    t.src = r.src;
    t.tag = r.tag;
  }
  state.txs.sort(byRecency);
  derived.stats = buildStats(state.txs, catOf);
  derived.allSeries = detectRecurring(state.txs, catOf, derived.stats.horizon);
  derived.series = derived.allSeries
    .filter((s) => !(state.recFlags[s.id] || {}).ignore)
    .map((s) => ({ ...s, cancel: !!(state.recFlags[s.id] || {}).cancel }));
  derived.balance = balanceInfo(state.txs);
  derived.placements = placements(state.txs, catOf);

  // Marchands à classer, les plus gros d'abord (une décision par marchand, pas par transaction).
  const groups = new Map();
  for (const t of state.txs) {
    if (t.c !== UNSORTED) continue;
    const id = ruleId(t.x.key, t.amount);
    const g = groups.get(id) || { id, key: t.x.key, name: t.x.name, sign: t.amount < 0 ? '-' : '+', total: 0, count: 0, txs: [] };
    g.total += Math.abs(t.amount);
    g.count++;
    g.txs.push(t);
    groups.set(id, g);
  }
  derived.unsorted = [...groups.values()].map((g) => ({ ...g, total: round2(g.total) })).sort((a, b) => b.total - a.total);
  derived.rev++;
  notify();
}

export const insightsFor = (ym) =>
  cached('ins:' + ym, () => buildInsights({ txs: state.txs, stats: derived.stats, series: derived.series, catOf, ym }));
export const referenceFor = (ym) => cached('ref:' + ym, () => reference(derived.stats, ym, 6));
/** Placements tels qu'ils étaient à la fin du mois `ym` (pour l'accueil, qui affiche un mois précis). */
export const placementsAt = (ym) =>
  cached('pl:' + ym, () => placements(state.txs.filter((t) => t.date <= ym + '-31'), catOf));
export const forecastNow = () =>
  cached('fc:' + state.settings.goal, () => forecast(derived.stats, derived.series, catOf, state.settings.goal || 0));

/** Mois en cours de saisie = mois de la dernière transaction connue. */
export const currentMonth = () => (derived.stats.horizon ? monthOf(derived.stats.horizon) : monthOf(todayIso()));

export function daysSinceImport() {
  const last = state.imports[0];
  if (!last) return null;
  return Math.floor((Date.now() - last.at) / 864e5);
}

// ── Chargement ──────────────────────────────────────────────────────────────

export async function load() {
  try {
    const [txs, kv] = await Promise.all([db.allTx(), db.kvAll()]);
    state.txs = txs;
    state.rules = kv.rules || {};
    state.settings = { ...structuredCloneSafe(DEFAULT_SETTINGS), ...(kv.settings || {}) };
    state.settings.reminder = { ...DEFAULT_SETTINGS.reminder, ...((kv.settings || {}).reminder || {}) };
    state.imports = kv.imports || [];
    state.recFlags = kv.recFlags || {};
    state.customCats = kv.customCats || [];
    state.catEdits = kv.catEdits || {};
    enrich(state.txs);
    unifyNames(state.txs);
  } catch (e) {
    state.error = e && e.message ? e.message : String(e);
  }
  state.ready = true;
  recompute();
}

const save = (key) => db.kvSet(key, state[key]);

// ── Import CSV ──────────────────────────────────────────────────────────────

/**
 * Importe le texte d'un export UBS. Les doublons sont ignorés.
 * @returns résumé : { added, known, from, to, newFrom, newTo, check, skipped, unreadable, toSort, balance }
 */
export async function importCsv(text, fileName = '') {
  const parsed = parseUbsCsv(text);
  if (!parsed.txs.length) {
    throw new Error(
      parsed.unreadable
        ? `Aucune des ${parsed.unreadable} écritures de ce fichier n’a pu être lue : ses dates sont dans un format que l’app ne connaît pas. Importe le fichier tel qu’il sort de l’e-banking, sans l’ouvrir ni le réenregistrer ailleurs.`
        : 'Ce fichier ne contient aucune transaction : la période exportée est vide.'
    );
  }
  const imp = Date.now();
  const existing = new Map(state.txs.map((t) => [t.id, t]));
  const res = mergeImport(existing, parsed.txs, imp);

  await db.putTx([...res.added, ...res.refreshed].map(toStored));

  enrich(res.added);
  for (const t of res.refreshed) Object.assign(existing.get(t.id), { imp: t.imp, pos: t.pos, balance: t.balance, booked: t.booked });
  state.txs.push(...res.added);
  unifyNames(state.txs);

  const entry = {
    at: imp,
    name: fileName,
    added: res.added.length,
    known: res.known,
    from: res.from,
    to: res.to,
  };
  state.imports = [entry, ...state.imports].slice(0, 30);
  await save('imports');
  db.persist();
  recompute();

  const addedIds = new Set(res.added.map((t) => t.id));
  return {
    ...entry,
    newFrom: res.newFrom,
    newTo: res.newTo,
    check: parsed.check,
    skipped: parsed.skipped,
    unreadable: parsed.unreadable,
    toSort: state.txs.filter((t) => addedIds.has(t.id) && t.c === UNSORTED).length,
    balance: derived.balance.current,
  };
}

// ── Catégories et règles ────────────────────────────────────────────────────

/**
 * Change la catégorie d'une transaction.
 * `wholeMerchant` : mémorise la règle pour tout le marchand (passé et futur) dans le même sens débit/crédit.
 */
export async function setCategory(txId, catId, wholeMerchant) {
  const t = state.txs.find((x) => x.id === txId);
  if (!t) return;
  if (wholeMerchant) {
    const rid = ruleId(t.x.key, t.amount);
    state.rules[rid] = catId;
    const cleared = [];
    for (const o of state.txs) {
      if (o.cat && ruleId(o.x.key, o.amount) === rid) {
        delete o.cat;
        cleared.push(toStored(o));
      }
    }
    await Promise.all([save('rules'), db.putTx(cleared)]);
  } else {
    t.cat = catId;
    await db.putTx([toStored(t)]);
  }
  recompute();
}

export async function setRule(id, catId) {
  state.rules[id] = catId;
  await save('rules');
  recompute();
}

export async function deleteRule(id) {
  delete state.rules[id];
  await save('rules');
  recompute();
}

export async function clearManual(txId) {
  const t = state.txs.find((x) => x.id === txId);
  if (!t || !t.cat) return;
  delete t.cat;
  await db.putTx([toStored(t)]);
  recompute();
}

export async function saveCategory(cat) {
  if (DEFAULT_CATEGORIES.some((c) => c.id === cat.id)) {
    state.catEdits[cat.id] = { name: cat.name, emoji: cat.emoji, ...(cat.nature ? { nature: cat.nature } : {}) };
    await save('catEdits');
  } else {
    const i = state.customCats.findIndex((c) => c.id === cat.id);
    if (i >= 0) state.customCats[i] = cat;
    else state.customCats.push(cat);
    await save('customCats');
  }
  recompute();
}

export async function deleteCategory(id) {
  state.customCats = state.customCats.filter((c) => c.id !== id);
  for (const [rid, cat] of Object.entries(state.rules)) if (cat === id) delete state.rules[rid];
  const touched = [];
  for (const t of state.txs) {
    if (t.cat === id) {
      delete t.cat;
      touched.push(toStored(t));
    }
  }
  await Promise.all([save('customCats'), save('rules'), db.putTx(touched)]);
  recompute();
}

export async function resetCategory(id) {
  delete state.catEdits[id];
  await save('catEdits');
  recompute();
}

// ── Réglages et récurrents ──────────────────────────────────────────────────

export async function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  await save('settings');
  derived.rev++;
  notify();
}

export async function flagSeries(id, patch) {
  const next = { ...(state.recFlags[id] || {}), ...patch };
  for (const k of Object.keys(next)) if (!next[k]) delete next[k];
  if (Object.keys(next).length) state.recFlags[id] = next;
  else delete state.recFlags[id];
  await save('recFlags');
  recompute();
}

// ── Sauvegarde complète ─────────────────────────────────────────────────────

export function makeBackup() {
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    txs: state.txs.map(toStored),
    rules: state.rules,
    settings: state.settings,
    imports: state.imports,
    recFlags: state.recFlags,
    customCats: state.customCats,
    catEdits: state.catEdits,
  };
}

export async function markBackupDone() {
  await updateSettings({ lastBackup: new Date().toISOString() });
}

/** Remplace toute la base par le contenu d'une sauvegarde. Lève une erreur si le fichier est invalide. */
export async function restoreBackup(obj) {
  const problem = checkBackup(obj);
  if (problem) throw new Error(problem);
  const kv = {
    rules: obj.rules || {},
    settings: obj.settings || {},
    imports: obj.imports || [],
    recFlags: obj.recFlags || {},
    customCats: obj.customCats || [],
    catEdits: obj.catEdits || {},
  };
  await db.replaceAll(obj.txs.map(toStored), kv);
  await load();
  return { count: state.txs.length };
}

export async function wipeAll() {
  await db.wipe();
  await load();
}
