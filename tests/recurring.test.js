import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRecurring, findPeriod, upcoming } from '../js/core/recurring.js';
import { prepare, catOf, card, twint, bill, salary, monthly, byDate } from './helpers.js';

const detect = (rows, horizon) => {
  const txs = prepare(byDate(rows));
  const h = horizon || txs.reduce((m, t) => (t.date > m ? t.date : m), '');
  return detectRecurring(txs, catOf, h);
};
const named = (series, name) => series.find((s) => s.name === name);

test('findPeriod : mensuel avec décalages de week-end et une échéance sautée', () => {
  const p = findPeriod(['2026-01-05', '2026-02-02', '2026-03-06', '2026-04-01', '2026-06-01', '2026-07-01'], true);
  assert.equal(p.period.id, 'mensuel');
  assert.equal(findPeriod(['2026-01-01', '2026-01-09', '2026-03-20', '2026-03-22'], false), null);
  assert.equal(findPeriod(['2026-01-01', '2026-02-01'], false), null, 'deux dates ne prouvent rien');
  assert.equal(findPeriod(['2026-01-10', '2026-04-11', '2026-07-09', '2026-10-10'], false).period.id, 'trimestriel');
});

test('abonnement mensuel à montant fixe : montant, coût annuel, prochaine échéance', () => {
  const s = named(detect(monthly('2026-05', 6, 16, (d) => twint(d, -15.95, 'SPOTIFYCH'))), 'Spotify');
  assert.ok(s, 'détecté');
  assert.equal(s.kind, 'fixe');
  assert.equal(s.period.id, 'mensuel');
  assert.equal(s.amount, 15.95);
  assert.equal(s.yearly, 191.4);
  assert.equal(s.next, '2026-11-16');
  assert.equal(s.status, 'actif');
  assert.equal(s.count, 6);
});

test('salaire : série de revenus, jour du mois médian', () => {
  const s = detect(monthly('2026-04', 8, 25, (d, i) => salary(i % 2 ? d : d.slice(0, 8) + '24', 5500)))[0];
  assert.equal(s.sign, '+');
  assert.equal(s.cat, 'salaire');
  assert.equal(s.period.id, 'mensuel');
  assert.ok(['2026-12-24', '2026-12-25'].includes(s.next));
});

test('deux primes le même jour comptent pour une échéance ; montant variable = facture', () => {
  const rows = monthly('2026-01', 8, 12, (d) => bill(d, -500, 'ASSURA')).concat(monthly('2026-01', 8, 12, (d, i) => bill(d, [-285, -120, -285, -410, -285, -60, -285, -350][i], 'ASSURA')));
  const s = named(detect(rows), 'Assura');
  assert.equal(s.count, 8);
  assert.equal(s.amount, 785);
  assert.equal(s.kind, 'variable');
  assert.equal(s.txIds.length, 16);
});

test('habitude d’achat irrégulière : pas un paiement récurrent', () => {
  const dates = ['2026-01-03', '2026-01-08', '2026-01-21', '2026-02-02', '2026-02-27', '2026-03-05', '2026-03-06', '2026-04-19', '2026-05-02', '2026-05-30'];
  const rows = dates.map((d, i) => card(d, -(12 + i * 3.7), 'Migros MM Exemple'));
  assert.equal(detect(rows).length, 0);
});

test('achats réguliers mais de montants variables chez un commerçant : écartés', () => {
  const rows = ['2026-08-01', '2026-08-15', '2026-08-29', '2026-09-12', '2026-09-26'].map((d, i) => card(d, -[43, 14, 22, 19, 31][i], 'INTERMARCHE', '75001 PARIS'));
  assert.equal(detect(rows).length, 0);
});

test('abonnement fixe caché parmi d’autres achats du même marchand', () => {
  const sub = monthly('2026-01', 7, 3, (d) => twint(d, -9.9, 'BOUTIQUE EXEMPLE'));
  const extra = [twint('2026-01-19', -120, 'BOUTIQUE EXEMPLE'), twint('2026-03-08', -64.5, 'BOUTIQUE EXEMPLE'), twint('2026-03-27', -18, 'BOUTIQUE EXEMPLE'), twint('2026-06-14', -230, 'BOUTIQUE EXEMPLE')];
  const series = detect([...sub, ...extra]);
  assert.equal(series.length, 1);
  assert.equal(series[0].amount, 9.9);
  assert.equal(series[0].count, 7);
  assert.match(series[0].id, /@990$/);
});

test('série terminée : plus de paiement depuis longtemps', () => {
  const rows = [...monthly('2026-01', 5, 1, (d) => bill(d, -1340, 'Régie Ancienne Immobilier SA')), card('2026-11-20', -5, 'Autre')];
  const s = named(detect(rows), 'Régie Ancienne Immobilier SA');
  assert.equal(s.status, 'termine');
  assert.equal(s.next, null);
});

test('hausse de prix repérée sur la dernière échéance', () => {
  const s = detect(monthly('2026-01', 6, 10, (d, i) => twint(d, i === 5 ? -17.95 : -15.95, 'NETFLIX')))[0];
  assert.equal(s.kind, 'fixe', 'un abonnement qui augmente reste à montant fixe');
  assert.ok(s.change);
  assert.equal(s.change.from, 15.95);
  assert.equal(s.change.to, 17.95);
  assert.equal(s.change.diff, 2);
  assert.equal(s.amount, 17.95, 'le montant affiché est le nouveau prix');
  assert.equal(s.yearly, 215.4);
  // Trois échéances au nouveau prix plus tard, ce n'est plus une nouvelle.
  const later = detect(monthly('2026-01', 9, 10, (d, i) => twint(d, i >= 5 ? -17.95 : -15.95, 'NETFLIX')))[0];
  assert.equal(later.kind, 'fixe');
  assert.equal(later.change, null);
  assert.equal(later.amount, 17.95);
});

test('opérateur payé sans rythme net : facture irrégulière avec coût mensuel moyen', () => {
  const rows = [['2026-05-19', -87], ['2026-07-14', -26], ['2026-08-10', -30], ['2026-10-15', -57], ['2026-12-03', -32]].map(([d, a]) => twint(d, a, 'WINGO'));
  const s = detect(rows)[0];
  assert.equal(s.kind, 'irregulier');
  assert.equal(s.period, null);
  assert.equal(s.monthly, 29);
  assert.equal(s.status, 'actif');
});

test('facture d’assurance vue une seule fois : supposée annuelle, à confirmer', () => {
  const s = detect([bill('2026-01-05', -903.1, 'GENERALI Assurances Générales SA'), card('2026-06-01', -10, 'Autre')])[0];
  assert.equal(s.name, 'Generali');
  assert.equal(s.guess, true);
  assert.equal(s.period.id, 'annuel');
  assert.equal(s.next, '2027-01-05');
  assert.equal(s.monthly, 75.26);
});

test('un achat isolé hors catégories à échéance n’est pas supposé annuel', () => {
  assert.equal(detect([twint('2026-02-01', -450, 'IKEA AG'), card('2026-06-01', -10, 'Autre')]).length, 0);
});

test('recharges de carte et remboursements ne sont jamais récurrents', () => {
  const topups = monthly('2026-01', 6, 5, (d) => ({ date: d, amount: -100, d1: 'XXXX XXXX XXXX 1234;MOI', d2: 'Paiement à une carte' }));
  const refunds = monthly('2026-01', 6, 7, (d) => ({ date: d, amount: 10, d1: 'Digitec Galaxus', d2: 'Extourne UBS TWINT' }));
  assert.equal(detect([...topups, ...refunds]).length, 0);
});

test('upcoming : échéances attendues dans une fenêtre, triées par date', () => {
  const rows = [...monthly('2026-06', 6, 2, (d) => bill(d, -1340, 'Régie Exemple Immobilier SA')), ...monthly('2026-06', 6, 16, (d) => twint(d, -15.95, 'SPOTIFYCH')), ...monthly('2026-06', 6, 25, (d) => salary(d, 5500))];
  const series = detect(rows, '2026-12-05');
  const due = upcoming(series, '2026-12-01', '2026-12-31');
  assert.deepEqual(due.map((u) => [u.date, u.series.sign, u.amount]), [['2026-12-02', '-', 1340], ['2026-12-16', '-', 15.95], ['2026-12-25', '+', 5500]]);
  const two = upcoming(series, '2026-12-06', '2027-01-31').filter((u) => u.series.name === 'Spotify');
  assert.deepEqual(two.map((u) => u.date), ['2026-12-16', '2027-01-16']);
});

test('trois achats dont le dernier diffère : pas assez pour conclure à un abonnement', () => {
  assert.equal(detect([twint('2026-04-15', -30, 'SALON EXEMPLE'), twint('2026-05-20', -30, 'SALON EXEMPLE'), twint('2026-06-16', -27, 'SALON EXEMPLE')]).length, 0);
});
