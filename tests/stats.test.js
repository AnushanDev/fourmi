import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, reference, cumulative, categoryRows, topMerchants, balanceInfo, forecast, byRecency, placements, placedAt } from '../js/core/stats.js';
import { detectRecurring } from '../js/core/recurring.js';
import { buildInsights } from '../js/core/insights.js';
import { prepare, catOf, card, twint, bill, salary, monthly, byDate } from './helpers.js';

const IB = (date, amount) => ({ date, amount, d1: 'Interactive Brokers LLC;One Plaza; US', d2: 'Ordre e-banking' });
const topup = (date, amount) => ({ date, amount, d1: 'XXXX XXXX XXXX 1234;MOI', d2: 'Paiement à une carte' });

test('revenus, dépenses, épargne et placements d’un mois ; les remboursements se déduisent', () => {
  const txs = prepare(
    byDate([
      salary('2026-03-25', 5000),
      bill('2026-03-01', -1500, 'Régie Exemple Immobilier SA'),
      twint('2026-03-10', -200, 'DIGITEC GALAXUS'),
      { date: '2026-03-12', amount: 50, d1: 'Digitec Galaxus', d2: 'Extourne UBS TWINT' },
      card('2026-03-14', -80, 'Migros MM Exemple'),
      IB('2026-03-26', -1000),
      { date: '2026-03-27', amount: -300, d1: 'Compte Exemple;Rue 1', d2: 'Ordre e-banking', cat: 'transfert' },
    ]),
    { '-COMPTE EXEMPLE': 'transfert' }
  );
  const stats = buildStats(txs, catOf);
  const M = stats.byMonth.get('2026-03');
  assert.equal(M.income, 5000);
  assert.equal(M.expense, 1730, '1500 + (200 − 50) + 80 ; ni le placement ni le transfert');
  assert.equal(M.saving, 1000);
  assert.equal(M.net, 3270);
  assert.equal(M.byCat.get('shopping'), 150);
  assert.deepEqual(M.byNature, { fixe: 1500, essentiel: 80, envies: 150, inconnu: 0 });
  assert.equal(stats.horizon, '2026-03-27');
  assert.equal(M.partial, true, 'le mois de la dernière écriture est en cours');
});

test('placements : versements cumulés par destination, nets des retraits, hors dépenses', () => {
  const back = (date, amount) => ({ date, amount, d1: 'Interactive Brokers LLC;One Plaza; US', d2: 'Crédit' });
  const viac = (date, amount) => ({ date, amount, d1: 'VIAC Fondation de placement;Rue Exemple 3; 4000 Bâle; CH', d2: 'Ordre permanent' });
  const txs = prepare(
    byDate([
      salary('2026-01-25', 6000),
      IB('2026-02-10', -5000),
      viac('2026-02-10', -500),
      card('2026-02-12', -80, 'Migros MM Exemple'),
      IB('2026-04-03', -2000),
      back('2026-06-15', 1500),
      viac('2026-07-01', -500),
      back('2026-09-20', 9000),
    ])
  );
  const pl = placements(txs, catOf);
  assert.equal(pl.count, 6, 'la dépense et le salaire ne sont pas des placements');
  assert.equal(pl.paid, 8000);
  assert.equal(pl.back, 10500);
  assert.equal(pl.total, 1000, 'le courtier est soldé, il reste les 1000 du 3e pilier');
  assert.equal(pl.first, '2026-02-10');
  assert.equal(pl.last, '2026-09-20');
  assert.deepEqual(
    pl.dests.map((d) => [d.name, d.net, d.count, d.last]),
    [
      ['VIAC Fondation de placement', 1000, 2, '2026-07-01'],
      ['Interactive Brokers LLC', 0, 4, '2026-09-20'],
    ]
  );
  assert.deepEqual(pl.steps, [
    { date: '2026-02-10', total: 5500 },
    { date: '2026-04-03', total: 7500 },
    { date: '2026-06-15', total: 6000 },
    { date: '2026-07-01', total: 6500 },
    { date: '2026-09-20', total: 1000 },
  ]);
  assert.equal(placedAt(pl, '2026-02-09'), 0);
  assert.equal(placedAt(pl, '2026-02-28'), 5500);
  assert.equal(placedAt(pl, '2026-06-30'), 6000);
  assert.equal(placedAt(pl, '2026-12-31'), 1000);

  const stats = buildStats(txs, catOf);
  assert.equal(stats.byMonth.get('2026-02').expense, 80, 'un versement n’est pas une dépense');
  assert.equal(stats.byMonth.get('2026-02').saving, 5500);
  assert.equal(stats.byMonth.get('2026-06').saving, -1500, 'un retrait diminue le montant placé du mois');
  assert.equal(stats.byMonth.get('2026-09').income, 0, 'un retrait n’est pas un revenu');
  assert.deepEqual(placements([], catOf), { total: 0, paid: 0, back: 0, count: 0, first: '', last: '', dests: [], steps: [] });
});

test('mois continus même sans écriture, cumul journalier', () => {
  const txs = prepare(byDate([card('2026-01-10', -100, 'Migros A'), card('2026-01-20', -50, 'Migros A'), card('2026-03-31', -30, 'Migros A')]));
  const stats = buildStats(txs, catOf);
  assert.deepEqual(stats.months, ['2026-01', '2026-02', '2026-03']);
  assert.equal(stats.byMonth.get('2026-02').expense, 0);
  const cum = cumulative(stats.byMonth.get('2026-01'));
  assert.equal(cum[9], 0);
  assert.equal(cum[10], 100);
  assert.equal(cum[20], 150);
  assert.equal(cum[31], 150);
  assert.equal(stats.byMonth.get('2026-03').partial, false, 'dernière écriture le 31 : mois complet');
  assert.equal(stats.byMonth.get('2026-01').partial, true, 'les données commencent le 10 : premier mois incomplet');
});

test('référence = médiane des mois complets précédents, insensible à un mois exceptionnel', () => {
  const amounts = [400, 420, 380, 3000, 410, 390];
  const rows = monthly('2026-01', 6, 1, (d, i) => card(d, -amounts[i], 'Migros A')).concat([card('2026-07-01', -500, 'Migros A'), card('2026-07-31', -1, 'Migros A')]);
  const stats = buildStats(prepare(byDate(rows)), catOf);
  const ref = reference(stats, '2026-07');
  assert.deepEqual(ref.months, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
  assert.equal(ref.expense, 405);
  assert.equal(ref.byCat.get('courses'), 405);
  assert.equal(reference(stats, '2026-01'), null, 'aucun mois avant le premier');
  const row = categoryRows(stats.byMonth.get('2026-07'), ref, catOf)[0];
  assert.equal(row.id, 'courses');
  assert.equal(row.amount, 501);
  assert.equal(row.diff, 96);
});

test('solde : dernière écriture connue, ordre du fichier respecté dans une même journée', () => {
  const txs = prepare(byDate([card('2026-05-01', -100, 'A'), card('2026-05-02', -10, 'B'), card('2026-05-02', -20, 'C')]), {}, { opening: 500 });
  const bal = balanceInfo(txs);
  assert.equal(bal.current, 370);
  assert.equal(bal.date, '2026-05-02');
  assert.deepEqual(bal.series, [{ date: '2026-05-01', balance: 400 }, { date: '2026-05-02', balance: 370 }]);
  // Un import plus récent passe devant pour la même date.
  const older = { date: '2026-05-02', imp: 1, pos: 0 };
  const newer = { date: '2026-05-02', imp: 2, pos: 7 };
  assert.ok(byRecency(newer, older) < 0);
  assert.ok(byRecency({ date: '2026-05-03', imp: 1, pos: 9 }, newer) < 0);
});

test('marchands classés par dépense, remboursements déduits', () => {
  const txs = prepare(byDate([twint('2026-03-01', -200, 'ZALANDO'), twint('2026-03-05', -100, 'ZALANDO'), { date: '2026-03-08', amount: 100, d1: 'Zalando', d2: 'Extourne UBS TWINT' }, card('2026-03-09', -60, 'Restaurant Exemple'), bill('2026-03-10', -900, 'ASSURA')]));
  const top = topMerchants(txs, catOf, { natures: ['envies'] });
  assert.deepEqual(top.map((m) => [m.name, m.total, m.count]), [['Zalando', 200, 2], ['Restaurant Exemple', 60, 1]]);
});

function scenario() {
  // 6 mois complets (juin → novembre) puis décembre en cours, arrêté au 5.
  const rows = [
    ...monthly('2026-06', 6, 25, (d) => salary(d, 5500)),
    ...monthly('2026-06', 7, 2, (d) => bill(d, -1340, 'Régie Exemple Immobilier SA')),
    ...monthly('2026-06', 6, 12, (d) => bill(d, -400, 'ASSURA')),
    ...monthly('2026-06', 6, 16, (d) => twint(d, -15.95, 'SPOTIFYCH')),
    ...monthly('2026-06', 6, 4, (d) => twint(d, -38, 'GALAXUS MOBILE')),
    ...monthly('2026-06', 6, 9, (d) => twint(d, -29, 'WINGO')),
    // Dépenses courantes : montants et jours qui varient, comme dans la vraie vie.
    ...monthly('2026-06', 6, 8, (d, i) => card(d.slice(0, 8) + ['08', '10', '06', '09', '07', '11'][i], -[300, 310, 290, 300, 305, 295][i], 'Migros MM Exemple')),
    ...monthly('2026-06', 6, 20, (d, i) => card(d.slice(0, 8) + ['20', '17', '23', '19', '26', '14'][i], -[200, 190, 210, 200, 220, 180][i], 'Restaurant Exemple')),
    ...monthly('2026-06', 6, 21, (d) => topup(d, -150)),
    twint('2026-12-04', -38, 'GALAXUS MOBILE'),
    card('2026-12-05', -45, 'Migros MM Exemple'),
  ];
  const txs = prepare(byDate(rows));
  const stats = buildStats(txs, catOf);
  const series = detectRecurring(txs, catOf, stats.horizon);
  return { txs, stats, series };
}

test('projection de fin de mois et reste à dépenser', () => {
  const { stats, series } = scenario();
  assert.equal(stats.horizon, '2026-12-05');
  const f = forecast(stats, series, catOf, 500);
  assert.equal(f.ym, '2026-12');
  assert.equal(f.daysLeft, 26);
  assert.equal(f.upcomingIn, 5500, 'salaire attendu le 25');
  // À venir en décembre : Wingo le 9, Assura le 12, Spotify le 16 (loyer et Galaxus Mobile déjà payés).
  assert.deepEqual(f.dueOut.map((u) => u.series.name).sort(), ['Assura', 'Spotify', 'Wingo']);
  assert.equal(f.upcomingOut, 444.95);
  assert.equal(f.fixedPaid, 1378);
  assert.equal(f.variableSpent, 45);
  // Habituellement après le 5 du mois, hors récurrent : courses ~300 + restaurant ~200 + recharge 150.
  assert.equal(f.usualRest, 650);
  assert.equal(f.projectedExpense, 1423 + 444.95 + 650);
  assert.equal(f.projectedNet, 5500 - 2517.95);
  assert.equal(f.budget, 5500 - 500 - 1378 - 444.95);
  assert.equal(f.left, f.budget - 45);
  assert.equal(f.perDay, Math.round((f.left / 26) * 100) / 100);
});

test('le coach signale les doublons télécom, les abonnements et la part invisible des recharges', () => {
  const { txs, stats, series } = scenario();
  const insights = buildInsights({ txs, stats, series, catOf, ym: '2026-11' });
  const ids = insights.map((i) => i.id);
  assert.ok(ids.includes('doublon-opérateurs télécom'), ids.join(', '));
  assert.ok(ids.includes('abonnements'));
  assert.ok(ids.includes('angle-mort'));
  assert.ok(ids.includes('taux-epargne'));
  const dup = insights.find((i) => i.id === 'doublon-opérateurs télécom');
  assert.match(dup.title, /^2 opérateurs/);
  assert.equal(dup.value, (38 + 29) * 12 - 29 * 12);
  for (let i = 1; i < insights.length; i++) assert.ok(insights[i - 1].value >= insights[i].value, 'triés par enjeu');
  for (const i of insights) assert.ok(i.title && i.text && i.emoji && ['alerte', 'astuce', 'bravo', 'info'].includes(i.tone));
  assert.deepEqual(buildInsights({ txs: [], stats: buildStats([], catOf), series: [], catOf, ym: '2026-11' }), []);
});

test('un pic de dépense du mois ressort dans les constats mensuels', () => {
  const rows = [...monthly('2026-01', 6, 15, (d) => card(d, -100, 'Restaurant Exemple')), card('2026-07-10', -420, 'Restaurant Exemple'), card('2026-07-31', -5, 'Migros A')];
  const txs = prepare(byDate(rows));
  const stats = buildStats(txs, catOf);
  const insights = buildInsights({ txs, stats, series: [], catOf, ym: '2026-07' });
  const pic = insights.find((i) => i.id === 'pic-restaurants');
  assert.ok(pic, insights.map((i) => i.id).join(', '));
  assert.equal(pic.scope, 'mois');
  assert.match(pic.title, /320 CHF de plus/);
});
