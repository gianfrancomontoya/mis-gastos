// Reglas de dinero: lo que cuenta como gasto, deudas, tarjetas, cuotas, dólares e importaciones.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { webcrypto } from 'node:crypto';
globalThis.crypto ??= webcrypto;
const raiz = path.resolve(import.meta.dirname, '..'); const mod = f => import(pathToFileURL(path.join(raiz, 'js', f)).href);
const m = await mod('model.js'), io = await mod('io.js'), u = await mod('util.js'), c = await mod('crypto.js');
const base = () => { const st = m.newState(); return { st, ef: st.accounts[0], ya: st.accounts[1], cat: n => m.findCategory(st, n, 'expense').id }; };

test('montos: céntimos exactos con punto, coma y S/', () => { assert.equal(u.parseAmount('15.50'), 1550); assert.equal(u.parseAmount('15,50'), 1550); assert.equal(u.parseAmount('S/ 1234.05'), 123405); assert.equal(u.parseAmount('hola'), null); });
test('una transferencia no es gasto ni ingreso', () => { const { st, ef, ya } = base(); m.addTxn(st, { type: 'transfer', amount: 1000, date: '2026-12-01', accountId: ef.id, toAccountId: ya.id });
  const t = m.monthTotals(st, '2026-12'); assert.equal(t.exp, 0); assert.equal(t.inc, 0); assert.equal(m.accountBalances(st)[ya.id], 1000); assert.equal(m.accountBalances(st)[ef.id], -1000); });
test('en un gasto dividido solo cuenta tu parte y lo demás te lo deben', () => { const { st, ya } = base(); io.applyPaste(st, io.parsePaste(st, '2026-12-18 | gasto | 90 | Restaurante | Yape | Cena | dividir: Ana, Luis'));
  assert.equal(m.monthTotals(st, '2026-12').exp, 3000); assert.equal(m.accountBalances(st)[ya.id], -9000); assert.deepEqual(m.peopleBalances(st).map(p => p.owedToMe), [3000, 3000]); });
test('que te devuelvan plata no es ingreso', () => { const { st, ef } = base(); st.debts.push({ id: 'd', person: 'Ana', direction: 'owed_to_me', amount: 5000, date: '2026-12-01', payments: [] });
  m.settlePerson(st, 'Ana', 5000, ef.id, '2026-12-10'); assert.equal(m.monthTotals(st, '2026-12').inc, 0); assert.equal(m.accountBalances(st)[ef.id], 5000); assert.equal(m.peopleBalances(st).length, 0); });
test('mensaje de deuda con su cuenta y etiquetas', () => { const { st } = base(); const d = (id, dir, amount, note, date) => st.debts.push({ id, person: 'Ana', direction: dir, amount, note, date, payments: [] });
  d('1', 'owed_to_me', 10000, 'Deuda anterior', '2026-12-01'); d('2', 'owed_to_me', 2050, 'entrada', '2026-12-02'); d('3', 'i_owe', 1000, 'taxi', '2026-12-03');
  assert.equal(m.debtMessage(st, 'ana').text, '100 + 20.5 - 10 = 110.5\nDeuda anterior + entrada - taxi'); });
test('tarjeta: separa lo facturado del ciclo actual y pagarla no es gasto', () => { const { st, ef, cat } = base(); const v = { id: 'v', name: 'Visa', kind: 'credit', initial: 0, limit: 500000, closeDay: 15, dueDay: 5 }; st.accounts.push(v);
  m.addTxn(st, { type: 'expense', amount: 10000, date: '2026-12-10', accountId: 'v', categoryId: cat('Comida') }); m.addTxn(st, { type: 'expense', amount: 4000, date: '2026-12-20', accountId: 'v', categoryId: cat('Comida') });
  let i = m.creditInfo(st, v, '2026-12-26'); assert.equal(i.statement, 10000); assert.equal(i.cycle, 4000); assert.equal(i.due, '2027-01-05');
  m.addTxn(st, { type: 'transfer', amount: 10000, date: '2026-12-26', accountId: ef.id, toAccountId: 'v' }); i = m.creditInfo(st, v, '2026-12-26'); assert.equal(i.statement, 0); assert.equal(i.owed, 4000); assert.equal(m.monthTotals(st, '2026-12').exp, 14000); });
test('dólares: se suman en soles con el tipo de cambio del movimiento', () => { const { st, cat } = base(); st.settings.usdRate = 4; st.accounts.push({ id: 'u', name: 'USD', currency: 'USD', initial: 0 });
  m.addTxn(st, { type: 'expense', amount: 1000, rate: 3.75, date: '2026-12-01', accountId: 'u', categoryId: cat('Otros') }); assert.equal(m.monthTotals(st, '2026-12').exp, 3750); });
test('cuotas: la última puede ser distinta y se registran por mes', () => { const { st, ef, cat } = base(); const pl = { id: 'p', dir: 'pay', withKind: 'person', person: 'Ana', name: 'X', n: 3, per: 3333, lastPer: 3334, firstDate: '2026-10-31', categoryId: cat('Otros'), paid: {} }; st.plans.push(pl);
  assert.deepEqual(m.planCuotas(pl).map(x => x.date), ['2026-10-31', '2026-11-30', '2026-12-31']); assert.equal(m.planRemaining(pl), 10000); m.payCuota(st, pl, 0, { amount: 3333, accountId: ef.id, date: '2026-10-31' }); assert.equal(m.planRemaining(pl), 6667); });
test('Monefy: importa y al repetir el archivo no duplica', () => { const { st } = base(); const csv = 'date,account,category,amount,currency,converted amount,currency,description\n01/12/2026,Efectivo,Comida,-12.50,PEN,-12.50,PEN,pan\n01/12/2026,Efectivo,Comida,-12.50,PEN,-12.50,PEN,pan\n';
  io.applyImport(st, io.planImport(st, io.parseMonefy(csv).rows, 'monefy')); assert.equal(st.txns.length, 2); const p = io.planImport(st, io.parseMonefy(csv).rows, 'monefy'); assert.equal(p.toAdd.length, 0); assert.equal(p.dupes, 2); });
test('Splitwise: lee el saldo final (formato supuesto, sin archivo real)', () => { const r = io.parseSplitwise('Date,Description,Category,Cost,Currency,Ana,Luis\n2026-12-01,Cena,Food,10.00,PEN,5.00,-5.00\n,Total balance,,,PEN,5.00,-5.00\n'); assert.deepEqual(r.bal, { Ana: 500, Luis: -500 }); });
test('CSV: un texto que empieza con = no se vuelve fórmula en Excel', () => { const { st, ef, cat } = base(); m.addTxn(st, { type: 'expense', amount: 100, date: '2026-12-01', accountId: ef.id, categoryId: cat('Comida'), note: '=1+1' }); assert.match(io.exportCsv(st), /'=1\+1/); });
test('cifrado: PIN malo no abre y el respaldo dañado se rechaza', async () => { const v = await c.createVault('739204'); await assert.rejects(c.unlockVault('739205', v.meta)); const b = JSON.parse(await c.makeBackup('clave de prueba', { a: 1 }));
  assert.deepEqual((await c.openBackup('clave de prueba', JSON.stringify(b))).state, { a: 1 }); b.ct = 'AAAA' + b.ct.slice(4); await assert.rejects(c.openBackup('clave de prueba', JSON.stringify(b)), /incorrecta o archivo dañado/); });
test('archivo abierto: rechaza lo dañado y deja pasar los respaldos cifrados a su propio camino', async () => { const { st } = base(); assert.equal(io.readExport(io.exportJson(st)).state.accounts.length, 3); assert.equal(io.readExport(await c.makeBackup('clave de prueba', st)), null);
  assert.throws(() => io.readExport('{"formato":"mis-gastos","version":1,"datos":{"txns":[]}}'), /incompleto/); assert.throws(() => io.readExport('{"formato":"mis-gastos","version":9}'), /más nueva/); assert.throws(() => io.readExport('hola'), /no es un respaldo/); });

test('montos: rechaza lo ambiguo en vez de multiplicarlo por mil', () => { for (const t of ['0.125', '1234.567', '12,34,5', '1.2.3', '99999999999999']) assert.equal(u.parseAmount(t), null, t); assert.equal(u.parseAmount('1,234,567.89'), 123456789); assert.equal(u.parseAmount('1.234,50'), 123450); assert.equal(u.parseAmount('1,234'), 123400); });
test('tarjeta: ajustarla el mismo día de corte respeta lo facturado y lo del ciclo', () => { const { st } = base(); const v = { id: 'v', name: 'Visa', kind: 'credit', initial: 0, closeDay: 15, dueDay: 5 }; st.accounts.push(v);
  for (const hoy of ['2026-12-14', '2026-12-15', '2026-12-16']) { m.setCardDebt(st, v, 30000, 7000, hoy); const i = m.creditInfo(st, v, hoy); assert.deepEqual([i.statement, i.cycle, i.owed], [30000, 7000, 37000], hoy); } });
test('archivo dañado u hostil: se rechaza antes de tocar tus datos', () => { const { st, ef, cat } = base(); m.addTxn(st, { type: 'expense', amount: 100, date: '2026-12-01', accountId: ef.id, categoryId: cat('Comida') }); assert.equal(m.problemIn(st), null);
  const con = f => { const x = JSON.parse(JSON.stringify(st)); f(x); return m.problemIn(x); };
  assert.match(con(x => { x.txns[0].type = 'constructor'; }), /movimientos/); assert.match(con(x => { x.txns[0].amount = '100'; }), /movimientos/); assert.match(con(x => { x.txns.push(x.txns[0]); }), /repetidos/);
  assert.match(con(x => { x.debts = [{ id: 'd', date: '2026-12-01', amount: 1 }]; }), /deudas/); assert.match(con(x => { x.plans = [{ id: 'p', name: 'x', n: 1e9, per: 1, firstDate: '2026-12-01' }]; }), /cuotas/); assert.match(con(x => { x.accounts = 'x'; }), /partes/); });
test('ajustes imposibles se corrigen: nadie se queda afuera por un bloqueo de mil años', () => { const { st } = base(); Object.assign(st.settings, { lockMinutes: 1e9, lockOnHideSeconds: -5, usdRate: 'x', lastBackupAt: 'ayer' }); m.upgrade(st);
  assert.deepEqual([st.settings.lockMinutes, st.settings.lockOnHideSeconds, st.settings.usdRate, st.settings.lastBackupAt], [5, 60, null, null]); });
test('pegar: no crea una cuenta con un número de tarjeta por nombre', () => { const { st } = base(); const r = io.parsePaste(st, 'hoy | gasto | 10 | Comida | 4111 1111 1111 1111 | x\nhoy | transferencia | 10 | Efectivo > 1919-1234567-0-12'); assert.ok(r.items.every(i => !i.ok && /parece un número/.test(i.error))); });
test('cifrado: guardar dos veces lo mismo nunca repite el cifrado, y cambiar el PIN deja inservible el anterior', async () => { const v = await c.createVault('739204'); const a = await c.encryptJson(v.dek, { x: 1 }), b = await c.encryptJson(v.dek, { x: 1 }); assert.notEqual(a.iv, b.iv); assert.notEqual(a.ct, b.ct);
  const n = await c.changePin('739204', 'otra clave larga', v.meta); assert.deepEqual(await c.decryptJson(n.dek, a), { x: 1 }); await assert.rejects(c.unlockVault('739204', n.meta)); assert.equal(n.meta.iter, 600000); });
test('respaldo cifrado con campos raros: mensaje claro, sin colgar el teléfono', async () => { const b = JSON.parse(await c.makeBackup('clave de prueba', { a: 1 })); for (const mal of [{ iter: 1e12 }, { iter: 1 }, { salt: 5 }, { iv: '<x>' }, { ct: null }]) await assert.rejects(c.openBackup('clave de prueba', JSON.stringify({ ...b, ...mal })), /dañado/);
  assert.match((await c.openBackup('clave de prueba', JSON.stringify({ ...b, createdAt: { x: 1 } }))).createdAt, /^\d{4}-/); });

// ---------- 2.6 ----------
const gasto = (st, amount, note, extra = {}) => m.addTxn(st, { type: 'expense', amount, date: '2026-12-01', accountId: st.accounts[0].id, categoryId: m.findCategory(st, 'Comida', 'expense').id, note, ...extra });
const fila = (amount, note) => ({ date: '2026-12-01', type: 'expense', amount, cat: 'Comida', acc: 'Efectivo', note });
test('Monefy: cambiar las descripciones después no duplica al volver a importar, y los repetidos de verdad se cuentan', () => {
  const { st } = base(); const filas = [fila(500, 'pan'), fila(500, 'pan'), fila(500, 'gaseosa'), fila(700, 'x')]; io.applyImport(st, io.planImport(st, filas, 'monefy')); for (const t of st.txns) t.note = 'Unificada'; let p = io.planImport(st, filas, 'monefy'); assert.deepEqual([p.toAdd.length, p.maybe.length, p.dupes], [0, 0, 4]);
  p = io.planImport(st, [...filas, fila(500, 'otro pan')], 'monefy'); assert.deepEqual(p.toAdd.map(r => r.note), ['otro pan'], 'cuatro en el archivo y tres aquí: falta uno');
});
test('Monefy: lo que se parece a algo anotado a mano no se pierde ni se duplica solo: se pregunta', () => {
  const { st } = base(); gasto(st, 500, 'Pan', { source: 'manual' }); gasto(st, 900, 'Queso', { source: 'manual' }); const p = io.planImport(st, [fila(500, 'gaseosa'), fila(900, 'queso'), fila(100, 'chicle')], 'monefy');
  assert.deepEqual([p.toAdd.map(r => r.note), p.maybe.map(x => [x.row.note, x.note]), p.dupes], [['chicle'], [['gaseosa', 'Pan']], 1]); io.includeMaybe(st, p); assert.deepEqual(p.toAdd.map(r => r.note), ['chicle', 'gaseosa']); assert.equal(p.maybe.length, 0);
});
test('topes: justo el límite es llegar, un céntimo más es pasarse', () => { const { st, cat } = base(); st.budgets[cat('Comida')] = 5000; const nivel = () => m.budgetStatus(st, '2026-12')[0].level; gasto(st, 3999); assert.equal(nivel(), 'ok'); gasto(st, 1000); assert.equal(nivel(), 'warn'); gasto(st, 1); assert.equal(nivel(), 'full'); gasto(st, 1); assert.equal(nivel(), 'over'); });
test('celulares: de Perú sin código, de otro país con +, y nada ambiguo', () => { for (const [a, b] of [['999 000 111', '+51999000111'], ['+51 999-000-111', '+51999000111'], ['0051999000111', '+51999000111'], ['51999000111', '+51999000111'], ['+1 (202) 555-0123', '+12025550123'], ['', ''], ['12345', null], ['2025550123', null], ['99900011a', null], ['+999000111', null]]) assert.equal(u.parsePhone(a), b, a); assert.equal(u.showPhone('+51999000111'), '999 000 111'); });
test('personas: se guardan una vez, sin repetir por tildes o mayúsculas, y las de tus deudas ya aparecen', () => {
  const { st } = base(); st.debts.push({ id: 'd', person: 'Rocío', direction: 'owed_to_me', amount: 100, date: '2026-12-01', payments: [] }); assert.deepEqual(m.peopleList(st).map(p => p.name), ['Rocío']); assert.equal(m.rememberPerson(st, '  rocio '), 'Rocío'); m.rememberPerson(st, 'ROCIO', '+51999000111'); assert.equal(st.people.length, 1); assert.equal(m.phoneOf(st, 'rocío'), '+51999000111');
  m.forgetPerson(st, 'Rocío'); assert.equal(m.peopleList(st).length, 0); assert.equal(st.debts.length, 1); m.rememberPerson(st, 'Rocío'); assert.equal(m.peopleList(st).length, 1); assert.equal(m.phoneOf(st, 'Rocío'), '+51999000111'); m.rememberPerson(st, 'Pía'); m.forgetPerson(st, 'Pía'); assert.equal(st.people.length, 1);
  st.people.push(null, { id: 'x' }, { id: 'y', name: 'Zoe', phone: 999000222 }); assert.equal(m.phoneOf(st, 'Zoe'), '+51999000222', 'aunque el chat lo escriba como número'); assert.equal(m.peopleList(st).length, 2);
});
test('personas: cambiar el nombre no pierde deudas ni cuotas, y juntar a dos suma sus cuentas', () => {
  const { st, ef, cat } = base(); const d = (id, person, amount) => st.debts.push({ id, person, direction: 'owed_to_me', amount, date: '2026-12-01', note: id, payments: [] }); d('a', 'Ana', 100); d('b', 'ANA', 50); d('c', 'Anita', 7); st.plans.push({ id: 'p', dir: 'pay', withKind: 'person', person: 'Ana', name: 'X', n: 2, per: 100, firstDate: '2026-12-01', categoryId: cat('Otros'), paid: {} }); m.rememberPerson(st, 'Ana', '+51999000111'); m.settlePerson(st, 'Ana', 30, ef.id, '2026-12-02');
  m.renamePerson(st, 'Ana', 'Ana Paz'); assert.deepEqual(m.peopleBalances(st).map(p => [p.person, p.owedToMe]), [['Ana Paz', 120], ['Anita', 7]]); assert.equal(st.plans[0].person, 'Ana Paz'); assert.equal(st.txns.at(-1).person, 'Ana Paz'); assert.equal(m.phoneOf(st, 'ana paz'), '+51999000111');
  m.rememberPerson(st, 'Anita'); m.renamePerson(st, 'Ana Paz', 'Anita'); assert.deepEqual(m.peopleBalances(st).map(p => p.owedToMe), [127]); assert.equal(st.people.length, 1); assert.equal(m.phoneOf(st, 'Anita'), '+51999000111');
});
test('descripciones cortas: la persona y el número de cuota van en sus campos', () => {
  const { st, ef, cat } = base(); st.debts.push({ id: 'a', person: 'Ana', direction: 'owed_to_me', amount: 100, date: '2026-12-01', note: 'Entrada', payments: [] }); m.settlePerson(st, 'Ana', 100, ef.id, '2026-12-02'); assert.deepEqual([st.txns.at(-1).note, st.txns.at(-1).person], ['Entrada', 'Ana']);
  const pl = { id: 'p', dir: 'pay', withKind: 'person', person: 'Ana', name: 'Curso', n: 12, per: 100, firstDate: '2026-01-05', categoryId: cat('Otros'), paid: {} }; st.plans.push(pl); assert.equal(m.planAccount(st, pl), null); for (let i = 0; i < 5; i++) m.payCuota(st, pl, i, { amount: 100, accountId: ef.id, date: m.cuotaDate(pl, i + 6) }); assert.equal(st.txns.at(-1).note, 'Curso'); assert.equal(m.planAccount(st, pl), ef.id); assert.match(io.exportCsv(st), /,Entrada,Ana\r\n/);
  assert.deepEqual(m.detectRecurring(st, '2026-12-20'), [], 'una compra en cuotas no se propone como gasto fijo'); st.plans = []; for (const t of st.txns) t.source = 'manual'; assert.equal(m.detectRecurring(st, '2026-12-20').length, 1);
});
test('rutas: lee origen y destino, y ordena tus lugares', () => { assert.deepEqual(m.parseRoute('Taxi casa Rosa a Parque Central'), { by: 'Taxi', from: 'casa Rosa', to: 'Parque Central' }); assert.deepEqual(m.parseRoute('Pasaje a centro'), { by: 'Pasaje', from: '', to: 'centro' }); for (const x of ['Taxi', '', null, 'Pasaje regreso a casa']) assert.equal(m.parseRoute(x), null);
  const { st, cat } = base(); for (const n of ['Taxi casa a trabajo', 'Taxi casa a trabajo', 'Taxi trabajo a casa', 'Taxi casa a gimnasio', 'Taxi']) gasto(st, 100, n, { categoryId: cat('Taxi') }); gasto(st, 100, 'Pasta a la crema'); assert.deepEqual(m.places(st).slice(0, 2), ['casa', 'trabajo']); assert.deepEqual(m.places(st, 'casa'), ['trabajo', 'gimnasio']); });
