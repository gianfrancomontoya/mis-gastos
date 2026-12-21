// Modo "cuenta de Claude": los datos viven en la base de datos de la app dentro de la cuenta de Claude
// de Gianfranco (no en el teléfono). Así Claude, desde el chat, puede leerlos y registrar movimientos.
//
// Dónde se guarda cada cosa (ver DATOS.md):
//   data/users/<uid>/mg                    documento "config": cuentas, categorías, presupuestos, cuotas, metas, ajustes, bloqueo
//   data/users/<uid>/mg/txns/<AAAA-MM>     movimientos de ese mes: { items: { <id>: movimiento } }
//   data/users/<uid>/mg/debts/<AAAA>       deudas de ese año:      { items: { <id>: deuda } }
// data/users/<uid>/ es privado: solo lo ve esa persona (y Claude cuando trabaja por ella).
//
// Sincronización: la app guarda solo lo que cambió (comparando con la última copia conocida del servidor)
// y escucha los cambios del servidor, así un movimiento que registra Claude aparece solo.

export const CONFIG_FIELDS = ['v', 'settings', 'accounts', 'categories', 'budgets', 'recurring', 'dismissedRecurring', 'plans', 'goals', 'lock'];
const KINDS = {
  txns: { coll: 'txns', bucket: t => (t.date || '0000-00').slice(0, 7) },
  debts: { coll: 'debts', bucket: d => (d.date || '0000').slice(0, 4) },
};

// JSON con claves ordenadas, para comparar sin importar el orden en que el servidor devuelve los campos
export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
const clone = v => JSON.parse(JSON.stringify(v));

export async function connect(timeoutMs = 20000) {
  const use = n => globalThis.claude.use(n);
  const timer = new Promise(res => setTimeout(() => res(null), timeoutMs));
  const [db, user] = await Promise.race([Promise.all([use('db'), use('user')]), timer.then(() => [null, null])]);
  if (!db || !user) return null;
  const uid = await user.id();
  if (!uid) return null;
  return new Cloud(db, uid);
}

export class Cloud {
  constructor(db, uid) {
    this.db = db; this.uid = uid; this.base = `data/users/${uid}/mg`;
    this.shadowCfg = new Map();                       // campo -> json canónico
    this.shadow = { txns: new Map(), debts: new Map() }; // id -> { b: cubeta, j: json canónico }
    this.chain = Promise.resolve(); this.st = null; this.onRemote = null; this.onError = null; this.unsubs = [];
    this.cfgExists = false;
  }
  cfgRef() { return this.db.doc(this.base); }
  coll(kind) { return this.db.doc(this.base).collection(KINDS[kind].coll); }

  // Lee todo una vez. Devuelve null si la base está vacía (primera vez).
  async load() {
    const [cfg, tx, de] = await Promise.all([this.cfgRef().get(), this.coll('txns').get(), this.coll('debts').get()]);
    if (!cfg.exists && tx.empty && de.empty) return null;
    const st = { txns: [], debts: [] };
    const c = cfg.exists ? cfg.data() : {};
    this.cfgExists = cfg.exists;
    for (const f of CONFIG_FIELDS) if (c[f] !== undefined) { st[f] = clone(c[f]); this.shadowCfg.set(f, canon(c[f])); }
    for (const [kind, snap] of [['txns', tx], ['debts', de]]) {
      for (const d of snap.docs) for (const [id, it] of Object.entries(d.data()?.items || {})) {
        const item = clone(it); item.id = id; st[kind].push(item);
        this.shadow[kind].set(id, { b: d.id, j: canon(item) });
      }
    }
    return st;
  }

  attach(st) { this.st = st; }

  // Guarda lo que cambió. Las escrituras van en fila (una a la vez).
  push() {
    const st = this.st; if (!st) return this.chain;
    const snapshot = { cfg: {}, items: {} };
    for (const f of CONFIG_FIELDS) if (st[f] !== undefined) snapshot.cfg[f] = clone(st[f]);
    for (const kind of Object.keys(KINDS)) snapshot.items[kind] = clone(st[kind] || []);
    this.chain = this.chain.then(() => this._push(snapshot)).catch(e => { console.error(e); this.onError?.(e); });
    return this.chain;
  }
  async _push(snap) {
    // 1) config: un solo documento, se reemplaza entero si algo cambió
    const changed = CONFIG_FIELDS.some(f => canon(snap.cfg[f]) !== (this.shadowCfg.get(f) ?? canon(undefined)));
    if (changed || !this.cfgExists) {
      const body = {}; for (const f of CONFIG_FIELDS) if (snap.cfg[f] !== undefined) body[f] = snap.cfg[f];
      await this.cfgRef().set(body); this.cfgExists = true;
      for (const f of CONFIG_FIELDS) { if (snap.cfg[f] !== undefined) this.shadowCfg.set(f, canon(snap.cfg[f])); else this.shadowCfg.delete(f); }
    }
    // 2) movimientos y deudas: por cubeta (mes o año)
    for (const kind of Object.keys(KINDS)) {
      const { bucket } = KINDS[kind]; const sh = this.shadow[kind];
      const local = new Map(); for (const it of snap.items[kind]) local.set(it.id, { b: bucket(it), j: canon(it), it });
      const dirty = new Set();
      for (const [id, l] of local) { const s = sh.get(id); if (!s || s.j !== l.j || s.b !== l.b) { dirty.add(l.b); if (s && s.b !== l.b) dirty.add(s.b); } }
      for (const [id, s] of sh) if (!local.has(id)) dirty.add(s.b);
      for (const b of [...dirty].sort()) await this._writeBucket(kind, b, local);
    }
    if (this._changed) { this._changed = false; this.onRemote?.(); }
  }
  async _writeBucket(kind, b, local) {
    const ref = this.coll(kind).doc(b); const sh = this.shadow[kind];
    const server = await ref.get();
    const items = {};
    // lo que el servidor tiene y esta app nunca vio (por ejemplo, algo que Claude acaba de registrar) se respeta
    for (const [id, it] of Object.entries(server.exists ? server.data()?.items || {} : {})) {
      if (!sh.has(id) && !local.has(id)) { const item = clone(it); item.id = id; items[id] = item; this._adoptRemote(kind, item, b); }
    }
    for (const [id, l] of local) if (l.b === b) items[id] = l.it;
    const body = {}; for (const [id, it] of Object.entries(items)) { const { id: _drop, ...rest } = it; body[id] = rest; }
    if (Object.keys(body).length) await ref.set({ items: body }); else if (server.exists) await ref.delete();
    for (const [id, s] of [...sh]) if (s.b === b && !items[id]) sh.delete(id);
    for (const [id, it] of Object.entries(items)) sh.set(id, { b, j: canon(it) });
  }
  _adoptRemote(kind, item, b) {
    const arr = this.st[kind]; const i = arr.findIndex(x => x.id === item.id);
    if (i >= 0) arr[i] = item; else arr.push(item);
    this.shadow[kind].set(item.id, { b, j: canon(item) }); this._changed = true;
  }

  // Escucha cambios del servidor (Claude, otro dispositivo)
  listen() {
    const onErr = e => { console.warn('db', e); };
    this.unsubs.push(this.cfgRef().onSnapshot(s => this._onCfg(s), onErr));
    for (const kind of Object.keys(KINDS)) this.unsubs.push(this.coll(kind).onSnapshot(s => this._onColl(kind, s), onErr));
  }
  _onCfg(snap) {
    if (!this.st || snap.metadata.hasPendingWrites || !snap.exists) return;
    const c = snap.data(); let ch = false;
    for (const f of CONFIG_FIELDS) {
      if (c[f] === undefined) continue;
      const sj = canon(c[f]), shj = this.shadowCfg.get(f);
      if (sj === shj) continue;
      const localDirty = canon(this.st[f]) !== (shj ?? canon(undefined));
      if (!localDirty) { this.st[f] = clone(c[f]); this.shadowCfg.set(f, sj); ch = true; }
    }
    this.cfgExists = true;
    if (ch) this.onRemote?.();
  }
  _onColl(kind, snap) {
    if (!this.st || snap.metadata.hasPendingWrites) return;
    const sh = this.shadow[kind]; const arr = this.st[kind]; let ch = false;
    const localJ = id => { const it = arr.find(x => x.id === id); return it ? canon(it) : undefined; };
    for (const c of snap.docChanges()) {
      const b = c.doc.id; const items = c.type === 'removed' ? {} : (c.doc.data()?.items || {});
      for (const [id, it] of Object.entries(items)) {
        const item = clone(it); item.id = id; const sj = canon(item); const s = sh.get(id);
        if (s && s.j === sj && s.b === b) continue;
        const lj = localJ(id);
        if (s && lj !== undefined && lj !== s.j) continue; // la app tiene cambios propios sin guardar: gana la app
        const i = arr.findIndex(x => x.id === id); if (i >= 0) arr[i] = item; else arr.push(item);
        sh.set(id, { b, j: sj }); ch = true;
      }
      for (const [id, s] of [...sh]) {
        if (s.b !== b || items[id]) continue;
        const lj = localJ(id);
        if (lj !== undefined && lj !== s.j) continue;
        const i = arr.findIndex(x => x.id === id);
        // si se movió a otro mes, la otra cubeta lo traerá; aquí solo se quita si no está en otra
        if (i >= 0 && (KINDS[kind].bucket(arr[i]) === b)) { arr.splice(i, 1); ch = true; }
        sh.delete(id);
      }
    }
    if (ch) this.onRemote?.();
  }

  // Borra todo lo de esta persona (Seguridad → Borrar todo)
  async wipe() {
    await this.chain;
    for (const kind of Object.keys(KINDS)) { const s = await this.coll(kind).get(); for (const d of s.docs) await this.coll(kind).doc(d.id).delete(); this.shadow[kind].clear(); }
    await this.cfgRef().delete(); this.shadowCfg.clear(); this.cfgExists = false;
  }
}

// ---------- Bloqueo con PIN (solo protege la entrada; los datos no se cifran) ----------
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pinHash(pin, salt, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
export async function makeLock(pin, kind) {
  const salt = crypto.getRandomValues(new Uint8Array(16)); const iter = 300000;
  return { kind, salt: b64(salt), iter, hash: await pinHash(pin, salt, iter) };
}
export async function checkLock(pin, lock) {
  if (!lock) return true;
  const h = await pinHash(pin, unb64(lock.salt), lock.iter);
  // comparación sin atajos
  let d = h.length ^ lock.hash.length; for (let i = 0; i < Math.min(h.length, lock.hash.length); i++) d |= h.charCodeAt(i) ^ lock.hash.charCodeAt(i);
  return d === 0;
}
