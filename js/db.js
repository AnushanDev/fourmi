// Stockage local IndexedDB : tout reste sur l'appareil.
//   tx : une transaction par enregistrement (clé = identifiant UBS)
//   kv : réglages, règles apprises, catégories personnalisées, journal des imports

const NAME = 'fourmi';
const VERSION = 1;
let dbPromise = null;

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction annulée'));
  });

export function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in globalThis)) return reject(new Error('Stockage local indisponible sur ce navigateur.'));
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('tx')) db.createObjectStore('tx', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Base de données bloquée par un autre onglet.'));
    });
  }
  return dbPromise;
}

export async function allTx() {
  const db = await open();
  return wrap(db.transaction('tx').objectStore('tx').getAll());
}

export async function putTx(list) {
  if (!list.length) return;
  const db = await open();
  const tx = db.transaction('tx', 'readwrite');
  const store = tx.objectStore('tx');
  for (const t of list) store.put(t);
  return done(tx);
}

export async function kvAll() {
  const db = await open();
  const store = db.transaction('kv').objectStore('kv');
  const [keys, values] = await Promise.all([wrap(store.getAllKeys()), wrap(store.getAll())]);
  return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
}

export async function kvSet(key, value) {
  const db = await open();
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  return done(tx);
}

/** Remplace tout le contenu de la base en une seule transaction (restauration d'une sauvegarde). */
export async function replaceAll(txs, kv) {
  const db = await open();
  const tx = db.transaction(['tx', 'kv'], 'readwrite');
  tx.objectStore('tx').clear();
  tx.objectStore('kv').clear();
  for (const t of txs) tx.objectStore('tx').put(t);
  for (const [k, v] of Object.entries(kv)) tx.objectStore('kv').put(v, k);
  return done(tx);
}

export const wipe = () => replaceAll([], {});

/** Demande au navigateur de ne pas purger la base quand l'espace manque. */
export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch {
    /* sans importance */
  }
  return false;
}
