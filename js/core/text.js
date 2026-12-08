// Petits outils de texte partagés. Aucun accès au DOM : testable sous Node.

export const stripAccents = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Forme de comparaison : minuscules, sans accents, ponctuation → espace. */
export const norm = (s) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Clé marchand : MAJUSCULES, sans accents, sans chiffres ni ponctuation. */
export const keyOf = (s) => stripAccents(s).toUpperCase().replace(/\d+/g, ' ').replace(/[^A-Z]+/g, ' ').trim();

const KEEP_UPPER = new Set(['SA', 'AG', 'SNC', 'TCS', 'UBS', 'BP', 'CH', 'CFF', 'SBB', 'TPG', 'HUG', 'SIG', 'KFC', 'UK', 'USA']);
const FIXED_CASE = { GMBH: 'GmbH', SARL: 'Sàrl', SAR: 'Sàrl' };
const SMALL = new Set(['DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'ET', 'AU', 'AUX', 'EN', 'D', 'L']);

/** « DIGITEC GALAXUS » → « Digitec Galaxus ». Ne touche pas aux noms déjà en casse mixte. */
export function prettyCase(s) {
  const str = String(s).replace(/\s+/g, ' ').trim();
  if (/[a-zà-ÿ]/.test(str)) return str;
  return str
    .split(' ')
    .map((w, i) => {
      if (FIXED_CASE[w]) return FIXED_CASE[w];
      if (KEEP_UPPER.has(w)) return w;
      if (i > 0 && SMALL.has(w)) return w.toLowerCase();
      return w.replace(/[A-ZÀ-Ý]+/g, (m) => m[0] + m.slice(1).toLowerCase()).replace(/(['’])S$/, '$1s');
    })
    .join(' ');
}

/** Hash FNV-1a 32 bits, en hexadécimal. Sert d'identifiant de secours. */
export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const median = (arr) => {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

export const sum = (arr, f = (x) => x) => arr.reduce((t, x) => t + f(x), 0);
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
