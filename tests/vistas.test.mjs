// Lo que muestran las pantallas, comprobado contra cuentas hechas aparte, con vidas inventadas al azar: si una pantalla deja algo fuera o suma otra cosa, aquí se ve.
import test from 'node:test'; import assert from 'node:assert/strict'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { abrir, espera, DbFalsa, RAIZ } from './entorno.mjs'; import { aDocumentos } from './datos-prueba.mjs'; import { azar, lleno, saldos, netos, u, m } from './mundo.mjs';
process.setMaxListeners(0); test.after(() => setTimeout(() => process.exit(process.exitCode), 50));
const { makeLock } = await import(pathToFileURL(path.join(RAIZ, 'js/cloud.js')).href), lock = await makeLock('480913', 'digits'), VIDAS = Number(process.env.MG_VIDAS) || 4, DESDE = Number(process.env.MG_DESDE) || 1;
const entra = async st => { const a = await abrir({ modo: 'claude', db: new DbFalsa(aDocumentos({ ...st, lock })) }); await a.hasta(() => a.boton('Abrir'), 'PIN'); await a.escribe('PIN', '480913'); await a.toca('Abrir'); await a.hasta(() => a.boton('Más'), 'Inicio'); return a; };
const cifra = t => { const x = /([-−]?)\s*(?:S\/|US\$)\s*([-−]?)([\d,]+\.\d\d)/.exec(t); return x ? Math.round(Number(x[3].replace(/,/g, '')) * 100) * (x[1] || x[2] ? -1 : 1) : null; }, texto = e => e.textContent.replace(/\s+/g, ' ').trim();
const propio = t => (t.type === 'expense' ? (t.split ? t.split.mine : Math.max(0, t.amount - (t.capital || 0))) : 0);
test(`Inicio, Cuentas y Deudas muestran todo y suman lo que debe ser, en ${VIDAS} vidas al azar`, async t => {
  for (let s = DESDE; s < DESDE + VIDAS; s++) await t.test(`semilla ${s}`, async () => {
    const st = lleno(azar(s)); for (const c of st.accounts) if (c.kind === 'credit') c.initial = -Math.abs(c.initial) - 5000000; /* con saldo a favor: H-04 */ const a = await entra(structuredClone(st)), doc = a.w.document, filas = () => [...doc.querySelectorAll('main .rowbtn, main .menu-i, main button')].map(texto), mes = u.monthKey(u.today());
    // F-12, F-15: cada día dice cuánto gastó, y es la suma de lo suyo
    const dias = [...doc.querySelectorAll('main .day-h')].map(e => cifra(texto(e.querySelector('strong')))), era = [...new Set(st.txns.filter(x => u.monthKey(x.date) === mes && x.date <= u.today()).map(x => x.date))].sort().reverse().map(d => st.txns.filter(x => x.date === d)), gastado = l => l.reduce((z, x) => z + propio(x), 0), entro = l => l.reduce((z, x) => z + (x.type === 'income' ? x.amount - (x.capital || 0) : 0), 0); assert.deepEqual(dias, era.map(l => gastado(l) || entro(l)), 'el total de cada día');
    assert.equal(cifra(a.boton(/^Gastos/).textContent), era.reduce((x, l) => x + gastado(l), 0), 'los gastos del mes');
    // F-35: todas sus cuentas y tarjetas, con su saldo
    await a.toca('Más'); await a.toca('Cuentas'); const S = saldos(st); for (const c of st.accounts) if (c.kind === 'credit') S[c.id] -= st.plans.filter(p => p.accountId === c.id).flatMap(p => m.planCuotas(st, p).filter(y => !y.paid)).reduce((x, y) => x + y.amount, 0); for (const c of st.accounts) { const f = filas().find(x => x.startsWith(c.name) && Math.abs(cifra(x)) === Math.abs(S[c.id])); assert.ok(f, `falta ${c.name} con ${S[c.id] / 100}: ${filas().join(' | ').slice(0, 600)}`); }
    // F-17: quien ya no debe nada no sale, y quien debe sí
    await a.toca('Deudas'); let todo = ''; for (const lado of ['Debo', 'Me deben']) { await a.toca(lado); todo += ` ${filas().join(' | ')}`; } const N = netos(st); for (const p of st.people) { const plan = st.plans.some(x => x.person === p.name && m.planCuotas(st, x).some(c => !c.paid)), debe = st.debts.some(d => d.person === p.name && m.debtOpen(d) > 0); assert.equal(todo.includes(p.name), plan || debe, `${p.name}, con ${(N[u.norm(p.name)] || 0) / 100}`); }
    assert.deepEqual(a.errores, []); await espera(5);
  });
});
