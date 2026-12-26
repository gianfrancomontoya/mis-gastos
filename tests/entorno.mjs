// Entorno de pruebas: abre la app real (js/app.js) en un navegador simulado (jsdom), sin tocar datos de nadie.
// modo 'claude' = base de datos falsa como la del artifact; modo 'solo' = app independiente (IndexedDB simulada).
import { JSDOM } from 'jsdom';
import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RAIZ = process.env.MG_RAIZ || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const espera = ms => new Promise(r => setTimeout(r, ms));
const clon = v => JSON.parse(JSON.stringify(v));

// ---------- Base de datos falsa con la misma forma que la del artifact ----------
export class DbFalsa {
  constructor(docs = {}) { this.docs = new Map(Object.entries(clon(docs))); this.oyentes = []; }
  volcado() { return clon(Object.fromEntries(this.docs)); }
  snapDoc(p) { const d = this.docs.get(p); return { id: p.split('/').pop(), exists: d !== undefined, data: () => (d === undefined ? undefined : clon(d)), metadata: { hasPendingWrites: false } }; }
  doc(p) {
    const db = this;
    return { get: async () => db.snapDoc(p), set: async v => { db.docs.set(p, clon(v)); db.avisa(p, 'modified'); }, delete: async () => { db.docs.delete(p); db.avisa(p, 'removed'); },
      collection: n => db.col(p + '/' + n), onSnapshot: f => { db.oyentes.push({ p, f, tipo: 'doc' }); f(db.snapDoc(p)); return () => {}; } };
  }
  col(c) {
    const db = this; const hijos = () => [...db.docs.keys()].filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(k => db.snapDoc(k));
    return { get: async () => { const docs = hijos(); return { empty: !docs.length, docs }; }, doc: id => db.doc(c + '/' + id),
      onSnapshot: f => { db.oyentes.push({ p: c, f, tipo: 'col' }); f({ metadata: { hasPendingWrites: false }, docChanges: () => hijos().map(doc => ({ type: 'added', doc })) }); return () => {}; } };
  }
  avisa(p, type) {
    for (const o of this.oyentes) {
      if (o.tipo === 'doc' && o.p === p) o.f(this.snapDoc(p));
      if (o.tipo === 'col' && p.startsWith(o.p + '/')) o.f({ metadata: { hasPendingWrites: false }, docChanges: () => [{ type, doc: this.snapDoc(p) }] });
    }
  }
}

// ---------- Abre la app ----------
export async function abrir({ modo, db = null, url = 'http://localhost/' }) {
  const red = []; const errores = []; const archivos = []; let porElegir = null;
  const dom = new JSDOM(fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8').replace(/<script[^>]*><\/script>/, ''), { url, pretendToBeVisual: true });
  const w = dom.window;
  const pon = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  for (const k of ['window', 'document', 'location', 'HTMLElement', 'Node', 'Event', 'File', 'localStorage', 'MouseEvent']) pon(k, k === 'window' ? w : w[k]);
  pon('navigator', w.navigator); pon('crypto', webcrypto);
  w.matchMedia = () => ({ matches: false, addEventListener() {} }); pon('matchMedia', w.matchMedia); w.scrollTo = () => {};
  pon('requestAnimationFrame', w.requestAnimationFrame.bind(w));
  // Cualquier intento de salir a la red queda anotado
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource']) { const f = function (...a) { red.push([k, String(a[0])]); throw new Error('sin red'); }; pon(k, f); w[k] = f; }
  w.navigator.sendBeacon = (...a) => { red.push(['beacon', String(a[0])]); return false; };
  const ce = console.error; console.error = (...a) => { errores.push(a.map(String).join(' ')); if (process.env.MG_VERBOSO) ce(...a); };
  process.on('unhandledRejection', e => errores.push('rechazo: ' + e));
  // Guardar y elegir archivos
  const dl = async (nombre, datos) => archivos.push({ nombre, datos: typeof datos === 'string' ? datos : await datos.text() });
  const FileReal = w.File;
  w.File = class extends FileReal { constructor(p, n, o) { super(p, n, o); this._t = p.join(''); } }; pon('File', w.File);
  URL.createObjectURL = f => { archivos.push({ nombre: f.name, datos: f._t }); return 'blob:x'; }; URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {};
  const clicInput = w.HTMLInputElement.prototype.click;
  w.HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file') return clicInput.call(this);
    const a = porElegir; porElegir = null;
    Object.defineProperty(this, 'files', { value: a ? [{ name: a.nombre, size: a.datos.length, text: async () => a.datos }] : [] });
    this.dispatchEvent(new w.Event('change'));
  };
  if (modo === 'claude') pon('claude', { use: async n => ({ db, user: { id: async () => 'prueba' }, downloads: { save: ({ filename, data }) => dl(filename, data) } })[n] ?? null });
  else { delete globalThis.claude; if (!globalThis.indexedDB) pon('indexedDB', (await import('fake-indexeddb')).indexedDB); }
  await import(pathToFileURL(path.join(RAIZ, 'js/app.js')).href + '?v=' + Math.random());
  await espera(60);

  const txt = e => (e.textContent || '').replace(/\s+/g, ' ').trim();
  const api = {
    w, red, errores, archivos, db,
    pantalla: () => txt(w.document.body),
    boton: t => [...w.document.querySelectorAll('button')].filter(b => b.isConnected && !b.disabled).find(b => (t instanceof RegExp ? t.test(txt(b)) : txt(b) === t)),
    async toca(t, ms = 30) { const b = api.boton(t); if (!b) throw new Error(`No encuentro el botón ${t}. Pantalla: ${api.pantalla().slice(0, 400)}`); b.click(); await espera(ms); },
    async escribe(ph, v, n = 0) { const i = [...w.document.querySelectorAll('input,textarea')].filter(x => (x.placeholder || '').includes(ph))[n]; if (!i) throw new Error(`No encuentro el campo ${ph}. Pantalla: ${api.pantalla().slice(0, 400)}`); i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); await espera(5); },
    async hasta(cond, que, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (cond()) return; await espera(25); } throw new Error(`No pasó a tiempo: ${que}. Pantalla: ${api.pantalla().slice(0, 500)}`); },
    elegira(a) { porElegir = a; },
  };
  return api;
}

export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
