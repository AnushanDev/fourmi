// Fusion d'un import avec la base existante, sans doublon. Aucun accès au DOM.
// Une transaction déjà connue (même identifiant UBS) n'est jamais dupliquée ni écrasée :
// on rafraîchit seulement sa position et son solde, tes catégories et notes restent intactes.

/**
 * @param {Map<string,object>} existing  transactions déjà en base, par id
 * @param {object[]} incoming  transactions lues dans le fichier (ordre du fichier, la plus récente d'abord)
 * @param {number} imp  identifiant de l'import (horodatage)
 */
export function mergeImport(existing, incoming, imp) {
  const added = [];
  const refreshed = [];
  let known = 0;
  for (const t of incoming) {
    const old = existing.get(t.id);
    if (!old) {
      added.push({ ...t, imp });
      continue;
    }
    known++;
    refreshed.push({ ...old, imp, pos: t.pos, balance: t.balance ?? old.balance, booked: t.booked || old.booked });
  }
  const dates = incoming.map((t) => t.date).sort();
  const newDates = added.map((t) => t.date).sort();
  return {
    added,
    refreshed,
    known,
    from: dates[0] || '',
    to: dates[dates.length - 1] || '',
    newFrom: newDates[0] || '',
    newTo: newDates[newDates.length - 1] || '',
  };
}

/** Champs persistés d'une transaction (les champs dérivés sont recalculés au chargement). */
export const TX_FIELDS = ['id', 'date', 'time', 'booked', 'amount', 'currency', 'balance', 'd1', 'd2', 'd3', 'account', 'pos', 'imp', 'cat', 'note'];

export function toStored(t) {
  const out = {};
  for (const f of TX_FIELDS) if (t[f] !== undefined && t[f] !== null && t[f] !== '') out[f] = t[f];
  return out;
}

export const BACKUP_APP = 'fourmi';
export const BACKUP_FORMAT = 1;

/** Vérifie qu'un objet JSON est bien une sauvegarde lisible. Renvoie un message d'erreur ou ''. */
export function checkBackup(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== BACKUP_APP) return 'Ce fichier n’est pas une sauvegarde Fourmi.';
  if (typeof obj.format !== 'number' || obj.format > BACKUP_FORMAT) {
    return 'Cette sauvegarde vient d’une version plus récente de l’app. Mets l’app à jour puis réessaie.';
  }
  if (!Array.isArray(obj.txs)) return 'Sauvegarde incomplète : aucune liste de transactions.';
  const bad = obj.txs.find((t) => !t || typeof t.id !== 'string' || typeof t.date !== 'string' || typeof t.amount !== 'number');
  if (bad) return 'Sauvegarde endommagée : une transaction est illisible.';
  return '';
}
