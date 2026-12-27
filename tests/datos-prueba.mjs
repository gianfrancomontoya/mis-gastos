// Un estado inventado que usa TODO lo que la app sabe guardar, para comprobar que nada se pierde al moverlo.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ } from './entorno.mjs';
const mod = f => import(pathToFileURL(path.join(RAIZ, 'js', f)).href);

export async function estadoCompleto() {
  const { demoState } = await mod('demo.js'); const m = await mod('model.js'); const io = await mod('io.js'); const u = await mod('util.js');
  const st = m.upgrade(demoState());
  const cat = n => m.findCategory(st, n, 'expense').id; const [ef, yape] = st.accounts; const usd = st.accounts.find(a => a.name === 'Ahorro dólares');
  const visa = st.accounts.find(a => a.kind === 'credit');
  // Todos los tipos de movimiento, texto difícil, divisiones, cambio de moneda
  io.applyPaste(st, io.parsePaste(st, [
    'hoy | gasto | 90 | Restaurante | Yape | Cena "La Ñusta", piso 2; ñandú 🍜 | dividir: Persona A 30, Persona B 30',
    'ayer | transferencia | 100 | Efectivo > Yape | Recarga', 'ayer | transferencia | 50 | Ahorro dólares > Tarjeta de débito | Cambio | recibí 186',
    '2026-11-30 | me debe | 120.50 | Persona A | préstamo de prueba', '2026-11-30 | le debo | 15 | Persona B | entrada de prueba',
    'hoy | gasto | 10 | Categoría nueva | Cuenta nueva | crea ambas'].join('\n')));
  m.addTxn(st, { type: 'lend', amount: 5000, date: u.today(), accountId: ef.id, note: 'préstamo', person: 'Persona A' });
  m.settlePerson(st, 'Persona A', 2000, yape.id, u.today()); m.settlePerson(st, 'Persona B', 0, ef.id, u.today());
  m.addTxn(st, { type: 'repay', amount: 700, date: u.today(), accountId: ef.id, note: 'pago deuda' });
  m.consolidatePerson(st, 'Persona A', u.today());
  m.payCuota(st, st.plans[0], 5, { amount: st.plans[0].per, date: u.today() }); m.setCardDebt(st, visa, 45000, 12000);
  st.plans.push({ id: u.uid(), dir: 'receive', withKind: 'person', person: 'Persona A', name: 'Bici', n: 3, per: 10000, lastPer: 9999, firstDate: u.today(), paid: {} });
  const mo = { id: u.uid(), dir: 'receive', withKind: 'loan', person: 'Persona B', name: 'Préstamo dado', principal: 60000, n: 6, per: 11000, firstDate: '2026-11-15', categoryId: m.findCategory(st, 'Otros ingresos', 'income').id, counts: 'interest', paid: {} }; st.plans.push(mo); m.payCuota(st, mo, 0, { amount: 11000, accountId: yape.id, date: u.today() });
  m.rememberPerson(st, 'Financiera inventada', '', 'entity'); st.settings.readAlerts = ['cuota|x|1'];
  st.goals.push({ id: u.uid(), name: 'Meta en cuenta', target: 500000, accountId: usd.id });
  st.categories.find(c => c.name === 'Mascotas').archived = true; st.categories.find(c => c.name === 'Taxi').glyph = 'car';
  st.dismissedRecurring.push(cat('Taxi') + '|taxi'); st.recurring[0].done.push('2026-11'); st.recurring[0].paused = true;
  m.rememberPerson(st, 'Persona A', '+12025550187'); st.people.push({ id: u.uid(), name: 'Persona C', hidden: true }); st.settings.seenAlerts = ['tope|x|1|2026-11'];
  st.settings.lockMinutes = 10; st.settings.backupEveryDays = 14;
  return JSON.parse(JSON.stringify(st));
}
// Lo que la app calcula y muestra: si esto coincide, los números son los mismos.
export async function resumen(st) {
  const m = await mod('model.js'); const meses = [...new Set(st.txns.map(t => t.date.slice(0, 7)))].sort();
  return { saldos: m.accountBalances(st), meses: meses.map(k => [k, m.monthTotals(st, k)]), personas: m.peopleBalances(st).map(p => [p.person, p.owedToMe, p.iOwe]), libreta: m.peopleList(st, { all: true, entities: true }), deudas: m.debtSides ? (({ pay, receive, owe, owed }) => [owe, owed, [...pay, ...receive].map(x => [x.name, x.amount])])(m.debtSides(st)) : null,
    presupuestos: meses.map(k => m.budgetStatus(st, k).map(b => [b.cat.name, b.limit, b.spent])), tarjetas: st.accounts.filter(a => a.kind === 'credit').map(a => m.creditInfo(st, a)),
    compromisos: m.commitments(st), metas: st.goals.map(g => m.goalInfo(st, g)), inversiones: st.accounts.filter(a => a.kind === 'invest').map(m.investInfo) };
}
// Reparte un estado en documentos, como lo guarda la app dentro de Claude (ver DATOS.md)
export function aDocumentos(st, base = 'data/users/prueba/mg') {
  const docs = {}; const { txns, debts, ...cfg } = st; docs[base] = cfg;
  const pon = (c, k, x) => { const { id, ...r } = x; ((docs[`${base}/${c}/${k}`] ||= { items: {} }).items)[id] = r; };
  txns.forEach(t => pon('txns', t.date.slice(0, 7), t)); debts.forEach(d => pon('debts', d.date.slice(0, 4), d)); return docs;
}
export function desdeDocumentos(docs, base = 'data/users/prueba/mg') {
  const st = { ...docs[base], txns: [], debts: [] };
  for (const [p, d] of Object.entries(docs)) for (const c of ['txns', 'debts']) if (p.startsWith(`${base}/${c}/`)) for (const [id, x] of Object.entries(d.items)) st[c].push({ ...x, id });
  return st;
}
// Compara sin importar el orden de la lista ni la fecha del último respaldo (cambia al exportar)
export function comparable(st) {
  const { lock, ...x } = JSON.parse(JSON.stringify(st)); const s = { ...x.settings }; delete s.lastBackupAt; x.settings = s;
  for (const k of ['txns', 'debts']) x[k].sort((a, b) => a.id.localeCompare(b.id)); return x;
}
