// Moteur de catégorisation. Ordre de priorité :
//   1. choix manuel sur la transaction
//   2. règle apprise (marchand + sens débit/crédit) — créée quand tu corriges une catégorie
//   3. type d'écriture sans ambiguïté (salaire, frais de compte, recharge de carte…)
//   4. pour un crédit : règle apprise du même marchand côté débit (c'est un remboursement)
//   5. règles intégrées par mots-clés et enseignes
//   6. à défaut : « Autres revenus » pour un virement reçu, sinon « À classer »

import { TYPE_CATEGORY, UNSORTED } from './categories.js';

export const ruleId = (key, amount) => (amount < 0 ? '-' : '+') + key;

/**
 * @param {object} tx  transaction enrichie : { amount, cat?, x: describe(tx) }
 * @param {Record<string,string>} rules  règles apprises : ruleId → id de catégorie
 * @param {(id:string)=>boolean} exists  la catégorie existe-t-elle encore ?
 * @returns {{cat:string, src:'manuel'|'regle'|'auto'|'aucune', tag:string|null}}
 */
export function categorize(tx, rules, exists = () => true) {
  const { key, type, builtin } = tx.x;
  // Le montant départage carburant et en-cas dans une station-service (voir categories.js).
  const useAlt = builtin && builtin.alt && builtin.alt.test(Math.abs(tx.amount));
  const auto = builtin ? (useAlt ? builtin.alt : builtin) : null;
  const tag = auto ? auto.tag : null;

  if (tx.cat && exists(tx.cat)) return { cat: tx.cat, src: 'manuel', tag };

  const own = rules[ruleId(key, tx.amount)];
  if (own && exists(own)) return { cat: own, src: 'regle', tag };

  if (TYPE_CATEGORY[type]) return { cat: TYPE_CATEGORY[type], src: 'auto', tag: null };

  if (tx.amount > 0) {
    const debitRule = rules['-' + key];
    if (debitRule && exists(debitRule)) return { cat: debitRule, src: 'regle', tag };
  }

  if (auto) return { cat: auto.cat, src: 'auto', tag };

  if (tx.amount > 0 && type === 'credit') return { cat: 'autres-revenus', src: 'auto', tag: null };
  return { cat: UNSORTED, src: 'aucune', tag: null };
}
