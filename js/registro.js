// Registrar desde la conversación: qué se puede registrar, qué dato falta, con qué deuda o cuota se une y cómo se guarda y se deshace.
// Aquí no hay IA ni pantalla. js/claude.js trae lo que la persona dijo; esto lo completa con lo que la app ya sabe, sin inventar, y lo comprueba otra vez antes de guardar.
// Un registro por revisar: { n, txn, fijo, duda, sug, falta, pide, ok, avisos, usual }
//   fijo: lo que la persona dijo o eligió; no se toca.   duda: lo dijo, pero no sirve o no se reconoce; lo elige ella.
//   Lo demás se deduce de sus datos (la cuenta habitual, la deuda pendiente, el monto de la cuota) y queda a la vista en `pide` para cambiarlo.
import { montoCerca, comparten } from './cuadrar.js';
import { uid, norm, today, validIso, monthKey, dayDate, money } from './util.js';
import { byId, accCur, nombreCuenta, usdRate, addTxn, removeTxns, payRecurring, asCuota, payCuota, pendingFor, maybePaid, nextCuota, planCuotas, planLabel, planAccount, whoOf, openDebtsOf, debtOpen, debtName, settlePerson, payDebt, peopleList, rememberPerson, creditInfo, accountBalances, setLimit, firstCuotaDate, planFirst, splitTotal } from './model.js';

// Todo lo que se puede registrar conversando, con sus datos. `cuenta: 'pen'`: solo cuentas en soles, porque las deudas van en soles.
export const REGISTROS = {
  expense: { n: 'Gasto', campos: ['amount', 'note', 'cat', 'acc', 'date', 'split', 'link', 'ya'] },
  income: { n: 'Ingreso', campos: ['amount', 'note', 'cat', 'acc', 'date'] },
  transfer: { n: 'Transferencia', campos: ['amount', 'acc', 'to', 'toAmount', 'note', 'date'] },
  owed: { n: 'Te debe', op: 'Me deben', cuenta: 'pen', campos: ['person', 'amount', 'note', 'acc', 'cat', 'date'] }, // lo que pagó por alguien: el gasto sale de su cuenta y la deuda queda unida a él. Solo deuda (acc = SIN_CUENTA) es solo si lo dice
  iowe: { n: 'Le debes', op: 'Debo un gasto mío', campos: ['person', 'amount', 'note', 'cat', 'date'] },
  lend: { n: 'Le prestaste', op: 'Presté dinero', cuenta: 'pen', campos: ['person', 'amount', 'acc', 'note', 'date'] },
  borrow: { n: 'Te prestó', op: 'Me prestaron dinero', cuenta: 'pen', campos: ['person', 'amount', 'acc', 'note', 'date'] },
  got: { n: 'Te pagó', op: 'Me pagaron una deuda', cuenta: 'pen', campos: ['person', 'target', 'amount', 'acc', 'date', 'ya'] },
  gave: { n: 'Le pagaste', op: 'Pagué una deuda', cuenta: 'pen', campos: ['person', 'target', 'amount', 'acc', 'date', 'ya'] },
  cuota: { n: 'Pago de cuota', campos: ['target', 'amount', 'acc', 'date', 'ya'] },
  buy: { n: 'Compra en cuotas', campos: ['note', 'amount', 'cuotas', 'medio', 'cat', 'date'] },
  save: { n: 'Ahorro en una meta', campos: ['goal', 'amount', 'date'] },
  take: { n: 'Retiro de una meta', campos: ['goal', 'amount', 'date'] },
  budget: { n: 'Presupuesto', campos: ['cat', 'amount', 'month'] },
  fixed: { n: 'Gasto fijo nuevo', campos: ['note', 'amount', 'day', 'cat', 'acc'] },
  goal: { n: 'Meta nueva', campos: ['note', 'amount', 'limit'] },
  balance: { n: 'Saldo de una cuenta', campos: ['acc', 'amount'] } };
const FORMA = { type: 'expense', amount: null, note: '', date: '', cat: '', acc: '', to: '', toAmount: null, person: '', target: '', goal: '', cuotas: null, per: null, medio: '', month: '', once: false, day: null, limit: '', split: null, link: null, ya: '', deuda: '', meta: '', pago: false }; // meta ('save' o 'take'): una transferencia que además ahorra en una meta o retira de ella; pago: el gasto fijo nace con este pago; deuda: la que ya estaba anotada sin su pago, y este registro completa
export const SIN_CUENTA = 'no';
// Los datos que de verdad lleva un registro: una deuda que no salió de ninguna cuenta no tiene categoría que pedir
export const camposDe = x => { const l = REGISTROS[x.type].campos; return x.type === 'owed' && (!x.acc || x.acc === SIN_CUENTA) ? l.filter(k => k !== 'cat') : x.type === 'transfer' && x.meta ? ['goal', ...l] : x.type === 'fixed' && x.pago ? [...l, 'date'] : l; };
// Lo que muestra una captura movió dinero de una cuenta, así que nunca es solo una deuda: si entró, es un pago o un préstamo que recibió; si salió, lo pagó
// Y nunca deja de ser un pago. Ahorrar con él es pasarlo a otra cuenta suya y sumarlo a la meta; un gasto fijo nace con ese pago ya hecho; en cuotas, solo si se hizo con una tarjeta
export const SIN_PAGO = ['budget', 'goal', 'balance']; // no tienen nada que ver con un pago: van en un registro aparte
const cuentaReal = it => (it.img.suya && it.txn[ladoDe(it)]) || it.img.g.acc, enTarjeta = (st, it) => { const a = !it.img.entra && byId(st.accounts, cuentaReal(it)); return a ? a.kind === 'credit' : a !== false && it.img.g.producto !== 'cuenta'; };
function tipoReal(st, it, v) {
  const m = it.img; if (!m) return v; if (SIN_PAGO.includes(v) || (v === 'fixed' && m.entra) || (v === 'buy' && !enTarjeta(st, it))) return it.txn.type;
  return v === 'save' || v === 'take' ? 'transfer' : m.entra === null ? v : v === 'owed' && m.entra ? 'got' : v === 'iowe' ? (m.entra ? 'borrow' : 'gave') : v;
}
export const tiposDe = (it, st) => Object.keys(REGISTROS).filter(k => (it.img && (k === 'save' || k === 'take') ? metasPropias(st).length > 0 : tipoReal(st, it, k) === k));
export const nuevoRegistro = (n, usual, x = {}) => ({ n, usual, txn: { ...FORMA, ...x }, fijo: new Set(), duda: new Set(), sug: {}, pide: [], falta: [], avisos: [], ok: false });

const vivas = st => st.accounts.filter(a => !a.archived && a.kind !== 'invest');
export const cuentasPara = (st, type, k = 'acc') => vivas(st).filter(a => (type === 'balance' ? !a.kind : k === 'medio' ? a.kind === 'credit' : REGISTROS[type].cuenta === 'pen' ? (a.currency || 'PEN') === 'PEN' : true));
export const tipoCat = type => (type === 'income' ? 'income' : 'expense');
const catOk = (st, x) => st.categories.some(c => c.id === x.cat && c.type === tipoCat(x.type) && !c.archived);
export const monedaDe = (st, x) => (x.type === 'cuota' || x.type === 'got' || x.type === 'gave' ? destino(st, x)?.cur || 'PEN' : x.type === 'buy' ? accCur(st, x.medio) : ['expense', 'income', 'transfer', 'balance', 'fixed'].includes(x.type) ? accCur(st, x.acc) : 'PEN');
export const metasPropias = st => (st.goals || []).filter(g => !g.accountId);
const palabras = t => norm(t).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3 && !/^(cuotas?|pagos?|pague|deudas?|prestamo|tarjeta|desde|para|todo|completo)$/.test(w));
const coincide = (a, b) => { const B = palabras(b); return palabras(a).some(w => B.includes(w)); };

// A quién se refiere un nombre: igual, o el único de la libreta que lo contiene ("Pablo" por "Luis Pablo")
export function quien(st, name) {
  const l = peopleList(st, { all: true, entities: true }), n = norm(name); if (!n) return { name: '' }; const igual = l.find(x => norm(x.name) === n); if (igual) return { name: igual.name };
  const w = n.split(/\s+/), parecidos = l.filter(x => { const y = norm(x.name).split(/\s+/); return w.every(z => y.includes(z)); }); return parecidos.length === 1 ? { name: parecidos[0].name, parecido: true } : parecidos.length ? { name: '', varios: true } : { name, nuevo: true };
}
// Con qué se puede unir un pago: la cuenta con esa persona, cada deuda abierta y cada plan con cuotas pendientes. Todo sale de sus datos.
export function destinos(st, x) {
  const out = [], k = norm(x.person), get = x.type === 'got', plan = pl => { const c = nextCuota(st, pl); if (c) out.push({ id: `p:${pl.id}`, name: pl.name, label: pl.n === 1 ? planLabel(pl) : `${planLabel(pl)}: cuota ${c.i + 1} de ${pl.n}`, open: c.amount, date: c.date, pl, i: c.i, libre: true, cur: pl.withKind === 'card' ? accCur(st, pl.accountId) : 'PEN', get: pl.dir === 'receive' }); };
  if (x.type === 'cuota') { for (const pl of st.plans || []) plan(pl); return out.sort((a, b) => a.date.localeCompare(b.date)); }
  if (!k || !['got', 'gave'].includes(x.type)) return out;
  const all = openDebtsOf(st, x.person), net = all.reduce((s, d) => s + (d.direction === 'owed_to_me' ? 1 : -1) * debtOpen(d), 0) * (get ? 1 : -1);
  if (all.length > 1 && net > 0) out.push({ id: 'todo', name: 'todo', label: `Todo lo pendiente: ${all.length} deudas`, open: net, get });
  for (const d of all) if ((d.direction === 'owed_to_me') === get) out.push({ id: `d:${d.id}`, name: debtName(st, d), label: debtName(st, d), open: debtOpen(d), date: d.date, d, get });
  for (const pl of st.plans || []) if ((pl.dir === 'receive') === get && norm(whoOf(pl)) === k) plan(pl);
  return out;
}
export const destino = (st, x) => destinos(st, x).find(o => o.id === x.target) || null;
// Con una captura, una cuota va en el sentido en que se movió el dinero, y la de una tarjeta solo si la captura es de esa tarjeta: si no, el pago no saldría de donde salió
export const destinosDe = (st, it) => destinos(st, it.txn).filter(o => !it.img || !o.pl || ((it.txn.type !== 'cuota' || it.img.entra === null || o.get === it.img.entra) && (o.pl.withKind !== 'card' || !cuentaReal(it) || cuentaReal(it) === o.pl.accountId)));
// Elige solo cuando no hay duda: por el nombre, por el monto exacto o porque hay uno. Si no, lo elige la persona.
function elegido(st, it, dijoMonto) {
  const x = it.txn; let l = destinosDe(st, it); if (!l.length) return null; const pista = `${x.note} ${x.type === 'cuota' ? x.person : ''}`; const porNombre = l.filter(o => coincide(pista, `${o.name} ${o.pl ? whoOf(o.pl) || byId(st.accounts, o.pl.accountId)?.name || '' : ''}`)); if (porNombre.length) l = porNombre;
  if (l.length === 1) return l[0]; if (/^todo\b|\btodo$/.test(norm(x.note))) { const t = l.find(o => o.id === 'todo'); if (t) return t; }
  if (dijoMonto) { const justo = l.filter(o => o.open === x.amount); return justo.length === 1 ? justo[0] : null; } return null;
}
// La deuda que un registro completa: la misma persona, y todavía sin su pago
const porCompletar = (st, x) => (x.type === 'owed' && x.acc !== SIN_CUENTA && st.debts.find(d => d.id === x.deuda && !d.txnId && d.direction === 'owed_to_me' && norm(d.person) === norm(x.person))) || null;
// La persona dijo que un pago de una captura es el de una deuda ya anotada sin movimiento. Falta registrarlo: es lo que pagó por alguien o, si la deuda era suya, su pago. Falso si no queda nada por hacer
export function unirADeuda(st, it, id) {
  const d = byId(st.debts, id), suya = d?.direction === 'i_owe'; if (!d || d.txnId || (suya && !(debtOpen(d) > 0))) return false; const x = it.txn, pon = (k, v) => { x[k] = v; it.fijo.add(k); it.duda.delete(k); };
  elegir(st, it, 'type', suya ? 'gave' : 'owed'); pon('person', d.person); if (suya) pon('target', `d:${d.id}`); else { x.deuda = d.id; if (d.note) pon('note', d.note); } it.img.unida = true; delete it.img.dec; revisar(st, it); return true;
}
const pagoTarjeta = (st, x) => { const a = byId(st.accounts, x.to), c = x.type === 'transfer' && a?.kind === 'credit' ? creditInfo(st, a) : null; return c && accCur(st, x.acc) === accCur(st, x.to) ? c.statement || c.owed || null : null; };
export const enlace = (st, l) => { if (!l) return null; if (l.rec) { const r = byId(st.recurring, l.rec); return r && !(r.done || []).includes(l.month) && { name: r.name, amount: r.amount, cat: r.categoryId, acc: r.accountId, r }; } const pl = byId(st.plans, l.plan), c = pl && planCuotas(st, pl)[l.i]; return c && !c.paid ? { name: pl.name, amount: c.amount, cat: pl.categoryId, acc: planAccount(st, pl), pl, i: c.i } : null; };
export const categoriaDeAntes = (st, note, type) => deAntes(st, note, tipoCat(type));
const deAntes = (st, note, type) => { const by = {}, n = norm(note); if (n) for (const t of st.txns) if (t.type === type && t.categoryId && norm(t.note || '') === n) by[t.categoryId] = (by[t.categoryId] || 0) + 1; return Object.keys(by).sort((a, b) => by[b] - by[a]).find(id => st.categories.some(c => c.id === id && !c.archived)) || ''; };

// Lo leído en una imagen (js/imagenes.js) lleva `it.img`: { g: su imagen, con la cuenta de todas sus filas; entra; mon; … }. La cuenta de la imagen va en el lado que corresponde: en una transferencia que entra, es el destino.
export const ladoDe = it => (it.txn.type === 'transfer' && it.img?.entra ? 'to' : it.txn.type === 'buy' && it.img ? 'medio' : 'acc');
const sirven = (st, type, k) => (k === 'to' ? vivas(st) : cuentasPara(st, type, k));
export function ponCuenta(st, it) {
  const x = it.txn, k = ladoDe(it), id = it.img.g.acc; if (it.img.suya || !REGISTROS[x.type].campos.includes(k)) return it; const otro = k === 'to' ? 'acc' : 'to';
  if (k === 'medio' && id && !enTarjeta(st, it)) { elegir(st, it, 'type', 'expense'); it.img.aviso = ['expense', NO_VA.buy]; return it; }
  if (id && sirven(st, x.type, k).some(a => a.id === id)) { x[k] = id; it.fijo.add(k); it.duda.delete(k); if (x.type === 'transfer' && x[otro] === id) { x[otro] = ''; it.fijo.delete(otro); } } else { x[k] = ''; it.fijo.delete(k); it.duda.add(k); } return it;
}
// Una captura de lo que entró muestra lo que llegó, no lo que salió: entre soles y dólares, lo leído es el monto recibido y lo que salió se pregunta
function cambio(st, it) {
  const x = it.txn, m = it.img; if (!m?.entra) return; const to = x.type === 'transfer' && vivas(st).find(a => a.id === x.to && a.id !== x.acc); const otra = !!(to && x.acc && accCur(st, x.acc) !== accCur(st, to.id));
  if (otra && !m.llega && x.amount) { m.llega = x.amount; x.toAmount = x.amount; x.amount = null; it.fijo.delete('amount'); if (usdRate(st)) it.sug.amount = Math.round(accCur(st, to.id) === 'USD' ? x.toAmount * usdRate(st) : x.toAmount / usdRate(st)); }
  else if (!otra && m.llega) { x.amount = m.llega; it.fijo.add('amount'); delete m.llega; delete it.sug.amount; }
}
// Deduce lo que la persona no dijo, calcula lo que falta y avisa de posibles repetidos. Corre al leer, tras cada cambio y justo antes de guardar.
export function revisar(st, it, ref = today()) {
  const x = it.txn, { fijo, duda } = it, une = x.deuda && porCompletar(st, x), usa = camposDe(x), pone = [], falta = []; const libre = k => usa.includes(k) && !fijo.has(k) && !duda.has(k), pon = (k, v, ver = true) => { x[k] = v; if (v && ver) pone.push(k); }, mal = (k, no) => { if (duda.has(k) || no) falta.push(k); };
  cambio(st, it); const cuentas = cuentasPara(st, x.type), dijo = k => fijo.has(k);
  if (!une) x.deuda = ''; if (libre('date')) x.date = ref; if (libre('month')) pon('month', monthKey(ref));
  // una meta que es una cuenta avanza con una transferencia
  if ((x.type === 'save' || x.type === 'take' || x.meta) && libre('goal')) { const g = metasPropias(st), por = (st.goals || []).filter(y => coincide(x.note, y.name)), uno = por.length === 1 ? por[0] : g.length === 1 && !por.length && st.goals.length === 1 ? g[0] : null;
    if (x.meta && (uno?.accountId || !g.length)) { const lado = x.meta === 'save' ? 'to' : 'acc', id = uno?.accountId; x.meta = ''; if (id && lado !== ladoDe(it) && id !== x[ladoDe(it)]) { x[lado] = id; fijo.add(lado); duda.delete(lado); } return revisar(st, it, ref); }
    if (uno?.accountId) { const lado = x.type === 'save' ? 'to' : 'acc'; x.type = 'transfer'; x.note = ''; x[lado] = uno.accountId; fijo.add(lado); return revisar(st, it, ref); } pon('goal', uno?.id || ''); }
  if (libre('target')) pon('target', elegido(st, it, dijo('amount'))?.id || ''); const d = usa.includes('target') ? destinosDe(st, it).find(o => o.id === x.target) || null : null;
  if (libre('link')) x.link = x.type === 'expense' && !x.split && (x.note || catOk(st, x)) ? pendingFor(st, x.note || byId(st.categories, x.cat)?.name || '', 'expense', x.date) : null; const en = usa.includes('link') ? enlace(st, x.link) : null; if (!en) x.link = usa.includes('link') ? null : x.link; else pone.push('link');
  if (libre('cat')) pon('cat', en?.cat || deAntes(st, x.note, tipoCat(x.type)));
  if (libre('acc')) { const pref = [d?.pl && planAccount(st, d.pl), en?.acc, it.usual].filter(id => id && id !== x.to && cuentas.some(a => a.id === id)); const otro = REGISTROS[x.type].cuenta === 'pen' ? cuentas.find(a => !a.kind)?.id : ''; pon('acc', x.type === 'balance' || x.type === 'owed' /* con qué pagó no se supone: se pregunta */ ? '' : pref[0] || otro || ''); }
  if (libre('medio')) { const c = cuentasPara(st, x.type, 'medio'); pon('medio', x.person ? 'persona' : c.length === 1 ? c[0].id : ''); }
  if (x.pago && libre('day') && validIso(x.date || '')) pon('day', Number(x.date.slice(8)));
  if (x.type === 'buy' && x.per && x.cuotas) x.amount = x.per * x.cuotas; else if (libre('amount') && !it.sug.amount) pon('amount', d ? d.open : en ? en.amount : pagoTarjeta(st, x));
  if (d?.pl?.withKind === 'card') { x.acc = d.pl.accountId; pone.splice(0, pone.length, ...pone.filter(k => k !== 'acc')); it.pide = it.pide.filter(k => k !== 'acc'); } // una cuota de tarjeta va en esa tarjeta: no hay nada que elegir

  mal('type'); if (!usa.includes('target') || d || x.amount || duda.has('amount') || it.sug.amount) /* sin la deuda elegida no se pide el monto: sale de ella */ mal('amount', x.type === 'balance' ? !(x.amount >= 0 && x.amount !== null) : !(x.amount > 0)); if (usa.includes('date')) mal('date', !validIso(x.date || ''));
  if (usa.includes('person')) mal('person', !x.person); if (['buy', 'fixed', 'goal'].includes(x.type)) mal('note', !x.note.trim());
  if (usa.includes('target') && (x.person || x.type === 'cuota')) mal('target', !d); if (d && !d.libre && x.amount > d.open && !falta.includes('amount')) falta.push('amount');
  // debes algo: o fue un gasto tuyo, con su categoría, o la persona dice que no lo es
  if (usa.includes('cat') && !(en?.pl && en.pl.categoryId) && !(x.type === 'iowe' && dijo('cat') && !x.cat)) mal('cat', !catOk(st, x)); if (usa.includes('acc')) mal('acc', !cuentas.some(a => a.id === x.acc) && !(x.type === 'owed' && x.acc === SIN_CUENTA && !it.img));
  if (x.type === 'transfer') { const to = vivas(st).find(a => a.id === x.to && a.id !== x.acc); mal('to', !to); if (to && x.acc && accCur(st, x.acc) !== accCur(st, to.id)) { mal('toAmount', !(x.toAmount > 0)); if (!x.toAmount && x.amount && usdRate(st)) it.sug.toAmount = Math.round(accCur(st, x.acc) === 'USD' ? x.amount * usdRate(st) : x.amount / usdRate(st)); } else x.toAmount = null; }
  if (x.type === 'buy') { mal('cuotas', !(x.cuotas >= 2 && x.cuotas <= 120)); mal('medio', !(x.medio === 'persona' && !it.img ? x.person : cuentasPara(st, 'buy', 'medio').some(a => a.id === x.medio))); }
  if (usa.includes('goal')) mal('goal', !metasPropias(st).some(g => g.id === x.goal)); if (x.type === 'budget') mal('month', !(x.month >= monthKey(ref))); if (x.type === 'fixed') mal('day', !(x.day >= 1 && x.day <= 31)); if (x.type === 'goal') mal('limit', !!x.limit && !validIso(x.limit));
  if (x.type === 'expense' && x.split) { const ps = x.split.people; if (x.split.even) ps.forEach(y => { y.amount = Math.floor((x.amount || 0) / (ps.length + 1)); }); const others = ps.reduce((s, y) => s + (y.amount || 0), 0); x.split.mine = (x.amount || 0) - others;
    mal('split', !ps.length || accCur(st, x.acc) === 'USD' || (x.amount > 0 && others > x.amount) || ((x.amount > 0 || !x.split.even) && ps.some(y => !(y.amount > 0)))); } else duda.delete('split');
  // ¿Ese pago ya está anotado con otro nombre? Se une al que existe o se registra otro, pero lo decide la persona
  if (usa.includes('ya')) { const p = d?.pl ? { name: d.pl.name, amount: x.amount, date: x.date, type: d.get ? ['income', 'reimburse'] : 'expense', cur: d.cur } : en ? { name: en.name, amount: x.amount, date: x.date, cur: accCur(st, x.acc) } : null; it.posible = p && x.amount ? maybePaid(st, p, ref) : null; if (!it.posible) { x.ya = ''; fijo.delete('ya'); } else if (!dijo('ya') || (x.ya !== 'no' && x.ya !== it.posible.id)) falta.push('ya'); }

  const otraMoneda = it.img?.mon && x[ladoDe(it)] && REGISTROS[x.type].campos.includes(ladoDe(it)) && accCur(st, x[ladoDe(it)]) !== it.img.mon; if (otraMoneda) falta.push(ladoDe(it)); // un consumo en dólares no se anota como soles
  it.falta = [...new Set(falta)]; it.ok = !it.falta.length; it.pide = [...new Set([...it.pide, ...it.falta, ...pone])].filter(k => k === 'type' || usa.includes(k)).filter(k => k !== 'toAmount' || x.toAmount || it.falta.includes(k)); it.avisos = [];
  const deudaUSD = x.type === 'owed' && it.img?.mon === 'USD'; if (deudaUSD) it.avisos.push('Las deudas van en soles y este pago fue en dólares. Regístralo como gasto y anota lo que te deben en Deudas.'); else if (otraMoneda) it.avisos.push(`El monto está en ${it.img.mon === 'USD' ? 'dólares' : 'soles'}. Elige una cuenta en esa moneda o corrige el monto.`); if (it.img?.aviso?.[0] === x.type) it.avisos.push(it.img.aviso[1]);
  if (une && x.amount > une.amount) it.avisos.push(`Se pagó ${money(x.amount)} y la deuda es de ${money(une.amount)}: el resto es gasto tuyo.`); else if (une && x.amount > 0 && x.amount < une.amount && !une.payments?.length) it.avisos.push(`La deuda queda en ${money(x.amount)}, lo que se pagó. Antes decía ${money(une.amount)}.`);
  if (x.type === 'fixed' && x.note && st.recurring.some(r => norm(r.name) === norm(x.note))) it.avisos.push('Ya hay un gasto fijo con ese nombre.');
  if (d && !d.libre && x.amount > d.open) it.avisos.push(`El pago supera lo pendiente: ${money(d.open)}.`);
  if (['got', 'gave'].includes(x.type) && x.person && !destinos(st, x).length) it.avisos.push(x.type === 'got' ? `No hay deudas pendientes de ${x.person}.` : `No hay deudas pendientes con ${x.person}.`);
  const como = x.type === 'owed' && x.acc !== SIN_CUENTA ? 'expense' : x.type; // lo que pagó por alguien también es un pago que ya pudo registrar
  if (it.ok && !it.img && ['expense', 'income', 'transfer'].includes(como) && !x.ya.replace('no', '') && st.txns.some(t => t.type === como && t.amount === x.amount && t.date === x.date && t.accountId === x.acc)) it.avisos.push('Ya hay uno con el mismo monto, fecha y cuenta.');
  else if (it.ok && !it.img && ['expense', 'income'].includes(como) && !x.ya.replace('no', '')) { const t = st.txns.find(t => t.type === como && t.date === x.date && accCur(st, t.accountId) === accCur(st, x.acc) && (comparten(t.note, x.note) || (x.cat && t.categoryId === x.cat)) && [t.amount, t.split?.mine || 0].some(v => v && montoCerca(v, x.amount) >= 1.5)); if (t) it.avisos.push(`Se parece a uno ya registrado: ${yaTexto(st, t)}.`); }
  if (it.ok && !une && (x.type === 'owed' || x.type === 'iowe') && openDebtsOf(st, x.person).some(y => y.amount === x.amount && y.date === x.date && (y.direction === 'owed_to_me') === (x.type === 'owed'))) it.avisos.push('Ya hay una deuda con el mismo monto, fecha y persona.');
  return it;
}
const NO_VA = { buy: 'Una compra en cuotas va en una tarjeta de crédito, y este pago no salió de una.', fixed: 'Un gasto fijo es un pago que sale, y este dinero entró.' };
// La persona eligió un dato. Lo que dependía de él se vuelve a deducir.
export function elegir(st, it, k, v) {
  const x = it.txn; if (k === 'type') { const quiso = v, meta = it.img && (v === 'save' || v === 'take') ? v : ''; v = tipoReal(st, it, v); if (v !== x.type) { const lado = ladoDe(it), era = it.img?.suya ? x[lado] : '', sirve = new Set(['amount', 'note', 'date', 'person', ...(cuentasPara(st, v).some(a => a.id === x.acc) ? ['acc'] : []), ...(REGISTROS[v].campos.includes('cat') && tipoCat(v) === tipoCat(x.type) ? ['cat'] : [])]); for (const c of Object.keys(FORMA)) if (!sirve.has(c)) x[c] = structuredClone(FORMA[c]); if (!sirve.has('acc')) x.acc = ''; it.fijo = new Set([...it.fijo].filter(c => sirve.has(c))); it.duda = new Set([...it.duda].filter(c => sirve.has(c))); x.type = v; it.pide = ['type']; if (it.img) { const l2 = ladoDe(it); if (era && REGISTROS[v].campos.includes(l2) && sirven(st, v, l2).some(a => a.id === era)) { x[l2] = era; it.fijo.add(l2); it.duda.delete(l2); } else delete it.img.suya; /* la cuenta que ella eligió no se pierde al cambiar el tipo */ delete it.img.unida; ponCuenta(st, it); } }
    if (it.img) { if (meta !== x.meta) { x.meta = meta; x.goal = ''; it.fijo.delete('goal'); it.duda.delete('goal'); it.pide = [...new Set(['type', ...it.pide])]; } x.pago = x.type === 'fixed'; if (v !== quiso && NO_VA[quiso]) it.img.aviso = [x.type, NO_VA[quiso]]; } }
  else { x[k] = v; if (k === 'person' && !it.fijo.has('amount')) x.amount = null; if (k === 'person') { it.fijo.delete('target'); it.duda.delete('target'); } if (k === 'medio' && v !== 'persona') x.person = ''; if (k === 'amount') { delete it.sug.amount; x.per = null; if (it.img) it.img.mon = null; } if (it.img && k === ladoDe(it)) it.img.suya = true; if (it.img && k === 'date') it.img.rel = null; }
  it.duda.delete(k); it.fijo.add(k); return revisar(st, it);
}
// Une lo que la persona agregó después ("fue con Yape", "15 soles") a un registro que sigue por revisar: solo cambia lo que dijo ahora.
export function juntar(st, it, y) {
  const suelta = y.txn.acc === SIN_CUENTA && it.img; if (suelta) y.fijo.delete('acc'); // salió de la cuenta que muestra la captura
  if (it.img) for (const k of ['date', 'amount', ladoDe(it)]) if (y.fijo.has(k)) { if (k === 'date') it.img.rel = null; else if (k === 'amount') it.img.mon = null; else it.img.suya = true; } // igual que al elegirlo con un toque
  if (it.img && ['save', 'take'].includes(y.txn.type) && y.fijo.has('note')) it.txn.note = y.txn.note; // de ahí sale a qué meta va
  if (y.fijo.has('type') && y.txn.type !== it.txn.type) elegir(st, it, 'type', y.txn.type);
  for (const k of new Set([...REGISTROS[it.txn.type].campos, ...camposDe(it.txn)])) { if (it.img && k === 'medio' && y.fijo.has(k)) { if (y.txn.medio === 'persona') continue; if (y.txn.medio !== it.img.g.acc) it.img.suya = true; } if (y.fijo.has(k)) { it.txn[k] = structuredClone(y.txn[k]); it.fijo.add(k); it.duda.delete(k); if (k === 'amount') { delete it.sug.amount; it.txn.per = null; } if (k === 'person') { it.fijo.delete('target'); } } else if (y.duda.has(k)) { it.duda.add(k); it.fijo.delete(k); it.txn[k] = FORMA[k]; } else if (y.sug[k]) { it.sug[k] = y.sug[k]; it.fijo.delete(k); it.txn[k] = null; } }
  if (y.txn.per) it.txn.per = y.txn.per; return revisar(st, it);
}

// ---------- Guardar ----------
function ahorra(st, id, date, amount, atras) { const e = { date, amount }; (byId(st.goals, id).entries ||= []).push(e); atras.push(S => { const l = byId(S.goals, id)?.entries || [], i = l.findLastIndex(y => y.date === e.date && y.amount === e.amount); if (i >= 0) l.splice(i, 1); }); }
const enSoles = (st, x) => (accCur(st, x.acc) !== 'USD' ? x.amount : accCur(st, x.to) !== 'USD' ? x.toAmount : Math.round(x.amount * (usdRate(st) || 1))); // las metas van en soles
function guardaUno(st, it, atras) {
  const x = it.txn, note = x.note.trim(), tasa = accCur(st, x.acc) === 'USD' ? { rate: usdRate(st) } : {}, base = { amount: x.amount, date: x.date, accountId: x.acc, note, source: 'claude', ...(it.img?.proceso ? { proceso: true } : {}) }, limpia = o => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '') delete o[k]; return o; };
  const unir = (f) => { const t = byId(st.txns, x.ya), antes = structuredClone(t); f(t); t.updatedAt = new Date().toISOString(); atras.push(S => { const y = byId(S.txns, antes.id); if (!y) return; for (const pl of S.plans) for (const [i, z] of Object.entries(pl.paid || {})) if (z?.txnId === antes.id) delete pl.paid[i]; for (const r of S.recurring) for (const [m, id] of Object.entries(r.paidWith || {})) if (id === antes.id) { delete r.paidWith[m]; r.done = (r.done || []).filter(q => q !== m); } for (const k of Object.keys(y)) delete y[k]; Object.assign(y, antes); }); };
  const yaEsta = x.ya && x.ya !== 'no';
  switch (x.type) {
    case 'expense': { const en = enlace(st, x.link); if (en && yaEsta) return unir(t => (en.pl ? asCuota(st, en.pl, en.i, t) : payRecurring(en.r, x.link.month, t.id)));
      const t = addTxn(st, limpia({ ...base, type: 'expense', categoryId: x.cat, ...tasa, source: en ? (en.pl ? 'cuotas' : 'fijo') : 'claude', split: x.split ? { mine: x.split.mine } : undefined }));
      if (x.split) for (const p of x.split.people) st.debts.push({ id: uid(), person: rememberPerson(st, p.person), direction: 'owed_to_me', amount: p.amount, date: x.date, note, txnId: t.id, payments: [] });
      if (en) { if (!t.note) t.note = en.name; en.pl ? asCuota(st, en.pl, en.i, t) : payRecurring(en.r, x.link.month, t.id); } return; }
    case 'income': addTxn(st, { ...base, type: 'income', categoryId: x.cat, ...tasa }); return;
    case 'transfer': addTxn(st, limpia({ ...base, type: 'transfer', toAccountId: x.to, toAmount: x.toAmount || undefined, rate: x.toAmount ? (accCur(st, x.acc) === 'USD' ? x.toAmount / x.amount : x.amount / x.toAmount) : undefined })); if (x.meta) ahorra(st, x.goal, x.date, (x.meta === 'save' ? 1 : -1) * enSoles(st, x), atras); return;
    case 'owed': if (x.acc !== SIN_CUENTA) { const d = porCompletar(st, x), t = addTxn(st, limpia({ ...base, type: 'expense', categoryId: x.cat, split: { mine: d ? Math.max(0, x.amount - d.amount) : 0 } })); if (!d) { st.debts.push(limpia({ id: uid(), person: rememberPerson(st, x.person), direction: 'owed_to_me', amount: x.amount, date: x.date, note: note || undefined, txnId: t.id, payments: [], createdAt: new Date().toISOString() })); return; }
      const antes = d.amount; d.txnId = t.id; if (x.amount < antes && !d.payments?.length) d.amount = x.amount; atras.push(S => { const y = byId(S.debts, d.id); if (y) { delete y.txnId; y.amount = antes; } }); return; } // falls through: solo la deuda
    case 'iowe': st.debts.push(limpia({ id: uid(), person: rememberPerson(st, x.person), direction: x.type === 'owed' ? 'owed_to_me' : 'i_owe', amount: x.amount, date: x.date, note: note || undefined, categoryId: x.type === 'iowe' && catOk(st, x) ? x.cat : undefined, payments: [], createdAt: new Date().toISOString() })); return;
    case 'lend': case 'borrow': { const person = rememberPerson(st, x.person), t = addTxn(st, { ...base, type: x.type, note: note || 'Préstamo', person, source: 'prestamo' }); st.debts.push(limpia({ id: uid(), person, direction: x.type === 'lend' ? 'owed_to_me' : 'i_owe', amount: x.amount, date: x.date, note: note || undefined, txnId: t.id, payments: [], createdAt: new Date().toISOString() })); return; }
    case 'got': case 'gave': case 'cuota': { const d = destino(st, x);
      if (d.pl) { if (yaEsta) return unir(t => asCuota(st, d.pl, d.i, t)); payCuota(st, d.pl, d.i, { amount: x.amount, accountId: x.acc, date: x.date }); return; }
      if (!d.d) return settlePerson(st, x.person, d.get ? x.amount : -x.amount, x.acc, x.date);
      payDebt(st, d.d, { amount: x.amount, accountId: x.acc, date: x.date }); return; }
    case 'buy': { const conQuien = x.medio === 'persona', acc = conQuien ? null : byId(st.accounts, x.medio); st.plans.push({ id: uid(), dir: 'pay', withKind: conQuien ? 'person' : 'card', name: note.slice(0, 60), n: x.cuotas, ...(x.per ? { per: x.per } : splitTotal(x.amount, x.cuotas)), firstDate: planFirst(acc, firstCuotaDate(acc, x.date)), categoryId: x.cat, ...(conQuien ? { person: rememberPerson(st, x.person) } : { accountId: acc.id }), paid: {}, createdAt: new Date().toISOString() }); return; }
    case 'save': case 'take': return ahorra(st, x.goal, x.date, x.type === 'save' ? x.amount : -x.amount, atras);
    case 'budget': { const antes = structuredClone(st.budgets[x.cat]); setLimit(st, x.cat, x.month, x.amount, x.once); atras.push(S => { if (antes === undefined) delete S.budgets[x.cat]; else S.budgets[x.cat] = antes; }); return; }
    case 'fixed': { const mes = monthKey(x.pago ? x.date : today()), r = { id: uid(), name: note.slice(0, 60), amount: x.amount, day: x.day, categoryId: x.cat, accountId: x.acc, paused: false, startMonth: mes, done: [], skipped: [] }; st.recurring.push(r); if (x.pago) payRecurring(r, mes, addTxn(st, { ...base, type: 'expense', categoryId: x.cat, ...tasa, source: 'fijo' }).id); return; }
    case 'goal': st.goals.push(limpia({ id: uid(), name: note.slice(0, 50), target: x.amount, deadline: x.limit || undefined, entries: [] })); return;
    case 'balance': { const a = byId(st.accounts, x.acc), dif = x.amount - accountBalances(st)[a.id], antes = st.settings.balancesSet; a.initial = (a.initial || 0) + dif; st.settings.balancesSet = true; atras.push(S => { const b = byId(S.accounts, x.acc); if (b) b.initial -= dif; if (!antes) delete S.settings.balancesSet; }); return; }
  }
}
// Guarda todo o nada: primero lo ensaya en una copia, en orden, porque un registro puede cambiar lo que el siguiente encuentra (dos pagos de la misma deuda).
// Devuelve { ok, n, deshacer(st) }, o { ok: false, it } con el primero que no se puede guardar.
export function guardar(st, items) {
  const copia = structuredClone(st); // lo que se vio en pantalla es lo que se guarda: aquí ya no se deduce nada
  for (const it of items) { const y = structuredClone({ ...it, posible: null }); for (const k of camposDe(y.txn)) if (!y.duda.has(k) && k !== 'ya') y.fijo.add(k); revisar(copia, y); if (!y.ok) return { ok: false, it, falta: y.falta }; guardaUno(copia, y, []); }
  const L = ['txns', 'debts', 'plans', 'goals', 'recurring', 'people'], antes = Object.fromEntries(L.map(k => [k, new Set((st[k] ||= []).map(y => y.id))])), atras = []; for (const it of items) guardaUno(st, it, atras);
  const nuevos = Object.fromEntries(L.map(k => [k, new Set(st[k].filter(y => !antes[k].has(y.id)).map(y => y.id))]));
  return { ok: true, n: items.length, txns: [...nuevos.txns], deshacer(S) { for (const f of [...atras].reverse()) f(S); removeTxns(S, S.txns.filter(t => nuevos.txns.has(t.id))); for (const k of L.slice(1)) if (S[k]?.some(y => nuevos[k].has(y.id))) S[k] = S[k].filter(y => !nuevos[k].has(y.id)); } };
}
export const yaTexto = (st, t, dia = '') => `${t.imagen ? `el de la imagen ${t.imagen}, ` : ''}${t.note || byId(st.categories, t.categoryId)?.name || 'Sin descripción'}, ${money(t.amount, { cur: accCur(st, t.accountId) })}${t.date === dia ? '' : `, ${dayDate(t.date)}`}${byId(st.accounts, t.accountId) ? `, ${nombreCuenta(byId(st.accounts, t.accountId))}` : ''}`;
