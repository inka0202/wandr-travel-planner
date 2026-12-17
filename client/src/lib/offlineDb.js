// Any storage failure (private mode, full) turns copies off: reads give null.

const DB_NAME = 'wandr';
const STORE = 'entries';

let opening = null;

const open = () => {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      const db = req.result;
      // Another tab deleting the database (logout) must not wait for this connection.
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  }).catch((err) => {
    opening = null;
    throw err;
  });
  return opening;
};

const run = async (mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

const safe =
  (fn, fallback) =>
  async (...args) => {
    try {
      return await fn(...args);
    } catch {
      return fallback;
    }
  };

export const deviceStore = {
  get: safe(async (key) => (await run('readonly', (s) => s.get(key))) ?? null, null),
  put: safe((key, value) => run('readwrite', (s) => s.put(value, key)), undefined),
  del: safe((key) => run('readwrite', (s) => s.delete(key)), undefined),
  keys: safe(
    async (prefix) =>
      (await run('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)))) ??
      [],
    [],
  ),
};

export const clearDeviceStore = safe(async () => {
  const db = await opening?.catch(() => null);
  db?.close();
  opening = null;
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = resolve;
    req.onerror = resolve;
    req.onblocked = resolve;
  });
}, undefined);
