// Importación (Monefy, texto de Claude) y exportación CSV.
import { parseAmount, validIso, today, addDays, norm, isoDate } from './util.js';
import { findCategory, findAccount, ensureCategory, ensureAccount, addTxn, byId, countedAmount, looksLikeNumber, rememberPerson } from './model.js';
import { uid } from './util.js';

export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

const dupKey = (date, type, amount, cat, acc) => [date, type, amount, norm(cat), norm(acc)].join('|');

// ---------- Monefy ----------
export function parseMonefy(text) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('El archivo está vacío.');
  const head = rows[0].map(x => norm(x.replace(/^\uFEFF/, '')));
  const col = name => head.indexOf(name);
  // También acepta el CSV que exporta esta misma app (fecha, tipo, cuenta, categoria, monto, nota)
  if (col('fecha') >= 0 && col('tipo') >= 0 && col('monto') >= 0) {
    const iF = col('fecha'), iT = col('tipo'), iC = col('cuenta'), iK = col('categoria'), iM = col('monto'), iN = col('nota');
    const out = [], errors = [];
    rows.slice(1).forEach((r, i) => {
      const date = (r[iF] || '').trim(), tipo = norm(r[iT]), amt = parseAmount((r[iM] || '').trim());
      if (!r.join('').trim()) return;
      if (tipo !== 'gasto' && tipo !== 'ingreso') { errors.push(`Fila ${i + 2}: ${r[iT]} omitido (solo gastos e ingresos)`); return; }
      if (!validIso(date) || !amt || !(r[iK] || '').trim() || !(r[iC] || '').trim()) { errors.push(`Fila ${i + 2}: no se pudo leer`); return; }
      out.push({ date, type: tipo === 'gasto' ? 'expense' : 'income', amount: Math.abs(amt), cat: r[iK].trim(), acc: r[iC].trim(), note: (iN >= 0 ? r[iN] || '' : '').trim() });
    });
    return { rows: out, errors, currencies: [] };
  }
  const iDate = col('date'), iAcc = col('account'), iCat = col('category'), iAmt = col('amount');
  const iCur = col('currency'), iDesc = head.lastIndexOf('description');
  if (iDate < 0 || iAcc < 0 || iCat < 0 || iAmt < 0) throw new Error('No parece un CSV exportado de Monefy (faltan columnas date, account, category o amount).');
  const body = rows.slice(1);
  // Formato de fecha: d/m/aaaa (por defecto), m/d/aaaa o aaaa-mm-dd
  let order = 'dmy';
  for (const r of body) { const p = (r[iDate] || '').split('/'); if (p.length === 3) { if (+p[1] > 12) { order = 'mdy'; break; } if (+p[0] > 12) break; } }
  const out = [], errors = [], currencies = new Set();
  body.forEach((r, i) => {
    const raw = (r[iDate] || '').trim(); let date = null;
    if (/^\d{4}-\d{1,2}-\d{1,2}/.test(raw)) { const [y, m, d] = raw.slice(0, 10).split('-').map(Number); date = isoDate(new Date(y, m - 1, d)); }
    else { const p = raw.split('/').map(Number); if (p.length === 3) { const [d, m] = order === 'dmy' ? [p[0], p[1]] : [p[1], p[0]]; date = `${p[2]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; } }
    const amt = parseAmount((r[iAmt] || '').trim());
    const cat = (r[iCat] || '').trim(), acc = (r[iAcc] || '').trim();
    if (!date || !validIso(date) || amt === null || amt === 0 || !cat || !acc) { errors.push(`Fila ${i + 2}: no se pudo leer`); return; }
    if (iCur >= 0 && r[iCur]) currencies.add(r[iCur].trim());
    // Transferencias de Monefy (categorías tipo "To 'Cuenta'") se omiten
    if (/^(to|from|a|de) '.*'$/i.test(cat)) { errors.push(`Fila ${i + 2}: transferencia omitida`); return; }
    out.push({ date, type: amt < 0 ? 'expense' : 'income', amount: Math.abs(amt), cat, acc, note: (iDesc >= 0 ? r[iDesc] || '' : '').trim() });
  });
  return { rows: out, errors, currencies: [...currencies] };
}

// Prepara la importación: qué es nuevo, qué ya estaba y qué categorías o cuentas se crearían.
// Se compara por fecha, tipo, monto, categoría y cuenta, porque la descripción se puede haber corregido después. Y se cuentan las
// repeticiones: si el archivo trae dos pasajes iguales del mismo día y aquí hay uno, falta uno.
// Lo que coincide con algo que no vino de un archivo pero dice otra cosa queda en `maybe`: puede ser otro gasto, y lo decide la persona.
export function planImport(st, rows, source) {
  const have = new Map();
  for (const t of st.txns) {
    if (t.type !== 'expense' && t.type !== 'income') continue;
    const k = dupKey(t.date, t.type, t.amount, byId(st.categories, t.categoryId)?.name, byId(st.accounts, t.accountId)?.name);
    if (!have.has(k)) have.set(k, []); have.get(k).push(t);
  }
  const take = (k, ok) => { const l = have.get(k) || []; const i = l.findIndex(ok); return i < 0 ? null : l.splice(i, 1)[0]; };
  const toAdd = [], maybe = []; let dupes = 0;
  // Primero lo idéntico, después lo que ya se importó y cambió de descripción, al final lo dudoso
  let left = rows.filter(r => { const hit = take(dupKey(r.date, r.type, r.amount, r.cat, r.acc), t => norm(t.note) === norm(r.note)); if (hit) dupes++; return !hit; });
  left = left.filter(r => { const hit = take(dupKey(r.date, r.type, r.amount, r.cat, r.acc), t => t.source === source); if (hit) dupes++; return !hit; });
  for (const r of left) { const t = take(dupKey(r.date, r.type, r.amount, r.cat, r.acc), () => true); if (t) maybe.push({ row: r, note: t.note || '' }); else toAdd.push(r); }
  return { ...summarize(st, toAdd), toAdd, maybe, dupes, source };
}
// Suma los dudosos a lo que se va a importar
export function includeMaybe(st, plan) { const toAdd = plan.toAdd.concat(plan.maybe.map(x => x.row)); return Object.assign(plan, summarize(st, toAdd), { toAdd, maybe: [] }); }
function summarize(st, list) {
  const newCats = new Set(), newAccs = new Set(); const dates = list.map(r => r.date).sort();
  for (const r of list) { if (!findCategory(st, r.cat, r.type)) newCats.add(`${r.cat} (${r.type === 'income' ? 'ingreso' : 'gasto'})`); if (!findAccount(st, r.acc)) newAccs.add(r.acc); }
  return { newCats: [...newCats], newAccs: [...newAccs], from: dates[0], to: dates[dates.length - 1] };
}
export function applyImport(st, plan) {
  const batch = uid();
  for (const r of plan.toAdd) {
    const cat = ensureCategory(st, r.cat, r.type), acc = ensureAccount(st, r.acc);
    addTxn(st, { type: r.type, amount: r.amount, date: r.date, accountId: acc.id, categoryId: cat.id, note: r.note, source: plan.source, batch });
  }
  return batch;
}

// ---------- Texto generado por Claude ----------
// Formato (una línea por movimiento, campos separados por "|"):
//   fecha | gasto | monto | categoría | cuenta | nota | dividir: Ana 30, Luis 30
//   fecha | ingreso | monto | categoría | cuenta | nota
//   fecha | transferencia | monto | Origen > Destino | nota
// fecha: AAAA-MM-DD, "hoy" o "ayer". Líneas vacías o que empiezan con # se ignoran.
const TYPE_WORDS = { gasto: 'expense', g: 'expense', egreso: 'expense', ingreso: 'income', i: 'income', transferencia: 'transfer', t: 'transfer', 'me debe': 'owed', 'le debo': 'iowe' };
function parseDate(t) {
  const n = norm(t);
  if (n === 'hoy') return today();
  if (n === 'ayer') return addDays(today(), -1);
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(n)) { const [y, m, d] = n.split('-').map(Number); const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return validIso(iso) ? iso : null; }
  const p = n.split('/').map(Number);
  if (p.length === 3 && p.every(Number.isFinite)) { const iso = `${p[2]}-${String(p[1]).padStart(2, '0')}-${String(p[0]).padStart(2, '0')}`; return validIso(iso) ? iso : null; }
  return null;
}
function parseSplit(text, total) {
  const body = text.replace(/^\s*dividir\s*:?\s*/i, '');
  const parts = body.split(/[,;]/).map(x => x.trim()).filter(Boolean);
  if (!parts.length) return { error: 'falta a quién dividir' };
  const people = [];
  for (const p of parts) {
    const m = p.match(/^(.*?)\s+(?:S\/\.?\s*)?(\d[\d.,]*)$/i);
    if (m) { const a = parseAmount(m[2]); if (a === null || a <= 0) return { error: `monto inválido para ${m[1]}` }; people.push({ person: m[1].trim(), amount: a }); }
    else people.push({ person: p, amount: null });
  }
  const fixed = people.filter(x => x.amount !== null);
  if (fixed.length && fixed.length !== people.length) return { error: 'pon monto a todos o a ninguno' };
  if (!fixed.length) { // partes iguales entre tú y ellos
    const n = people.length + 1; const each = Math.floor(total / n);
    people.forEach(x => { x.amount = each; });
  }
  const others = people.reduce((s, x) => s + x.amount, 0);
  if (others > total) return { error: 'lo dividido supera el total' };
  return { people, mine: total - others };
}
export function parsePaste(st, text) {
  const items = []; const newCats = new Set(), newAccs = new Set();
  text.split(/\r?\n/).forEach((line, i) => {
    const raw = line.trim(); if (!raw || raw.startsWith('#')) return;
    const f = raw.split('|').map(x => x.trim());
    const item = { n: i + 1, raw, ok: false };
    items.push(item);
    if (f.length < 4) { item.error = 'faltan campos'; return; }
    const date = parseDate(f[0]); if (!date) { item.error = 'fecha inválida'; return; }
    const type = TYPE_WORDS[norm(f[1])]; if (!type) { item.error = 'tipo debe ser gasto, ingreso o transferencia'; return; }
    const amount = parseAmount(f[2]); if (amount === null || amount <= 0) { item.error = 'monto inválido'; return; }
    if (type === 'owed' || type === 'iowe') { // deuda que ya existía: no mueve tus cuentas
      if (!f[3]) { item.error = 'falta la persona'; return; }
      Object.assign(item, { ok: true, txn: { type, date, amount, person: f[3], note: f.slice(4).join(' | ') } });
      return;
    }
    if (type === 'transfer') {
      const m = f[3].split(/>|→/).map(x => x.trim());
      if (m.length !== 2 || !m[0] || !m[1]) { item.error = 'usa "Origen > Destino"'; return; }
      if (norm(m[0]) === norm(m[1])) { item.error = 'origen y destino iguales'; return; }
      if (m.some(a => !findAccount(st, a) && looksLikeNumber(a))) { item.error = 'la cuenta parece un número; usa solo su nombre'; return; }
      m.forEach(a => { if (!findAccount(st, a)) newAccs.add(a); });
      let toAmount = null; const rest = f.slice(4); const ri = rest.findIndex(x => /^recib[ií](?=[\s:]|$)/i.test(x));
      if (ri >= 0) { toAmount = parseAmount(rest[ri].replace(/^recib[ií]\s*:?\s*/i, '').replace(/^US\$\s*/i, '')); if (!toAmount || toAmount <= 0) { item.error = 'monto recibido inválido'; return; } rest.splice(ri, 1); }
      Object.assign(item, { ok: true, txn: { type, date, amount, from: m[0], to: m[1], toAmount, note: rest.join(' | ') } });
      return;
    }
    if (f.length < 5) { item.error = 'falta la cuenta'; return; }
    const [cat, acc] = [f[3], f[4]];
    if (!cat || !acc) { item.error = 'falta categoría o cuenta'; return; }
    if (!findAccount(st, acc) && looksLikeNumber(acc)) { item.error = 'la cuenta parece un número; usa solo su nombre'; return; }
    let note = f[5] || ''; let split = null;
    const rest = f.slice(5);
    const si = rest.findIndex(x => /^dividir\b/i.test(x));
    if (si >= 0) {
      if (type !== 'expense') { item.error = 'solo los gastos se pueden dividir'; return; }
      split = parseSplit(rest[si], amount); if (split.error) { item.error = split.error; return; }
      note = rest.filter((_, j) => j !== si).join(' | ');
    } else note = rest.join(' | ');
    if (!findCategory(st, cat, type)) newCats.add(`${cat} (${type === 'income' ? 'ingreso' : 'gasto'})`);
    if (!findAccount(st, acc)) newAccs.add(acc);
    Object.assign(item, { ok: true, txn: { type, date, amount, cat, acc, note, split } });
  });
  return { items, newCats: [...newCats], newAccs: [...newAccs] };
}
export function applyPaste(st, parsed) {
  const batch = uid(); let n = 0;
  for (const it of parsed.items) {
    if (!it.ok) continue; const x = it.txn; n++;
    if (x.type === 'owed' || x.type === 'iowe') {
      st.debts.push({ id: uid(), person: rememberPerson(st, x.person), direction: x.type === 'owed' ? 'owed_to_me' : 'i_owe', amount: x.amount, date: x.date, note: x.note, payments: [], batch, createdAt: new Date().toISOString() });
      continue;
    }
    if (x.type === 'transfer') {
      const fa = ensureAccount(st, x.from), ta = ensureAccount(st, x.to);
      const t = { type: 'transfer', amount: x.amount, date: x.date, accountId: fa.id, toAccountId: ta.id, note: x.note, source: 'claude', batch };
      if ((fa.currency || 'PEN') !== (ta.currency || 'PEN')) {
        const r = st.settings.usdRate || 0;
        t.toAmount = x.toAmount ?? (fa.currency === 'USD' ? Math.round(x.amount * r) : (r ? Math.round(x.amount / r) : 0));
        t.rate = fa.currency === 'USD' ? t.toAmount / x.amount : x.amount / t.toAmount;
      }
      addTxn(st, t);
      continue;
    }
    const acc = ensureAccount(st, x.acc);
    if (x.split && acc.currency === 'USD') x.split = null; // las divisiones van en soles
    const t = addTxn(st, { type: x.type, amount: x.amount, date: x.date, accountId: acc.id, categoryId: ensureCategory(st, x.cat, x.type).id, ...(acc.currency === 'USD' ? { rate: st.settings.usdRate || 0 } : {}),
      note: x.note, source: 'claude', batch, ...(x.split ? { split: { mine: x.split.mine } } : {}) });
    if (x.split) for (const p of x.split.people) st.debts.push({ id: uid(), person: rememberPerson(st, p.person), direction: 'owed_to_me', amount: p.amount, date: x.date, note: x.note, txnId: t.id, payments: [] });
  }
  return { batch, n };
}

// ---------- Exportar CSV (sin cifrar) ----------
function cell(v) {
  let t = String(v ?? '');
  if (/^[=+@\t\r]/.test(t) || (/^-/.test(t) && isNaN(Number(t)))) t = "'" + t; // evita fórmulas al abrir en Excel
  return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
export function exportCsv(st) {
  const L = [['fecha', 'tipo', 'cuenta', 'cuenta_destino', 'categoria', 'monto', 'moneda', 'mi_parte', 'monto_recibido', 'nota', 'persona'].join(',')];
  const TL = { expense: 'gasto', income: 'ingreso', transfer: 'transferencia', lend: 'prestamo_dado', reimburse: 'te_devolvieron', repay: 'pago_de_deuda', borrow: 'prestamo_recibido' };
  const rows = [...st.txns].sort((a, b) => a.date.localeCompare(b.date));
  for (const t of rows) {
    L.push([t.date, TL[t.type], byId(st.accounts, t.accountId)?.name, t.toAccountId ? byId(st.accounts, t.toAccountId)?.name : '',
      t.categoryId ? byId(st.categories, t.categoryId)?.name : '', (t.amount / 100).toFixed(2), byId(st.accounts, t.accountId)?.currency || 'PEN',
      t.split || t.capital ? (countedAmount(t) / 100).toFixed(2) : '', t.toAmount != null ? (t.toAmount / 100).toFixed(2) : '', t.note, t.person].map(cell).join(','));
  }
  return '\uFEFF' + L.join('\r\n') + '\r\n';
}

// ---------- Exportar e importar TODO en formato abierto (JSON, ver DATOS.md) ----------
export function exportJson(st) {
  const { lock, ...datos } = st; // el bloqueo de esta copia nunca sale
  return JSON.stringify({ formato: 'mis-gastos', version: 1, exportado: new Date().toISOString(), esquema: 'Ver DATOS.md en el repositorio mis-gastos', datos }, null, 1);
}
// Devuelve { state, createdAt }, o null si es otro archivo (por ejemplo un respaldo cifrado).
export function readExport(text) {
  let f; try { f = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('El archivo no es un respaldo de Mis Gastos.'); }
  if (f?.formato !== 'mis-gastos') return null;
  if (f.version !== 1) throw new Error('Este archivo es de una versión más nueva de la app.');
  const { lock, ...d } = f.datos || {}; const lista = k => Array.isArray(d[k]);
  if (!['txns', 'accounts', 'categories', 'debts'].every(lista) || !d.txns.every(t => t && t.id && validIso(t.date) && Number.isInteger(t.amount))) throw new Error('El archivo está incompleto o dañado: no se cambió nada.');
  return { state: d, createdAt: typeof f.exportado === 'string' ? f.exportado : new Date().toISOString() };
}

// ---------- Splitwise (CSV de "Exportar como hoja de cálculo") ----------
// Columnas: Date, Description, Category, Cost, Currency, <Persona 1>, <Persona 2>, ...
// La fila "Total balance" trae el saldo final de cada uno (positivo = le deben).
export function parseSplitwise(text) {
  const rows = parseCsv(text);
  const hi = rows.findIndex(r => norm(r[0]) === 'date' && norm(r[1]) === 'description');
  if (hi < 0) throw new Error('No parece un CSV exportado de Splitwise.');
  const head = rows[hi].map(x => x.trim());
  const iCur = head.findIndex(x => norm(x) === 'currency');
  if (iCur < 0) throw new Error('No parece un CSV exportado de Splitwise.');
  const people = head.slice(iCur + 1).map((n, k) => ({ name: n, col: iCur + 1 + k })).filter(p => p.name);
  if (people.length < 2) throw new Error('El archivo no trae las columnas de las personas.');
  const body = rows.slice(hi + 1).filter(r => r.some(x => x.trim()));
  const totalRow = body.find(r => norm(r[1]) === 'total balance');
  const items = body.filter(r => r !== totalRow);
  const currencies = new Set(items.map(r => (r[iCur] || '').trim()).filter(Boolean));
  const bal = {};
  for (const p of people) {
    if (totalRow) bal[p.name] = parseAmount((totalRow[p.col] || '0').trim()) ?? 0;
    else bal[p.name] = items.reduce((s, r) => s + (parseAmount((r[p.col] || '0').trim()) ?? 0), 0);
  }
  const dates = items.map(r => r[0]).filter(x => /^\d{4}-\d{2}-\d{2}/.test(x)).sort();
  return { people: people.map(p => p.name), bal, count: items.length, currencies: [...currencies], last: dates[dates.length - 1]?.slice(0, 10) };
}
