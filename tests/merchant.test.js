import test from 'node:test';
import assert from 'node:assert/strict';
import { describe } from '../js/core/merchant.js';
import { categorize, ruleId } from '../js/core/categorize.js';
import { prettyCase, keyOf } from '../js/core/text.js';

const d = (d1, d2 = '', d3 = '', amount = -10) => describe({ d1, d2, d3, amount });
const cat = (d1, d2 = '', amount = -10, rules = {}, extra = {}) => {
  const tx = { d1, d2, d3: '', amount, ...extra };
  tx.x = describe(tx);
  return categorize(tx, rules);
};

test('types d’écriture reconnus', () => {
  assert.equal(d('Coop Pronto 1234;3000 Bern', '11111111-0 11/28; Paiement carte de debit').type, 'card');
  assert.equal(d('DIGITEC GALAXUS; Paiement UBS TWINT').type, 'twint');
  assert.equal(d(', PRENOM; Débit UBS TWINT').type, 'twint_p2p');
  assert.equal(d('Nom, Prenom', 'Crédit UBS TWINT', '', 20).type, 'twint_p2p');
  assert.equal(d('XXXX XXXX XXXX 1234;TITULAIRE', 'Paiement à une carte').type, 'card_topup');
  assert.equal(d('EMPLOYEUR SA;Rue 1', 'Entrée salaire', '', 5000).type, 'salary');
  assert.equal(d('Digitec Galaxus', 'Extourne UBS TWINT', '', 39).type, 'refund');
  assert.equal(d('Régie Exemple SA;Rue 1', 'ordre permanent').type, 'standing');
  assert.equal(d('ASSURA;1000 Lausanne', 'Ordre e-banking').type, 'ebanking');
  assert.equal(d('Solde décompte des prix prestations').type, 'bank_fee');
  assert.equal(d('UBS Agence', '11111111-0 11/28; Retrait au Bancomat UBS').type, 'atm_out');
  assert.equal(d('UBS Agence', '11111111-0 11/28; Versement au Bancomat', '', 100).type, 'atm_in');
  assert.equal(d('SOCIETE X;Rue 1', 'credit', '', 100).type, 'credit');
});

test('les succursales d’une enseigne sont regroupées sous un seul marchand', () => {
  const a = d('COOP-1234 VILLE EXEMPLE; Paiement UBS TWINT');
  const b = d('Coop-5678 Quartier;3000 Bern', '1-0 11/28; Paiement carte de debit');
  assert.equal(a.key, 'COOP');
  assert.equal(b.key, 'COOP');
  assert.equal(a.name, 'Coop');
  assert.equal(d('COOP PRONTO 1234 BERN; Paiement UBS TWINT').key, 'COOP PRONTO');
  assert.equal(d("MCDONALD'S; Paiement UBS TWINT").key, d('MC DONALDS 00123;10115 BERLIN', '1-0 11/28; Paiement carte de debit').key);
  assert.equal(d('IKEA AG; Paiement UBS TWINT').key, d('IKEA SA; Paiement UBS TWINT').key);
});

test('variantes d’adresse : même marchand', () => {
  const k1 = d('ASSURA;1000 Lausanne', 'Ordre e-banking').key;
  const k2 = d('Assura;Case postale; 1000 Lausanne; CH', 'Ordre e-banking').key;
  assert.equal(k1, k2);
});

test('préfixes de terminaux retirés, lieu extrait', () => {
  const x = d('SumUp  *Chez Exemple;75001 PARIS', '1-0 11/28; Paiement carte de debit');
  assert.equal(x.name, 'Chez Exemple');
  assert.equal(x.place, '75001 PARIS');
  assert.equal(d('LS Exemple Sarl;3000 Bern', '1-0 11/28; Paiement carte de debit').name, 'Exemple Sarl');
});

test('recharge de carte : numéro masqué, particulier TWINT : virgule initiale retirée', () => {
  const c = d('XXXX XXXX XXXX 1234;TITULAIRE CARTE', 'Paiement à une carte');
  assert.equal(c.name, 'Carte •••• 1234');
  assert.equal(c.key, 'CARTE 1234');
  const p = d(', PRENOM 2; Débit UBS TWINT');
  assert.equal(p.name, 'Prenom 2');
  assert.ok(p.key.startsWith('TWINT '));
});

test('devise étrangère, frais et motif lus dans Description3', () => {
  const x = d(
    'INTERMARCHE;75001 PARIS',
    '1-0 11/28; Paiement carte de debit',
    "Montant de la transaction carte: -19.85 EUR; Exchange rate: 0.942504; Coûts: Paiement UBS Debit Card à l'étranger -1.00 CHF; No de transaction: X"
  );
  assert.deepEqual(x.fx, { amount: 19.85, currency: 'EUR', rate: 0.942504 });
  assert.equal(x.fee, 1);
  assert.match(x.feeLabel, /étranger/);
  const y = d('WINGO; Paiement UBS TWINT', '', 'Motif du paiement: Rue Exemple 1, 3000 Bern; TWINT-Acc.:+41000000000; No de transaction: Y');
  assert.equal(y.memo, 'Rue Exemple 1, 3000 Bern');
  assert.equal(y.fee, 0);
  assert.equal(d('X;Y', 'Ordre e-banking', 'Coûts: E-Banking intérieur; No de transaction: Z').fee, 0);
});

test('prettyCase et keyOf', () => {
  assert.equal(prettyCase('DIGITEC GALAXUS'), 'Digitec Galaxus');
  assert.equal(prettyCase("MEYER'S FACTORY"), "Meyer's Factory");
  assert.equal(prettyCase('ACTIV FITNESS AG'), 'Activ Fitness AG');
  assert.equal(prettyCase('Déjà Mixte SA'), 'Déjà Mixte SA');
  assert.equal(keyOf('1234 DECATHLON Exemple-2'), 'DECATHLON EXEMPLE');
  assert.equal(keyOf('Genève & Cie'), 'GENEVE CIE');
});

test('catégorisation automatique des cas courants', () => {
  assert.equal(cat('MIGROS VILLE EXEMPLE; Paiement UBS TWINT').cat, 'courses');
  assert.equal(cat('MIGROL SERVICE; Paiement UBS TWINT', '', -45).cat, 'carburant');
  assert.equal(cat('GALAXUS MOBILE; Paiement UBS TWINT').cat, 'telecom');
  assert.equal(cat('DIGITEC GALAXUS; Paiement UBS TWINT').cat, 'shopping');
  assert.equal(cat('ASSURA;1000 Lausanne', 'Ordre e-banking').cat, 'assurance-maladie');
  assert.equal(cat('Régie Exemple Immobilier SA;Rue 1', 'ordre permanent', -1500).cat, 'loyer');
  assert.equal(cat('BARBER SHOP EXEMPLE; Paiement UBS TWINT').cat, 'beaute');
  assert.equal(cat('THE BOWLING; Paiement UBS TWINT').cat, 'loisirs');
  assert.equal(cat('MIGROS AEROPORT; Paiement UBS TWINT').cat, 'courses');
  assert.equal(cat('Interactive Brokers LLC;One Plaza', 'Ordre e-banking', -5000).cat, 'epargne');
  assert.equal(cat('EMPLOYEUR SA;Rue 1', 'Entrée salaire', 5000).cat, 'salaire');
  assert.equal(cat('XXXX XXXX XXXX 1234;MOI', 'Paiement à une carte', -50).cat, 'cartes');
  assert.equal(cat(', AMI; Débit UBS TWINT', '', -20).cat, 'twint-amis');
  assert.equal(cat('Solde décompte des prix prestations').cat, 'frais-bancaires');
  assert.equal(cat('Boutique Sans Indice;1200 Genève', '1-0 11/28; Paiement carte de debit').cat, 'a-classer');
  assert.equal(cat('SOCIETE X;Rue 1', 'credit', 250).cat, 'autres-revenus');
});

test('station-service : le montant départage carburant et en-cas', () => {
  assert.equal(cat('COOP PRONTO 1234 BERN; Paiement UBS TWINT', '', -25.04).cat, 'carburant');
  assert.equal(cat('COOP PRONTO 1234 BERN; Paiement UBS TWINT', '', -81.44).cat, 'carburant');
  const snack = cat('COOP PRONTO 1234 BERN; Paiement UBS TWINT', '', -8.95);
  assert.equal(snack.cat, 'courses');
  assert.equal(snack.tag, 'depannage');
  assert.equal(cat('SOCAR BERN; Paiement UBS TWINT', '', -60).cat, 'carburant');
  assert.equal(cat('SOCAR BERN; Paiement UBS TWINT', '', -2.9).cat, 'courses');
});

test('priorités : manuel > règle apprise > type > règle du débit pour un remboursement > intégré', () => {
  const rules = { '-EMPLOYEUR SA': 'restaurants', '-DIGITEC GALAXUS': 'maison', '-BOUTIQUE SANS INDICE': 'cadeaux' };
  // La règle créée sur les débits ne touche pas le salaire du même nom.
  assert.equal(cat('Employeur SA;3000 Lieu', '1-0 11/28; Paiement carte de debit', -9, rules).cat, 'restaurants');
  assert.equal(cat('EMPLOYEUR SA;Rue 1', 'Entrée salaire', 5000, rules).cat, 'salaire');
  // Un remboursement suit la règle apprise côté débit.
  assert.deepEqual(cat('Digitec Galaxus', 'Extourne UBS TWINT', 39, rules), { cat: 'maison', src: 'regle', tag: null });
  assert.equal(cat('Boutique Sans Indice;1200 Genève', '1-0 11/28; Remboursement carte de debit', 5, rules).cat, 'cadeaux');
  // Le choix manuel l'emporte sur tout.
  assert.equal(cat('DIGITEC GALAXUS; Paiement UBS TWINT', '', -10, rules, { cat: 'loisirs' }).cat, 'loisirs');
  // Une catégorie supprimée est ignorée.
  const tx = { d1: 'DIGITEC GALAXUS; Paiement UBS TWINT', d2: '', d3: '', amount: -10, cat: 'supprimee' };
  tx.x = describe(tx);
  assert.equal(categorize(tx, {}, (id) => id !== 'supprimee').cat, 'shopping');
  assert.equal(ruleId('COOP', -1), '-COOP');
  assert.equal(ruleId('COOP', 1), '+COOP');
});
