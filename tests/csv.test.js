import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUbsCsv, parseDelimited, parseAmount, parseDate, decodeBytes, CsvFormatError } from '../js/core/csv.js';
import { makeCsv, card, twint } from './helpers.js';

test('parseDelimited gère guillemets, séparateur dans un champ et CRLF', () => {
  const rows = parseDelimited('a;"b;c";"d ""e"""\r\n1;;3\r\n');
  assert.deepEqual(rows, [['a', 'b;c', 'd "e"'], ['1', '', '3']]);
});

test('parseAmount comprend les écritures suisses et françaises', () => {
  assert.equal(parseAmount('-30.03'), -30.03);
  assert.equal(parseAmount("1'340.50"), 1340.5);
  assert.equal(parseAmount('1 340,50'), 1340.5);
  assert.equal(parseAmount('1.340,50'), 1340.5);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
});

test('parseDate accepte années sur 2 ou 4 chiffres et rejette le reste', () => {
  assert.equal(parseDate('05.12.26'), '2026-12-05');
  assert.equal(parseDate('5.1.2026'), '2026-01-05');
  assert.equal(parseDate('2026-12-05'), '');
  assert.equal(parseDate('32.13.26'), '');
});

test('un export complet est lu : méta, ordre, montants signés, contrôle des soldes', () => {
  const csv = makeCsv([
    card('2026-03-01', -12.5, 'Boulangerie Exemple'),
    twint('2026-03-02', -40, 'MAGASIN TEST'),
    { date: '2026-03-03', amount: 2500, d1: 'EMPLOYEUR SA;Rue 1; 1200 Genève; CH', d2: 'Entrée salaire' },
  ]);
  const { meta, txs, skipped, check } = parseUbsCsv(csv);
  assert.equal(txs.length, 3);
  assert.equal(skipped, 0);
  assert.equal(check, 'ok');
  assert.equal(meta.opening, 1000);
  assert.equal(meta.closing, 3447.5);
  assert.equal(meta.iban, 'CH0000000000000000000');
  assert.equal(meta.from, '2026-03-01');
  // La plus récente d'abord, comme dans le fichier.
  assert.deepEqual(txs.map((t) => t.amount), [2500, -40, -12.5]);
  assert.deepEqual(txs.map((t) => t.pos), [0, 1, 2]);
  assert.equal(txs[2].date, '2026-03-01');
  assert.equal(txs[2].d1, 'Boulangerie Exemple;1200 Genève');
  assert.equal(txs[0].balance, 3447.5);
});

test('un solde final incohérent est signalé', () => {
  const csv = makeCsv([card('2026-03-01', -10, 'A')]).replace('Solde final:;990', 'Solde final:;123');
  assert.equal(parseUbsCsv(csv).check, 'ecart');
});

test('fichier sans en-tête UBS : erreur explicite', () => {
  assert.throws(() => parseUbsCsv('nom;prenom\r\nA;B\r\n'), CsvFormatError);
  assert.throws(() => parseUbsCsv(''), CsvFormatError);
});

test('les sous-lignes sans débit ni crédit sont ignorées et comptées', () => {
  const csv = makeCsv([card('2026-03-01', -10, 'A')]) + '01.03.26;;01.03.26;01.03.26;CHF;;;-4;;X1;Détail;;;\r\n';
  const res = parseUbsCsv(csv);
  assert.equal(res.txs.length, 1);
  assert.equal(res.skipped, 1);
});

test('sans numéro de transaction, un identifiant stable est calculé ; les doublons internes sont distingués', () => {
  const rows = [
    { ...card('2026-03-01', -10, 'A'), id: '' },
    { ...card('2026-03-01', -10, 'A'), id: '' },
    { ...card('2026-03-02', -5, 'B'), id: 'SAME' },
    { ...card('2026-03-03', -6, 'C'), id: 'SAME' },
  ];
  const a = parseUbsCsv(makeCsv(rows)).txs.map((t) => t.id);
  const b = parseUbsCsv(makeCsv(rows)).txs.map((t) => t.id);
  assert.deepEqual(a, b, 'identifiants reproductibles');
  assert.equal(new Set(a).size, 4, 'tous distincts');
  assert.ok(a.includes('SAME') && a.includes('SAME#2'));
  assert.ok(a.filter((id) => id.startsWith('h')).length === 2);
});

test('decodeBytes : UTF-8 avec BOM, sinon repli Windows-1252', () => {
  const utf8 = new TextEncoder().encode('﻿Débit');
  assert.equal(decodeBytes(utf8).replace(/^﻿/, ''), 'Débit');
  const latin = new Uint8Array([0x44, 0xe9, 0x62, 0x69, 0x74]); // « Débit » en Windows-1252
  assert.equal(decodeBytes(latin), 'Débit');
});

test('un export sans BOM et avec fins de ligne Unix est lu aussi', () => {
  const csv = makeCsv([card('2026-03-01', -10, 'A')], { bom: false }).replace(/\r\n/g, '\n');
  assert.equal(parseUbsCsv(csv).txs.length, 1);
});
