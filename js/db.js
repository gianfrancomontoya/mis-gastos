// Almacenamiento en IndexedDB. Solo guarda: meta (sal y clave envuelta, sin datos), bóveda cifrada y contador de intentos.
const DB = 'mis-gastos', STORE = 'kv';
let dbp;
function open() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
export async function get(key) {
  const db = await open();
  return new Promise((res, rej) => { const t = db.transaction(STORE).objectStore(STORE).get(key); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); });
}
export async function setMany(entries) {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite'); const st = tx.objectStore(STORE);
    for (const [k, v] of Object.entries(entries)) { if (v === undefined) st.delete(k); else st.put(v, k); }
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
  });
}
export async function set(key, val) { return setMany({ [key]: val }); }
export async function wipe() {
  const db = await open();
  return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).clear(); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}
