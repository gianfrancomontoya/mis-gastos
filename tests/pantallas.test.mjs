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
const VISTAS = ['Cuentas', 'Personas', 'Cuotas', 'Metas', 'Presupuestos', 'Gastos fijos', 'Respaldo y exportar', 'Ajustes', 'Categorías', 'Pegar', 'Importar historial', 'Saldos de Splitwise', 'Seguridad', 'Cómo funciona'];
const AJUSTES = VISTAS.slice(8); const ajustes = async (a, v) => { await a.toca('Más'); await a.toca('Ajustes'); await a.toca(v); };
const avisos = async a => { a.w.document.querySelector('[aria-label^="Avisos"]').click(); await espera(5); };
const MALO = /No pude mostrar|undefined|NaN|\[object/;
async function recorre(a) {
  const doc = a.w.document; const abiertas = new Set();
  for (const t of ['Inicio', 'Divisiones', 'Reportes', 'Más']) { await a.toca(t, 5); assert.doesNotMatch(a.pantalla(), MALO, t); }
  const abre = async v => { while (doc.querySelector('.back')) { doc.querySelector('.back').click(); await espera(1); } await a.toca('Más', 1); if (AJUSTES.includes(v)) await a.toca('Ajustes', 1); await a.toca(new RegExp('^' + v), 1); };
  const cosas = () => [...doc.querySelectorAll('main .menu-i, main .rowbtn, main .debt.tap, main .duo button, main .link, header .icon-btn')];
  for (const v of VISTAS) { // cada pantalla y cada cosa que se abre desde ella
    await abre(v); assert.doesNotMatch(a.pantalla(), MALO, v); const n = Math.min(cosas().length, 14);
    for (let i = 0; i < n; i++) { await abre(v); const b = cosas()[i]; if (!b) continue; const que = `${v} > ${b.textContent || b.getAttribute('aria-label')}`; b.click(); await espera(2); assert.doesNotMatch(a.pantalla(), MALO, que); abiertas.add(doc.querySelector('h1')?.textContent); doc.querySelectorAll('.modal').forEach(x => x.remove()); }
  }
  return abiertas;
}

test('todas las pantallas abren dentro de Claude con datos de todo tipo', async () => { const a = await entra(await estadoCompleto()); const vistas = await recorre(a); assert.ok(vistas.size > 25, `solo ${vistas.size} pantallas`); assert.deepEqual(a.errores, []); assert.deepEqual(a.red, []); });

test('todas las pantallas abren en la app independiente (demostración)', async () => { const a = await abrir({ modo: 'solo', url: 'http://localhost/?demo=1&tema=oscuro' }); assert.equal(a.w.document.documentElement.style.colorScheme, 'dark'); assert.ok((await recorre(a)).size > 25); assert.deepEqual(a.errores, []); assert.deepEqual(a.red, []); });

test('la demostración no puede borrar la bóveda de verdad', async () => { const a = await abrir({ modo: 'solo', url: 'http://localhost/?demo=1' }); const db = await import(pathToFileURL(path.join(RAIZ, 'js/db.js')).href); await db.set('vault', 'de verdad'); await ajustes(a, /^Seguridad/); await a.escribe('Escribe BORRAR', 'BORRAR'); await a.toca('Borrar todo'); assert.equal(a.boton('Borrar'), undefined); assert.equal(await db.get('vault'), 'de verdad'); });

test('textos con HTML se muestran como texto, y colores o íconos raros no pasan', async () => {
  const st = await estadoCompleto(); const x = '<img src=x onerror="globalThis.HACK=1"><script>globalThis.HACK=1</script>';
  st.accounts[0].name = x; st.accounts[0].color = 'url(https://malo.example/x)'; st.categories[0].name = 'constructor'; st.categories[0].glyph = 'constructor'; st.categories[1].name = x; st.categories[1].color = 'red;background:url(//malo.example)';
  st.debts[0].person = x; st.goals[0].name = x; st.plans[0].name = x; st.recurring[0].name = x; for (const t of st.txns.slice(-20)) t.note = x;
  const a = await entra(st); await recorre(a); assert.equal(globalThis.HACK, undefined); assert.equal(a.w.document.querySelectorAll('img, main script').length, 0);
  await a.toca('Inicio'); assert.doesNotMatch(a.w.document.body.innerHTML, /malo\.example/); assert.deepEqual(a.errores, []);
});

test('un registro mal hecho desde el chat no deja la app en blanco y avisa', async () => {
  const st = await estadoCompleto(); const docs = aDocumentos({ ...st, lock }); docs[`${B}/txns/${mes}`].items.malo = { type: 'gasto', amount: '20 soles' };
  const a = await abrir({ modo: 'claude', db: new DbFalsa(docs) }); await a.escribe('PIN', '480913'); await a.toca('Abrir'); await a.hasta(() => a.boton('Más'), 'Inicio'); await avisos(a); assert.match(a.pantalla(), /1 registro no se puede leer/); await a.toca('Ver'); assert.match(a.pantalla(), /Hay 1 registro que no se puede leer/);
});

test('bloquear quita los diálogos abiertos y varios Enter cuentan como un solo intento', async () => {
  const a = await entra(await estadoCompleto()); const doc = a.w.document; doc.querySelector('.tx').click(); await espera(5); await a.toca('Borrar movimiento'); assert.ok(doc.querySelector('.modal'));
  a.w.localStorage.clear(); doc.dispatchEvent(new a.w.Event('visibilitychange')); // vuelve sin haberse ido: sigue abierta
  doc.querySelectorAll('.back')[0].click(); await a.toca('Inicio'); doc.querySelector('.tx').click(); await espera(5); await a.toca('Borrar movimiento');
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

test('no acepta cambiar a un PIN fácil', async () => { const a = await entra(await estadoCompleto()); await ajustes(a, /^Seguridad/); await a.escribe('PIN actual', '480913'); await a.escribe('Nuevo', '123456'); await a.escribe('Repite el nuevo', '123456'); await a.toca('Cambiar PIN'); assert.match(a.pantalla(), /muy fácil/); });

test('un respaldo dañado se rechaza y los datos siguen iguales', async () => {
  const st = await estadoCompleto(); const a = await entra(st); const antes = JSON.stringify(desdeDocumentos(a.db.volcado())); const { lock: _l, ...datos } = JSON.parse(JSON.stringify(st)); datos.txns[3].type = 'raro';
  await a.toca('Más'); await a.toca(/^Respaldo y exportar/); await a.toca('Restaurar un respaldo'); a.elegira({ nombre: 'x.json', datos: JSON.stringify({ formato: 'mis-gastos', version: 1, datos }) }); await a.toca('Elegir archivo', 60);
  assert.match(a.pantalla(), /dañado \(hay movimientos/); assert.equal(a.boton('Reemplazar con este respaldo'), undefined); assert.equal(JSON.stringify(desdeDocumentos(a.db.volcado())), antes);
});

test('borrar el pago de una cuota la deja pendiente otra vez, y unir categorías también cambia las cuotas', async () => {
  const st = await estadoCompleto(); const pl = st.plans[0]; const pago = Object.entries(pl.paid).find(([, x]) => x.txnId); const id = pago[1].txnId; const t = st.txns.find(x => x.id === id); t.date = new Date().toISOString().slice(0, 10); t.createdAt = '2099-01-01T00:00:00.000Z';
  const a = await entra(st); const doc = a.w.document; [...doc.querySelectorAll('.tx')].find(b => b.textContent.includes(t.note)).click(); await espera(5); await a.toca('Borrar movimiento'); await a.toca('Borrar'); await espera(60);
  const cfg = () => a.db.volcado()[B]; assert.equal(cfg().plans.find(x => x.id === pl.id).paid[pago[0]], undefined); assert.equal(desdeDocumentos(a.db.volcado()).txns.some(x => x.id === id), false);
  const casa = st.categories.find(c => c.id === pl.categoryId), otra = st.categories.find(c => c.name === 'Servicios'); await ajustes(a, /^Categorías/); await a.toca(new RegExp('^' + casa.name));
  const sel = doc.querySelector('main select'); if (sel) { sel.value = otra.id; sel.dispatchEvent(new a.w.Event('change')); await a.toca('Unir'); await a.toca(/^(Pasar|Sí)$/); await espera(60); assert.equal(cfg().plans.find(x => x.id === pl.id).categoryId, otra.id); }
});

test('el monto de un pago entre personas no se puede cambiar por su cuenta', async () => {
  const st = await estadoCompleto(); const pago = st.debts.flatMap(d => d.payments || []).find(p => p.txnId); const t = st.txns.find(x => x.id === pago.txnId); t.note = 'pago enlazado'; t.date = new Date().toISOString().slice(0, 10);
  const a = await entra(st); [...a.w.document.querySelectorAll('.tx')].find(b => b.textContent.includes('pago enlazado')).click(); await espera(5); assert.equal(a.w.document.querySelector('input.amount').disabled, true); assert.match(a.pantalla(), /unido a una cuenta/);
});

test('si se cae la conexión, la app lo dice, guarda después y lo confirma', async () => {
  const a = await entra(await estadoCompleto()); let cae = true; a.db.antes = async op => { if (cae && op !== 'get') throw Object.assign(new Error('x'), { code: 'unavailable' }); };
  await ajustes(a, /^Pegar/); await a.escribe('| gasto |', 'hoy | gasto | 12.30 | Taxi | Yape | sin conexión'); await a.toca('Revisar'); await a.toca('Guardar 1'); await espera(40);
  assert.match(a.pantalla(), /Hay cambios sin guardar/); cae = false; await a.toca('Reintentar'); await espera(40); assert.doesNotMatch(a.pantalla(), /Hay cambios sin guardar/); assert.ok(desdeDocumentos(a.db.volcado()).txns.some(t => t.note === 'sin conexión'));
});
test.after(() => setTimeout(() => process.exit(process.exitCode), 50));

test('la hoja de categorías se cierra con Escape', async () => {
  const a = await abrir({ modo: 'solo', url: 'http://localhost/?demo=1' }); const doc = a.w.document; doc.querySelector('.tab.add').click(); await espera(5); doc.querySelector('[aria-label^="Categoría"]').click(); await espera(5); const hoja = doc.querySelector('.sheet.tall'); assert.ok(hoja); assert.ok(hoja.contains(doc.activeElement), 'el foco entra a la hoja');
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

// ---------- 2.5: una pantalla, un propósito ----------
const demo = () => abrir({ modo: 'solo', url: 'http://localhost/?demo=1' });
const abreHoja = async (doc, sel) => { doc.querySelector(sel).click(); await espera(5); return doc.querySelector('.sheet.tall'); };

test('cada movimiento muestra lo que te costó a ti, y no la cuenta', async () => {
  const a = await demo(); const doc = a.w.document; const filas = [...doc.querySelectorAll('.tx')]; const cena = filas.find(x => x.textContent.includes('Pizza con Luis'));
  assert.match(cena.querySelector('.tx-a').textContent, /^S\/ 30\.00de S\/ 90\.00$/);
  for (const f of filas) assert.doesNotMatch(f.textContent, /Efectivo|Yape|Visa|débito|dólares/, f.textContent);
  assert.equal(doc.querySelectorAll('main input, main select').length, 0, 'sin buscador ni filtros a la vista'); assert.doesNotMatch(a.pantalla(), /Ingresos|Gastos S|Pendientes|Lo último/);
});

test('buscar encuentra en cualquier mes y los filtros se suman', async () => {
  const a = await demo(); const doc = a.w.document; doc.querySelector('[aria-label="Buscar"]').click(); await espera(5); assert.equal(doc.activeElement.type, 'search'); assert.equal(doc.querySelectorAll('.tx').length, 0, 'vacío hasta que buscas algo');
  await a.escribe('Buscar', 'pizza'); assert.equal(doc.querySelectorAll('.tx').length, 1); assert.match(doc.querySelector('.found').textContent, /^1 movimientoS\/ 30\.00$/);
  await a.escribe('Buscar', 'a trabajo'); const todos = doc.querySelectorAll('.tx').length; const cuenta = doc.querySelector('select[aria-label="Cuenta"]'); cuenta.value = [...cuenta.options].find(o => o.text === 'Yape').value; cuenta.dispatchEvent(new a.w.Event('change')); await espera(5);
  const n = doc.querySelectorAll('.tx').length; assert.ok(n > 0 && n < todos); doc.querySelector('.tx').click(); await espera(5); doc.querySelector('.back').click(); await espera(5); assert.equal(doc.querySelectorAll('.tx').length, n, 'al volver sigue la búsqueda'); assert.equal(doc.querySelector('.search').value, 'a trabajo');
});

test('el formulario va en orden: monto, descripción, categoría, fecha y cuenta', async () => {
  const a = await demo(); const doc = a.w.document; doc.querySelector('.tab.add').click(); await espera(5);
  const orden = [...doc.querySelectorAll('main input, main .drop')].map(x => x.getAttribute('aria-label').split(':')[0]); assert.deepEqual(orden, ['Monto', 'Descripción', 'Categoría', 'Fecha', 'Cuenta']);
  assert.equal(doc.activeElement.getAttribute('aria-label'), 'Monto');
});

test('la descripción repetida trae su categoría, y se guarda con la fecha y la cuenta elegidas', async () => {
  const st = await estadoCompleto(); const cat = st.categories.find(c => c.name === 'Taxi'); st.txns.push({ id: 'viejo', type: 'expense', amount: 1500, date: `${mes}-01`, accountId: st.accounts[0].id, categoryId: cat.id, note: 'Ñandú al centro' });
  const a = await entra(st); const doc = a.w.document; doc.querySelector('.tab.add').click(); await espera(5); await a.escribe('0', '21.40'); await a.escribe('¿En qué gastaste?', 'ñandu'); assert.match(doc.querySelector('.hints').textContent, /Ñandú al centro/); doc.querySelector('.hints .chip').click(); await espera(5);
  assert.match(doc.querySelector('[aria-label^="Categoría"]').textContent, /Taxi/); assert.equal(doc.querySelector('input.amount').value, '21.40');
  await abreHoja(doc, '[aria-label^="Fecha"]'); await a.toca('Ayer'); await abreHoja(doc, '[aria-label^="Cuenta"]'); await a.toca('Yape'); await a.toca('Guardar'); await espera(60);
  const t = desdeDocumentos(a.db.volcado()).txns.find(x => x.amount === 2140); assert.equal(t.categoryId, cat.id); assert.equal(t.note, 'Ñandú al centro'); assert.equal(t.accountId, st.accounts.find(x => x.name === 'Yape').id); const ayer = new Date(); ayer.setDate(ayer.getDate() - 1); assert.equal(t.date, `${ayer.getFullYear()}-${String(ayer.getMonth() + 1).padStart(2, '0')}-${String(ayer.getDate()).padStart(2, '0')}`); assert.deepEqual(a.errores, []);
});

test('el formulario corto sigue sirviendo para transferir entre monedas y para dividir', async () => {
  const st = await estadoCompleto(); const a = await entra(st); const doc = a.w.document; const usd = st.accounts.find(x => x.currency === 'USD' && !x.kind); const elige = async (campo, nombre) => { await abreHoja(doc, `[aria-label^="${campo}"]`); await a.toca(nombre); };
  doc.querySelector('.tab.add').click(); await espera(5); doc.querySelector('.kind').click(); await espera(5); await a.toca('Transferencia'); await a.escribe('0', '100'); await elige('Hacia', usd.name); await a.escribe('0.00', '27.55'); await a.toca('Guardar'); await espera(60);
  let t = desdeDocumentos(a.db.volcado()).txns.find(x => x.type === 'transfer' && x.toAmount === 2755); assert.equal(t.amount, 10000); assert.equal(t.toAccountId, usd.id);
  doc.querySelector('.tab.add').click(); await espera(5); await a.escribe('0', '61'); await elige('Cuenta', 'Efectivo'); await a.toca('Dividir'); await a.toca('Nueva persona'); await a.escribe('Ej: Ana', 'Elena'); await a.escribe('987', '999 000 111'); await a.toca('Agregar'); await a.toca('Listo'); assert.equal(doc.querySelector('.split-row input').value, '30.50', 'se reparte solo'); await elige('Categoría', 'Comida'); await a.toca('Guardar'); await espera(60);
  t = desdeDocumentos(a.db.volcado()).txns.find(x => x.amount === 6100); assert.equal(t.split.mine, 3050); assert.deepEqual(a.db.volcado()[B].people.filter(p => p.name === 'Elena').map(p => p.phone), ['+51999000111'], 'queda guardada con su celular'); assert.deepEqual(a.errores, []);
});

test('los topes se ponen, cambian y quitan sin ver todas las categorías', async () => {
  const a = await demo(); const doc = a.w.document; await a.toca('Más'); await a.toca('Presupuestos'); const n = doc.querySelectorAll('.budget').length; const pon = async v => { const i = doc.querySelector('.modal input[type=text]'); i.value = v; await a.toca('Guardar', 250); };
  doc.querySelector('[aria-label="Agregar"]').click(); await espera(5); await a.toca('Salud', 250); await pon('50'); assert.equal(doc.querySelectorAll('.budget').length, n + 1); await a.toca(/^Salud/); await pon(''); assert.equal(doc.querySelectorAll('.budget').length, n);
});

test('tocar una cuenta la muestra; editarla o ver sus movimientos queda a un toque', async () => {
  const a = await demo(); const doc = a.w.document; await a.toca('Más'); await a.toca('Cuentas'); await a.toca(/Visa Oro/);
  assert.match(a.pantalla(), /Debes/); assert.equal(doc.querySelectorAll('main input').length, 0, 'mirar no es editar'); assert.ok(doc.querySelector('.tabs'));
  await a.toca('Ver sus movimientos'); assert.equal(doc.querySelector('h1').textContent, 'Buscar'); assert.ok(doc.querySelectorAll('.tx').length); assert.deepEqual(a.errores, []);
});

// ---------- 2.6: avisos aparte, personas guardadas y Android ----------
test('los avisos viven en la campana y se resuelven con un toque, con vuelta atrás', async () => {
  const st = await estadoCompleto(); st.recurring[0].paused = false; st.recurring[0].done = []; const hoy = new Date().toISOString().slice(0, 7); st.recurring[0].startMonth = hoy; const a = await entra(st); const doc = a.w.document; const fijo = st.recurring[0];
  const lee = () => desdeDocumentos(a.db.volcado()); const fila = () => [...doc.querySelectorAll('.aviso')].find(x => x.textContent.includes(fijo.name)); const n0 = st.txns.length;
  assert.match(doc.querySelector('[aria-label^="Avisos"]').getAttribute('aria-label'), /\d+ por revisar/); await avisos(a); fila().querySelector('.aviso-go').click(); doc.querySelector('.aviso-go').click(); await espera(60);
  assert.equal(fila(), undefined); assert.equal(lee().txns.length, n0 + 1); const t = lee().txns.find(x => x.note === fijo.name && x.source === 'fijo'); assert.equal(t.amount, fijo.amount); assert.equal(t.accountId, fijo.accountId);
  await a.toca('Deshacer', 60); assert.ok(fila()); assert.equal(lee().txns.length, n0); assert.deepEqual(a.db.volcado()[B].recurring[0].done, []);
  fila().querySelector('.aviso-b').click(); await espera(5); await a.toca('Este mes no'); assert.equal(fila(), undefined); assert.deepEqual(a.errores, []);
});

test('la campana no llama la atención si no hay nada, y un tope pasado se avisa una sola vez', async () => {
  const st = await estadoCompleto(); st.recurring = []; st.plans = []; st.budgets = {}; for (const c of st.accounts) if (c.kind === 'credit') { delete c.closeDay; delete c.dueDay; } st.settings.balancesSet = true; st.settings.lastBackupAt = new Date().toISOString();
  const cat = st.txns.find(t => t.type === 'expense' && t.date.startsWith(mes)).categoryId; let a = await entra(st); assert.equal(a.w.document.querySelector('.punto'), null); await avisos(a); assert.match(a.pantalla(), /Todo al día/);
  st.budgets = { [cat]: 1 }; a = await entra(st); assert.ok(a.w.document.querySelector('.punto')); await avisos(a); await a.toca('Ver'); assert.equal(a.w.document.querySelector('h1').textContent, 'Presupuestos'); a.w.document.querySelector('.back').click(); await espera(60); assert.match(a.pantalla(), /Todo al día/);
});

test('gastar justo el tope dice que llegaste, no que te pasaste por 0', async () => {
  const a = await demo(); await a.toca('Más'); await a.toca('Presupuestos'); const f = [...a.w.document.querySelectorAll('.budget')].map(x => x.textContent); assert.match(f.find(x => /Servicios/.test(x)), /Llegaste al tope/); assert.match(f.find(x => /Restaurante/.test(x)), /Te pasaste por S\/ 24\.50/); assert.doesNotMatch(a.pantalla(), /por S\/ 0\.00/);
  a.w.document.querySelector('.back').click(); await a.toca('Inicio'); await avisos(a); assert.doesNotMatch(a.pantalla(), /tope de Servicios/);
});

test('con el celular guardado, WhatsApp abre el chat de esa persona con el mensaje de siempre', async () => {
  const a = await demo(); const doc = a.w.document; await a.toca('Divisiones'); await a.toca(/^AAna/); const l = new URL(doc.querySelector('a.wa').href); assert.equal(l.host + l.pathname, 'wa.me/12025550123'); assert.match(l.searchParams.get('text'), /^100 \+ 20\.5 - 10 \+ 30 = 140\.5\n/);
  doc.querySelector('[aria-label^="Editar nombre"]').click(); await espera(5); await a.escribe('Ej: Ana', 'Ana María'); await a.escribe('987', ''); await a.toca('Guardar'); assert.equal(doc.querySelector('h1').textContent, 'Ana María'); assert.match(a.pantalla(), /S\/ 140\.50/); assert.equal(new URL(doc.querySelector('a.wa').href).pathname, '/'); assert.match(a.pantalla(), /Guardar su celular/); assert.deepEqual(a.errores, []);
});

test('un celular mal escrito no se guarda', async () => {
  const a = await demo(); await a.toca('Más'); await a.toca('Personas'); a.w.document.querySelector('[aria-label="Agregar"]').click(); await espera(5); await a.escribe('Ej: Ana', 'Pía'); for (const mal of ['12345', '98765432a', '+51 98']) { await a.escribe('987', mal); await a.toca('Guardar'); assert.match(a.pantalla(), /Revisa el celular/, mal); }
  await a.escribe('987', '51 999000222'); await a.toca('Guardar'); assert.match(a.pantalla(), /Pía999 000 222/);
});

test('taxi: origen y destino en dos toques, con tus lugares', async () => {
  const a = await demo(); const doc = a.w.document; doc.querySelector('.tab.add').click(); await espera(5); await abreHoja(doc, '[aria-label^="Categoría"]'); await a.toca('Taxi'); assert.match(doc.querySelector('.hints').textContent, /¿Desde dónde\?/);
  const chip = async t => { [...doc.querySelectorAll('.hints .chip')].find(x => x.textContent === t).click(); await espera(5); }; await chip('casa'); assert.match(doc.querySelector('.hints').textContent, /¿A dónde\?/); assert.equal([...doc.querySelectorAll('.hints .chip')].some(x => x.textContent === 'casa'), false); await chip('centro'); assert.equal(doc.querySelector('input.desc').value, 'Taxi casa a centro'); assert.deepEqual(a.errores, []);
});

test('la cuota de una persona se puede pagar con tarjeta, y la siguiente ya lo sabe', async () => {
  const st = await estadoCompleto(); const visa = st.accounts.find(x => x.kind === 'credit'); const pl = st.plans.find(x => x.withKind === 'person' && x.dir === 'pay'); const vieja = new Date(); vieja.setMonth(vieja.getMonth() - 2); pl.firstDate = vieja.toISOString().slice(0, 8) + '05'; const a = await entra(st); const doc = a.w.document;
  const fila = () => [...doc.querySelectorAll('.aviso')].find(x => x.textContent.includes(pl.name)); await avisos(a); fila().querySelector('.aviso-go').click(); await espera(5); const sel = doc.querySelector('main select'); assert.ok([...sel.options].some(o => o.value === visa.id)); sel.value = visa.id; sel.dispatchEvent(new a.w.Event('change')); await a.toca('Registrar', 750);
  fila().querySelector('.aviso-go').click(); await espera(60); const t = desdeDocumentos(a.db.volcado()).txns.filter(x => x.source === 'cuotas' && x.person === pl.person); assert.equal(t.length, 2); assert.ok(t.every(x => x.accountId === visa.id && x.note === pl.name && x.type === 'expense')); assert.deepEqual(a.errores, []);
});

test('el patrimonio muestra aparte lo que te deben', async () => {
  const a = await demo(); await a.toca('Más'); await a.toca('Cuentas'); const antes = a.w.document.querySelector('.sumup strong').textContent; assert.match(a.pantalla(), /Aparte, te deben S\/ 200\.50/); await a.toca(/^Aparte/); assert.equal(a.w.document.querySelector('h1').textContent, 'Divisiones'); assert.ok(antes);
});

const PIXEL = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
test('en Android: instrucciones de Chrome, sin iPhone ni Safari en ninguna pantalla', async () => {
  const db = await import(pathToFileURL(path.join(RAIZ, 'js/db.js')).href); await db.wipe(); const b = await abrir({ modo: 'solo', agente: PIXEL }); await b.hasta(() => b.boton('Crear mi bóveda'), 'bienvenida'); assert.match(b.pantalla(), /En Chrome toca ⋮/); assert.doesNotMatch(b.pantalla(), /Safari|iPhone|iCloud/);
  let pedido = 0; const ev = new b.w.Event('beforeinstallprompt', { cancelable: true }); ev.prompt = async () => { pedido++; }; b.w.dispatchEvent(ev); assert.equal(ev.defaultPrevented, true); await b.toca('Instalar en este teléfono'); assert.equal(pedido, 1);
  await b.escribe('Mínimo 6', '739204'); await b.escribe('Repite', '739204'); await b.toca('Crear mi bóveda'); await b.hasta(() => b.boton('Anotar un gasto'), 'Inicio vacío'); await avisos(b); assert.match(b.pantalla(), /Instala la app/); b.w.document.querySelector('.back').click(); await espera(5);
  for (const v of ['Cuentas', 'Personas', 'Respaldo y exportar']) { await b.toca('Más'); await b.toca(new RegExp('^' + v)); assert.doesNotMatch(b.pantalla(), /Safari|iPhone/, v); } for (const v of AJUSTES) { await ajustes(b, new RegExp('^' + v)); assert.doesNotMatch(b.pantalla(), /Safari|iPhone/, v); } assert.deepEqual(b.errores, []); await db.wipe();
});

test('en Android: el botón Atrás cierra la hoja, vuelve de pantalla y recién en Inicio sale', async () => {
  const a = await abrir({ modo: 'solo', url: 'http://localhost/?demo=1', agente: PIXEL }); const doc = a.w.document, H = a.w.history; const h1 = () => doc.querySelector('h1').textContent, paso = n => a.hasta(() => (H.state?.mg || 0) === n, `paso ${n}`);
  const atras = async (titulo, n) => { H.back(); await a.hasta(() => h1() === titulo && (H.state?.mg || 0) === n && !doc.querySelector('.modal:not(.out)'), titulo); };
  await a.toca('Más'); await paso(1); await a.toca('Presupuestos'); await paso(2); doc.querySelector('[aria-label="Agregar"]').click(); await paso(3); assert.ok(doc.querySelector('.modal'));
  await atras('Presupuestos', 2); await atras('Más', 1); await atras('Mis Gastos', 0); // el siguiente Atrás sale de la app
  await a.toca('Más'); await a.toca('Cuentas'); await paso(2); doc.querySelector('.back').click(); await paso(1); await a.toca('Inicio'); await paso(0); await a.toca('Reportes'); await paso(1); assert.equal(doc.querySelectorAll('.tab.on').length, 1); assert.deepEqual(a.errores, []);
});
test('dentro de Claude no se toca el historial del navegador', async () => { const a = await entra(await estadoCompleto()); const n = a.w.history.length; await a.toca('Más'); await a.toca('Cuentas'); await espera(20); assert.equal(a.w.history.length, n); });

test('"Deshacer" una carga caduca: nunca borra un historial que ya se usa', async () => {
  const st = await estadoCompleto(); for (const t of st.txns.slice(0, 30)) t.batch = 'vieja'; st.settings.lastBatch = { id: 'vieja', label: 'Monefy' }; const a = await entra(st); await ajustes(a, /^Importar historial/); assert.equal(a.boton('Deshacer'), undefined);
  await ajustes(a, /^Pegar/); await a.escribe('| gasto |', 'hoy | gasto | 3.21 | Taxi | Yape | recién pegado'); await a.toca('Revisar'); await a.toca('Guardar 1'); await ajustes(a, /^Pegar/); assert.match(a.pantalla(), /Última carga: 1 registros/); assert.ok(a.boton('Deshacer'));
});

test('Splitwise no supone quién eres: lo eliges una vez', async () => {
  const a = await demo(); await ajustes(a, 'Saldos de Splitwise'); const csv = 'Date,Description,Category,Cost,Currency,Ana,Pía\n2026-12-01,Cena,Food,10.00,PEN,5.00,-5.00\n,Total balance,,,PEN,5.00,-5.00\n'; a.elegira({ nombre: 'x.csv', datos: csv }); await a.toca('Elegir archivo de Splitwise', 40); assert.equal(a.boton('Registrar este saldo'), undefined);
  const s = a.w.document.querySelector('main select'); s.value = 'Pía'; s.dispatchEvent(new a.w.Event('change')); await espera(5); assert.match(a.pantalla(), /Le debes S\/ 5\.00 a Ana/); await a.toca('Registrar este saldo'); await ajustes(a, 'Saldos de Splitwise'); a.elegira({ nombre: 'x.csv', datos: csv }); await a.toca('Elegir archivo de Splitwise', 40); assert.equal(a.w.document.querySelector('main select').value, 'Pía');
});
