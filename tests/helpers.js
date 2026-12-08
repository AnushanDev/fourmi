// Fabrique de faux exports UBS pour les tests. Aucune donnée réelle ici.

import { parseUbsCsv } from '../js/core/csv.js';
import { describe } from '../js/core/merchant.js';
import { categorize } from '../js/core/categorize.js';
import { DEFAULT_CATEGORIES } from '../js/core/categories.js';

const HEADER =
  'Date de transaction;Heure de transaction;Date de comptabilisation;Date de valeur;Devise;Débit;Crédit;Sous-montant;Solde;No de transaction;Description1;Description2;Description3;Notes de bas de page';

const q = (s) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const ddmmyy = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}`;

/**
 * Deux formes du même export :
 *   par défaut      dates « JJ.MM.AA » et BOM : le fichier réenregistré par un tableur
 *   native: true    dates « AAAA-MM-JJ », sans BOM, point-virgule en fin de ligne : le fichier tel qu'il sort de l'e-banking
 * @param {{date:string, amount:number, d1:string, d2?:string, d3?:string, id?:string, time?:string}[]} rows  du plus ancien au plus récent
 * @param {{opening?:number, bom?:boolean, native?:boolean}} [opts]
 */
export function makeCsv(rows, { opening = 1000, native = false, bom = !native } = {}) {
  const day = native ? (iso) => iso : ddmmyy;
  const end = native ? ';' : '';
  let balance = opening;
  const lines = rows.map((r, i) => {
    balance = Math.round((balance + r.amount) * 100) / 100;
    const id = r.id === undefined ? `T${String(i).padStart(6, '0')}` : r.id;
    return [
      day(r.date),
      r.time || '',
      day(r.date),
      day(r.date),
      'CHF',
      r.amount < 0 ? String(r.amount) : '',
      r.amount >= 0 ? String(r.amount) : '',
      '',
      String(balance),
      id,
      q(r.d1),
      q(r.d2 || ''),
      q(r.d3 || (id ? `No de transaction: ${id}` : '')),
      '',
    ].join(';') + end;
  });
  const head = [
    'Numéro de compte:;0000 00000000.00;;;;;;;;;;;;',
    'IBAN:;CH00 0000 0000 0000 0000 0;;;;;;;;;;;;',
    `Du:;${rows.length ? day(rows[0].date) : ''};;;;;;;;;;;;`,
    `Au:;${rows.length ? day(rows[rows.length - 1].date) : ''};;;;;;;;;;;;`,
    `Solde initial:;${opening};;;;;;;;;;;;`,
    `Solde final:;${balance};;;;;;;;;;;;`,
    'Évaluation en:;CHF;;;;;;;;;;;;',
    `Nombre de transactions dans cette période:;${rows.length};;;;;;;;;;;;`,
    ';;;;;;;;;;;;;',
    HEADER + end,
  ];
  // UBS liste les écritures de la plus récente à la plus ancienne.
  return (bom ? '﻿' : '') + [...head, ...lines.reverse()].join('\r\n') + '\r\n';
}

export const CATS = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
export const catOf = (id) => CATS.get(id);

/** Transactions prêtes pour les modules d'analyse (enrichies et catégorisées). */
export function prepare(rows, rules = {}, opts) {
  const { txs } = parseUbsCsv(makeCsv(rows, opts));
  for (const t of txs) {
    t.x = describe(t);
    const r = categorize(t, rules);
    t.c = r.cat;
    t.src = r.src;
    t.tag = r.tag;
  }
  return txs;
}

export const card = (date, amount, name, place = '1200 Genève') => ({
  date,
  amount,
  d1: `${name};${place}`,
  d2: '12345678-0 01/30; Paiement carte de debit',
});
export const twint = (date, amount, name) => ({ date, amount, d1: `${name}; Paiement UBS TWINT` });
export const bill = (date, amount, name) => ({ date, amount, d1: `${name};Rue Exemple 1; 1200 Genève; CH`, d2: 'Ordre e-banking' });
export const salary = (date, amount, name = 'EMPLOYEUR EXEMPLE SA') => ({ date, amount, d1: `${name};Rue Exemple 2; 1200 Genève; CH`, d2: 'Entrée salaire' });

/** Une écriture par mois, de `from` (AAAA-MM) sur `n` mois, au jour `day`. */
export function monthly(from, n, day, make) {
  const out = [];
  let y = +from.slice(0, 4);
  let m = +from.slice(5, 7);
  for (let i = 0; i < n; i++) {
    out.push(make(`${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`, i));
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export const byDate = (rows) => [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
