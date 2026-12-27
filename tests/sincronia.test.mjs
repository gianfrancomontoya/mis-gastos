// Dos escritores a la vez dentro de Claude: la app abierta y Claude desde el chat (o la tarea del tipo de cambio). Nada se pierde ni revive.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { webcrypto } from 'node:crypto';
import { DbFalsa } from './db-falsa.mjs';
globalThis.crypto ??= webcrypto;
const raiz = process.env.MG_RAIZ || path.resolve(import.meta.dirname, '..'); const { Cloud } = await import(pathToFileURL(path.join(raiz, 'js/cloud.js')).href);
const B = 'data/users/prueba/mg', MES = `${B}/txns/2026-12`;
const mov = (nota, mas = {}) => ({ type: 'expense', date: '2026-12-10', amount: 1000, accountId: 'c1', categoryId: 'k1', note: nota, createdAt: '2026-12-10T12:00:00.000Z', ...mas });
const docs = () => ({ [B]: { v: 1, settings: { usdRate: 3.5, lastAccountId: 'c1' }, accounts: [{ id: 'c1', name: 'Efectivo', initial: 0 }], categories: [{ id: 'k1', name: 'Comida', type: 'expense' }], budgets: { k1: 5000 }, recurring: [], dismissedRecurring: [], plans: [], goals: [] },
  [MES]: { items: { a: mov('pan'), b: mov('leche') } }, [`${B}/debts/2026`]: { items: { d: { person: 'Persona A', direction: 'owed_to_me', amount: 500, date: '2026-12-01', note: '', payments: [] } } } });
async function abre(d = docs()) { const db = new DbFalsa(d); const c = new Cloud(db, 'prueba'); const st = await c.load(); c.attach(st); c.listen(); return { db, c, st, items: () => db.volcado()[MES]?.items || {}, cfg: () => db.volcado()[B] }; }
const nota = (st, id) => st.txns.find(t => t.id === id)?.note;

test('Claude registra justo mientras la app guarda: quedan los dos', async () => {
  const { db, c, st, items } = await abre(); let ya = false;
  db.antes = async (op, p) => { if (p === MES && op !== 'get' && !ya) { ya = true; db.docs.set(MES, { items: { ...db.docs.get(MES).items, x: mov('desde el chat') } }); } };
  st.txns.push({ id: 'n', ...mov('desde la app') }); await c.push(); assert.deepEqual(Object.keys(items()).sort(), ['a', 'b', 'n', 'x']);
});
test('dos guardados seguidos no borran lo que Claude acaba de registrar', async () => {
  const { db, c, st, items } = await abre(); let ya = false;
  db.antes = async (op, p) => { if (!ya && op !== 'get') { ya = true; db.chat(MES, { items: { x: mov('desde el chat') } }); } };
  st.settings.lastAccountId = 'c2'; st.txns.push({ id: 'n1', ...mov('uno') }); c.push(); st.txns.push({ id: 'n2', ...mov('dos') }); await c.push(); await c.push();
  assert.deepEqual(Object.keys(items()).sort(), ['a', 'b', 'n1', 'n2', 'x']); assert.equal(nota(st, 'x'), 'desde el chat');
});
test('una corrección o un borrado del chat no se deshacen cuando la app guarda sin haberse enterado', async () => {
  const { db, c, st, items } = await abre(); db.mudo = true;
  db.chat(MES, { items: { a: { note: 'pan corregido', amount: 1200 }, b: { __delete__: true } } });
  st.txns.push({ id: 'n', ...mov('nuevo') }); st.txns.splice(st.txns.findIndex(t => t.id === 'n'), 0); await c.push();
  assert.equal(items().a.amount, 1200); assert.equal(items().b, undefined);
  st.txns = st.txns.filter(t => t.id !== 'n'); await c.push(); // borrar obliga a reescribir el mes entero
  assert.equal(items().a.amount, 1200); assert.equal(items().b, undefined); assert.equal(items().n, undefined); assert.equal(nota(st, 'a'), 'pan corregido'); assert.equal(nota(st, 'b'), undefined);
});
test('los dos cambian el mismo movimiento: se juntan los campos', async () => {
  const { db, c, st, items } = await abre(); db.mudo = true; db.chat(MES, { items: { a: { note: 'del chat' } } });
  st.txns.find(t => t.id === 'a').amount = 1500; await c.push(); assert.equal(items().a.amount, 1500); assert.equal(items().a.note, 'del chat');
});
test('el chat borra algo que la app está corrigiendo: vuelve completo, no a medias', async () => {
  const { db, c, st, items } = await abre(); db.mudo = true; db.chat(MES, { items: { a: { __delete__: true } } });
  st.txns.find(t => t.id === 'a').amount = 1500; await c.push(); assert.equal(items().a.amount, 1500); assert.equal(items().a.type, 'expense'); assert.equal(items().a.date, '2026-12-10');
});
test('quitar un campo (una división) y cambiar de mes también llega al servidor', async () => {
  const d = docs(); d[MES].items.a.split = { mine: 400 }; const { db, c, st, items } = await abre(d); const a = st.txns.find(t => t.id === 'a');
  delete a.split; await c.push(); assert.equal(items().a.split, undefined); assert.ok(items().b);
  a.date = '2026-11-02'; await c.push(); assert.equal(items().a, undefined); assert.equal(db.volcado()[`${B}/txns/2026-11`].items.a.amount, 1000); assert.equal(st.txns.filter(t => t.id === 'a').length, 1);
});
test('azar: dos escritores mezclados cientos de veces terminan de acuerdo y sin perder nada', async () => {
  let s = 11; const r = n => (s = (s * 48271) % 2147483647) % n;
  for (let vuelta = 0; vuelta < 400; vuelta++) {
    const { db, c, st, items } = await abre(); const vivos = new Set(['a', 'b']); let n = 0; const espera = [];
    // (queda un instante sin cubrir: entre leer y reescribir un mes al BORRAR algo; por eso la receta del chat relee después de escribir)
    db.antes = async op => { for (let k = r(3); k > 0; k--) await null; if (op !== 'set' && op !== 'delete' && r(4) === 0) { const id = 'x' + n++; vivos.add(id); db.chat(MES, { items: { [id]: mov(id) } }); } };
    for (let k = 0; k < 8; k++) {
      const que = r(4); if (que < 2) { const id = 'n' + n++; vivos.add(id); st.txns.push({ id, ...mov(id) }); }
      else if (que === 2 && st.txns.length) { const t = st.txns[r(st.txns.length)]; st.txns = st.txns.filter(x => x !== t); vivos.delete(t.id); }
      else if (st.txns.length) st.txns[r(st.txns.length)].note = 'cambio ' + k;
      db.mudo = r(3) === 0; espera.push(c.push()); if (r(2)) await espera.at(-1);
    }
    await Promise.all(espera); db.antes = null; db.mudo = false; for (const o of db.oyentes) o.f(o.tipo === 'doc' ? db.snapDoc(o.p) : db.snapCol(o.p)); await c.push();
    const enServidor = Object.keys(items()).sort(), enApp = st.txns.map(t => t.id).sort(); assert.deepEqual(enApp, enServidor, `vuelta ${vuelta}`);
    for (const id of vivos) assert.ok(items()[id], `vuelta ${vuelta}: se perdió ${id}`);
  }
});
test('el tipo de cambio que guarda la tarea diaria sobrevive a un guardado de la app', async () => {
  const { db, c, st, cfg } = await abre(); db.mudo = true; db.chat(B, { settings: { usdRate: 3.41 } });
  st.settings.lastAccountId = 'c2'; await c.push(); assert.equal(cfg().settings.usdRate, 3.41); assert.equal(cfg().settings.lastAccountId, 'c2');
});
test('una cuenta o categoría creada desde el chat no desaparece cuando la app cambia su configuración', async () => {
  const { db, c, st, cfg } = await abre(); db.mudo = true;
  db.chat(B, { accounts: [...cfg().accounts, { id: 'c9', name: 'Nueva', initial: 0 }], otroCampo: 'de una versión futura' });
  st.accounts.push({ id: 'c5', name: 'De la app', initial: 0 }); delete st.budgets.k1; await c.push();
  assert.deepEqual(cfg().accounts.map(a => a.id).sort(), ['c1', 'c5', 'c9']); assert.deepEqual(cfg().budgets, {}); assert.equal(cfg().otroCampo, 'de una versión futura'); assert.ok(st.accounts.some(a => a.id === 'c9'));
});
test('un vacío sin confirmar no se toma por cuenta nueva', async () => {
  const db = new DbFalsa(); db.cache = true; const c = new Cloud(db, 'prueba'); c.pausa = 1; await assert.rejects(c.load()); db.cache = false; assert.equal(await c.load(), null);
});
test('si falla la conexión, avisa y vuelve a intentar solo', async () => {
  const { db, c, st, items } = await abre(); c.pausa = 5; let fallas = 2; const avisos = []; c.onError = e => avisos.push(e.code); c.onSaved = () => avisos.push('guardado');
  db.antes = async op => { if (op !== 'get' && fallas-- > 0) throw Object.assign(new Error('x'), { code: 'unavailable' }); };
  st.txns.push({ id: 'n', ...mov('sin red') }); assert.equal(await c.push(), false); assert.equal(c.pendiente, true);
  await new Promise(r => setTimeout(r, 120)); assert.ok(items().n); assert.equal(c.pendiente, false); assert.deepEqual(avisos, ['unavailable', 'guardado']);
});
test('un movimiento repetido en dos meses se cuenta una vez, en el mes de su fecha', async () => {
  const d = docs(); d[`${B}/txns/2026-11`] = { items: { a: mov('pan') } }; const { st } = await abre(d); assert.equal(st.txns.filter(t => t.id === 'a').length, 1);
});
test('un registro que no se puede leer no tumba la app ni se borra de la base', async () => {
  const d = docs(); d[MES].items.z = { type: 'raro', amount: 'x' }; const { c, st, items } = await abre(d); assert.equal(st.txns.length, 2); assert.equal(c.ilegibles, 1);
  st.txns = st.txns.filter(t => t.id !== 'b'); await c.push(); assert.ok(items().z); assert.equal(items().b, undefined);
});
test('un cambio remoto actualiza el mismo objeto: un formulario abierto no se queda con una copia vieja', async () => {
  const { db, c, st, items } = await abre(); const abierto = st.txns.find(t => t.id === 'a'), cuenta = st.accounts[0];
  db.chat(MES, { items: { a: { note: 'del chat' } } }); db.chat(B, { accounts: [{ id: 'c1', name: 'Billetera', initial: 0 }] });
  assert.equal(st.txns.find(t => t.id === 'a'), abierto); assert.equal(st.accounts[0], cuenta); assert.equal(cuenta.name, 'Billetera');
  abierto.amount = 777; await c.push(); assert.equal(items().a.amount, 777);
});
test('borrar todo no deja nada ni lo vuelve a escribir', async () => { const { db, c } = await abre(); await c.wipe(); await c.push(); assert.deepEqual(db.volcado(), {}); });
test('topes: la app cambia un mes y el chat otro, y quedan los dos', async () => {
  const { db, c, st, cfg } = await abre(); st.budgets.k1 = { from: { '2027-01': 5000 }, only: {} }; await c.push(); db.mudo = true; db.chat(B, { budgets: { k1: { from: { '2027-03': 7000 } } } });
  st.budgets.k1.only['2027-02'] = 9000; await c.push(); assert.deepEqual(cfg().budgets.k1, { from: { '2027-01': 5000, '2027-03': 7000 }, only: { '2027-02': 9000 } }); db.mudo = false; db.avisa(B, 'modified'); assert.deepEqual(st.budgets.k1, cfg().budgets.k1);
  delete st.budgets.k1.only['2027-02']; db.chat(B, { budgets: { k1: { from: { '2027-05': 1 } } } }); await c.push(); assert.deepEqual(cfg().budgets.k1, { from: { '2027-01': 5000, '2027-03': 7000, '2027-05': 1 }, only: {} });
});
