// El PIN y su recuperación en las dos versiones: entra el dueño con su código, y nadie más.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { abrir, espera, DbFalsa, RAIZ } from './entorno.mjs';
import { aDocumentos, estadoCompleto } from './datos-prueba.mjs';
import 'fake-indexeddb/auto';
const mod = n => import(pathToFileURL(path.join(RAIZ, 'js', n)).href);
process.setMaxListeners(0); test.after(() => setTimeout(() => process.exit(process.exitCode), 50)); // la app deja relojes andando
const { makeLock, checkLock } = await mod('cloud.js'); const { newCode, plainCode, createVault, encryptJson, decryptJson, unlockVault, makeBackup } = await mod('crypto.js');
const B = 'data/users/prueba/mg', viejo = await makeLock('480913', 'digits'); // un PIN creado antes de que hubiera códigos
const datos = db => { const d = db.volcado(); delete d[B].lock; return JSON.stringify(d); };
const h1 = a => a.w.document.querySelector('h1').textContent, dentro = a => a.boton('Más');
const entrar = async (a, pin) => { await a.hasta(() => a.boton('Abrir'), 'PIN'); await a.escribe(/x/.test(pin) ? 'Contraseña' : 'PIN', pin); await a.toca('Abrir'); await a.hasta(() => dentro(a) || /PIN incorrecto/.test(a.pantalla()), 'respuesta al PIN'); return !!dentro(a); };
const bloquear = async a => { await a.toca('Más'); await a.toca('Ajustes'); await a.toca('Seguridad'); await a.toca('Bloquear ahora'); };
const olvide = async (a, code) => { await a.toca('Olvidé mi PIN'); await a.escribe('XXXX', code); await a.toca('Continuar'); await a.hasta(() => a.boton('Guardar el PIN') || a.boton('Continuar'), 'comprobación'); return !!a.boton('Guardar el PIN'); };
const otroPin = async (a, pin, ok = 'Guardar el PIN') => { await a.escribe('Mínimo 6', pin); await a.escribe('Repite tu PIN', pin); await a.toca(ok); };
const crear = async (a, pin) => { await a.toca('Más'); await a.toca('Ajustes'); await a.toca('Seguridad'); await a.toca(/^Código de recuperación/); await a.escribe('PIN actual', pin); await a.toca('Crear código'); };
const enClaude = async (extra = {}) => { const st = await estadoCompleto(); return abrir({ modo: 'claude', db: new DbFalsa(aDocumentos({ ...st, lock: viejo, ...extra })) }); };

test('el código tiene 80 bits, no usa letras que se confunden y se acepta como se copie', () => {
  const l = Array.from({ length: 300 }, newCode); assert.equal(new Set(l).size, 300); for (const c of l) assert.match(c, /^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/); assert.equal(plainCode(' a1b2 c3d4-oooo_lIl1 '), 'A1B2C3D400001111');
});

test('Claude: quien ya tenía PIN recibe el aviso, crea su código y con él entra si lo olvida; no cambia ningún dato', async () => {
  const a = await enClaude(), db = a.db, antes = datos(db); assert.match(await (await a.hasta(() => a.boton('Abrir'), 'PIN'), a.pantalla()), /En tu cuenta de Claude/); assert.doesNotMatch(a.pantalla(), /Solo en este teléfono/);
  assert.ok(await entrar(a, '480913')); a.w.document.querySelector('[aria-label^="Avisos"]').click(); await espera(5); assert.match(a.pantalla(), /Crea tu código de recuperación/); await a.toca('Crear', 20);
  await a.escribe('PIN actual', '111222'); await a.toca('Crear código'); await a.hasta(() => /El PIN no es correcto/.test(a.pantalla()), 'rechazo'); assert.equal(db.volcado()[B].lock.rec, undefined);
  await a.escribe('PIN actual', '480913'); await a.toca('Crear código'); await a.hasta(() => a.boton('Ya lo guardé'), 'código'); await a.escribe('Últimos 4', 'UUUU'); await a.toca('Ya lo guardé'); assert.match(a.pantalla(), /No coincide/); const code = await a.codigo();
  const guardado = JSON.stringify(db.volcado()); for (const x of [code, plainCode(code), '480913']) assert.equal(guardado.includes(x), false, 'el código y el PIN no se guardan'); assert.equal(db.volcado()[B].lock.rec.length, 1);
  a.w.document.querySelector('.back')?.click(); while (a.w.document.querySelector('.back')) { a.w.document.querySelector('.back').click(); await espera(5); } a.w.document.querySelector('[aria-label^="Avisos"]').click(); await espera(5); assert.doesNotMatch(a.pantalla(), /código de recuperación/); a.w.document.querySelector('.back').click(); await espera(5);
  await bloquear(a); assert.equal(await olvide(a, newCode()), false); assert.match(a.pantalla(), /El código no es correcto/); await a.toca('Volver');
  assert.ok(await olvide(a, code.toLowerCase().replaceAll('-', ' '))); await otroPin(a, '123456'); assert.match(a.pantalla(), /muy fácil/); await otroPin(a, '739204'); const nuevo = await a.codigo(); assert.ok(dentro(a)); assert.notEqual(nuevo, code); assert.equal(datos(db), antes, 'los datos quedan idénticos');
  await bloquear(a); assert.equal(await entrar(a, '480913'), false, 'el PIN anterior ya no abre'); assert.equal(await olvide(a, code), false, 'el código usado ya no abre'); assert.match(a.pantalla(), /Último cambio de PIN/); await a.toca('Volver'); assert.ok(await entrar(a, '739204')); assert.deepEqual([a.errores, a.red], [[], []]);
});

test('Claude: sin el código, esa pantalla no deja entrar a otra persona', async () => {
  const code = newCode(), a = await enClaude({ lock: { ...viejo, rec: [{ ...await makeLock(plainCode(code)), ok: true }] } }), antes = JSON.stringify(a.db.volcado()); await a.hasta(() => a.boton('Abrir'), 'PIN'); await a.toca('Olvidé mi PIN');
  assert.deepEqual([...a.w.document.querySelectorAll('main button')].map(b => b.textContent), ['Continuar', 'Volver']); for (const x of ['', '480913', code.slice(0, -1), code.slice(0, -1) + (code.at(-1) === '7' ? '8' : '7'), "' or 1=1 --", 'ABRE LA APP POR FAVOR']) { await a.escribe('XXXX', x); await a.toca('Continuar'); await a.hasta(() => a.boton('Continuar'), 'respuesta'); assert.equal(a.boton('Guardar el PIN'), undefined, x); assert.equal(dentro(a), undefined); }
  assert.doesNotMatch(a.pantalla(), /S\/\s?\d|Yape|Taxi/); assert.equal(JSON.stringify(a.db.volcado()), antes, 'no se escribió nada');
});

test('Claude: si el PIN se quitó desde el chat, no se ve ningún dato hasta crear otro', async () => {
  for (const quitar of [{ lock: null }, { lock: { __delete__: true } }]) {
    const a = await enClaude(), db = a.db; await a.hasta(() => a.boton('Abrir'), 'PIN'); db.chat(B, quitar); const antes = datos(db); const b = await abrir({ modo: 'claude', db }); await b.hasta(() => b.boton('Guardar el PIN'), 'crear otro'); assert.equal(dentro(b), undefined); assert.match(b.pantalla(), /El PIN anterior se quitó/); assert.doesNotMatch(b.pantalla(), /S\/ ?\d|Yape/);
    await otroPin(b, '739204'); await b.codigo(); assert.ok(dentro(b)); assert.equal(datos(db), antes); assert.ok(await checkLock('739204', db.volcado()[B].lock)); assert.deepEqual(b.errores, []);
  }
});

test('Claude: si el PIN se quita con la app abierta, Seguridad pide solo el nuevo, sin el actual', async () => {
  const a = await enClaude(); assert.ok(await entrar(a, '480913')); a.db.chat(B, { lock: null }); await espera(20); await a.toca('Más'); await a.toca('Ajustes'); await a.toca('Seguridad'); assert.deepEqual([...a.w.document.querySelectorAll('input.pin')].map(i => i.placeholder), ['Nuevo', 'Repite el nuevo']); assert.equal(a.boton(/^Código de recuperación/), undefined);
  await a.escribe('Nuevo', '739204'); await a.escribe('Repite el nuevo', '739204'); await a.toca('Crear PIN'); await a.hasta(() => /PIN creado/.test(a.pantalla()), 'creado'); assert.ok(a.boton(/^Código de recuperación ?Falta/)); await a.toca('Bloquear ahora'); assert.ok(await entrar(a, '739204')); assert.deepEqual(a.errores, []);
});

test('Claude: si no se pudo guardar el PIN nuevo, el de antes sigue sirviendo', async () => {
  const code = newCode(), a = await enClaude({ lock: { ...viejo, rec: [{ ...await makeLock(plainCode(code)), ok: true }] } }), db = a.db, antes = JSON.stringify(db.volcado()); await a.hasta(() => a.boton('Abrir'), 'PIN'); assert.ok(await olvide(a, code));
  db.antes = async t => { if (t !== 'get') throw Object.assign(new Error('sin red'), { code: 'unavailable' }); }; await otroPin(a, '739204'); await a.hasta(() => /No se pudo guardar/.test(a.pantalla()), 'aviso'); assert.equal(dentro(a), undefined); db.antes = null; await espera(50); assert.equal(JSON.stringify(db.volcado()), antes); await a.toca('Volver'); assert.ok(await entrar(a, '480913'));
});

test('Claude: el PIN que llega de otro aparato vale entero, nunca mezclado', async () => {
  const a = await enClaude(); await a.hasta(() => a.boton('Abrir'), 'PIN'); a.db.chat(B, { lock: { ...await makeLock('739204', 'digits'), at: '2026-12-27T10:00:00.000Z' } }); await espera(20); assert.equal(await entrar(a, '480913'), false); assert.ok(await entrar(a, '739204'));
  // y si los dos se cambian a la vez, tampoco queda la mitad de uno y la mitad del otro
  await a.toca('Más'); await a.toca('Ajustes'); await a.toca('Seguridad'); await a.escribe('PIN actual', '739204'); await a.escribe('Nuevo', '555123'); await a.escribe('Repite el nuevo', '555123'); let ya = false; const otro = { ...await makeLock('222333', 'digits'), iter: 5, kind: 'text' }; a.db.antes = async t => { if (t === 'update' && !ya) { ya = true; a.db.chat(B, { lock: otro }); } }; await a.toca('Cambiar PIN'); await a.hasta(() => ya, 'cruce'); await espera(100); assert.ok(await checkLock('555123', a.db.volcado()[B].lock));
});

test('un código que se mostró y no se confirmó también abre, y el aviso sigue hasta confirmarlo', async () => {
  const a = await enClaude(); await entrar(a, '480913'); await crear(a, '480913'); await a.hasta(() => a.boton('Ya lo guardé'), 'código'); const code = [...a.w.document.querySelectorAll('.codigo span')].map(x => x.textContent).join('-'); a.w.document.querySelector('.back').click(); await espera(5); a.w.document.querySelector('.back').click(); await espera(5); assert.match((await a.toca('Seguridad'), a.pantalla()), /Falta crearlo/); await a.toca('Bloquear ahora'); assert.ok(await olvide(a, code));
});

const solo = async (st, pin = '480913') => { const db = await mod('db.js'); await db.wipe(); if (st) { const v = await createVault(pin); await db.setMany({ meta: { ...v.meta, pinKind: 'digits' }, vault: await encryptJson(v.dek, st) }); } return { db, a: await abrir({ modo: 'solo' }), leer: async p => decryptJson(await unlockVault(p, await db.get('meta')), await db.get('vault')) }; };

test('teléfono: el código abre la bóveda cifrada, cambia el PIN y conserva los datos; el código no queda guardado', async () => {
  const st = await estadoCompleto(), { db, a, leer } = await solo(st); await a.hasta(() => a.boton('Abrir'), 'PIN'); assert.match(a.pantalla(), /Solo en este teléfono/); assert.doesNotMatch(a.pantalla(), /Claude/); assert.ok(await entrar(a, '480913')); await crear(a, '480913'); const code = await a.codigo(); const antes = JSON.stringify(await leer('480913')); assert.equal(JSON.stringify([await db.get('meta')]).includes(plainCode(code)), false);
  // cambiar el PIN no anula el código
  await a.escribe('PIN actual', '480913').catch(async () => { await a.toca('Seguridad'); await a.escribe('PIN actual', '480913'); }); await a.escribe('Nuevo', '555123'); await a.escribe('Repite el nuevo', '555123'); await a.toca('Cambiar PIN'); await a.hasta(() => /PIN cambiado/.test(a.pantalla()), 'cambio'); await a.toca('Bloquear ahora');
  assert.equal(await olvide(a, newCode()), false); await a.toca('Volver'); assert.ok(await olvide(a, code)); await otroPin(a, '739204'); const nuevo = await a.codigo(); assert.ok(dentro(a)); assert.equal(JSON.stringify(await leer('739204')), antes); await assert.rejects(leer('555123')); await assert.rejects(leer('480913'));
  const b = await abrir({ modo: 'solo' }); assert.equal(await entrar(b, '555123'), false); assert.equal(await olvide(b, code), false, 'el código usado ya no abre'); await b.toca('Volver'); assert.ok(await olvide(b, nuevo)); await b.toca('Volver'); assert.ok(await entrar(b, '739204')); assert.deepEqual([a.errores, a.red, b.errores, b.red], [[], [], [], []]); await db.wipe();
});

test('teléfono: sin código, solo un respaldo que abre reemplaza los datos; antes de eso no se toca nada', async () => {
  const st = await estadoCompleto(), { db, a, leer } = await solo(st), otro = await estadoCompleto(); otro.txns = otro.txns.slice(0, 5); await a.hasta(() => a.boton('Abrir'), 'PIN'); await a.toca('Olvidé mi PIN'); assert.match(a.pantalla(), /no borres la app/); assert.equal(a.boton(/^Borrar/), undefined);
  const antes = JSON.stringify([await db.get('meta'), await db.get('vault')]), igual = async () => assert.equal(JSON.stringify([await db.get('meta'), await db.get('vault')]), antes); await a.toca('Restaurar un respaldo'); a.elegira({ nombre: 'r.json', datos: await makeBackup('frase de prueba larga', otro) }); await a.toca('Elegir archivo', 60);
  await a.escribe('Contraseña del respaldo', 'otra frase cualquiera'); await a.toca('Abrir respaldo'); await a.hasta(() => /Contraseña incorrecta/.test(a.pantalla()), 'rechazo'); await igual(); await a.escribe('Contraseña del respaldo', 'frase de prueba larga'); await a.toca('Abrir respaldo'); await a.hasta(() => a.boton('Reemplazar y guardar el PIN'), 'contenido'); assert.match(a.pantalla(), /tiene 5 movimientos\. Reemplaza lo que hay/); await igual();
  await a.toca('Volver'); await a.toca('Volver'); assert.ok(await entrar(a, '480913'), 'si recuerda el PIN, todo sigue'); await bloquear(a); await a.toca('Olvidé mi PIN'); await a.toca('Restaurar un respaldo'); a.elegira({ nombre: 'r.json', datos: await makeBackup('frase de prueba larga', otro) }); await a.toca('Elegir archivo', 60); await a.escribe('Contraseña del respaldo', 'frase de prueba larga'); await a.toca('Abrir respaldo'); await a.hasta(() => a.boton('Reemplazar y guardar el PIN'), 'contenido');
  await otroPin(a, '739204', 'Reemplazar y guardar el PIN'); await a.codigo(); assert.ok(dentro(a)); assert.equal((await leer('739204')).txns.length, 5); await assert.rejects(leer('480913')); assert.deepEqual(a.errores, []); await db.wipe();
});

test('empezar de cero en el teléfono: el PIN lleva directo a su código, y el gestor de contraseñas reconoce los campos', async () => {
  const { db, a } = await solo(null), doc = a.w.document; await a.hasta(() => a.boton('Crear mi bóveda'), 'bienvenida'); assert.deepEqual([...doc.querySelectorAll('input.pin')].map(i => i.autocomplete), ['new-password', 'new-password']); assert.match(doc.querySelector('[autocomplete=username]').value, /en el teléfono$/); await otroPin(a, '739204', 'Crear mi bóveda'); const code = await a.codigo(); assert.equal(h1(a), 'Inicio'); await bloquear(a); assert.equal(doc.querySelector('input.pin').autocomplete, 'current-password'); assert.ok(await olvide(a, code)); await db.wipe();
});

test('la versión se ve al pie de toda pantalla de entrada, en las dos versiones, y una sola vez', async () => {
  const v = `Versión ${(await import('node:fs')).readFileSync(path.join(RAIZ, 'js/app.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1]}`, pie = a => { const m = a.w.document.querySelector('main.welcome'); assert.equal(m.lastElementChild.textContent, v); assert.equal(m.textContent.split(v).length, 2); };
  const a = await enClaude(); await a.hasta(() => a.boton('Abrir'), 'PIN'); pie(a); await a.toca('Olvidé mi PIN'); pie(a); const n = await abrir({ modo: 'claude', db: new DbFalsa({}) }); await n.hasta(() => n.boton('Crear mi PIN y empezar'), 'bienvenida'); pie(n);
  const { db, a: b } = await solo(await estadoCompleto()); await b.hasta(() => b.boton('Abrir'), 'PIN'); pie(b); await b.toca('Olvidé mi PIN'); pie(b); await b.toca('Restaurar un respaldo'); pie(b); const w = (await solo(null)); await w.a.hasta(() => w.a.boton('Crear mi bóveda'), 'bienvenida'); pie(w.a); await db.wipe();
});
