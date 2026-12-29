// Entorno de pruebas: abre la app real (js/app.js) en un navegador simulado (jsdom), sin tocar datos de nadie.
// modo 'claude' = base de datos falsa como la del artifact; modo 'solo' = app independiente (IndexedDB simulada).
import { JSDOM } from 'jsdom';
import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RAIZ = process.env.MG_RAIZ || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const espera = ms => new Promise(r => setTimeout(r, ms));

export { DbFalsa } from './db-falsa.mjs';

// ---------- Abre la app ----------
export async function abrir({ modo, db = null, url = 'http://localhost/', agente = null, claude = null, pagina = 'index.html' }) {
  const red = []; const errores = []; const archivos = []; let porElegir = null;
  const dom = new JSDOM(fs.readFileSync(path.join(RAIZ, pagina), 'utf8').replace(/<script[^>]*><\/script>/, ''), { url, pretendToBeVisual: true });
  const w = dom.window;
  const pon = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  for (const k of ['window', 'document', 'location', 'HTMLElement', 'Node', 'Event', 'File', 'localStorage', 'MouseEvent', 'history', 'MutationObserver']) pon(k, k === 'window' ? w : w[k]);
  if (agente) Object.defineProperty(w.navigator, 'userAgent', { value: agente, configurable: true });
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
    if (Array.isArray(a)) { Object.defineProperty(this, 'files', { value: a.map(x => new w.File(['x'.repeat(x.size || 10)], x.nombre || 'captura.png', { type: x.tipo || 'image/png' })) }); this.dispatchEvent(new w.Event('change')); return; } // varias imágenes
    Object.defineProperty(this, 'files', { value: a ? [{ name: a.nombre, size: a.datos.length, text: async () => a.datos }] : [] });
    this.dispatchEvent(new w.Event('change'));
  };
  if (modo === 'claude') pon('claude', { use: async n => ({ db, user: { id: async () => 'prueba' }, downloads: { save: ({ filename, data }) => dl(filename, data) }, sample: claude })[n] ?? null });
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
    // Paso que sigue a crear un PIN: lee el código de recuperación y lo confirma con sus últimos 4
    async codigo() { await api.hasta(() => api.boton('Ya lo guardé'), 'código de recuperación'); const c = [...w.document.querySelectorAll('.codigo span')].map(txt).join('-'); await api.escribe('Últimos 4', c.slice(-4)); await api.toca('Ya lo guardé', 60); return c; },
  };
  return api;
}

export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
