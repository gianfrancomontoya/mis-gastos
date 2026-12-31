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
const claude = Object.assign(async () => {}, { json: async (t, o) => (o.tools ? { respuesta: `Tienes ${o.tools.find(x => x.name === 'saldos').execute({}, {}).total_disponible}.` } : {}) });
async function entra({ dedo = true, agente } = {}) {
  const a = await abrir({ modo: 'claude', claude, agente, db: new DbFalsa(aDocumentos({ ...await estadoCompleto(), lock })) }); a.w.matchMedia = q => ({ matches: dedo && /coarse/.test(q), addEventListener() {} }); globalThis.matchMedia = a.w.matchMedia;
  await a.hasta(() => a.boton('Abrir'), 'PIN'); await a.escribe('PIN', '480913'); await a.toca('Abrir'); await a.hasta(() => a.boton('Más'), 'Inicio'); return a;
}
const dedo = (a, el) => el.dispatchEvent(new a.w.Event('pointerdown', { bubbles: true })), escribiendo = a => a.w.document.body.classList.contains('escribiendo');
const tocar = async (a, t) => { const b = a.boton(t); assert.ok(b, `falta ${t}`); dedo(a, b); b.click(); await espera(40); };
const nuevo = async a => { const b = a.w.document.querySelector('.tab.add'); dedo(a, b); b.click(); await espera(40); };

test('los dos chats con Claude: lo último abajo, la caja debajo, y al escribir todo cabe sobre el teclado', async () => {
  const a = await entra(), doc = a.w.document, clases = doc.body.classList; for (const [abre, boton] of [[() => tocar(a, 'Reportes'), 'Preguntar'], [async () => { doc.querySelector('.back').click(); await espera(10); await nuevo(a); }, 'Con Claude']]) { await abre(); await tocar(a, boton); const inp = doc.querySelector('.compon textarea'); assert.ok(clases.contains('chat')); assert.equal(doc.querySelector('.modal'), null); assert.ok(inp.closest('.compon').contains(doc.querySelector('.enviar')), 'el botón va al lado del texto'); assert.ok(doc.querySelector('.charla').compareDocumentPosition(inp) & 4);
    dedo(a, inp); inp.focus(); assert.ok(clases.contains('en-caja')); assert.equal(doc.body.style.getPropertyValue('--libre'), `${Math.round(a.w.innerHeight / 2)}px`); inp.value = '¿cuánto tengo?'; inp.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await espera(60); assert.notEqual(doc.activeElement, inp, 'al enviar se cierra el teclado para leer'); assert.match([...doc.querySelectorAll('.turno')].at(-1).textContent, /^¿cuánto tengo\?/); await espera(320); assert.equal(clases.contains('en-caja'), false, 'y la caja vuelve abajo'); }
  assert.deepEqual(a.errores, []);
});
test('en el iPhone la caja sube antes de enfocarse; arrastrar no la enfoca, y tocar fuera cierra el teclado sin perder el toque', async () => {
  const a = await entra({ agente: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' }), doc = a.w.document, clases = doc.body.classList; await nuevo(a); await tocar(a, 'Con Claude'); const inp = doc.querySelector('.compon textarea'); let alEnfocar = null; inp.addEventListener('focus', () => { alEnfocar = clases.contains('en-caja'); });
  const toque = (x0, x1) => { const s = new a.w.Event('touchstart', { bubbles: true }); s.touches = [{ clientX: x0, clientY: 0 }]; inp.dispatchEvent(s); const e = new a.w.Event('touchend', { bubbles: true, cancelable: true }); e.changedTouches = [{ clientX: x1, clientY: 0 }]; inp.dispatchEvent(e); return e.defaultPrevented; };
  assert.equal(toque(0, 60), false); assert.equal(doc.activeElement === inp, false); assert.equal(toque(0, 2), true); assert.equal(doc.activeElement, inp); assert.equal(alEnfocar, true, 'así el teléfono no tiene que mover la página'); assert.equal(toque(0, 0), false, 'ya enfocada, tocar mueve el cursor como siempre');
  inp.value = 'taxi 12'; inp.dispatchEvent(new a.w.Event('input')); doc.querySelector('.charla').click(); assert.notEqual(doc.activeElement, inp); assert.ok(clases.contains('en-caja'), 'nada se mueve hasta que termina el toque'); await espera(320); assert.equal(clases.contains('en-caja'), false); assert.equal(inp.value, 'taxi 12', 'lo escrito no se pierde'); assert.deepEqual(a.errores, []);
});
test('el alto del chat al escribir: sirve en pantallas chicas y grandes, y usa la medida del teléfono solo si existe', async () => {
  const { altoLibre } = await import(pathToFileURL(path.join(RAIZ, 'js/util.js')).href), CABECERA = 57, CAJA = 6 + 56 + 14 + 8;
  // [pantalla, teclado con sugerencias, margen del reloj]: iPhone SE, 13 mini, 15 y Pro Max; como app y dentro de Claude, con unos 100 px de cabecera suya
  for (const [vh, tec, t] of [[667, 260, 20], [567, 260, 0], [812, 336, 50], [712, 336, 0], [844, 336, 59], [744, 336, 0], [932, 346, 59], [832, 346, 0]]) { const libre = altoLibre(vh, vh, vh); assert.ok(libre <= vh - tec, `${vh}: la caja termina en ${libre} y el teclado empieza en ${vh - tec}`); assert.ok(libre - CABECERA - t - CAJA >= 120, `${vh}: quedan ${libre - CABECERA - t - CAJA} para leer`); }
  assert.equal(altoLibre(844, 844, undefined), 422); assert.equal(altoLibre(844, 844, 508), 508, 'el teléfono informa la parte visible'); assert.equal(altoLibre(844, 508, 508), 508, 'la página se achicó sola: no se reduce otra vez'); assert.equal(altoLibre(844, 800, 790), 400, 'una barra que aparece no es el teclado');
  assert.match(css, /body\.chat\.en-caja #app \{ height: 50vh; height: var\(--libre, 50vh\); \}/); assert.match(css, /\.sala \.charla \{[^}]*flex-direction: column-reverse; overflow-y: auto/, 'la lista se mide desde abajo'); assert.match(css, /\.compon textarea \{[^}]*height: 56px;[^}]*resize: none/, 'la caja no crece ni mueve nada'); assert.match(css, /body\.chat\.escribiendo #app::after \{ content: none; \}/);
});
test('los diálogos con un campo también van arriba; los que solo preguntan, no', async () => {
  const a = await entra(), doc = a.w.document; await tocar(a, 'Más'); await tocar(a, 'Cuentas'); await tocar(a, /^Yape/); await tocar(a, /Corregir saldo|Saldo real|Corregir/); assert.ok(doc.querySelector('.modal input')); assert.ok(doc.querySelector('.modal.arriba')); await tocar(a, 'Cancelar'); await espera(200); assert.equal(doc.querySelector('.modal'), null);
});
test('elegir persona o categoría: arriba desde que se abre, aunque el campo aparezca después', async () => {
  const a = await entra(), doc = a.w.document; await nuevo(a); await tocar(a, 'Dividir'); let m = doc.querySelector('.modal'); assert.ok(m.classList.contains('arriba')); await tocar(a, 'Nueva persona'); assert.ok(m.querySelector('input[placeholder]') || m.querySelector('input')); assert.equal(doc.activeElement.tagName, 'INPUT'); assert.ok(escribiendo(a));
});
test('sin dedo (computadora) o sin un toque previo, nada se mueve', async () => {
  const a = await entra({ dedo: false }); await nuevo(a); await tocar(a, 'Dividir'); assert.equal(escribiendo(a), false); assert.ok(a.w.document.querySelector('.modal.arriba'));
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
test('con el teclado abierto se puede subir hasta el último campo de una página', () => { const v = Number(/body\.escribiendo #app::after \{[^}]*height: (\d+)vh/.exec(css)?.[1]); assert.ok(v >= 50, 'hace falta al menos media pantalla de espacio al final'); });
