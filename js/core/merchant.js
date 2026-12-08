// Interprétation des libellés UBS : qui est le marchand, de quel type d'écriture s'agit-il,
// y a-t-il des frais ou une devise étrangère ? Aucun accès au DOM.

import { norm, keyOf, prettyCase } from './text.js';
import { matchBuiltin } from './categories.js';
import { parseAmount } from './csv.js';

const TWINT_TAIL = /^(paiement|debit|credit|extourne) ubs twint$/;

function detectType(n1, n2, amount) {
  if (n2.includes('entree salaire')) return 'salary';
  if (n2.includes('paiement a une carte')) return 'card_topup';
  if (n1.startsWith('solde decompte des prix')) return 'bank_fee';
  if (n1.includes('debit ubs twint') || n2.includes('credit ubs twint')) return 'twint_p2p';
  if (n2.includes('extourne') || n2.includes('remboursement carte')) return 'refund';
  if (n1.includes('paiement ubs twint') || n2.includes('paiement ubs twint')) return 'twint';
  if (n2.includes('retrait au bancomat')) return 'atm_out';
  if (n2.includes('versement au bancomat')) return 'atm_in';
  if (n2.includes('paiement carte de debit') || n2.includes('paiement carte')) return 'card';
  if (n2.includes('ordre permanent')) return 'standing';
  if (n2.includes('recouvrement') || n2.includes('lsv') || n2.includes('ebill') || n2.includes('prelevement')) return 'direct_debit';
  if (n2.includes('ordre e banking') || n2.includes('ordre de paiement')) return 'ebanking';
  if (n2 === 'credit' || n2.includes('virement') || n2.includes('entree paiement')) return amount >= 0 ? 'credit' : 'ebanking';
  return 'other';
}

export const TYPE_LABELS = {
  salary: 'Salaire',
  card_topup: 'Virement vers une carte',
  bank_fee: 'Frais bancaires',
  twint_p2p: 'TWINT entre particuliers',
  refund: 'Remboursement',
  twint: 'Paiement TWINT',
  atm_out: 'Retrait au bancomat',
  atm_in: 'Versement au bancomat',
  card: 'Carte de débit',
  standing: 'Ordre permanent',
  direct_debit: 'Prélèvement',
  ebanking: 'Ordre e-banking',
  credit: 'Virement reçu',
  other: 'Autre écriture',
};

/** Types d'écriture typiques d'une facture ou d'un engagement, par opposition à un achat. */
export const BILL_TYPES = new Set(['standing', 'direct_debit', 'ebanking', 'bank_fee', 'salary', 'credit']);

/**
 * @param {{d1:string,d2:string,d3:string,amount:number}} tx
 * @returns {{name:string,key:string,type:string,place:string,memo:string,
 *            fx:null|{amount:number,currency:string,rate:number|null},fee:number,feeLabel:string,
 *            builtin:null|object}}
 */
export function describe(tx) {
  const d1 = tx.d1 || '';
  const d2 = tx.d2 || '';
  const d3 = tx.d3 || '';
  const type = detectType(norm(d1), norm(d2), tx.amount);

  const segs = d1.split(';').map((s) => s.trim()).filter(Boolean);
  let raw = segs[0] || d2.split(';')[0].trim() || 'Sans libellé';
  const place = segs.slice(1).filter((s) => !TWINT_TAIL.test(norm(s))).join(', ');

  let name;
  let key;
  let builtin = null;

  if (type === 'card_topup') {
    const last4 = (/(\d{4})\s*$/.exec(raw) || [])[1];
    name = last4 ? `Carte •••• ${last4}` : 'Carte';
    key = last4 ? `CARTE ${last4}` : 'CARTE';
  } else if (type === 'twint_p2p') {
    raw = raw.replace(/^[\s,]+/, '');
    name = prettyCase(raw) || 'TWINT';
    key = 'TWINT ' + (keyOf(raw) || raw.toUpperCase());
  } else if (type === 'bank_fee') {
    name = 'Frais de compte UBS';
    key = 'FRAIS DE COMPTE';
  } else {
    // Préfixes ajoutés par les terminaux de paiement (SumUp, Zettle, Lightspeed…).
    raw = raw
      .replace(/^(sumup|izettle|zettle|pay|wal|sq|twint)\s*\*\s*/i, '')
      .replace(/^LS\s+(?=\S)/, '')
      .replace(/\s+/g, ' ')
      .trim();
    key = keyOf(raw) || raw.toUpperCase();
    builtin = matchBuiltin(key);
    if (builtin && builtin.brand) {
      name = builtin.brand;
      key = keyOf(builtin.brand) || builtin.brand.toUpperCase();
    } else {
      name = prettyCase(raw.replace(/\s*\(\s*$/, ''));
    }
  }

  // Détails en clair dans Description3.
  let fx = null;
  const mFx = /Montant de la transaction carte:\s*(-?[\d'’.,]+)\s*([A-Z]{3})/.exec(d3);
  if (mFx) {
    const mRate = /Exchange rate:\s*([\d.]+)/.exec(d3);
    fx = { amount: Math.abs(parseAmount(mFx[1]) ?? 0), currency: mFx[2], rate: mRate ? +mRate[1] : null };
  }
  let fee = 0;
  let feeLabel = '';
  const mFee = /Co[uû]ts:\s*([^;]*?)\s*(-?\d+(?:[.,]\d+)?)\s*CHF/.exec(d3);
  if (mFee) {
    fee = Math.abs(parseAmount(mFee[2]) ?? 0);
    feeLabel = mFee[1].trim();
  }
  const mMemo = /Motif du paiement:\s*([^;]*)/.exec(d3);
  const memo = mMemo ? mMemo[1].replace(/TWINT-Acc\.?:.*$/, '').trim() : '';

  return { name, key, type, place, memo, fx, fee, feeLabel, builtin };
}
