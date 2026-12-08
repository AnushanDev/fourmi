// Lecture des exports CSV de l'e-banking UBS (interface en français).
// Aucun accès au DOM : testable sous Node.

import { norm, hash, round2 } from './text.js';

/** Décode les octets du fichier : UTF-8 d'abord, sinon Windows-1252 (anciens exports). */
export function decodeBytes(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Analyseur CSV : champs entre guillemets, guillemets doublés, séparateur dans un champ, CRLF. */
export function parseDelimited(text, delim = ';') {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const COLUMNS = {
  date: ['date de transaction'],
  time: ['heure de transaction'],
  booked: ['date de comptabilisation'],
  valueDate: ['date de valeur'],
  currency: ['devise', 'monnaie'],
  debit: ['debit'],
  credit: ['credit'],
  sub: ['sous montant'],
  balance: ['solde'],
  id: ['no de transaction', 'n de transaction', 'numero de transaction'],
  d1: ['description1', 'description 1'],
  d2: ['description2', 'description 2'],
  d3: ['description3', 'description 3'],
};

/**
 * Date d'une écriture → « 2026-12-05 ». Renvoie '' si illisible.
 *   « 2026-12-05 »               : export tel qu'il sort de l'e-banking UBS
 *   « 05.12.26 », « 05.12.2026 » : le même fichier réenregistré par un tableur réglé en suisse
 * Les dates à barres obliques sont refusées : « 03/04/2026 » ne dit pas si le jour ou le mois vient d'abord.
 */
export function parseDate(s) {
  const text = String(s || '').trim();
  let y;
  let mo;
  let d;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  if (iso) {
    y = +iso[1];
    mo = +iso[2];
    d = +iso[3];
  } else {
    const m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(text);
    if (!m) return '';
    d = +m[1];
    mo = +m[2];
    y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** « -1'340.50 », « 1 340,50 », « 5516.95 » → nombre. Renvoie null si vide ou illisible. */
export function parseAmount(s) {
  let t = String(s ?? '').replace(/[\s'’  ]/g, '');
  if (!t) return null;
  const comma = t.lastIndexOf(',');
  const dot = t.lastIndexOf('.');
  if (comma > dot) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export class CsvFormatError extends Error {}

/**
 * Transforme le texte d'un export UBS en transactions brutes.
 * `skipped` : sous-lignes sans montant (normal). `unreadable` : écritures avec un montant mais une date illisible (anormal).
 * @returns {{meta: object, txs: object[], skipped: number, unreadable: number, check: 'ok'|'ecart'|'inconnu'}}
 */
export function parseUbsCsv(text) {
  const clean = String(text).replace(/^﻿/, '');
  const lines = clean.split(/\r?\n/);
  const headerLine = lines.findIndex((l) => norm(l.split(/[;,\t]/)[0]) === 'date de transaction');
  if (headerLine < 0) {
    throw new CsvFormatError(
      'Ce fichier ne ressemble pas à un export UBS : la ligne d’en-tête « Date de transaction » est introuvable.'
    );
  }
  const head = lines[headerLine];
  const delim = [';', ',', '\t'].reduce((best, d) => (head.split(d).length > head.split(best).length ? d : best), ';');

  // Bloc d'informations au-dessus de l'en-tête (compte, période, soldes).
  const meta = {};
  for (const row of parseDelimited(lines.slice(0, headerLine).join('\n'), delim)) {
    const k = norm(row[0] || '');
    const v = (row[1] || '').trim();
    if (!k || !v) continue;
    if (k.startsWith('numero de compte')) meta.account = v;
    else if (k.startsWith('iban')) meta.iban = v.replace(/\s+/g, '');
    else if (k === 'du') meta.from = parseDate(v);
    else if (k === 'au') meta.to = parseDate(v);
    else if (k.startsWith('solde initial')) meta.opening = parseAmount(v);
    else if (k.startsWith('solde final')) meta.closing = parseAmount(v);
    else if (k.startsWith('evaluation en')) meta.currency = v;
    else if (k.startsWith('nombre de transactions')) meta.count = parseAmount(v);
  }

  const rows = parseDelimited(lines.slice(headerLine).join('\n'), delim);
  const header = rows[0].map(norm);
  const col = {};
  for (const [name, aliases] of Object.entries(COLUMNS)) col[name] = header.findIndex((h) => aliases.includes(h));
  for (const required of ['date', 'debit', 'credit', 'd1']) {
    if (col[required] < 0) {
      throw new CsvFormatError(`Colonne manquante dans le fichier : « ${COLUMNS[required][0]} ».`);
    }
  }

  const cell = (row, name) => (col[name] >= 0 ? (row[col[name]] || '').trim() : '');
  const account = meta.iban || meta.account || '';
  const seen = new Map();
  const txs = [];
  let skipped = 0;
  let unreadable = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row.some((c) => c.trim())) continue;
    const date = parseDate(cell(row, 'date'));
    const debit = parseAmount(cell(row, 'debit'));
    const credit = parseAmount(cell(row, 'credit'));
    // Les sous-lignes d'ordres groupés n'ont ni débit ni crédit : le total est sur la ligne parente.
    if (debit === null && credit === null) {
      skipped++;
      continue;
    }
    // Une écriture réelle dont la date n'est pas comprise : on ne l'invente pas, on la signale.
    if (!date) {
      unreadable++;
      continue;
    }
    const amount = round2(credit !== null && credit !== 0 ? Math.abs(credit) : -Math.abs(debit ?? 0));
    const d1 = cell(row, 'd1');
    const d2 = cell(row, 'd2');
    const d3 = cell(row, 'd3');
    const balance = parseAmount(cell(row, 'balance'));

    let id = cell(row, 'id');
    if (!id) id = 'h' + hash([account, date, amount, balance, d1, d2, d3].join('|'));
    const n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    if (n > 1) id = `${id}#${n}`;

    txs.push({
      id,
      date,
      time: cell(row, 'time'),
      booked: parseDate(cell(row, 'booked')) || date,
      amount,
      currency: cell(row, 'currency') || meta.currency || 'CHF',
      balance,
      d1,
      d2,
      d3,
      account,
      pos: txs.length, // rang dans le fichier, 0 = le plus récent
    });
  }

  // Contrôle d'intégrité : solde initial + mouvements = solde final.
  let check = 'inconnu';
  if (typeof meta.opening === 'number' && typeof meta.closing === 'number' && txs.length) {
    const total = txs.reduce((t, x) => t + x.amount, 0);
    check = Math.abs(meta.opening + total - meta.closing) < 0.01 ? 'ok' : 'ecart';
  }
  return { meta, txs, skipped, unreadable, check };
}
