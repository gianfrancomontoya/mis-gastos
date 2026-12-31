// Mundos inventados al azar para comprobar las reglas de la app (reglas.test.mjs), y las cuentas hechas aparte, sin usar el código que se prueba.
// Todo sale de una semilla: con el mismo número sale siempre el mismo caso, así que una falla se repite con MG_SEMILLA.
// Nada de aquí es real. No agregar nombres, montos ni textos de una persona.
import assert from 'node:assert/strict'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
export const RAIZ = process.env.MG_RAIZ || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Un archivo que esa versión todavía no tenía devuelve {}: así las mismas reglas corren sobre versiones viejas
const mod = async f => (fs.existsSync(path.join(RAIZ, 'js', f)) ? import(pathToFileURL(path.join(RAIZ, 'js', f)).href) : {});
export const u = await mod('util.js'), m = await mod('model.js'), g = await mod('registro.js'), i = await mod('imagenes.js'), v = await mod('conversar.js'), k = await mod('cuadrar.js'), cl = await mod('claude.js'), con = await mod('consultar.js');

// ---------- Azar repetible ----------
export function azar(semilla) {
  let s = (semilla * 2654435761) >>> 0 || 1; const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = max => Math.floor(r() * max), uno = l => l[n(l.length)], si = (p = 0.5) => r() < p, mezcla = l => { const x = [...l]; for (let a = x.length - 1; a > 0; a--) { const b = n(a + 1); [x[a], x[b]] = [x[b], x[a]]; } return x; };
  return { n, uno, si, mezcla, entre: (a, b) => a + n(b - a + 1) };
}
// El día en que corre la app también es al azar: fin de mes, fin de año y años distintos
const Real = globalThis.Date;
export function conFecha(iso, fn) {
  const t0 = new Real(`${iso}T10:15:00`).getTime(), desde = Real.now();
  globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(t0 + Real.now() - desde); } static now() { return t0 + Real.now() - desde; } };
  try { return fn(); } finally { globalThis.Date = Real; }
}

// ---------- Un mundo: cuentas, personas, deudas y movimientos ----------
export const BANCOS = [['bcp', 'BCP'], ['interbank', 'Interbank'], ['bbva', 'BBVA'], ['io', 'IO'], ['scotiabank', 'Scotiabank']];
const GENTE = ['Rosa', 'Ana Ruiz', 'Pablo', 'Zoila', 'Hugo Paz'], COMERCIOS = [['Bodega Sol', 'Comida'], ['Taxi Azul', 'Taxi'], ['Cine Norte', 'Entretenimiento'], ['Botica Luna', 'Salud'], ['Menú El Rincón', 'Restaurante'], ['Grifo Este', 'Transporte'], ['Bazar Colina', 'Casa'], ['Librería Faro', 'Educación']];
const PROPIAS = ['almuerzo', 'pasaje', 'polo negro', 'cancha', 'torta', 'recarga', 'fotocopias', 'gaseosas'];
export function mundo(az) {
  const st = m.newState(), id = (p, x) => `${p}-${x}`; st.settings.usdRate = 3.75; st.settings.balancesSet = true;
  st.accounts = [{ id: 'efe', name: 'Efectivo', initial: az.entre(0, 90000), currency: 'PEN' }]; const reales = [];
  for (const [clave, nombre] of az.mezcla(BANCOS).slice(0, az.entre(1, 3))) {
    const pon = (tipo, name, x) => { const a = { id: id(clave, tipo), name, initial: az.entre(-20000, 90000), currency: 'PEN', ...x }; st.accounts.push(a); reales.push({ id: a.id, banco: clave, tipo, cur: a.currency }); };
    const cuenta = az.si(0.8), tarjeta = !cuenta || az.si(0.7);
    if (cuenta) pon('cuenta', az.uno([nombre, `${nombre} débito`, `${nombre} soles`, 'Cuenta sueldo'].filter(x => !st.accounts.some(a => a.name === x))), {});
    if (tarjeta) pon('tarjeta', az.uno([`${nombre} T. Crédito`, `Tarjeta ${nombre}`, `Visa ${nombre}`, nombre].filter(x => !st.accounts.some(a => a.name === x))), { kind: 'credit', limit: 500000, closeDay: az.entre(1, 28), dueDay: az.entre(1, 28) });
    if (cuenta && az.si(0.25)) pon('usd', `${nombre} dólares`, { currency: 'USD' });
  }
  st.accounts = az.mezcla(st.accounts); st.settings.lastAccountId = az.uno(st.accounts).id; st.settings.imgAcc = {};
  st.people = GENTE.slice(0, 4).map(name => ({ id: `p-${name}`, name })); return { st, reales };
}
export const catId = (st, n, type = 'expense') => st.categories.find(c => c.name === n && c.type === type).id;
// Metas, y compras o préstamos en cuotas con una tarjeta o una persona, en los dos sentidos
export function planes(az, st, reales) {
  st.goals.push({ id: 'viaje', name: 'Viaje', target: 500000, entries: [] }, { id: 'compu', name: 'Computadora', target: 300000, entries: [] }); const cards = st.accounts.filter(a => a.kind === 'credit');
  for (let n = az.entre(1, 3); n > 0; n--) { const card = az.si() && cards.length ? az.uno(cards) : null, dir = card || az.si() ? 'pay' : 'receive'; st.plans.push({ id: `pl-${n}`, dir, withKind: card ? 'card' : 'person', name: `Compra ${n}`, n: az.entre(1, 6), per: az.entre(100, 30000), firstDate: u.addDays(u.today(), az.entre(-40, 30)), categoryId: dir === 'receive' ? catId(st, 'Otros ingresos', 'income') : catId(st, 'Casa'), paid: {}, ...(card ? { accountId: card.id } : { person: az.uno(st.people).name }) }); }
  if (az.si(0.3)) st.recurring.push({ id: 'fijo', name: 'Internet', amount: 9900, day: 5, categoryId: catId(st, 'Casa'), accountId: az.uno(reales).id, startMonth: u.monthKey(u.today()), done: [], skipped: [] }); return st;
}
// Lo que la persona ya tenía anotado: gastos sueltos, divididos y deudas con y sin su movimiento
export function historia(az, st, n = 12) {
  const pen = st.accounts.filter(a => a.currency !== 'USD'), hoy = u.today();
  for (let x = 0; x < n; x++) { const [nom, cat] = az.uno(COMERCIOS), date = u.addDays(hoy, -az.entre(20, 60)), a = az.uno(st.accounts); m.addTxn(st, { type: 'expense', amount: az.entre(150, 20000), date, accountId: a.id, categoryId: catId(st, cat), note: nom, ...(a.currency === 'USD' ? { rate: 3.75 } : {}) }); }
  for (let x = 0; x < az.n(4); x++) { const person = az.uno(st.people).name, amount = az.entre(500, 9000), date = u.addDays(hoy, -az.entre(20, 50)); if (az.si()) { const t = m.addTxn(st, { type: 'expense', amount, date, accountId: az.uno(pen).id, categoryId: catId(st, 'Comida'), note: 'Antes', split: { mine: 0 } }); st.debts.push({ id: u.uid(), person, direction: 'owed_to_me', amount, date, note: 'Antes', txnId: t.id, payments: [] }); } else st.debts.push({ id: u.uid(), person, direction: 'i_owe', amount, date, note: 'Entrada', ...(az.si() ? { categoryId: catId(st, 'Entretenimiento') } : {}), payments: [] }); }
}

// ---------- Capturas: la verdad primero, y de ella lo que se ve ----------
// Un pago real: de qué cuenta salió o a cuál entró, cuánto, cuándo y qué escribió la persona
export function pagos(az, real, n, x = {}) {
  const hoy = u.today(), out = []; let dia = az.entre(0, 3);
  for (let y = 0; y < n; y++) { if (az.si(0.4)) dia += az.entre(1, 2); const persona = az.si(0.3), [nom, cat] = az.uno(COMERCIOS), entra = real.tipo !== 'tarjeta' && az.si(0.2);
    out.push({ real, date: u.addDays(hoy, -dia), hora: `${String(23 - y).padStart(2, '0')}:${String(az.n(60)).padStart(2, '0')}`, amount: az.entre(100, 30000), entra, nombre: persona ? `${az.uno(GENTE)} ${az.uno(['Soto', 'Vela', 'Mar'])}` : nom, persona, cat: persona || entra ? null : az.si(0.7) ? cat : null, mensaje: az.si(0.4) ? az.uno(PROPIAS) : null, que: az.si(0.15) ? 'en_proceso' : az.si(0.06) ? 'no_realizada' : 'operacion', ...x }); }
  return out;
}
const soles = c => (c / 100).toFixed(2), corta = (az, d) => (d.slice(0, 4) === u.today().slice(0, 4) && az.si(0.5) ? d.slice(5) : d);
export const filaDe = (az, p) => ({ fecha: (p.visto ??= p.que === 'en_proceso' && az.si() ? '' : corta(az, p.date)) || null, hora: p.hora, monto: soles(p.amount), moneda: p.real.cur, sentido: p.entra ? 'entra' : 'sale', que: p.que, nombre: p.nombre, persona: p.persona, mensaje: p.mensaje, categoria: p.cat, otra_cuenta: null, cortada: false });
export const captura = (az, real, ps, x = {}) => ({ clase: 'lista', origen: real.banco, producto: real.tipo === 'tarjeta' ? 'tarjeta' : 'cuenta', cuenta: null, filas: ps.map(p => filaDe(az, p)), ...x });
// Lee como lo hace la app: imágenes, números de fila y repetidos. `de` dice a qué pago corresponde cada fila
export function lee(st, imgs, { propios = null, desde = 0, primera = 0 } = {}) {
  const r = i.leerImagenes(st, { imagenes: imgs.map((y, n) => ({ n: n + 1, ...y })) }, { n: imgs.length, usual: st.settings.lastAccountId, ref: u.today(), desde, primera }); r.items.forEach((it, n) => { it.n = desde + n + 1; }); i.repetidos(st, r.items, propios); return r;
}
// Sin rechazadas, en el orden en que salen: con esto se sabe qué pago es cada fila
export const vivos = (...ls) => ls.flat().filter(p => p.que !== 'no_realizada');

// ---------- La persona ----------
const decide = (it, que) => (v.decide ? v.decide(it, que) : (que === 'otro' || que === 'mismo' ? (it.img.dec = que === 'otro' ? 'igual' : 'mismo') : (it.img.pro = que === 'agregar' ? 'si' : 'no'), it));
// Completa lo que la app pide, con la verdad, tocando los mismos botones. Si algo no se puede, devuelve qué
export function completa(az, st, pend, it, p, { dec = 'otro' } = {}) {
  for (let vuelta = 0; vuelta < 14; vuelta++) {
    i.repetidos(st, pend); if (it.rep || it.ok) return ''; const q = it.falta[0], x = it.txn, l = g.cuentasPara(st, x.type);
    if (q === 'rep') decide(it, dec); else if (q === 'pro') decide(it, 'agregar');
    else if (q === 'acc' || q === 'to' || q === 'toAmount') { const lado = g.ladoDe(it); if (q === 'toAmount') g.elegir(st, it, q, 100 + az.n(5000)); else if (q === lado) { if (!l.some(a => a.id === p.real.id) && x.type !== 'transfer') return `no ofrece la cuenta ${p.real.id} en ${x.type}`; if (x[q] === p.real.id) return `${q} sigue faltando en ${x.type}`; g.elegir(st, it, q, p.real.id); } else g.elegir(st, it, q, az.uno(st.accounts.filter(a => a.id !== p.real.id && !a.archived)).id); }
    else if (q === 'cat') g.elegir(st, it, 'cat', az.uno(st.categories.filter(c => c.type === g.tipoCat(x.type) && !c.archived)).id);
    else if (q === 'person') g.elegir(st, it, 'person', az.uno(st.people).name); else if (q === 'type') g.elegir(st, it, 'type', p.entra ? 'income' : 'expense');
    else if (q === 'amount') { const d = g.destino(st, x); if (d && !d.libre && x.amount > d.open) return 'el pago supera la deuda'; g.elegir(st, it, 'amount', p.amount); } else if (q === 'date') g.elegir(st, it, 'date', p.date);
    else if (q === 'target') { const d = g.destinosDe ? g.destinosDe(st, it) : g.destinos(st, x); if (!d.length) return 'no hay deuda que pagar'; g.elegir(st, it, 'target', az.uno(d).id); } else if (q === 'ya') g.elegir(st, it, 'ya', 'no');
    else if (q === 'goal') { if (!st.goals.length) return 'falta goal'; g.elegir(st, it, 'goal', az.uno(st.goals).id); } else if (q === 'cuotas') g.elegir(st, it, 'cuotas', az.entre(2, 12)); else if (q === 'note') g.elegir(st, it, 'note', 'Algo'); else if (q === 'day') g.elegir(st, it, 'day', az.entre(1, 31));
    else if (q === 'medio') { if (x.medio === p.real.id) return 'medio sigue faltando'; g.elegir(st, it, 'medio', g.destinosDe ? p.real.id : az.uno(st.accounts.filter(a => a.kind === 'credit').map(a => a.id).concat(p.real.id))); }
    else return `falta ${q} en ${x.type}`;
  } return `no se completa: ${it.falta}`;
}
export const porGuardar = pend => pend.filter(it => !it.rep);

// ---------- Las cuentas, hechas aparte ----------
// Cuánto cambió cada cuenta, sumando a mano los movimientos. No usa accountBalances
export function saldos(st) { const s = Object.fromEntries(st.accounts.map(a => [a.id, a.initial || 0])), mas = { income: 1, reimburse: 1, borrow: 1, expense: -1, lend: -1, repay: -1 }; for (const t of st.txns) if (t.type === 'transfer') { s[t.accountId] -= t.amount; s[t.toAccountId] += t.toAmount ?? t.amount; } else s[t.accountId] += mas[t.type] * t.amount; return s; }
export const abierto = d => d.amount - (d.payments || []).reduce((s, p) => s + p.amount, 0);
export function netos(st) { const s = {}; for (const d of st.debts) s[u.norm(d.person)] = (s[u.norm(d.person)] || 0) + (d.direction === 'owed_to_me' ? 1 : -1) * abierto(d); return s; }
export const foto = st => { const o = l => [...l].map(x => { const { updatedAt, ...y } = x; return y; }).sort((a, b) => String(a.id).localeCompare(String(b.id))); return JSON.parse(JSON.stringify({ t: o(st.txns), d: o(st.debts), p: o(st.plans), g: o(st.goals), r: o(st.recurring), b: st.budgets, a: o(st.accounts), l: o(st.people) })); };

// ---------- Una vida entera ----------
// Lo que alguien puede hacer en la app, en cualquier orden. Las que saldan algo comprueban en el momento que se movió justo eso
const igual = (a, b, t) => assert.deepEqual(a, b, t);
export function acciones(az, st) {
  const pen = st.accounts.filter(a => a.currency !== 'USD').map(a => a.id), hoy = u.today(), persona = () => az.uno(st.people).name, cat = () => az.uno(st.categories.filter(c => c.type === 'expense')).id;
  return { gasto: () => m.addTxn(st, { type: 'expense', amount: az.entre(1, 9000), date: u.addDays(hoy, -az.n(70)), accountId: az.uno(pen), categoryId: cat(), note: az.uno(['Pan', 'Taxi', 'Luz']) }), ingreso: () => m.addTxn(st, { type: 'income', amount: az.entre(1, 9000), date: u.addDays(hoy, -az.n(70)), accountId: az.uno(pen), categoryId: catId(st, 'Sueldo', 'income'), note: 'Pago' }),
    pasa: () => { const [a, b] = az.mezcla(pen); if (b) m.addTxn(st, { type: 'transfer', amount: az.entre(1, 9000), date: hoy, accountId: a, toAccountId: b }); },
    divide: () => { const a = az.entre(300, 9000), p = Math.floor(a / 3), person = persona(), t = m.addTxn(st, { type: 'expense', amount: a, date: hoy, accountId: az.uno(pen), categoryId: cat(), note: 'Cena', split: { mine: a - p } }); st.debts.push({ id: u.uid(), person, direction: 'owed_to_me', amount: p, date: hoy, note: 'Cena', txnId: t.id, payments: [] }); },
    debe: () => st.debts.push({ id: u.uid(), person: persona(), direction: 'i_owe', amount: az.entre(1, 5000), date: hoy, note: 'Cine', ...(az.si() ? { categoryId: cat() } : {}), payments: [] }),
    cuotas: () => { const card = st.accounts.find(a => a.kind === 'credit'), con = az.uno(['card', 'person', 'loan']); if (con === 'card' && !card) return false; const dir = con === 'card' ? 'pay' : az.uno(['pay', 'receive']); st.plans.push({ id: u.uid(), dir, withKind: con, name: 'Compra', n: az.entre(1, 6), per: az.entre(1000, 9000), firstDate: u.addDays(hoy, az.entre(-60, 40)), categoryId: dir === 'receive' ? catId(st, 'Otros ingresos', 'income') : cat(), paid: {}, ...(con === 'card' ? { accountId: card.id } : { person: persona() }), ...(con === 'loan' ? { principal: 900, counts: 'all' } : {}) }); },
    salda: () => { const p = persona(), l = m.openDebtsOf(st, p); if (!l.length) return false; const net = l.reduce((s, d) => s + (d.direction === 'owed_to_me' ? 1 : -1) * abierto(d), 0), c = az.si() || Math.abs(net) < 2 ? net : Math.trunc(net / 2), a = az.uno(pen), s0 = saldos(st)[a], n0 = netos(st)[u.norm(p)]; m.settlePerson(st, p, c, a, hoy); igual(saldos(st)[a] - s0, c, 'saldar mueve lo que se pagó'); igual(netos(st)[u.norm(p)], n0 - c, 'y baja lo pendiente en eso'); },
    pagaDeuda: () => { const l = st.debts.filter(d => abierto(d) > 0); if (!l.length || !m.payDebt) return false; const d = az.uno(l), a = az.uno(pen), n = az.entre(1, abierto(d)), s0 = saldos(st)[a]; m.payDebt(st, d, { amount: n, accountId: a, date: hoy }); igual(saldos(st)[a] - s0, d.direction === 'owed_to_me' ? n : -n, 'pagar una deuda'); },
    pagaCuota: () => { const l = st.plans.filter(p => m.nextCuota ? m.nextCuota(st, p) : m.planCuotas(st, p).some(c => !c.paid)); if (!l.length) return false; const pl = az.uno(l), c = m.planCuotas(st, pl).find(c => !c.paid), a = pl.accountId || az.uno(pen), s0 = saldos(st)[a]; m.payCuota(st, pl, c.i, { amount: c.amount, accountId: a, date: hoy }); igual(saldos(st)[a] - s0, (pl.dir === 'receive' ? 1 : -1) * c.amount, 'pagar una cuota'); assert.ok(m.planCuotas(st, pl)[c.i].paid, 'la cuota queda pagada'); if (m.cuotasDue) assert.ok(!m.cuotasDue(st).some(y => y.pl === pl && y.i === c.i), 'y su aviso desaparece'); },
    borra: () => { const t = az.uno(st.txns); if (t) m.removeTxns ? m.removeTxns(st, [t]) : 0; } };
}
export const lleno = az => { const { st } = mundo(az), a = acciones(az, st); for (let n = 0; n < 25; n++) a[az.uno(Object.keys(a))](); return st; };
