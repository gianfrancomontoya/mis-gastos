// Las pantallas de verdad, con datos inventados: que todas abran y que los candados funcionen.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { abrir, espera, DbFalsa, RAIZ } from './entorno.mjs';
import { aDocumentos, desdeDocumentos, estadoCompleto } from './datos-prueba.mjs';
const { makeLock } = await import(pathToFileURL(path.join(RAIZ, 'js/cloud.js')).href); const lock = await makeLock('480913', 'digits');
const B = 'data/users/prueba/mg'; const mes = new Date().toISOString().slice(0, 7);
async function entra(st) { const a = await abrir({ modo: 'claude', db: new DbFalsa(aDocumentos({ ...st, lock })) }); await a.hasta(() => a.boton('Abrir'), 'PIN'); await a.escribe('PIN', '480913'); await a.toca('Abrir'); await a.hasta(() => a.boton('Más'), 'Inicio'); return a; }
const VISTAS = ['Cuentas', 'Divisiones', 'Cuotas', 'Metas', 'Presupuestos', 'Gastos fijos', 'Categorías', 'Respaldo y exportar', 'Pegar', 'Importar historial', 'Seguridad', 'Cómo funciona'];
const MALO = /No pude mostrar|undefined|NaN|\[object/;
async function recorre(a) {
  const doc = a.w.document; const abiertas = new Set();
  for (const t of ['Inicio', 'Movimientos', 'Reportes', 'Más']) { await a.toca(t, 5); assert.doesNotMatch(a.pantalla(), MALO, t); }
  const abre = async v => { while (doc.querySelector('.back')) { doc.querySelector('.back').click(); await espera(1); } await a.toca('Más', 1); await a.toca(new RegExp('^' + v), 1); };
  const cosas = () => [...doc.querySelectorAll('main .menu-i, main .rowbtn, main .debt.tap, main .link, header .icon-btn')];
  for (const v of VISTAS) { // cada pantalla y cada cosa que se abre desde ella
    await abre(v); assert.doesNotMatch(a.pantalla(), MALO, v); const n = Math.min(cosas().length, 14);
    for (let i = 0; i < n; i++) { await abre(v); const b = cosas()[i]; if (!b) continue; const que = `${v} > ${b.textContent || b.getAttribute('aria-label')}`; b.click(); await espera(2); assert.doesNotMatch(a.pantalla(), MALO, que); abiertas.add(doc.querySelector('h1')?.textContent); doc.querySelectorAll('.modal').forEach(x => x.remove()); }
  }
  return abiertas;
}

test('todas las pantallas abren dentro de Claude con datos de todo tipo', async () => { const a = await entra(await estadoCompleto()); const vistas = await recorre(a); assert.ok(vistas.size > 25, `solo ${vistas.size} pantallas`); assert.deepEqual(a.errores, []); assert.deepEqual(a.red, []); });

test('todas las pantallas abren en la app independiente (demostración)', async () => { const a = await abrir({ modo: 'solo', url: 'http://localhost/?demo=1&tema=oscuro' }); assert.equal(a.w.document.documentElement.style.colorScheme, 'dark'); assert.ok((await recorre(a)).size > 25); assert.deepEqual(a.errores, []); assert.deepEqual(a.red, []); });

test('la demostración no puede borrar la bóveda de verdad', async () => { const a = await abrir({ modo: 'solo', url: 'http://localhost/?demo=1' }); const db = await import(pathToFileURL(path.join(RAIZ, 'js/db.js')).href); await db.set('vault', 'de verdad'); await a.toca('Más'); await a.toca(/^Seguridad/); await a.escribe('Escribe BORRAR', 'BORRAR'); await a.toca('Borrar todo'); assert.equal(a.boton('Borrar'), undefined); assert.equal(await db.get('vault'), 'de verdad'); });

test('textos con HTML se muestran como texto, y colores o íconos raros no pasan', async () => {
  const st = await estadoCompleto(); const x = '<img src=x onerror="globalThis.HACK=1"><script>globalThis.HACK=1</script>';
  st.accounts[0].name = x; st.accounts[0].color = 'url(https://malo.example/x)'; st.categories[0].name = 'constructor'; st.categories[0].glyph = 'constructor'; st.categories[1].name = x; st.categories[1].color = 'red;background:url(//malo.example)';
  st.debts[0].person = x; st.goals[0].name = x; st.plans[0].name = x; st.recurring[0].name = x; for (const t of st.txns.slice(-20)) t.note = x;
  const a = await entra(st); await recorre(a); assert.equal(globalThis.HACK, undefined); assert.equal(a.w.document.querySelectorAll('img, main script').length, 0);
  await a.toca('Inicio'); assert.doesNotMatch(a.w.document.body.innerHTML, /malo\.example/); assert.deepEqual(a.errores, []);
});

test('un registro mal hecho desde el chat no deja la app en blanco y avisa', async () => {
  const st = await estadoCompleto(); const docs = aDocumentos({ ...st, lock }); docs[`${B}/txns/${mes}`].items.malo = { type: 'gasto', amount: '20 soles' };
  const a = await abrir({ modo: 'claude', db: new DbFalsa(docs) }); await a.escribe('PIN', '480913'); await a.toca('Abrir'); await a.hasta(() => a.boton('Más'), 'Inicio'); assert.match(a.pantalla(), /Hay 1 registro que no se puede leer/);
});

test('bloquear quita los diálogos abiertos y varios Enter cuentan como un solo intento', async () => {
  const a = await entra(await estadoCompleto()); const doc = a.w.document; await a.toca('Movimientos'); doc.querySelector('.tx').click(); await espera(5); await a.toca('Borrar movimiento'); assert.ok(doc.querySelector('.modal'));
  a.w.localStorage.clear(); doc.dispatchEvent(new a.w.Event('visibilitychange')); // vuelve sin haberse ido: sigue abierta
  doc.querySelectorAll('.back')[0].click(); await a.toca('Inicio'); await a.toca('Movimientos'); doc.querySelector('.tx').click(); await espera(5); await a.toca('Borrar movimiento');
  const cierra = doc.createElement('button'); await a.toca('Inicio').catch(() => {}); doc.querySelector('.back')?.click(); await espera(5); await a.toca('Inicio'); assert.ok(doc.querySelector('.modal')); doc.querySelector('[aria-label="Bloquear"]').click(); await espera(5);
  assert.equal(doc.querySelector('.modal'), null); assert.ok(a.boton('Abrir'));
  const p = doc.querySelector('input.pin'); p.value = '111222'; for (let i = 0; i < 4; i++) p.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Enter' })); await a.hasta(() => /PIN incorrecto/.test(a.pantalla()), 'rechazo'); assert.match(a.pantalla(), /1 de 5/);
  for (let i = 0; i < 4; i++) { await a.escribe('PIN', '111222'); await a.toca('Abrir'); await a.hasta(() => a.boton('Abrir'), 'otro intento'); }
  await a.escribe('PIN', '480913'); await a.toca('Abrir'); assert.match(a.pantalla(), /Demasiados intentos/); // ni el correcto entra antes de tiempo
});

test('se bloquea sola al volver después del tiempo elegido', async () => {
  const st = await estadoCompleto(); st.settings.lockOnHideSeconds = 0; const a = await entra(st); let v = 'hidden'; Object.defineProperty(a.w.document, 'visibilityState', { get: () => v, configurable: true });
  const cambia = x => { v = x; a.w.document.dispatchEvent(new a.w.Event('visibilitychange')); }; cambia('hidden'); assert.ok(a.w.document.body.classList.contains('shield')); cambia('visible'); await espera(5); assert.ok(a.boton('Abrir')); assert.equal(a.boton('Más'), undefined);
});

test('no acepta cambiar a un PIN fácil', async () => { const a = await entra(await estadoCompleto()); await a.toca('Más'); await a.toca(/^Seguridad/); await a.escribe('PIN actual', '480913'); await a.escribe('Nuevo', '123456'); await a.escribe('Repite el nuevo', '123456'); await a.toca('Cambiar PIN'); assert.match(a.pantalla(), /muy fácil/); });

test('un respaldo dañado se rechaza y los datos siguen iguales', async () => {
  const st = await estadoCompleto(); const a = await entra(st); const antes = JSON.stringify(desdeDocumentos(a.db.volcado())); const { lock: _l, ...datos } = JSON.parse(JSON.stringify(st)); datos.txns[3].type = 'raro';
  await a.toca('Más'); await a.toca(/^Respaldo y exportar/); await a.toca('Restaurar un respaldo'); a.elegira({ nombre: 'x.json', datos: JSON.stringify({ formato: 'mis-gastos', version: 1, datos }) }); await a.toca('Elegir archivo', 60);
  assert.match(a.pantalla(), /dañado \(hay movimientos/); assert.equal(a.boton('Reemplazar con este respaldo'), undefined); assert.equal(JSON.stringify(desdeDocumentos(a.db.volcado())), antes);
});

test('borrar el pago de una cuota la deja pendiente otra vez, y unir categorías también cambia las cuotas', async () => {
  const st = await estadoCompleto(); const pl = st.plans[0]; const pago = Object.entries(pl.paid).find(([, x]) => x.txnId); const id = pago[1].txnId; const t = st.txns.find(x => x.id === id); t.date = new Date().toISOString().slice(0, 10); t.createdAt = '2099-01-01T00:00:00.000Z';
  const a = await entra(st); const doc = a.w.document; await a.toca('Movimientos'); [...doc.querySelectorAll('.tx')].find(b => b.textContent.includes(t.note)).click(); await espera(5); await a.toca('Borrar movimiento'); await a.toca('Borrar'); await espera(60);
  const cfg = () => a.db.volcado()[B]; assert.equal(cfg().plans.find(x => x.id === pl.id).paid[pago[0]], undefined); assert.equal(desdeDocumentos(a.db.volcado()).txns.some(x => x.id === id), false);
  const casa = st.categories.find(c => c.id === pl.categoryId), otra = st.categories.find(c => c.name === 'Servicios'); await a.toca('Más'); await a.toca(/^Categorías/); await a.toca(new RegExp('^' + casa.name));
  const sel = doc.querySelector('main select'); if (sel) { sel.value = otra.id; sel.dispatchEvent(new a.w.Event('change')); await a.toca('Unir'); await a.toca(/^(Pasar|Sí)$/); await espera(60); assert.equal(cfg().plans.find(x => x.id === pl.id).categoryId, otra.id); }
});

test('el monto de un pago entre personas no se puede cambiar por su cuenta', async () => {
  const st = await estadoCompleto(); const pago = st.debts.flatMap(d => d.payments || []).find(p => p.txnId); const t = st.txns.find(x => x.id === pago.txnId); t.note = 'pago enlazado'; t.date = new Date().toISOString().slice(0, 10);
  const a = await entra(st); await a.toca('Movimientos'); [...a.w.document.querySelectorAll('.tx')].find(b => b.textContent.includes('pago enlazado')).click(); await espera(5); assert.equal(a.w.document.querySelector('input.amount').disabled, true); assert.match(a.pantalla(), /unido a una cuenta/);
});

test('si se cae la conexión, la app lo dice, guarda después y lo confirma', async () => {
  const a = await entra(await estadoCompleto()); let cae = true; a.db.antes = async op => { if (cae && op !== 'get') throw Object.assign(new Error('x'), { code: 'unavailable' }); };
  await a.toca('Más'); await a.toca(/^Pegar/); await a.escribe('| gasto |', 'hoy | gasto | 12.30 | Taxi | Yape | sin conexión'); await a.toca('Revisar'); await a.toca('Guardar 1'); await espera(40);
  assert.match(a.pantalla(), /Hay cambios sin guardar/); cae = false; await a.toca('Reintentar'); await espera(40); assert.doesNotMatch(a.pantalla(), /Hay cambios sin guardar/); assert.ok(desdeDocumentos(a.db.volcado()).txns.some(t => t.note === 'sin conexión'));
});
test.after(() => setTimeout(() => process.exit(process.exitCode), 50));

test('la hoja de categorías se cierra con Escape', async () => {
  const a = await abrir({ modo: 'solo', url: 'http://localhost/?demo=1' }); const doc = a.w.document; await a.toca('Registrar'); await a.toca('Todas'); const hoja = doc.querySelector('.sheet.tall'); assert.ok(hoja); assert.ok(hoja.contains(doc.activeElement), 'el foco entra a la hoja');
  doc.activeElement.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await espera(250); assert.equal(doc.querySelector('.sheet.tall'), null);
});

test('crear un respaldo pide 10 caracteres o más, dentro y fuera de Claude', async () => {
  for (const a of [await entra(await estadoCompleto()), await abrir({ modo: 'solo', url: 'http://localhost/?demo=1' })]) {
    await a.toca('Más'); await a.toca(/^Respaldo y exportar/);
    for (const corta of ['', '123456', 'nueve 789', '          ']) { await a.escribe('Contraseña del respaldo', corta); await a.escribe('Repítela', corta); await a.toca('Crear respaldo cifrado', 30); assert.match(a.pantalla(), /Usa al menos 10 caracteres/, corta); assert.equal(a.boton('Guardar archivo de respaldo'), undefined, corta); }
    await a.escribe('Contraseña del respaldo', 'diez letra'); await a.escribe('Repítela', 'diez letra'); await a.toca('Crear respaldo cifrado'); await a.hasta(() => a.boton('Guardar archivo de respaldo'), 'respaldo creado'); assert.deepEqual(a.errores, []);
  }
});

test('un respaldo anterior con contraseña de 6 caracteres se sigue abriendo', async () => {
  const st = await estadoCompleto(); const { lock: _l, ...datos } = JSON.parse(JSON.stringify(st)); const { makeBackup } = await import(pathToFileURL(path.join(RAIZ, 'js/crypto.js')).href); const viejo = await makeBackup('corta6', datos);
  const a = await entra(st); await a.toca('Más'); await a.toca(/^Respaldo y exportar/); await a.toca('Restaurar un respaldo'); a.elegira({ nombre: 'viejo.json', datos: viejo }); await a.toca('Elegir archivo', 60);
  await a.escribe('Contraseña del respaldo', 'corta6'); await a.toca('Abrir respaldo'); await a.hasta(() => a.boton('Reemplazar con este respaldo'), 'respaldo abierto'); assert.match(a.pantalla(), new RegExp(`${datos.txns.length} movimientos`));
});
