// El teclado del teléfono tapa la mitad de abajo y la app no puede medirlo: lo que se escribe, y su botón, tienen que estar arriba.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { abrir, espera, DbFalsa, RAIZ } from './entorno.mjs';
import { aDocumentos, estadoCompleto } from './datos-prueba.mjs';
process.setMaxListeners(0); test.after(() => setTimeout(() => process.exit(process.exitCode), 50));
const { makeLock } = await import(pathToFileURL(path.join(RAIZ, 'js/cloud.js')).href), lock = await makeLock('480913', 'digits');
const css = fs.readFileSync(path.join(RAIZ, 'css/app.css'), 'utf8');
const claude = Object.assign(async () => {}, { json: async () => ({ consultas: [{ tipo: 'saldos' }] }) });
async function entra({ dedo = true } = {}) {
  const a = await abrir({ modo: 'claude', claude, db: new DbFalsa(aDocumentos({ ...await estadoCompleto(), lock })) }); a.w.matchMedia = q => ({ matches: dedo && /coarse/.test(q), addEventListener() {} }); globalThis.matchMedia = a.w.matchMedia;
  await a.hasta(() => a.boton('Abrir'), 'PIN'); await a.escribe('PIN', '480913'); await a.toca('Abrir'); await a.hasta(() => a.boton('Más'), 'Inicio'); return a;
}
const dedo = (a, el) => el.dispatchEvent(new a.w.Event('pointerdown', { bubbles: true })), escribiendo = a => a.w.document.body.classList.contains('escribiendo');
const tocar = async (a, t) => { const b = a.boton(t); assert.ok(b, `falta ${t}`); dedo(a, b); b.click(); await espera(40); };
const nuevo = async a => { const b = a.w.document.querySelector('.tab.add'); dedo(a, b); b.click(); await espera(40); };

test('Registrar con Claude: la hoja nace arriba, y al escribir caben el texto y Continuar en la mitad libre', async () => {
  const a = await entra(), doc = a.w.document; await nuevo(a); await tocar(a, 'Con Claude'); const m = doc.querySelector('.modal'); assert.ok(m.classList.contains('arriba')); assert.equal(doc.activeElement, m.querySelector('textarea')); assert.ok(escribiendo(a)); assert.equal(m.querySelector('.sheet-f .btn').textContent, 'Continuar', 'el botón queda fijo dentro de la hoja, no al final de lo que se desplaza');
  m.querySelector('textarea').blur(); await espera(120); assert.ok(escribiendo(a), 'espera a que termine el toque antes de mover el botón'); await espera(320); assert.equal(escribiendo(a), false); assert.ok(m.classList.contains('arriba'), 'la hoja no cambia de lugar al cerrar el teclado'); assert.deepEqual(a.errores, []);
});
test('Preguntar a Claude: el campo va arriba y las respuestas debajo; al enviar se cierra el teclado para leerlas', async () => {
  const a = await entra(), doc = a.w.document; await tocar(a, 'Reportes'); await tocar(a, 'Preguntar a Claude'); const m = doc.querySelector('.modal'), inp = m.querySelector('.preg-l input'); assert.ok(m.classList.contains('arriba')); assert.equal(m.querySelector('.sheet-f'), null, 'nada para escribir al pie'); assert.ok(inp.compareDocumentPosition(m.querySelector('.charla')) & 4);
  dedo(a, inp); inp.focus(); assert.ok(escribiendo(a)); inp.value = '¿cuánto tengo?'; doc.querySelector('.enviar').click(); await espera(60); assert.notEqual(doc.activeElement, inp); assert.match(m.textContent, /Saldo de tus cuentas/); await espera(320); assert.equal(escribiendo(a), false);
});
test('los diálogos con un campo también van arriba; los que solo preguntan, no', async () => {
  const a = await entra(), doc = a.w.document; await tocar(a, 'Más'); await tocar(a, 'Cuentas'); await tocar(a, /^Yape/); await tocar(a, /Corregir saldo|Saldo real|Corregir/); assert.ok(doc.querySelector('.modal input')); assert.ok(doc.querySelector('.modal.arriba')); await tocar(a, 'Cancelar'); await espera(200); assert.equal(doc.querySelector('.modal'), null);
});
test('elegir persona o categoría: arriba desde que se abre, aunque el campo aparezca después', async () => {
  const a = await entra(), doc = a.w.document; await nuevo(a); await tocar(a, 'Dividir'); let m = doc.querySelector('.modal'); assert.ok(m.classList.contains('arriba')); await tocar(a, 'Nueva persona'); assert.ok(m.querySelector('input[placeholder]') || m.querySelector('input')); assert.equal(doc.activeElement.tagName, 'INPUT'); assert.ok(escribiendo(a));
});
test('sin dedo (computadora) o sin un toque previo, nada se mueve', async () => {
  const a = await entra({ dedo: false }); await nuevo(a); await tocar(a, 'Con Claude'); assert.equal(escribiendo(a), false); assert.ok(a.w.document.querySelector('.modal.arriba'));
  const b = await entra(); await espera(0); const r = Date.now; await tocar(b, 'Más'); await tocar(b, 'Cuentas'); await tocar(b, 'Nueva cuenta'); const i = b.w.document.querySelector('main input'); Date.now = () => r() + 5000; try { i.focus(); assert.equal(escribiendo(b), false, 'un enfoque del código no abre el teclado del iPhone'); i.click(); assert.ok(escribiendo(b), 'tocarlo después sí'); } finally { Date.now = r; }
});
test('en una página, el campo de abajo sube a la mitad libre junto con su botón; si ya está arriba o el teléfono lo movió, no se toca', async () => {
  const a = await entra(), { w } = a, doc = w.document; await tocar(a, 'Más'); await tocar(a, 'Ajustes'); await tocar(a, 'Seguridad'); const f = [...doc.querySelectorAll('input.pin')][0], b = f.closest('form').querySelector('.btn.primary'); let subio = []; w.scrollBy = globalThis.scrollBy = o => subio.push(Math.round(o.top)); Object.defineProperty(w, 'innerHeight', { value: 744, configurable: true });
  const caja = (el, top, h) => { el.getBoundingClientRect = () => ({ top, bottom: top + h, height: h }); }; const prueba = async (tf, tb) => { subio = []; caja(f, tf, 50); caja(b, tb, 50); f.blur(); dedo(a, f); f.focus(); await espera(380); return subio; };
  assert.deepEqual(await prueba(500, 680), [370]); assert.deepEqual(await prueba(500, 1200), [190], 'si el botón no cabe, al menos el campo'); assert.deepEqual(await prueba(150, 250), []); w.visualViewport = { offsetTop: 200, height: 400, addEventListener() {}, removeEventListener() {} }; assert.deepEqual(await prueba(500, 680), []);
});
test('la regla de estilo no depende de medir el teclado y deja libre la mitad de abajo', () => {
  const r = css.match(/body\.escribiendo \.modal\.arriba \.sheet \{ max-height: ([^;]+);/)[1], alto = (vh, t = 0) => Math.max(vh * .5, Math.min(300, vh - 24)) - 12 - t; assert.equal(r, 'calc(max(50vh, min(300px, 100vh - 24px)) - 12px - var(--safe-t))');
  // [pantalla útil, teclado con sugerencias, margen del reloj]: iPhone 15 y SE como app instalada, y dentro de Claude con unos 100 px de cabecera
  for (const [vh, tec, t] of [[844, 336, 59], [667, 260, 20], [744, 336, 0], [567, 260, 0]]) assert.ok(12 + t + alto(vh, t) <= vh - tec, `${vh}: la hoja termina en ${12 + t + alto(vh, t)} y el teclado empieza en ${vh - tec}`);
  assert.match(css, /\.modal\.arriba \{ align-items: flex-start;/);
});
