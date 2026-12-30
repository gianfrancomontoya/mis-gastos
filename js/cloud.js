// Modo "cuenta de Claude": los datos viven en la base de datos de la app dentro de la cuenta de Claude
// de su dueño (no en el teléfono). Así Claude, desde el chat, puede leerlos y registrar movimientos.
//
// Dónde se guarda cada cosa (ver DATOS.md):
//   data/users/<uid>/mg                    documento "config": cuentas, categorías, presupuestos, cuotas, metas, personas, ajustes, bloqueo
//   data/users/<uid>/mg/txns/<AAAA-MM>     movimientos de ese mes: { items: { <id>: movimiento } }
//   data/users/<uid>/mg/debts/<AAAA>       deudas de ese año:      { items: { <id>: deuda } }
//   data/users/<uid>/mg/borrador/registrar lo leído en Registrar con Claude y aún sin guardar; no es un dato: se borra al guardar o descartar
// data/users/<uid>/ es privado: solo lo ve esa persona (y Claude cuando trabaja por ella).
//
// Sincronización: aquí escriben a la vez la app abierta, Claude desde el chat y la tarea del tipo de cambio.
// - `base` guarda la última copia conocida del servidor. Al guardar o al recibir un cambio se comparan tres copias
//   (base, la de aquí y la del servidor) y se juntan campo por campo; si los dos tocaron el mismo campo, gana la app.
// - Lo nuevo o corregido se manda con `update`, que mezcla en el servidor y no pisa lo demás. Solo borrar obliga a
//   releer y reescribir el documento.
// - Si no se pudo guardar, lo pendiente sigue en memoria y se reintenta solo.
import { legible } from './model.js';

export const CONFIG_FIELDS = ['v', 'settings', 'accounts', 'categories', 'budgets', 'recurring', 'dismissedRecurring', 'plans', 'goals', 'people', 'lock'];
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
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const byIds = v => Array.isArray(v) && v.every(x => plain(x) && typeof x.id === 'string');
const same = (a, b) => (a === undefined || b === undefined ? a === b : canon(a) === canon(b));
const wait = ms => new Promise(r => setTimeout(r, ms));

// Junta tres copias: base (lo último conocido), mine (la app) y theirs (el servidor)
export function merge3(base, mine, theirs) {
  if (same(mine, base) || same(mine, theirs)) return theirs;
  if (same(theirs, base) || mine === undefined || theirs === undefined) return mine;
  if (plain(mine) && plain(theirs)) {
    const b = plain(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) { const v = merge3(b[k], mine[k], theirs[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (byIds(mine) && byIds(theirs)) {
    const m = a => new Map((byIds(a) ? a : []).map(x => [x.id, x])); const B = m(base), M = m(mine), T = m(theirs), out = [];
    for (const id of new Set([...T.keys(), ...M.keys()])) { const v = merge3(B.get(id), M.get(id), T.get(id)); if (v !== undefined) out.push(v); }
    return out;
  }
  return mine;
}
// Deja `obj` igual a `val` sin cambiar de objeto: un formulario abierto que lo está usando no se queda con una copia vieja
function setInPlace(obj, val) {
  if (byIds(obj) && byIds(val)) { const old = new Map(obj.map(x => [x.id, x])); obj.splice(0, obj.length, ...val.map(v => (old.has(v.id) ? setInPlace(old.get(v.id), v) : clone(v)))); return obj; }
  if (plain(obj) && plain(val)) { for (const k of Object.keys(obj)) if (!(k in val)) delete obj[k]; for (const [k, v] of Object.entries(val)) if (!same(obj[k], v)) obj[k] = clone(v); return obj; }
  return clone(val);
}
// ¿Pasar de `a` a `b` quita algún campo? (`update` solo agrega y cambia, no quita)
const drops = (a, b) => plain(a) && plain(b) && Object.keys(a).some(k => a[k] !== undefined && (b[k] === undefined || drops(a[k], b[k])));
// Solo lo que cambió de `a` a `b`, para no pisar los demás campos del servidor
const delta = (a, b) => (plain(a) && plain(b) ? Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && !same(a[k], v)).map(([k, v]) => [k, delta(a[k], v)])) : b);
const withoutId = ({ id, ...rest }) => rest;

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
    this.baseCfg = {};                                  // campo -> valor en el servidor
    this.known = { txns: new Map(), debts: new Map() }; // id -> { b: documento (mes o año), v: valor, j: json canónico }
    this.unread = { txns: {}, debts: {} };              // documento -> registros que la app no entiende (se conservan tal cual)
    this.chain = Promise.resolve(true); this.queued = null; this.st = null; this.unsubs = []; this.cfgExists = false;
    this.pendiente = false; this.pausa = 4000; this.timer = null;
    this.onRemote = this.onError = this.onSaved = null;
  }
  get ilegibles() { return Object.values(this.unread).flatMap(Object.values).reduce((n, o) => n + Object.keys(o).length, 0); }
  cfgRef() { return this.db.doc(this.base); }
  coll(kind) { return this.db.doc(this.base).collection(KINDS[kind].coll); }
  bucketOf(kind, it) { return KINDS[kind].bucket(it); }

  // Lee todo una vez. Devuelve null si la base está vacía (primera vez).
  async load() {
    let cfg, tx, de;
    for (let i = 0; ; i++) {
      [cfg, tx, de] = await Promise.all([this.cfgRef().get(), this.coll('txns').get(), this.coll('debts').get()]);
      if (cfg.exists || !tx.empty || !de.empty) break;
      // Un vacío que el servidor todavía no confirma no quiere decir que no haya datos
      if (![cfg, tx, de].some(s => s.metadata?.fromCache)) return null;
      if (i >= 3) throw Object.assign(new Error('sin confirmar'), { code: 'unavailable' });
      await wait(this.pausa / 4);
    }
    const st = { txns: [], debts: [] };
    this.cfgExists = cfg.exists; this.baseCfg = {};
    const c = cfg.exists ? cfg.data() : {};
    for (const f of CONFIG_FIELDS) if (c[f] !== undefined) { st[f] = clone(c[f]); this.baseCfg[f] = clone(c[f]); }
    for (const [kind, snap] of [['txns', tx], ['debts', de]]) {
      this.known[kind].clear(); this.unread[kind] = {};
      for (const [id, { b, v }] of this.read(kind, snap.docs)) { st[kind].push(clone(v)); this.known[kind].set(id, { b, v, j: canon(v) }); }
    }
    return st;
  }
  // Documentos del servidor -> Map id -> { b, v }. Un id puede estar en dos documentos si un cambio de mes se cortó a la mitad:
  // vale el que está en el mes de su fecha, y si los dos lo están, el que ya se conocía o el que se corrigió último.
  read(kind, docs) {
    const out = new Map();
    for (const d of docs) {
      const bad = {};
      for (const [id, it] of Object.entries(d.data()?.items || {})) {
        const v = plain(it) ? { ...clone(it), id } : null;
        if (!v || !legible(kind, v)) { bad[id] = clone(it); continue; }
        const o = out.get(id), rank = (b, x) => [this.bucketOf(kind, x) === b, this.known[kind].get(id)?.j === canon(x), x.updatedAt || ''];
        if (o) { const p = rank(o.b, o.v), q = rank(d.id, v); const i = p.findIndex((x, n) => x !== q[n]); if (i < 0 || p[i] > q[i]) continue; }
        out.set(id, { b: d.id, v });
      }
      if (Object.keys(bad).length) this.unread[kind][d.id] = bad; else delete this.unread[kind][d.id];
    }
    return out;
  }

  // Lo que quedó sin guardar en Registrar con Claude. Va aparte y con sus propios intentos: si falla, nunca detiene ni ensucia el guardado de los datos
  borradorRef() { return this.db.doc(this.base).collection('borrador').doc('registrar'); }
  async borrador() { try { const s = await this.borradorRef().get(); return s.exists ? clone(s.data()) : null; } catch (e) { console.warn(e); return null; } }
  guardaBorrador(v) { this.colaB = (this.colaB || Promise.resolve()).then(() => (v ? this.borradorRef().set(clone(v)) : this.borradorRef().delete())).catch(e => console.warn(e)); return this.colaB; }

  attach(st) { this.st = st; }

  // Guarda lo que cambió, una escritura a la vez. Resuelve true si todo quedó guardado.
  push() {
    if (!this.st) return this.chain;
    this.queued ||= this.chain = this.chain.then(async () => {
      this.queued = null; // lo que cambie desde aquí va en el siguiente guardado
      clearTimeout(this.timer);
      try {
        await this._push(); const was = this.pendiente; this.pendiente = false; this.tries = 0; if (was) this.onSaved?.(); return true;
      } catch (e) {
        console.error(e); const first = !this.pendiente; this.pendiente = true; if (first) this.onError?.(e);
        this.tries = (this.tries || 0) + 1; this.timer = setTimeout(() => this.push(), Math.min(60000, this.pausa * 2 ** (this.tries - 1)));
        this.timer.unref?.();
        return false;
      } finally { if (this.changed) { this.changed = false; this.onRemote?.(); } }
    });
    return this.queued;
  }
  async _push() {
    await this._pushCfg();
    for (const kind of Object.keys(KINDS)) {
      const known = this.known[kind], up = new Set(), del = new Set(), here = new Set();
      for (const it of this.st?.[kind] || []) { here.add(it.id); const b = this.bucketOf(kind, it), k = known.get(it.id); if (!k || k.b !== b || k.j !== canon(it)) up.add(b); if (k && k.b !== b) del.add(k.b); }
      for (const [id, k] of known) if (!here.has(id)) del.add(k.b);
      // Primero lo que se agrega y después lo que se quita: si se corta a la mitad, algo queda repetido, nunca perdido
      for (const b of [...up].sort().concat([...del].filter(b => !up.has(b)).sort())) await this._pushBucket(kind, b, del.has(b));
    }
  }
  // Lectura para reescribir un documento: se insiste un poco si la copia todavía no está confirmada por el servidor
  async fresh(ref) { let s = await ref.get(); for (let i = 0; i < 3 && s.metadata?.fromCache; i++) { await wait(this.pausa / 10); s = await ref.get(); } return s; }
  async patch(ref, body) { try { await ref.update(body); return true; } catch (e) { if (e?.code !== 'invalid_argument') throw e; return false; } } // no existe todavía: hay que crearlo

  async _pushCfg() {
    const st = this.st; if (!st) return;
    let fields = CONFIG_FIELDS.filter(f => !same(st[f], this.baseCfg[f]) && st[f] !== undefined);
    if (!fields.length && this.cfgExists) return;
    // Solo ajustes o topes que se agregan o cambian: se manda nada más eso
    if (this.cfgExists && fields.every(f => plain(st[f]) && plain(this.baseCfg[f]) && !drops(this.baseCfg[f], st[f]))) {
      const body = {}, next = {};
      for (const f of fields) { next[f] = clone(st[f]); body[f] = f === 'lock' ? next[f] : delta(this.baseCfg[f], next[f]); }
      if (await this.patch(this.cfgRef(), body)) { Object.assign(this.baseCfg, next); return; }
    }
    const server = await this.fresh(this.cfgRef());
    if (server.exists) this._mergeCfg(server.data());
    fields = CONFIG_FIELDS.filter(f => st[f] !== undefined && !same(st[f], this.baseCfg[f]));
    if (!fields.length && server.exists) return;
    const next = Object.fromEntries(fields.map(f => [f, clone(st[f])]));
    const whole = !server.exists || fields.some(f => plain(next[f]) && drops(this.baseCfg[f], next[f]));
    if (whole || !await this.patch(this.cfgRef(), next)) await this.cfgRef().set({ ...(server.exists ? clone(server.data()) : {}), ...next });
    Object.assign(this.baseCfg, next); this.cfgExists = true;
  }
  async _pushBucket(kind, b, removes) {
    const known = this.known[kind], ref = this.coll(kind).doc(b);
    const mine = () => (this.st?.[kind] || []).filter(it => this.bucketOf(kind, it) === b);
    const ups = () => mine().filter(it => { const k = known.get(it.id); return !k || k.b !== b || k.j !== canon(it); }).map(clone);
    const gone = () => { const here = new Set(mine().map(it => it.id)); return [...known].some(([id, k]) => k.b === b && !here.has(id)); };
    const send = async list => { if (!list.length) return true; if (!await this.patch(ref, { items: Object.fromEntries(list.map(it => [it.id, withoutId(it)])) })) return false; for (const it of list) known.set(it.id, { b, v: it, j: canon(it) }); return true; };
    // Lo más común, registrar algo nuevo: se manda solo eso, sin leer ni tocar lo demás del mes
    const list = ups(); if (!removes && list.every(it => !known.has(it.id)) && await send(list)) return;
    // Corregir, borrar o cambiar de mes: primero se lee cómo está ahora y se juntan los cambios
    const server = await this.fresh(ref); this._mergeItems(kind, this.read(kind, server.exists ? [server] : []), b);
    const stray = Object.keys((server.exists && server.data()?.items) || {}).some(id => known.has(id) && known.get(id).b !== b); // quedó aquí de un cambio de mes
    if (server.exists && !stray && !gone() && !ups().some(it => drops(known.get(it.id)?.v, it)) && await send(ups())) return;
    const items = mine().map(clone); const body = { ...(server.exists ? this.unread[kind][b] : null), ...Object.fromEntries(items.map(it => [it.id, withoutId(it)])) };
    if (Object.keys(body).length) await ref.set({ items: body }); else if (server.exists) await ref.delete();
    const now = new Set(items.map(it => it.id));
    for (const [id, k] of [...known]) if (k.b === b && !now.has(id)) known.delete(id);
    for (const it of items) known.set(it.id, { b, v: it, j: canon(it) });
  }

  // Trae a la app lo que cambió en el servidor sin perder lo que aquí falta guardar
  _mergeCfg(c) {
    const st = this.st;
    for (const f of CONFIG_FIELDS) {
      if (c[f] === undefined || same(c[f], this.baseCfg[f])) continue;
      const v = f === 'lock' ? (same(st[f], this.baseCfg[f]) ? c[f] : st[f]) : merge3(this.baseCfg[f], st[f], c[f]); // el PIN no se mezcla: vale entero uno de los dos
      this.baseCfg[f] = clone(c[f]);
      if (!same(v, st[f])) { st[f] = setInPlace(st[f], v); this.changed = true; }
    }
    this.cfgExists = true;
  }
  // remote: Map id -> { b, v }. only = un documento, o null si `remote` trae la colección entera
  _mergeItems(kind, remote, only = null) {
    const known = this.known[kind], arr = this.st[kind]; const at = new Map(arr.map((x, i) => [x.id, i])); const out = new Set();
    for (const [id, { b, v }] of remote) {
      const k = known.get(id), j = canon(v), mine = at.has(id) ? arr[at.get(id)] : undefined;
      if (only && k && k.b !== b && this.bucketOf(kind, v) !== b) continue; // resto de un cambio de mes: ya vive en otro documento
      if (only && k && k.b !== b && mine && this.bucketOf(kind, mine) !== b) continue;
      if (k && k.j === j) { k.b = b; continue; }
      const m = merge3(k?.v, mine, v); known.set(id, { b, v, j });
      if (m === undefined || same(m, mine)) continue;
      if (mine) setInPlace(mine, m); else { at.set(id, arr.length); arr.push(clone(m)); }
      this.changed = true;
    }
    for (const [id, k] of [...known]) {
      if (remote.has(id) || (only && k.b !== only)) continue;
      known.delete(id); // lo borraron en el servidor; si aquí tiene cambios sin guardar, se queda y se vuelve a guardar
      if (at.has(id) && canon(arr[at.get(id)]) === k.j) { out.add(id); this.changed = true; }
    }
    if (out.size) arr.splice(0, arr.length, ...arr.filter(x => !out.has(x.id)));
  }

  // Escucha cambios del servidor (Claude, otro dispositivo). Se compara la copia completa, no solo la lista de cambios,
  // porque los avisos sin confirmar se ignoran y lo que traían no se vuelve a anunciar.
  listen() {
    this.unlisten();
    const sub = (ref, next) => {
      let off = null, dead = false;
      const start = () => { if (!dead) off = ref.onSnapshot(s => { if (this.st && !s.metadata.hasPendingWrites && !s.metadata.fromCache) { next(s); if (this.changed) { this.changed = false; this.onRemote?.(); } } },
        e => { console.warn('db', e); if (e?.code === 'unavailable') setTimeout(start, this.pausa * 3); }); };
      start(); this.unsubs.push(() => { dead = true; off?.(); });
    };
    sub(this.cfgRef(), s => { if (s.exists) this._mergeCfg(s.data()); });
    for (const kind of Object.keys(KINDS)) sub(this.coll(kind), s => { this.unread[kind] = {}; this._mergeItems(kind, this.read(kind, s.docs)); });
  }
  unlisten() { for (const f of this.unsubs.splice(0)) f(); }

  // Borra todo lo de esta persona (Seguridad → Borrar todo)
  async wipe() {
    this.unlisten(); clearTimeout(this.timer); await this.chain; clearTimeout(this.timer); this.st = null;
    for (const kind of Object.keys(KINDS)) { const s = await this.coll(kind).get(); for (const d of s.docs) await this.coll(kind).doc(d.id).delete(); this.known[kind].clear(); this.unread[kind] = {}; }
    await this.guardaBorrador(null); await this.cfgRef().delete(); this.baseCfg = {}; this.cfgExists = false; this.pendiente = false;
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
