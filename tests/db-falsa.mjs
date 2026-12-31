// Base de datos falsa con la forma de la del artifact (contrato 0.2.111): get, set, update que mezcla, delete y onSnapshot.
// Para probar dos escritores a la vez: `antes` se ejecuta justo antes de cada operación, `mudo` retrasa los avisos y `chat` escribe como Claude desde el chat.
const clon = v => JSON.parse(JSON.stringify(v));
const congela = v => { if (v && typeof v === 'object') { Object.values(v).forEach(congela); Object.freeze(v); } return v; };
const plano = v => v && typeof v === 'object' && !Array.isArray(v);
export function mezcla(a, b) { const r = plano(a) ? { ...a } : {}; for (const [k, v] of Object.entries(b)) { if (plano(v) && v.__delete__) delete r[k]; else r[k] = plano(v) ? mezcla(r[k], v) : v; } return r; }
export class DbFalsa {
  constructor(docs = {}) { this.docs = new Map(Object.entries(clon(docs))); this.oyentes = []; this.antes = null; this.mudo = false; this.cache = false; this.ops = []; }
  volcado() { return clon(Object.fromEntries(this.docs)); }
  registrado() { return JSON.stringify(Object.fromEntries(Object.entries(this.volcado()).filter(([k]) => !k.includes('/borrador/')))); } // sin lo pendiente, que se conserva aparte al poco rato y no es un registro
  snapDoc(p) { const d = this.docs.get(p); return { id: p.split('/').pop(), exists: d !== undefined, data: () => (d === undefined ? undefined : congela(clon(d))), metadata: { hasPendingWrites: false, fromCache: this.cache } }; }
  async op(tipo, p, f) { this.ops.push([tipo, p]); if (this.antes) await this.antes(tipo, p); else await null; const r = f(); return r; }
  doc(p) {
    const db = this;
    return { path: p, get: () => db.op('get', p, () => db.snapDoc(p)),
      set: v => db.op('set', p, () => { db.docs.set(p, clon(v)); db.avisa(p, 'modified'); }),
      update: v => db.op('update', p, () => { if (!db.docs.has(p)) throw Object.assign(new Error('no existe'), { code: 'invalid_argument' }); db.docs.set(p, clon(mezcla(db.docs.get(p), v))); db.avisa(p, 'modified'); }),
      delete: () => db.op('delete', p, () => { db.docs.delete(p); db.avisa(p, 'removed'); }),
      collection: n => db.col(p + '/' + n), onSnapshot: f => { const o = { p, f, tipo: 'doc' }; db.oyentes.push(o); if (!db.mudo) f(db.snapDoc(p)); return () => { db.oyentes = db.oyentes.filter(x => x !== o); }; } };
  }
  col(c) {
    const db = this;
    return { get: () => db.op('get', c, () => db.snapCol(c)), doc: id => db.doc(c + '/' + id),
      onSnapshot: f => { const o = { p: c, f, tipo: 'col' }; db.oyentes.push(o); if (!db.mudo) f(db.snapCol(c)); return () => { db.oyentes = db.oyentes.filter(x => x !== o); }; } };
  }
  snapCol(c, cambios = null) {
    const docs = [...this.docs.keys()].filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).sort().map(k => this.snapDoc(k));
    return { docs, empty: !docs.length, size: docs.length, metadata: { hasPendingWrites: false, fromCache: this.cache }, docChanges: () => cambios || docs.map(doc => ({ type: 'added', doc })) };
  }
  avisa(p, type) {
    if (this.mudo) return;
    for (const o of [...this.oyentes]) {
      if (o.tipo === 'doc' && o.p === p) o.f(this.snapDoc(p));
      if (o.tipo === 'col' && p.startsWith(o.p + '/')) o.f(this.snapCol(o.p, [{ type, doc: this.snapDoc(p) }]));
    }
  }
  // Claude desde el chat: db_write con merge (ver DATOS.md); {"__delete__": true} borra
  chat(p, v) { this.docs.set(p, clon(mezcla(this.docs.get(p), v))); this.avisa(p, 'modified'); }
}
