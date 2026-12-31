// Modelo de datos y cálculos. Montos en céntimos (enteros positivos); el tipo define el signo.
import { uid, monthKey, norm, today, shiftMonth, daysInMonth, addDays, parsePhone } from './util.js';
import { businessDay } from './feriados.js';

export const TYPES = {
  expense: { label: 'Gasto', sign: -1, counted: true },
  income: { label: 'Ingreso', sign: 1, counted: true },
  transfer: { label: 'Transferencia', sign: 0, counted: false },
  lend: { label: 'Préstamo dado', sign: -1, counted: false },     // dinero que prestaste (no es gasto)
  reimburse: { label: 'Te devolvieron', sign: 1, counted: false }, // cobro de una división o préstamo (no es ingreso)
  repay: { label: 'Pagaste una deuda', sign: -1, counted: false },
  borrow: { label: 'Préstamo recibido', sign: 1, counted: false }, // dinero que te prestaron (no es ingreso)
};

export const PALETTE = ['#2a9d8f', '#e76f51', '#f4a261', '#e9c46a', '#8ab17d', '#5e81ac', '#b5838d', '#6d597a', '#ef476f', '#118ab2', '#06a77d', '#c77dff', '#ff8fab', '#9c6644', '#4d908e', '#577590', '#f9844a', '#90be6d'];

const ICONS = {
  casa: '🏠', comida: '🛒', comunicaciones: '📱', deportes: '⚽', entretenimiento: '🎬', higiene: '🧴', mascotas: '🐾',
  regalos: '🎁', restaurante: '🍽️', ropa: '👕', salud: '💊', taxi: '🚕', transporte: '🚌', viajes: '✈️', educacion: '📚',
  servicios: '💡', otros: '📦', sueldo: '💼', 'trabajos extra': '🧾', 'regalos recibidos': '🎉', 'otros ingresos': '💰', ventas: '🏷️',
};
export function guessIcon(name, type) { const k = norm(name); return (Object.prototype.hasOwnProperty.call(ICONS, k) && ICONS[k]) || (type === 'income' ? '💰' : '🏷️'); }

export function newState() {
  const st = { v: 1, accounts: [], categories: [], txns: [], debts: [], budgets: {}, recurring: [], dismissedRecurring: [],
    settings: { lockMinutes: 5, lockOnHideSeconds: 60, lastBackupAt: null, backupEveryDays: 7, usdRate: null, createdAt: new Date().toISOString() }, plans: [], goals: [], people: [] };
  const exp = ['Comida', 'Restaurante', 'Transporte', 'Taxi', 'Casa', 'Servicios', 'Salud', 'Higiene', 'Ropa', 'Entretenimiento',
    'Comunicaciones', 'Regalos', 'Deportes', 'Mascotas', 'Viajes', 'Educación', 'Otros'];
  const inc = ['Sueldo', 'Trabajos extra', 'Regalos recibidos', 'Otros ingresos'];
  exp.forEach((n, i) => st.categories.push({ id: uid(), name: n, type: 'expense', icon: guessIcon(n, 'expense'), color: PALETTE[i % PALETTE.length] }));
  inc.forEach((n, i) => st.categories.push({ id: uid(), name: n, type: 'income', icon: guessIcon(n, 'income'), color: PALETTE[(i + 6) % PALETTE.length] }));
  ['Efectivo', 'Yape', 'Tarjeta de débito'].forEach((n, i) => st.accounts.push({ id: uid(), name: n, initial: 0, color: PALETTE[i * 3] }));
  return st;
}

// Migraciones futuras van aquí. También corrige ajustes imposibles (un archivo dañado o algo mal escrito desde el chat):
// con un bloqueo de 0 o de mil millones de minutos la app se cerraría al instante, siempre.
export function upgrade(st) {
  st.dismissedRecurring ||= []; st.debts ||= []; st.recurring ||= []; st.budgets ||= {}; st.plans ||= []; st.goals ||= [];
  if (!Array.isArray(st.people)) st.people = [];
  // Hasta la 2.6 un tope era un solo número, sin decir desde cuándo: cuenta desde este mes, para no inventarle un pasado
  for (const [id, v] of Object.entries(st.budgets)) if (amountOk(v)) { if (v > 0) st.budgets[id] = { from: { [monthKey(today())]: v }, only: {} }; else delete st.budgets[id]; }
  const s = st.settings = { lockMinutes: 5, lockOnHideSeconds: 60, lastBackupAt: null, backupEveryDays: 7, ...(st.settings || {}) };
  const between = (k, lo, hi, def) => { if (!(typeof s[k] === 'number' && s[k] >= lo && s[k] <= hi)) s[k] = def; };
  between('lockMinutes', 1, 60, 5); between('lockOnHideSeconds', 0, 3600, 60); between('backupEveryDays', 1, 90, 7);
  if (s.usdRate != null) between('usdRate', 0.5, 50, null);
  if (s.period != null && !['week', 'month', 'year'].includes(s.period)) delete s.period;
  if (s.lastBackupAt && Number.isNaN(Date.parse(s.lastBackupAt))) s.lastBackupAt = null;
  return st;
}

// ---------- ¿Se puede leer? ----------
// La app no debe caerse por un registro mal formado: lo que no pasa por aquí no se muestra ni se suma, y tampoco se borra.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const textOrNone = v => v === undefined || v === null || typeof v === 'string';
const amountOk = v => typeof v === 'number' && Number.isFinite(v);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthsOk = o => o == null || (typeof o === 'object' && !Array.isArray(o) && Object.entries(o).every(([k, v]) => MONTH.test(k) && amountOk(v)));
const limitOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && monthsOk(v.from) && monthsOk(v.only);
export function legible(kind, x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id || !DATE.test(x.date) || !amountOk(x.amount) || !textOrNone(x.note) || !textOrNone(x.createdAt)) return false;
  if (kind === 'debts') return typeof x.person === 'string' && !!x.person.trim() && (x.payments == null || (Array.isArray(x.payments) && x.payments.every(p => p && amountOk(p.amount))));
  return Object.prototype.hasOwnProperty.call(TYPES, x.type) && (x.split == null || amountOk(x.split.mine)) && (x.toAmount == null || amountOk(x.toAmount)) && (x.capital == null || amountOk(x.capital));
}
// Revisa un archivo entero antes de reemplazar los datos. Devuelve qué está mal, o null si todo se puede usar.
// Solo rechaza lo que la app no podría mostrar: un respaldo con un detalle raro es mejor que ninguno.
const datesOk = d => d == null || (typeof d === 'object' && !Array.isArray(d) && Object.entries(d).every(([k, v]) => /^\d{4}-\d{2}$/.test(k) && v && [v.close, v.due].every(x => x == null || DATE.test(x))));
export function problemIn(st) {
  if (!st || typeof st !== 'object') return 'no trae datos';
  const list = k => (st[k] == null ? [] : st[k]);
  for (const k of ['txns', 'accounts', 'categories']) if (!Array.isArray(st[k])) return 'faltan partes';
  for (const k of ['debts', 'recurring', 'dismissedRecurring', 'plans', 'goals', 'people']) if (!Array.isArray(list(k))) return 'faltan partes';
  const named = x => x && typeof x === 'object' && typeof x.id === 'string' && x.id && typeof x.name === 'string';
  const optional = v => v == null || amountOk(v);
  if (!st.txns.every(t => legible('txns', t))) return 'hay movimientos que no se pueden leer';
  if (!list('debts').every(d => legible('debts', d))) return 'hay deudas que no se pueden leer';
  if (!st.accounts.every(a => named(a) && optional(a.initial) && datesOk(a.dates) && (a.holdings == null || (Array.isArray(a.holdings) && a.holdings.every(x => named(x) && optional(x.value) && optional(x.invested)))))) return 'hay cuentas que no se pueden leer';
  if (!st.categories.every(c => named(c) && ['expense', 'income'].includes(c.type))) return 'hay categorías que no se pueden leer';
  if (!list('recurring').every(r => named(r) && amountOk(r.amount))) return 'hay gastos fijos que no se pueden leer';
  if (!list('plans').every(p => named(p) && Number.isInteger(p.n) && p.n >= 1 && p.n <= 600 && amountOk(p.per) && optional(p.lastPer) && optional(p.principal) && DATE.test(p.firstDate))) return 'hay cuotas que no se pueden leer';
  if (!list('goals').every(g => named(g) && amountOk(g.target) && textOrNone(g.deadline) && (g.entries == null || (Array.isArray(g.entries) && g.entries.every(e => e && amountOk(e.amount) && DATE.test(e.date)))))) return 'hay metas que no se pueden leer';
  if (!list('people').every(p => named(p) && textOrNone(p.phone))) return 'hay personas que no se pueden leer';
  if (Object.values(st.budgets || {}).some(v => !optional(v) && !limitOk(v))) return 'hay presupuestos que no se pueden leer';
  for (const k of ['txns', 'debts', 'accounts', 'categories', 'people']) if (new Set(list(k).map(x => x.id)).size !== list(k).length) return 'hay registros repetidos';
  return null;
}

// Un nombre de cuenta con 8 o más dígitos seguidos parece un número de tarjeta o de cuenta
export const looksLikeNumber = name => /\d{8,}/.test(String(name).replace(/[\s.-]/g, ''));
export const byId = (arr, id) => arr.find(x => x.id === id);
export function findCategory(st, name, type) {
  const n = norm(name); return st.categories.find(c => norm(c.name) === n && (!type || c.type === type));
}
export function findAccount(st, name) { const n = norm(name); return st.accounts.find(a => norm(a.name) === n); }
export function ensureCategory(st, name, type) {
  let c = findCategory(st, name, type);
  if (!c) { c = { id: uid(), name: name.trim(), type, icon: guessIcon(name, type), color: PALETTE[st.categories.length % PALETTE.length] }; st.categories.push(c); }
  else if (c.archived) delete c.archived;
  return c;
}
export function ensureAccount(st, name) {
  let a = findAccount(st, name);
  if (!a) { a = { id: uid(), name: name.trim(), initial: 0, color: PALETTE[(st.accounts.length * 3) % PALETTE.length] }; st.accounts.push(a); }
  return a;
}

// Lo que cuenta como gasto tuyo: si dividiste, solo tu parte.
// En la cuota de un préstamo, `capital` es lo prestado que vuelve: ni es gasto si lo devuelves tú, ni es ingreso si te lo devuelven.
export function countedAmount(t) { return t.split ? t.split.mine : Math.max(0, t.amount - (t.capital || 0)); }

// ---------- Monedas: cuentas en soles (PEN) o dólares (USD) ----------
// Cada movimiento está en la moneda de su cuenta. Los totales y reportes se muestran en soles
// usando el tipo de cambio guardado en el movimiento (t.rate) o el que pusiste en la app.
// Cómo se nombra una cuenta donde no se ve su ícono: una tarjeta de crédito que se llama solo "BCP" se lee "Tarjeta BCP", para no confundirla con la cuenta de ese banco
export const nombreCuenta = a => (!a ? '' : a.kind === 'credit' && !/tarjeta|cr[eé]dito|visa|master|amex|american|diners/i.test(a.name) ? `Tarjeta ${a.name}` : a.name);
// Yape y Plin pagan desde una cuenta de banco, que puede llamarse de otra forma: [["Yape", esa cuenta]]. Con ellas, "15 con Yape" encuentra la cuenta
export const billeteras = st => [['yape', 'Yape'], ['plin', 'Plin']].flatMap(([k, n]) => { const a = byId(st.accounts, st.settings.imgAcc?.[k]); return a && !a.archived && !st.accounts.some(x => !x.archived && norm(x.name).split(/[^a-z0-9]+/).includes(k)) ? [[n, a]] : []; });
export const conBilleteras = (st, l) => [...l, ...billeteras(st).filter(([, a]) => l.includes(a)).map(([name, a]) => ({ ...a, name }))];
// "con bcp" no dice si es la cuenta o la tarjeta; "con bcp crédito" o "con la tarjeta bcp", sí. Cierto si lo que escribió vale igual para otra de sus cuentas
const palabrasDe = t => norm(t || '').split(/[^a-z0-9]+/).filter(w => w.length > 1), DE_TIPO = { credit: ['tarjeta', 'credito', 'tc'], '': ['cuenta', 'debito', 'ahorros'] }, SIN_BANCO = new Set(['tarjeta', 'credito', 'tc', 'cuenta', 'debito', 'ahorros', 'de', 'la', 'mi', 'en', 'soles', 'dolares']);
export function cuentaDudosa(l, a, dicho) {
  const W = new Set(palabrasDe(dicho)); const usd = ['dolares', 'dolar', 'usd'].some(w => W.has(w));
  const dice = x => { const suyas = palabrasDe(x.name).filter(w => W.has(w)); return new Set([...suyas, ...(suyas.some(w => !SIN_BANCO.has(w)) ? DE_TIPO[x.kind || ''] || [] : []).filter(w => W.has(w))]); }, mias = dice(a);
  return mias.size > 0 && l.some(x => x.id !== a.id && (usd || x.currency !== 'USD') && [...mias].every(w => dice(x).has(w)));
}
export const tipoCuenta = a => (a?.kind === 'credit' ? 'Tarjeta de crédito' : a?.kind === 'invest' ? 'Inversión' : a?.currency === 'USD' ? 'En dólares' : '');
export const accCur = (st, id) => byId(st.accounts, id)?.currency || 'PEN';
export function usdRate(st) { return st.settings.usdRate || 0; }
export function toPEN(st, t, amount) { return accCur(st, t.accountId) === 'USD' ? Math.round(amount * (t.rate || usdRate(st))) : amount; }
export function balToPEN(st, acc, cents) { return acc.currency === 'USD' ? Math.round(cents * usdRate(st)) : cents; }

export function accountBalances(st) {
  const bal = Object.fromEntries(st.accounts.map(a => [a.id, a.initial || 0]));
  // Inversiones: su saldo es el valor actual que anotas a mano, no sus movimientos
  const inv = new Set(st.accounts.filter(a => a.kind === 'invest').map(a => a.id));
  for (const t of st.txns) {
    if (t.type === 'transfer') { if (t.accountId in bal) bal[t.accountId] -= t.amount; if (t.toAccountId in bal) bal[t.toAccountId] += (t.toAmount ?? t.amount); }
    else if (t.accountId in bal) bal[t.accountId] += TYPES[t.type].sign * t.amount;
  }
  for (const a of st.accounts) if (a.kind === 'invest') bal[a.id] = (a.holdings || []).reduce((x, hd) => x + (hd.value || 0), 0);
  return bal;
}

// ---------- Periodos ----------
// Un periodo es { kind, from, to }: semana (lunes a domingo), mes, año o unas fechas elegidas. Inicio, Reportes y Buscar usan el mismo.
export const PERIODS = { week: 'Semana', month: 'Mes', year: 'Año', custom: 'Fechas' };
const lastDay = mk => `${mk}-${String(daysInMonth(mk)).padStart(2, '0')}`;
export const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
export function periodOf(kind, ref = today(), to = null) {
  if (kind === 'week') { const d = (new Date(ref + 'T12:00').getDay() + 6) % 7, from = addDays(ref, -d); return { kind, from, to: addDays(from, 6) }; }
  if (kind === 'year') return { kind, from: `${ref.slice(0, 4)}-01-01`, to: `${ref.slice(0, 4)}-12-31` };
  if (kind === 'custom') return ref <= to ? { kind, from: ref, to } : { kind, from: to, to: ref };
  return { kind: 'month', from: `${monthKey(ref)}-01`, to: lastDay(monthKey(ref)) };
}
export function shiftPeriod(p, n) {
  if (p.kind === 'month') return periodOf('month', shiftMonth(monthKey(p.from), n) + '-01');
  if (p.kind === 'year') return periodOf('year', `${String(Number(p.from.slice(0, 4)) + n).padStart(4, '0')}-01-01`);
  const len = p.kind === 'week' ? 7 : daysBetween(p.from, p.to) + 1; return { kind: p.kind, from: addDays(p.from, n * len), to: addDays(p.to, n * len) };
}
export const inPeriod = (p, date) => date >= p.from && date <= p.to;
// Gastos (solo tu parte) e ingresos de un periodo, en soles. `f` limita a una categoría o a una cuenta; un ingreso no entra al filtrar por categoría de gasto.
export function totals(st, p, f = {}) {
  let exp = 0, inc = 0, n = 0; const byCat = {};
  for (const t of st.txns) {
    if (!inPeriod(p, t.date) || (f.cat && t.categoryId !== f.cat) || (f.acc && t.accountId !== f.acc)) continue;
    if (t.type === 'expense') { const a = toPEN(st, t, countedAmount(t)); exp += a; n++; byCat[t.categoryId] = (byCat[t.categoryId] || 0) + a; }
    else if (t.type === 'income') { inc += toPEN(st, t, countedAmount(t)); n++; }
  }
  return { exp, inc, byCat, n };
}
export const monthTotals = (st, mk) => totals(st, periodOf('month', mk + '-01'));
// Contra el periodo anterior. El que está en curso se compara hasta el mismo día, para no enfrentar 10 días con 30.
// `why` es la categoría que más explica la diferencia, si va en el mismo sentido.
export function comparePeriod(st, p, f = {}, ref = today()) {
  const prev = shiftPeriod(p, -1), running = inPeriod(p, ref) && ref < p.to; let cut = prev.to;
  if (running) { // mismo punto del periodo anterior: en un año, el mismo mes y día
    if (p.kind === 'year') { const mk = `${prev.from.slice(0, 4)}-${ref.slice(5, 7)}`; cut = `${mk}-${String(Math.min(Number(ref.slice(8)), daysInMonth(mk))).padStart(2, '0')}`; }
    else cut = addDays(prev.from, daysBetween(p.from, ref)); if (cut > prev.to) cut = prev.to; }
  const now = totals(st, { from: p.from, to: running ? ref : p.to }, f), old = totals(st, { from: prev.from, to: cut }, f); const diff = now.exp - old.exp; let why = null;
  for (const id of new Set([...Object.keys(now.byCat), ...Object.keys(old.byCat)])) { const d = (now.byCat[id] || 0) - (old.byCat[id] || 0); if (Math.sign(d) === Math.sign(diff) && (!why || Math.abs(d) > Math.abs(why.diff))) why = { id, diff: d }; }
  return { prev, running, cut, before: old.exp, diff, same: old.exp > 0 && Math.abs(diff) < old.exp * 0.03, why };
}
// Las barras de Reportes: los seis últimos periodos iguales; en un año, sus meses; en unas fechas elegidas, sus días, semanas o meses.
export function periodBars(p, end = p) {
  if (p.kind === 'year') return Array.from({ length: 12 }, (_, i) => periodOf('month', `${p.from.slice(0, 4)}-${String(i + 1).padStart(2, '0')}-01`));
  if (p.kind !== 'custom') return Array.from({ length: 6 }, (_, i) => shiftPeriod(end, i - 5));
  const n = daysBetween(p.from, p.to) + 1, out = []; const cut = x => ({ ...x, from: x.from < p.from ? p.from : x.from, to: x.to > p.to ? p.to : x.to });
  if (n <= 10) for (let i = 0; i < n; i++) { const d = addDays(p.from, i); out.push({ kind: 'day', from: d, to: d }); }
  else { let x = periodOf(n <= 70 ? 'week' : n <= 370 ? 'month' : 'year', p.from); while (x.from <= p.to && out.length < 24) { out.push(cut(x)); x = shiftPeriod(x, 1); } }
  return out;
}

// ---------- Topes ----------
// budgets[categoría] = { from: { "2027-01": céntimos }, only: { "2027-02": céntimos } }
//   from: desde ese mes en adelante, hasta el siguiente cambio. only: solo ese mes, y después sigue como estaba. 0 = sin tope.
// Así cada mes conserva el suyo. Un número suelto (formato anterior) vale para todos los meses.
const pick = (o, k) => (amountOk(o?.[k]) ? Math.max(0, o[k]) : undefined);
const steps = o => Object.keys(o || {}).filter(k => MONTH.test(k)).sort();
export function limitIn(st, id, mk) {
  const v = st.budgets[id]; if (amountOk(v)) return Math.max(0, v); if (!v || typeof v !== 'object') return 0;
  const once = pick(v.only, mk); return once !== undefined ? once : limitFrom(v, mk);
}
const limitFrom = (v, mk) => (amountOk(v) ? v : pick(v?.from, steps(v?.from).filter(k => k <= mk).at(-1)) || 0);
// Cambia el tope de un mes en adelante (once = false) o solo el de ese mes. Los meses anteriores no se tocan.
export function setLimit(st, id, mk, amount, once = false) {
  const v = st.budgets[id]; const b = amountOk(v) ? { from: { '2000-01': v }, only: {} } : { from: { ...v?.from }, only: { ...v?.only } };
  delete b.only[mk]; if (once) { if (limitFrom(b, mk) !== amount) b.only[mk] = amount; }
  else { delete b.from[mk]; if (limitFrom(b, mk) !== amount) b.from[mk] = amount; }
  if (Object.values(b.from).concat(Object.values(b.only)).some(x => x > 0)) st.budgets[id] = b; else delete st.budgets[id];
}
// Próximo mes, después de `mk`, en que el tope será otro
export function nextLimit(st, id, mk) {
  const v = st.budgets[id]; if (!v || typeof v !== 'object') return null; const now = limitIn(st, id, mk);
  const marks = [...new Set([...steps(v.from), ...steps(v.only), ...steps(v.only).map(k => shiftMonth(k, 1))])].filter(k => k > mk).sort();
  const m = marks.find(k => limitIn(st, id, k) !== now); return m ? { mk: m, limit: limitIn(st, id, m), once: pick(v.only, m) !== undefined } : null;
}
// Primer mes con algún tope, o null
export const firstLimit = st => Object.values(st.budgets).flatMap(v => (amountOk(v) ? [] : [...steps(v?.from), ...steps(v?.only)].filter(k => pick(v.from, k) || pick(v.only, k)))).sort()[0] || null;
// Al unir dos categorías, sus topes se suman mes a mes
export function joinLimits(st, from, to) {
  const a = st.budgets[from], b = st.budgets[to]; if (!a) return; delete st.budgets[from]; if (!b) { st.budgets[to] = a; return; }
  const both = { budgets: { a, b } }, sum = k => limitIn(both, 'a', k) + limitIn(both, 'b', k), out = { from: {}, only: {} };
  for (const k of new Set(['a', 'b'].flatMap(x => (amountOk(both.budgets[x]) ? ['2000-01'] : steps(both.budgets[x].from))))) out.from[k] = limitFrom(a, k) + limitFrom(b, k);
  for (const k of new Set([...steps(a.only), ...steps(b.only)])) out.only[k] = sum(k);
  st.budgets[to] = out;
}
// Gastar justo el tope no es pasarse: 'full' es llegar, 'over' es gastar de más.
export function budgetStatus(st, mk) {
  const { byCat } = monthTotals(st, mk);
  const out = [];
  for (const catId of Object.keys(st.budgets)) {
    const limit = limitIn(st, catId, mk); if (!limit) continue; // ese mes no tenía tope
    const cat = byId(st.categories, catId); if (!cat || cat.archived) continue;
    const spent = byCat[catId] || 0; const pct = spent / limit;
    out.push({ cat, limit, spent, pct, level: spent > limit ? 'over' : spent === limit ? 'full' : pct >= 0.8 ? 'warn' : 'ok' });
  }
  return out.sort((a, b) => b.pct - a.pct);
}

// Deudas: saldo pendiente por persona. Positivo = te debe; negativo = le debes.
export function debtOpen(d) { return d.amount - (d.payments || []).reduce((s, p) => s + p.amount, 0); }
export function peopleBalances(st) {
  const m = new Map();
  for (const d of st.debts) {
    const open = debtOpen(d); if (open <= 0) continue;
    const key = norm(d.person);
    const cur = m.get(key) || { person: d.person, owedToMe: 0, iOwe: 0, debts: [] };
    if (d.direction === 'owed_to_me') cur.owedToMe += open; else cur.iOwe += open;
    cur.debts.push(d); m.set(key, cur);
  }
  return [...m.values()].sort((a, b) => (b.owedToMe - b.iOwe) - (a.owedToMe - a.iOwe));
}

// ---------- A quién le debes y quién te debe ----------
// Cada deuda tiene sus propias reglas (un pago o cuotas, con o sin interés); con quién es no las cambia. Por eso hay una sola lista de
// acreedores y deudores: personas, bancos, cajas y otras entidades se unen por nombre. Las tarjetas son cuentas y entran con su saldo.
export const whoOf = pl => (pl.withKind === 'card' ? '' : pl.person || pl.lender || '');
// Lo que falta de un plan: en uno con intereses, el capital (lo que costaría cancelarlo hoy); en los demás, sus cuotas.
export const planLeft = pl => (isLoan(pl) ? loanLeft(pl) : planRemaining(pl));
const cardPEN = (st, pl, v) => (pl.withKind === 'card' && accCur(st, pl.accountId) === 'USD' ? Math.round(v * usdRate(st)) : v);
// Todo lo pendiente con alguien, en una sola cifra. net > 0 = te debe. `open`: tiene algo sin pagar, aunque el neto sea cero.
export function parties(st) {
  const m = new Map(); const at = (name, entity) => { const k = norm(name); if (!m.has(k)) { const p = inBook(st, name); m.set(k, { name: p?.name || name, phone: phoneOf(st, name), entity: p ? p.kind === 'entity' : entity, debts: [], plans: [], net: 0, next: null }); } return m.get(k); };
  for (const d of st.debts) { const o = debtOpen(d); if (o <= 0) continue; const e = at(d.person, false); e.debts.push(d); e.net += d.direction === 'owed_to_me' ? o : -o; }
  for (const pl of st.plans || []) { const who = whoOf(pl), c = who && nextCuota(st, pl); if (!c) continue; const e = at(who, !pl.person); e.plans.push(pl); e.net += (pl.dir === 'receive' ? 1 : -1) * planLeft(pl); if (!e.next || c.date < e.next) e.next = c.date; }
  return [...m.values()];
}
// Las dos listas de Deudas. Cada quien aparece una sola vez, del lado de su neto: nada se cuenta dos veces.
// Quien tiene deudas en los dos sentidos por el mismo monto queda en "Debo" con cero, porque todavía falta compensarlas.
export function debtSides(st, ref = today()) {
  const pay = [], receive = []; const bal = accountBalances(st);
  for (const a of st.accounts) { if (a.kind !== 'credit' || a.archived) continue; const plans = (st.plans || []).filter(pl => pl.withKind === 'card' && pl.accountId === a.id && nextCuota(st, pl)), ci = creditInfo(st, a, ref);
    const amount = balToPEN(st, a, Math.max(0, -bal[a.id])) + plans.reduce((s, pl) => s + cardPEN(st, pl, planRemaining(pl)), 0); const next = [ci.statement ? ci.due : null, ...plans.map(pl => nextCuota(st, pl).date)].filter(Boolean).sort()[0] || null; pay.push({ kind: 'card', acc: a, name: a.name, amount, plans, next }); }
  for (const e of parties(st)) (e.net > 0 ? receive : pay).push({ kind: 'party', ...e, amount: Math.abs(e.net) });
  for (const pl of st.plans || []) if (pl.withKind !== 'card' && !whoOf(pl) && nextCuota(st, pl)) (pl.dir === 'receive' ? receive : pay).push({ kind: 'plan', name: pl.name, plans: [pl], amount: planLeft(pl), next: nextCuota(st, pl).date });
  const order = l => l.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'es')); const sum = l => l.reduce((s, x) => s + x.amount, 0);
  return { pay: order(pay), receive: order(receive), owe: sum(pay), owed: sum(receive) };
}

// ---------- Personas ----------
// st.people es la libreta: { id, name, phone?, hidden?, kind? }. kind 'entity' es un banco, una caja u otra entidad. Las deudas y cuotas siguen guardando el nombre (así también las escribe
// Claude desde el chat); la libreta se une por nombre, sin mayúsculas ni tildes. Quien ya tiene una deuda o cuota aparece aunque no esté anotado.
// Sin `all` devuelve solo personas visibles: con una entidad no se divide un gasto. `entities` las incluye.
export function peopleList(st, { all = false, entities = all } = {}) {
  const m = new Map();
  for (const p of st.people || []) if (p && typeof p.name === 'string' && p.name.trim() && !m.has(norm(p.name))) m.set(norm(p.name), { name: p.name, phone: phoneIn(p), hidden: !!p.hidden, entity: p.kind === 'entity', uses: 0 });
  const see = (name, entity = false) => { if (typeof name !== 'string' || !name.trim()) return; const k = norm(name); const e = m.get(k) || { name, phone: '', hidden: false, entity, uses: 0 }; e.uses++; m.set(k, e); };
  for (const d of st.debts || []) see(d.person);
  for (const pl of st.plans || []) see(whoOf(pl), !pl.person);
  return [...m.values()].filter(p => (all || !p.hidden) && (entities || !p.entity)).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, 'es'));
}
const phoneIn = p => (p?.phone == null ? '' : parsePhone(p.phone) || '');
const inBook = (st, name) => (st.people || []).find(p => typeof p?.name === 'string' && norm(p.name) === norm(name));
export function phoneOf(st, name) { return phoneIn(inBook(st, name)); }
// Devuelve el nombre como ya está escrito en la app y lo deja guardado para la próxima vez.
export function rememberPerson(st, name, phone, kind) {
  const clean = String(name).replace(/\s+/g, ' ').trim(); let p = inBook(st, clean);
  if (!p) { p = { id: uid(), name: peopleList(st, { all: true }).find(x => norm(x.name) === norm(clean))?.name || clean }; (st.people ||= []).push(p); }
  delete p.hidden;
  if (kind === 'entity') p.kind = 'entity'; else if (kind) delete p.kind;
  if (phone !== undefined) { if (phone) p.phone = phone; else delete p.phone; }
  return p.name;
}
// Cambia el nombre en todos lados. Si el nuevo ya existe, las dos cuentas quedan juntas.
export function renamePerson(st, from, to) {
  const k = norm(from), other = norm(to) !== k ? inBook(st, to) : null; const mine = inBook(st, from); const name = String(to).replace(/\s+/g, ' ').trim();
  for (const list of [st.debts, st.plans, st.txns]) for (const x of list) { if (x.person && norm(x.person) === k) x.person = name; if (x.lender && norm(x.lender) === k) x.lender = name; for (const y of Array.isArray(x.split?.people) ? x.split.people : []) if (y?.person && norm(y.person) === k) y.person = name; }
  if (other) { other.name = name; if (!phoneIn(other) && phoneIn(mine)) other.phone = mine.phone; if (mine) st.people = st.people.filter(p => p !== mine); return name; }
  if (mine) mine.name = name; else st.people.push({ id: uid(), name });
  return name;
}
// Quita a alguien de la libreta. Con historia en la app solo se oculta de las opciones: sus deudas no se tocan.
export function forgetPerson(st, name) {
  const used = (peopleList(st, { all: true }).find(p => norm(p.name) === norm(name))?.uses || 0) > 0;
  if (!used) { st.people = st.people.filter(p => norm(p?.name) !== norm(name)); return; }
  rememberPerson(st, name); inBook(st, name).hidden = true;
}

// ---------- Gastos fijos: solo como sugerencias que confirmas ----------
// Marca un gasto fijo como pagado ese mes. `txnId` dice con qué movimiento, para devolverlo a pendiente si ese movimiento se borra.
export function payRecurring(r, month, txnId) { if (!(r.done ||= []).includes(month)) r.done.push(month); if (txnId) (r.paidWith ||= {})[month] = txnId; }
export function unpayTxn(st, t) {
  for (const pl of st.plans) for (const [i, x] of Object.entries(pl.paid || {})) if (x?.txnId === t.id) delete pl.paid[i];
  let hit = false; for (const r of st.recurring) for (const [m, id] of Object.entries(r.paidWith || {})) if (id === t.id) { hit = true; delete r.paidWith[m]; r.done = (r.done || []).filter(x => x !== m); }
  if (!hit && t.source === 'fijo') { const r = st.recurring.find(x => norm(x.name) === norm(t.note)), m = monthKey(t.date); if (r?.done?.includes(m)) r.done = r.done.filter(x => x !== m); } // los de antes no guardaban cuál fue
}
// ¿Ya está anotado con otro nombre? Un gasto suelto de fechas cercanas con el mismo monto, o uno parecido con una palabra en común.
// Solo propone: quien decide si es el mismo pago es la persona.
export function maybePaid(st, { name, amount, date, type = 'expense', cur = 'PEN' }, ref = today()) {
  const used = new Set(st.plans.flatMap(pl => Object.values(pl.paid || {}).map(x => x?.txnId)).concat(st.recurring.flatMap(r => Object.values(r.paidWith || {}))).filter(Boolean));
  const words = x => new Set(norm(x).split(/[^a-z0-9ñ]+/).filter(w => w.length > 3)); const mine = words(name); const from = addDays(date, -20), to = ref > addDays(date, 25) ? addDays(date, 25) : ref;
  const list = st.txns.filter(t => [].concat(type).includes(t.type) && !used.has(t.id) && t.source !== 'fijo' && t.source !== 'cuotas' && t.date >= from && t.date <= to && accCur(st, t.accountId) === cur).map(t => {
    const near = Math.abs(t.amount - amount) <= amount * 0.15, common = [...words(t.note)].some(w => mine.has(w)); return { t, score: (t.amount === amount ? 2 : 0) + (common && near ? 3 : 0) }; }).filter(x => x.score);
  return list.sort((a, b) => b.score - a.score || Math.abs(daysBetween(date, a.t.date)) - Math.abs(daysBetween(date, b.t.date)))[0]?.t || null;
}
export function recurringDue(st, ref = today()) {
  const mk = monthKey(ref); const day = Number(ref.slice(8, 10));
  const out = [];
  for (const r of st.recurring) {
    if (r.paused) continue;
    for (const m of [shiftMonth(mk, -1), mk]) {
      if (r.startMonth && m < r.startMonth) continue;
      if ((r.done || []).includes(m) || (r.skipped || []).includes(m)) continue;
      const dueDay = Math.min(r.day, daysInMonth(m));
      const isDue = m < mk || dueDay <= day + 3; // aparece 3 días antes
      if (isDue) out.push({ r, month: m, date: `${m}-${String(dueDay).padStart(2, '0')}` });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Detecta posibles gastos fijos en tu historial: misma nota y categoría en 3+ de los últimos 6 meses con monto parecido.
export function detectRecurring(st, ref = today()) {
  const mk = monthKey(ref); const from = shiftMonth(mk, -6);
  const cuotas = new Set((st.plans || []).flatMap(pl => Object.values(pl.paid || {}).map(x => x?.txnId)).filter(Boolean));
  const groups = new Map();
  for (const t of st.txns) {
    if (t.type !== 'expense' || !t.note || t.source === 'cuotas' || cuotas.has(t.id)) continue;
    const m = monthKey(t.date); if (m < from || m >= mk) continue;
    const key = t.categoryId + '|' + norm(t.note);
    const g = groups.get(key) || { note: t.note, categoryId: t.categoryId, accountId: t.accountId, months: new Map() };
    const e = g.months.get(m) || { amount: 0, days: [] }; e.amount += t.amount; e.days.push(Number(t.date.slice(8)));
    g.months.set(m, e); groups.set(key, g);
  }
  // Lo que ya es un gasto fijo o una compra en cuotas no se vuelve a proponer
  const existing = new Set([...st.recurring, ...(st.plans || [])].map(r => r.categoryId + '|' + norm(r.name)));
  const dismissed = new Set(st.dismissedRecurring || []);
  const out = [];
  for (const [key, g] of groups) {
    if (g.months.size < 3 || existing.has(key) || dismissed.has(key)) continue;
    const amts = [...g.months.values()].map(e => e.amount).sort((a, b) => a - b);
    const med = amts[Math.floor(amts.length / 2)];
    const similar = amts.filter(a => Math.abs(a - med) <= Math.max(med * 0.25, 100)).length;
    // Si en un mes se repite muchas veces (ej. pasajes diarios), no es un gasto fijo mensual
    const perMonth = [...g.months.values()].map(e => e.days.length);
    if (similar < 3 || Math.max(...perMonth) > 2) continue;
    const days = [...g.months.values()].flatMap(e => e.days).sort((a, b) => a - b);
    out.push({ key, name: g.note, categoryId: g.categoryId, accountId: g.accountId, amount: med, day: days[Math.floor(days.length / 2)], months: g.months.size });
  }
  return out.sort((a, b) => b.months - a.months || b.amount - a.amount).slice(0, 8);
}

export function addTxn(st, t) {
  const txn = { id: uid(), createdAt: new Date().toISOString(), note: '', ...t };
  st.txns.push(txn); return txn;
}
export function sortTxns(arr) { return arr.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || '')); }

// ---------- Mensaje de deuda por persona ----------
// 100 + 20.5 - 10 = 110.5
// Deuda anterior + entrada - taxi
export function plainNum(cents) { return (Math.abs(cents) / 100).toFixed(2).replace(/\.?0+$/, ''); }
export function openDebtsOf(st, person) {
  const n = norm(person);
  return st.debts.filter(d => norm(d.person) === n && debtOpen(d) > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
}
function debtSource(st, d) { let l = d.note; if (!l && d.txnId) { const t = byId(st.txns, d.txnId); l = t && (t.note || byId(st.categories, t.categoryId)?.name); } return l; }
// Nombre corto de una deuda para usarlo como descripción de su pago
export function debtName(st, d) { return debtSource(st, d) || byId(st.categories, d.categoryId)?.name || 'Préstamo'; }
function debtLabel(st, d) {
  let l = debtSource(st, d);
  if (!l) l = d.direction === 'owed_to_me' ? 'préstamo' : 'lo que te debo';
  if (debtOpen(d) !== d.amount) l += ' (resto)';
  return l.replace(/\s+/g, ' ').trim();
}
export function debtMessage(st, person) {
  const items = openDebtsOf(st, person);
  if (!items.length) return null;
  let nums = '', labels = '', total = 0;
  items.forEach((d, i) => {
    const sign = d.direction === 'owed_to_me' ? 1 : -1; const o = debtOpen(d); total += sign * o;
    const n = plainNum(o), l = debtLabel(st, d);
    if (i === 0) { nums = (sign < 0 ? '-' : '') + n; labels = (sign < 0 ? '- ' : '') + l; }
    else { nums += ` ${sign > 0 ? '+' : '-'} ${n}`; labels += ` ${sign > 0 ? '+' : '-'} ${l}`; }
  });
  if (items.length > 1) nums += ` = ${total < 0 ? '-' : ''}${plainNum(total)}`;
  return { text: `${nums}\n${labels}`, total, count: items.length };
}

// Saldar con una persona: cash > 0 = te pagó; cash < 0 = le pagaste; 0 = se cruzan las deudas.
// Lo que le debías y tenía categoría se registra como tu gasto; lo demás no cuenta como gasto ni ingreso.
// Un pago puede dejar varios movimientos (cada uno va a lo suyo en los reportes): llevan el mismo `group` y en las listas se ven como uno.
export function settlePerson(st, person, cash, accountId, date) {
  const items = openDebtsOf(st, person);
  const owed = items.filter(d => d.direction === 'owed_to_me'), mine = items.filter(d => d.direction !== 'owed_to_me');
  const O = owed.reduce((s, d) => s + debtOpen(d), 0), I = mine.reduce((s, d) => s + debtOpen(d), 0);
  const net = O - I;
  if (cash > 0 && cash > net) throw new Error('Es más de lo que te debe');
  if (cash < 0 && -cash > -net) throw new Error('Es más de lo que le debes');
  // La descripción dice qué fue; con quién va en su propio campo
  const label = list => { const names = [...new Set(list.map(d => debtName(st, d)))]; return names.length > 1 ? `${names[0]} y ${names.length - 1} más` : names[0]; };
  const who = items[0]?.person || person; const made = [], add = t => { const x = addTxn(st, { ...t, date, accountId, person: who, source: 'division' }); made.push(x); return x; };
  const payIOwe = (list, budget) => { // salida de dinero por lo que le debías
    let repay = 0; const repayDebts = [];
    for (const d of list) {
      const amt = Math.min(debtOpen(d), budget); if (amt <= 0) break; budget -= amt;
      if (d.categoryId) { const t = add({ type: 'expense', amount: amt, categoryId: d.categoryId, note: debtName(st, d) }); (d.payments ||= []).push({ date, amount: amt, txnId: t.id }); }
      else { repay += amt; repayDebts.push([d, amt]); }
    }
    if (repay) { const t = add({ type: 'repay', amount: repay, note: label(repayDebts.map(x => x[0])) }); for (const [d, a] of repayDebts) (d.payments ||= []).push({ date, amount: a, txnId: t.id }); }
  };
  const collect = (list, budget) => { // entrada de dinero por lo que te debían
    let got = 0; const parts = [];
    for (const d of list) { const amt = Math.min(debtOpen(d), budget); if (amt <= 0) break; budget -= amt; got += amt; parts.push([d, amt]); }
    if (got) { const t = add({ type: 'reimburse', amount: got, note: label(parts.map(x => x[0])) }); for (const [d, a] of parts) (d.payments ||= []).push({ date, amount: a, txnId: t.id }); }
  };
  if (cash >= 0) { payIOwe(mine, I); collect(owed, cash + I); }
  else { collect(owed, O); payIOwe(mine, -cash + O); }
  if (made.length > 1) { const g = uid(); for (const t of made) t.group = g; }
}
// Pago de una sola deuda. Lo que debías por un gasto tuyo (con categoría) se vuelve gasto al pagarlo; lo demás no es gasto ni ingreso.
export function payDebt(st, d, { amount, accountId, date }) {
  const get = d.direction === 'owed_to_me', cat = !get && byId(st.categories, d.categoryId);
  const t = addTxn(st, { type: get ? 'reimburse' : cat ? 'expense' : 'repay', amount, date, accountId, ...(cat ? { categoryId: cat.id } : {}), note: debtName(st, d), person: d.person, source: 'division' });
  (d.payments ||= []).push({ date, amount, txnId: t.id }); return t;
}
// Lo que falta de la parte de alguien en un gasto dividido pasa a ser gasto tuyo: ese dinero ya salió de tu cuenta y nadie lo devuelve.
export function forgiveSplit(st, d) {
  const t = byId(st.txns, d.txnId), o = debtOpen(d); if (!t?.split) return; t.split.mine += o; t.updatedAt = new Date().toISOString();
  if (d.amount - o > 0) d.amount -= o; else st.debts = st.debts.filter(x => x !== d); if (!st.debts.some(x => x.txnId === t.id)) delete t.split;
}
// Une en una sola fila los movimientos de un mismo pago con alguien. Devuelve la lista en el mismo orden: movimientos sueltos, o
// { group, person, date, accountId, txns, net } (net > 0: entró dinero). Los de antes de la 2.9 no tienen `group`: se reconocen porque
// se guardaron en el mismo instante, con la misma persona, fecha y cuenta, y al menos uno es la devolución o el pago de una deuda.
export function groupTxns(list) {
  const key = t => (!t.person || t.type === 'transfer' ? null : typeof t.group === 'string' ? 'g|' + t.group : t.createdAt && t.source !== 'cuotas' && t.source !== 'fijo' ? ['v', norm(t.person), t.createdAt, t.date, t.accountId].join('|') : null);
  const m = new Map(); for (const t of list) { const k = key(t); if (k) m.has(k) ? m.get(k).push(t) : m.set(k, [t]); }
  const out = [], done = new Set();
  for (const t of list) { const k = key(t), g = k && m.get(k); if (!g || g.length < 2 || !(typeof t.group === 'string' || g.some(x => x.type === 'repay' || x.type === 'reimburse'))) { out.push(t); continue; } if (done.has(k)) continue; done.add(k);
    out.push({ group: k, person: t.person, date: t.date, accountId: t.accountId, txns: g, net: g.reduce((s, x) => s + TYPES[x.type].sign * x.amount, 0) }); }
  return out;
}
// Borra movimientos y deja como estaban las deudas, cuotas y gastos fijos que pagaban
export function removeTxns(st, list) {
  const ids = new Set(list.map(t => t.id)); st.txns = st.txns.filter(t => !ids.has(t.id)); st.debts = st.debts.filter(d => !ids.has(d.txnId));
  for (const d of st.debts) if ((d.payments || []).some(p => ids.has(p.txnId))) d.payments = d.payments.filter(p => !ids.has(p.txnId));
  for (const t of list) unpayTxn(st, t);
  for (const pl of st.plans) if (ids.has(pl.txnId)) { delete pl.txnId; if (pl.counts) pl.counts = 'all'; } // sin la entrada del préstamo, cada cuota cuenta completa
}

// Junta todo lo pendiente con una persona en una sola línea "Deuda anterior" (no mueve dinero).
export function consolidatePerson(st, person, date) {
  const items = openDebtsOf(st, person); if (!items.length) return;
  const net = items.reduce((s, d) => s + (d.direction === 'owed_to_me' ? 1 : -1) * debtOpen(d), 0);
  for (const d of items) (d.payments ||= []).push({ date, amount: debtOpen(d), consolidated: true });
  if (net !== 0) st.debts.push({ id: uid(), person: items[0].person, direction: net > 0 ? 'owed_to_me' : 'i_owe', amount: Math.abs(net), date, note: 'Deuda anterior', payments: [], createdAt: new Date().toISOString() });
}

// ---------- Tarjetas de crédito ----------
// Una tarjeta es una cuenta con kind 'credit'. Su saldo negativo es lo que debes.
// Comprar con ella = gasto en esa cuenta. Pagarla desde el banco = transferencia (no es gasto nuevo).
export function clampDay(mk, day) { return `${mk}-${String(Math.min(day, daysInMonth(mk))).padStart(2, '0')}`; }
// Un ciclo de la tarjeta se identifica por su mes de cierre (AAAA-MM del día de cierre, aunque el cierre real se adelante).
// Es el único lugar que decide las fechas: la tarjeta, los avisos, Deudas y el calendario de cuotas salen de aquí.
//   1. acc.dates[mes] = { close?, due? }: la fecha que publicó el banco para ese mes, corregida a mano. Manda sobre lo demás.
//   2. si la tarjeta se ajusta a días hábiles, el cierre pasa al hábil anterior y el pago al siguiente.
//   3. si no, el día tal cual.
export const cardShifts = acc => acc.shift ?? /\binterbank\b/.test(norm(acc.name)); // Interbank publica esa regla; de otros bancos no se supone
const dueMonth = (acc, mk) => (acc.dueDay > acc.closeDay ? mk : shiftMonth(mk, 1)), closeMonth = (acc, mk) => (acc.dueDay > acc.closeDay ? mk : shiftMonth(mk, -1));
export function cardCycle(acc, mk) {
  const fix = acc.dates?.[mk] || {}, move = cardShifts(acc); const at = (m, day, step) => { const d = clampDay(m, day); return move ? businessDay(d, step) : d; };
  const calc = { close: at(mk, acc.closeDay, -1), due: at(dueMonth(acc, mk), acc.dueDay, 1) };
  return { mk, close: fix.close || calc.close, due: fix.due || calc.due, calc };
}
// El último ciclo ya cerrado en una fecha. Un cierre se puede adelantar al mes anterior, por eso se mira también el mes siguiente.
export function lastCycle(acc, ref = today()) { let mk = shiftMonth(monthKey(ref), 1); while (cardCycle(acc, mk).close > ref) mk = shiftMonth(mk, -1); return cardCycle(acc, mk); }
// Los montos que la persona anotó a mano valen para el ciclo que estaba cerrado ese día. `close` es el cierre con el que se separaron
// (initialClose); los datos anteriores a la 2.10 no lo guardan, y era el día de cierre tal cual.
function anchor(acc) {
  if (!acc.initialDate || !acc.closeDay) return null; let close = acc.initialClose;
  if (!close) { close = clampDay(monthKey(acc.initialDate), acc.closeDay); if (close > acc.initialDate) close = clampDay(shiftMonth(monthKey(acc.initialDate), -1), acc.closeDay); }
  return { mk: lastCycle(acc, acc.initialDate).mk, close };
}
// Corrige las fechas de un ciclo; sin fechas, vuelve a las calculadas. Lo facturado y lo del ciclo que la persona anotó no cambian: solo se cuentan desde el cierre nuevo.
export function setCardDates(st, acc, mk, { close, due } = {}) {
  const was = anchor(acc), { calc } = cardCycle(acc, mk), fix = {}; if (close && close !== calc.close) fix.close = close; if (due && due !== calc.due) fix.due = due;
  const all = { ...acc.dates }; delete all[mk]; if (fix.close || fix.due) all[mk] = fix; if (Object.keys(all).length) acc.dates = all; else delete acc.dates;
  const now = was && lastCycle(acc, acc.initialDate).close; if (!was || now === was.close) return;
  const a = cardSums(st, acc, was.close), b = cardSums(st, acc, now); acc.initialCycle = (acc.initialCycle || 0) + a.le + a.paidAfter - b.le - b.paidAfter; acc.initialClose = now;
}
// Sumas de movimientos de la tarjeta: hasta el cierre, todo, y pagos después del cierre
function cardSums(st, acc, close) {
  let le = 0, all = 0, paidAfter = 0;
  for (const t of st.txns) {
    const into = t.type === 'transfer' ? (t.toAccountId === acc.id ? 1 : t.accountId === acc.id ? -1 : 0) : (t.accountId === acc.id ? TYPES[t.type].sign : 0);
    if (!into) continue;
    const amt = t.type === 'transfer' && into > 0 ? (t.toAmount ?? t.amount) : t.amount;
    all += into * amt;
    if (close && t.date <= close) le += into * amt; else if (into > 0) paidAfter += amt;
  }
  return { le, all, paidAfter };
}
// owed = deuda total; statement = facturado (lo del último estado de cuenta que falta pagar); cycle = consumos del ciclo actual (aún no facturados)
export function creditInfo(st, acc, ref = today()) {
  if (acc.kind !== 'credit') return null;
  const bal = (accountBalances(st)[acc.id]) || 0;
  const owed = Math.max(0, -bal);
  const inCuotas = (st.plans || []).filter(pl => pl.withKind === 'card' && pl.accountId === acc.id).reduce((s, pl) => s + planRemaining(pl), 0);
  const info = { owed, inCuotas, limit: acc.limit || 0, available: acc.limit ? acc.limit - owed - inCuotas : null };
  if (!acc.closeDay || !acc.dueDay) return info;
  const { mk, close, due } = lastCycle(acc, ref), next = cardCycle(acc, shiftMonth(mk, 1)), a = anchor(acc), own = a?.mk === mk;
  const { le, paidAfter } = cardSums(st, acc, own ? a.close : close);
  const cycleStart = own ? (acc.initialCycle || 0) : 0; // consumos del ciclo que anotaste al crear/ajustar
  const balAtClose = (acc.initial || 0) + cycleStart + le;
  const statement = Math.max(0, -balAtClose - paidAfter);
  const cycle = Math.max(0, owed - statement);
  const daysLeft = Math.round((new Date(due + 'T12:00') - new Date(ref + 'T12:00')) / 864e5);
  return { ...info, close, due, statement, cycle, daysLeft, nextClose: next.close, nextDue: next.due };
}
// Ajusta la tarjeta para que hoy muestre: facturado = billed y ciclo actual = cycle (sin tocar el historial)
export function setCardDebt(st, acc, billed, cycle, ref = today()) {
  const last = acc.closeDay ? lastCycle(acc, ref) : null, { all, le, paidAfter } = cardSums(st, acc, last?.close);
  acc.initial = -(billed + cycle) - all;
  if (acc.closeDay) { acc.initialDate = ref; acc.initialCycle = cycle + (all - le) - paidAfter; acc.initialClose = last.close; }
  else for (const k of ['initialDate', 'initialCycle', 'initialClose', 'dates']) delete acc[k];
}
export function creditAlerts(st, ref = today()) {
  return st.accounts.filter(a => a.kind === 'credit' && !a.archived).map(a => ({ acc: a, ...creditInfo(st, a, ref) }))
    .filter(c => c.statement > 0 && c.daysLeft !== undefined && c.daysLeft <= 7);
}

// ---------- Compras en cuotas (con banco/tarjeta o con personas) ----------
// plan: { id, name, dir: 'pay' (tú pagas) | 'receive' (te pagan), withKind: 'card' | 'person' | 'loan' (con capital e intereses), accountId (tarjeta), person (con quién),
//         n, per (cuota en céntimos), firstDate, categoryId, paid: { [i]: { date, txnId?, before? } } }
// firstDate de una compra con tarjeta guarda el día de pago tal cual (sin ajustar): así cada cuota sigue la fecha real de su mes.
// Si la persona eligió otro día, ese día se respeta.
export function cuotaDate(st, pl, i) { // i desde 0
  const mk = shiftMonth(monthKey(pl.firstDate), i), day = Number(pl.firstDate.slice(8, 10)), acc = pl.withKind === 'card' ? byId(st.accounts, pl.accountId) : null;
  if (acc?.dueDay && acc.closeDay && pl.firstDate === clampDay(monthKey(pl.firstDate), acc.dueDay)) return cardCycle(acc, closeMonth(acc, mk)).due;
  return clampDay(mk, day);
}
// Lo contrario: la fecha que se ve en pantalla, tal como se guarda en firstDate
export function planFirst(acc, date) {
  if (acc?.kind !== 'credit' || !acc.closeDay || !acc.dueDay) return date;
  for (const n of [0, -1, -2, 1]) { const mk = shiftMonth(monthKey(date), n); if (cardCycle(acc, mk).due === date) return clampDay(dueMonth(acc, mk), acc.dueDay); } return date;
}
const cuotas = pl => Array.from({ length: pl.n }, (_, i) => ({ i, amount: i === pl.n - 1 && pl.lastPer ? pl.lastPer : pl.per, paid: !!(pl.paid || {})[i] }));
export function planCuotas(st, pl) { return cuotas(pl).map(c => ({ ...c, date: cuotaDate(st, pl, c.i) })); }
export const planTotal = pl => cuotas(pl).reduce((s, c) => s + c.amount, 0);
export function planRemaining(pl) { return cuotas(pl).filter(c => !c.paid).reduce((s, c) => s + c.amount, 0); }
export function planPaidCount(pl) { return cuotas(pl).filter(c => c.paid).length; }
export const nextCuota = (st, pl) => planCuotas(st, pl).find(c => !c.paid) || null;
// Reparte un total en n cuotas; la última lleva la diferencia de céntimos
export function splitTotal(total, n) { const per = Math.round(total / n), last = total - per * (n - 1); return last === per ? { per } : { per, lastPer: last }; }
// Cuándo te cobran la primera cuota de algo comprado ese día: en el pago que sigue al próximo cierre de la tarjeta, o un mes después
export function firstCuotaDate(acc, date) {
  if (acc?.kind !== 'credit' || !acc.closeDay || !acc.dueDay) return clampDay(shiftMonth(monthKey(date), 1), Number(date.slice(8)));
  let mk = shiftMonth(monthKey(date), -1); while (cardCycle(acc, mk).close < date) mk = shiftMonth(mk, 1); return cardCycle(acc, mk).due;
}
// De qué cuota es un movimiento ya registrado
export function cuotaOf(st, txnId) { for (const pl of st.plans || []) for (const [i, x] of Object.entries(pl.paid || {})) if (x?.txnId === txnId) return { pl, i: Number(i) }; return null; }
// ¿Lo que se está anotando es una cuota o un gasto fijo que falta pagar? Se reconoce por el nombre. Así no queda repetido en Avisos.
export function pendingFor(st, note, type, date) {
  // "Laptop", "Cuota 6 de laptop" o "Pago laptop" son la cuota; "Funda laptop" es otro gasto
  const bare = x => norm(x).replace(/\b(cuota|cuotas|pago|pague|mensualidad)\b|\b\d+\s*(\/|de)\s*\d+\b|\b\d+\b/g, ' ').replace(/^\s*(de|del|la|el)\s+/g, ' ').replace(/^\s*(de|del|la|el)\s+/g, ' ').replace(/\s+/g, ' ').trim();
  const k = norm(note), kb = bare(note); const named = name => { const n = norm(name); return !!n && (k === n || (!!kb && kb === bare(name))); };
  for (const pl of st.plans || []) { if ((pl.dir === 'receive') !== (type === 'income') || !named(pl.name)) continue; const c = nextCuota(st, pl); if (c && c.date <= addDays(date, 25)) return { plan: pl.id, i: c.i }; }
  if (type !== 'expense') return null;
  const mk = monthKey(date); const free = (r, m) => !(r.startMonth && m < r.startMonth) && !(r.done || []).includes(m) && !(r.skipped || []).includes(m);
  for (const r of st.recurring || []) if (!r.paused && named(r.name)) { const late = recurringDue(st, date).find(d => d.r === r); if (late) return { rec: r.id, month: late.month }; if (free(r, mk)) return { rec: r.id, month: mk }; }
  return null;
}
export function planLabel(pl) { const w = whoOf(pl); return w ? `${pl.name} · ${w}` : pl.name; }
// Cuotas pendientes que ya tocan (o tocan en 3 días): la más antigua sin pagar de cada plan
export function cuotasDue(st, ref = today()) {
  const lim = addDays(ref, 3); const out = [];
  for (const pl of st.plans || []) {
    const c = nextCuota(st, pl);
    if (c && c.date <= lim) out.push({ pl, ...c });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
// Calendario de cuotas: todas las que faltan, con quien sea, por mes. Lo vencido va en el mes actual, porque toca pagarlo ahora.
export function cuotasByMonth(st, dir = 'pay', ref = today()) {
  const start = monthKey(ref), m = new Map();
  for (const pl of st.plans || []) if ((pl.dir === 'receive') === (dir === 'receive')) for (const c of planCuotas(st, pl)) { if (c.paid) continue; let mk = monthKey(c.date); if (mk < start) mk = start;
    const e = m.get(mk) || { mk, total: 0, items: [] }; e.total += cardPEN(st, pl, c.amount); e.items.push({ pl, ...c }); m.set(mk, e); }
  const out = [...m.values()].sort((x, y) => x.mk.localeCompare(y.mk)); for (const e of out) e.items.sort((x, y) => x.date.localeCompare(y.date) || y.amount - x.amount); return out;
}
// Compromisos por mes (próximos meses): lo que pagarás y lo que te pagarán en cuotas
export function commitments(st, months = 6, ref = today()) {
  const at = dir => new Map(cuotasByMonth(st, dir, ref).map(x => [x.mk, x.total])), pay = at('pay'), receive = at('receive'), start = monthKey(ref);
  return Array.from({ length: months }, (_, k) => shiftMonth(start, k)).map(mk => ({ mk, pay: pay.get(mk) || 0, receive: receive.get(mk) || 0 }));
}
// Cuenta con la que se pagó la última cuota: la próxima se registra igual, sin preguntar
export function planAccount(st, pl) {
  if (pl.withKind === 'card') return pl.accountId;
  const last = Object.entries(pl.paid || {}).filter(([, x]) => x?.txnId).sort((a, b) => b[0] - a[0]).map(([, x]) => byId(st.txns, x.txnId)).find(Boolean);
  const a = last && byId(st.accounts, last.accountId); return a && !a.archived ? a.id : null;
}
// Deja un movimiento como el pago de esa cuota: qué parte es gasto o ingreso y qué parte es lo prestado que vuelve
export function asCuota(st, pl, i, t) {
  const capital = loanCapital(pl, i, t.amount), all = capital >= t.amount, get = pl.dir === 'receive';
  delete t.capital; if (get ? !isLoan(pl) || all : all) { t.type = get ? 'reimburse' : 'repay'; delete t.categoryId; }
  else { t.type = get ? 'income' : 'expense'; if (get || !t.categoryId) t.categoryId = pl.categoryId; if (capital) t.capital = capital; }
  if (whoOf(pl)) t.person = whoOf(pl); t.source = 'cuotas'; (pl.paid ||= {})[i] = { date: t.date, txnId: t.id }; return t;
}
export function payCuota(st, pl, i, { amount, accountId, date }) {
  const acc = pl.withKind === 'card' ? pl.accountId : accountId;
  return asCuota(st, pl, i, addTxn(st, { type: 'expense', amount, date, accountId: acc, categoryId: pl.categoryId, note: pl.name, ...(accCur(st, acc) === 'USD' ? { rate: usdRate(st) } : {}) })); // qué cuota es se ve en Cuotas
}

// ---------- Préstamos ----------
// Una deuda con capital e intereses es un plan con withKind 'loan': { principal (lo prestado), n, per (cuota completa), counts: 'all' | 'interest' }.
// Sirve en los dos sentidos y con cualquiera. Sin intereses se usa solo si el dinero entró a una cuenta: entonces devolverlo no es gasto.
// Con el monto, la cuota y el número de cuotas se halla la tasa mensual que las iguala: incluye intereses, seguros y comisiones (por eso es costo total, TCEA).
export const isLoan = pl => pl.withKind === 'loan';
const present = (i, per, n) => (i < 1e-9 ? per * n : per * (1 - (1 + i) ** -n) / i);
export function loanRate(principal, per, n) { // null: las cuotas no alcanzan a devolver el préstamo
  if (!(principal > 0 && per > 0 && n >= 1) || per * n < principal) return null; if (per * n === principal) return 0;
  let lo = 0, hi = 1; while (present(hi, per, n) > principal && hi < 1e6) hi *= 2;
  for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2; present(mid, per, n) > principal ? lo = mid : hi = mid; } return (lo + hi) / 2;
}
export const yearly = i => (1 + i) ** 12 - 1; // tasa mensual a efectiva anual
export function loanPer(principal, tea, n) { const i = (1 + tea) ** (1 / 12) - 1; return Math.round(i < 1e-9 ? principal / n : principal * i / (1 - (1 + i) ** -n)); }
// Cada cuota separada en costo (intereses y cargos) y capital, con el capital que falta después de pagarla. Todo en céntimos: el capital suma exacto lo prestado.
export function loanTable(pl) {
  const cs = cuotas(pl); if (planTotal(pl) === pl.principal) { let left = pl.principal; return cs.map(c => ({ i: c.i, cost: 0, capital: c.amount, left: left -= c.amount })); }
  const i = loanRate(pl.principal, pl.per, pl.n) || 0; let left = pl.principal; const out = [];
  for (let k = 0; k < pl.n; k++) { let cost = Math.min(pl.per, Math.round(left * i)); let capital = pl.per - cost; if (k === pl.n - 1 || capital > left) { capital = left; cost = Math.max(0, pl.per - capital); } left -= capital; out.push({ i: k, cost, capital, left }); }
  return out;
}
export const loanLeft = pl => loanTable(pl).filter(c => !(pl.paid || {})[c.i]).reduce((s, c) => s + c.capital, 0);
export const loanCost = pl => loanTable(pl).reduce((s, c) => s + c.cost, 0);
// Parte de una cuota que es solo lo prestado. Si te la pagan a ti, siempre; si la pagas tú, solo cuando el dinero entró a una de tus cuentas y lo que compraste con él ya se contó
export const loanCapital = (pl, i, amount) => (isLoan(pl) && (pl.dir === 'receive' || pl.counts === 'interest') ? Math.min(amount, Math.max(0, amount - loanTable(pl)[i].cost)) : 0);

// ---------- Metas de ahorro ----------
// goal: { id, name, target, deadline?, accountId? (si el ahorro está en una cuenta), entries: [{date, amount}] }
export function goalSaved(st, g) {
  if (g.accountId) { const a = byId(st.accounts, g.accountId); return a ? Math.max(0, balToPEN(st, a, accountBalances(st)[g.accountId] || 0)) : 0; }
  return (g.entries || []).reduce((s, e) => s + e.amount, 0);
}
export function goalInfo(st, g, ref = today()) {
  const saved = goalSaved(st, g); const left = Math.max(0, g.target - saved);
  let perMonth = null, monthsLeft = null;
  if (g.deadline && left > 0) {
    const [y1, m1] = ref.split('-').map(Number), [y2, m2] = g.deadline.split('-').map(Number);
    monthsLeft = Math.max(1, (y2 - y1) * 12 + (m2 - m1)); perMonth = Math.ceil(left / monthsLeft);
  }
  return { saved, left, pct: g.target ? Math.min(1, saved / g.target) : 0, perMonth, monthsLeft, done: saved >= g.target };
}

export function investInfo(acc) {
  const hs = acc.holdings || []; const invested = hs.reduce((s, x) => s + (x.invested || 0), 0), value = hs.reduce((s, x) => s + (x.value || 0), 0);
  return { invested, value, gain: value - invested, pct: invested ? (value - invested) / invested : 0 };
}

// ---------- Rutas: origen y destino ----------
// "Taxi casa a trabajo", "Pasaje casa a Miraflores": la primera palabra dice en qué, y lo demás de dónde a dónde.
export function parseRoute(note) {
  const m = String(note || '').replace(/\s+/g, ' ').trim().match(/^(\S+)(?: (.+?))? a (.+)$/i); if (!m || /^regreso\b/i.test(m[2] || '')) return null;
  return { by: m[1], from: m[2] || '', to: m[3] };
}
export const isRide = c => !!c && /^(transporte|taxi|pasajes|movilidad)$/.test(norm(c.name));
// Tus lugares, del más al menos usado. `from`: solo los destinos de ese origen van primero.
export function places(st, from = null) {
  const rides = new Set(st.categories.filter(isRide).map(c => c.id)); const m = new Map();
  const add = (name, w) => { if (!name) return; const k = norm(name); const e = m.get(k) || { name, n: 0, w: 0 }; e.n++; e.w += w; m.set(k, e); };
  for (const t of st.txns) { if (t.type !== 'expense' || !rides.has(t.categoryId)) continue; const r = parseRoute(t.note); if (!r) continue;
    if (from === null) { add(r.from, 1); add(r.to, 0.5); } else { add(r.to, norm(r.from) === norm(from) ? 100 : 1); add(r.from, norm(r.to) === norm(from) ? 50 : 0.5); } }
  return [...m.values()].filter(e => from === null || norm(e.name) !== norm(from)).sort((a, b) => b.w - a.w || b.n - a.n).map(e => e.name);
}
