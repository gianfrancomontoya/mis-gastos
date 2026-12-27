// Modo demostración (?demo=1): datos inventados, solo en memoria. No lee ni escribe tu bóveda.
import { uid, today, addDays, monthKey, shiftMonth } from './util.js';
import { newState, findCategory, addTxn, settlePerson, payCuota } from './model.js';
export function demoState() {
  const st = newState(); st.settings.usdRate = 3.75; st.settings.balancesSet = true; st.settings.lastBackupAt = new Date().toISOString();
  const [ef, yape, deb] = st.accounts; ef.initial = 480000; yape.initial = 160000; deb.initial = 250000;
  const usd = { id: uid(), name: 'Ahorro dólares', currency: 'USD', initial: 120000, color: '#5e81ac' };
  const visa = { id: uid(), name: 'Visa Oro', kind: 'credit', initial: -85000, limit: 600000, closeDay: 15, dueDay: 5, shift: true, color: '#e76f51' };
  st.accounts.push(usd, visa);
  let rnd = 7; const r = () => (rnd = (rnd * 9301 + 49297) % 233280) / 233280;
  const C = n => findCategory(st, n, 'expense').id;
  const items = [['Comida', ['Pan', 'Mercado', 'Leche', 'Frutas'], 300, 4000], ['Transporte', ['Pasaje casa a trabajo', 'Pasaje trabajo a casa', 'Pasaje casa a gimnasio'], 150, 600], ['Taxi', ['Taxi casa a centro', 'Taxi centro a casa', 'Taxi trabajo a casa'], 800, 2800],
    ['Restaurante', ['Menú', 'Almuerzo', 'Cena con amigos'], 1200, 9000], ['Entretenimiento', ['Cine', 'Netflix'], 2000, 6000], ['Salud', ['Farmacia'], 1500, 8000]];
  const t0 = today();
  for (let d = 0; d < 110; d++) {
    const date = addDays(t0, -d);
    for (let k = 0; k < 2; k++) { const [cat, notes, lo, hi] = items[Math.floor(r() * items.length)]; addTxn(st, { type: 'expense', amount: Math.round(lo + r() * (hi - lo)), date, accountId: r() < 0.6 ? ef.id : r() < 0.5 ? yape.id : visa.id, categoryId: C(cat), note: notes[Math.floor(r() * notes.length)], source: 'demo' }); }
  }
  for (let m = 0; m < 4; m++) addTxn(st, { type: 'income', amount: 420000, date: `${shiftMonth(monthKey(t0), -m)}-01`, accountId: deb.id, categoryId: findCategory(st, 'Sueldo', 'income').id, note: 'Sueldo', source: 'demo' });
  addTxn(st, { type: 'expense', amount: 1599, rate: 3.75, date: addDays(t0, -3), accountId: usd.id, categoryId: C('Entretenimiento'), note: 'Suscripción', source: 'demo' });
  const cena = addTxn(st, { type: 'expense', amount: 9000, date: t0, accountId: visa.id, categoryId: C('Restaurante'), note: 'Pizza con Luis y Ana', source: 'demo', split: { mine: 3000 } });
  // Un tope pasado, uno justo en el límite y uno con espacio
  const mk0 = monthKey(t0), gastado = n => st.txns.filter(t => t.type === 'expense' && t.categoryId === C(n) && monthKey(t.date) === mk0).reduce((a, t) => a + (t.split ? t.split.mine : t.amount), 0);
  addTxn(st, { type: 'expense', amount: 5000, date: t0, accountId: yape.id, categoryId: C('Servicios'), note: 'Recibo de luz', source: 'demo' });
  addTxn(st, { type: 'expense', amount: 9900, date: addDays(t0, -1), accountId: deb.id, categoryId: C('Servicios'), note: 'Recibo del wifi', source: 'demo' });
  // Y los tres casos de un tope que cambia: solo un mes, desde un mes y un mes pasado con el suyo
  const mes = n => shiftMonth(mk0, n), tope = (n, from, only = {}) => { st.budgets[C(n)] = { from, only }; };
  tope('Restaurante', { [mes(-2)]: 60000, [mk0]: Math.max(1000, gastado('Restaurante') - 2450) }, { [mes(1)]: 70000 });
  tope('Servicios', { [mk0]: gastado('Servicios') }); tope('Comida', { [mes(-2)]: 20000, [mk0]: 45000, [mes(1)]: 40000 });
  // Los números 555-01xx no son de nadie: están reservados para ejemplos
  st.people.push({ id: uid(), name: 'Ana', phone: '+12025550123' }, { id: uid(), name: 'Luis', phone: '+12025550148' }, { id: uid(), name: 'Rosa' }, { id: uid(), name: 'Pedro' }, { id: uid(), name: 'Caja inventada', kind: 'entity' });
  st.debts.push({ id: uid(), person: 'Ana', direction: 'owed_to_me', amount: 10000, date: addDays(t0, -20), note: 'Deuda anterior', payments: [] },
    { id: uid(), person: 'Ana', direction: 'owed_to_me', amount: 2050, date: addDays(t0, -6), note: 'entrada', payments: [] },
    { id: uid(), person: 'Ana', direction: 'i_owe', amount: 1000, date: addDays(t0, -4), note: 'taxi', categoryId: C('Taxi'), payments: [] },
    { id: uid(), person: 'Luis', direction: 'owed_to_me', amount: 3000, date: addDays(t0, -2), note: 'Cena cumple', payments: [] },
    ...['Ana', 'Luis'].map(person => ({ id: uid(), person, direction: 'owed_to_me', amount: 3000, date: t0, note: cena.note, txnId: cena.id, payments: [] })));
  st.plans.push({ id: uid(), dir: 'pay', withKind: 'card', accountId: visa.id, name: 'Laptop', n: 12, per: 50417, firstDate: `${shiftMonth(monthKey(t0), -5)}-05`, categoryId: C('Casa'), paid: { 0: { before: true }, 1: { before: true }, 2: { before: true }, 3: { before: true }, 4: { before: true } } },
    { id: uid(), dir: 'pay', withKind: 'person', person: 'Rosa', name: 'Celular', n: 6, per: 15000, firstDate: addDays(t0, -2), categoryId: C('Comunicaciones'), paid: {} });
  // Un préstamo en marcha, y un pago de internet anotado con otro nombre: el aviso debe preguntar si es el mismo
  st.plans.push({ id: uid(), dir: 'pay', withKind: 'loan', name: 'Préstamo personal', person: 'Banco inventado', principal: 1000000, n: 24, per: 54000, counts: 'all', firstDate: `${shiftMonth(monthKey(t0), -6)}-10`, categoryId: C('Otros'), paid: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i, { before: true }])), createdAt: new Date().toISOString() });
  st.people.push({ id: uid(), name: 'Banco inventado', kind: 'entity' });
  // Me deben con intereses y en cuotas; y debo a una caja un solo pago con intereses
  const moto = { id: uid(), dir: 'receive', withKind: 'loan', name: 'Arreglo de moto', person: 'Luis', principal: 60000, n: 6, per: 11000, counts: 'interest', firstDate: addDays(t0, -28), categoryId: findCategory(st, 'Otros ingresos', 'income').id, paid: {}, createdAt: new Date().toISOString() }; st.plans.push(moto);
  payCuota(st, moto, 0, { amount: 11000, accountId: yape.id, date: addDays(t0, -28) });
  st.plans.push({ id: uid(), dir: 'pay', withKind: 'loan', name: 'Adelanto', person: 'Caja inventada', principal: 40000, n: 1, per: 43000, counts: 'all', firstDate: addDays(t0, 12), categoryId: C('Otros'), paid: {}, createdAt: new Date().toISOString() });
  // Una cuenta saldada con deudas en los dos sentidos: tres movimientos que se ven como un solo pago
  const pd = (direction, amount, note, cat) => st.debts.push({ id: uid(), person: 'Pedro', direction, amount, date: addDays(t0, -9), note, ...(cat ? { categoryId: C(cat) } : {}), payments: [] });
  pd('i_owe', 2600, 'Entrada cine', 'Entretenimiento'); pd('i_owe', 2600, 'Entrada cine de Rosa'); pd('owed_to_me', 1800, 'Menú'); settlePerson(st, 'Pedro', -3400, yape.id, addDays(t0, -1));
  st.goals.push({ id: uid(), name: 'Fondo de emergencia', target: 1000000, deadline: `${shiftMonth(monthKey(t0), 8)}-28`, entries: [{ date: t0, amount: 230000 }] });
  st.recurring.push({ id: uid(), name: 'Internet', amount: 9900, categoryId: C('Servicios'), accountId: deb.id, day: Math.max(1, Number(t0.slice(8)) - 1), startMonth: monthKey(t0), done: [], skipped: [] });
  st.accounts.push({ id: uid(), name: 'Acciones', kind: 'invest', currency: 'USD', initial: 0, color: '#6d597a',
    holdings: [{ id: uid(), name: 'S&P 500 (VOO)', invested: 200000, value: 231050, updatedAt: t0 }, { id: uid(), name: 'Apple', invested: 50000, value: 46210, updatedAt: t0 }] });
  return st;
}
