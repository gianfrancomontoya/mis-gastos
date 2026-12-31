// Fallas puestas a propósito, una por cada una que se encontró usando la app y el código puede volver a tener. Si se quita la corrección y ninguna prueba cae, esa prueba no servía.
// Cada una: [falla, archivo, lo que está, lo que quedaría, pruebas que tienen que caer]. Si «lo que está» ya no aparece una sola vez, el código cambió: hay que escribirla de nuevo.
// node danos.mjs las corre todas. Fuente: Google, "Practical Mutation Testing at Scale" (cambiar el código a propósito para saber si las pruebas lo notan).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
const aqui = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.resolve(aqui, '..');
export const DANOS = [
  ['F-04 presupuesto justo', 'js/model.js', "level: spent > limit ? 'over' :", "level: spent >= limit ? 'over' :", ['reglas']],
  ['F-22 el teclado tapa la caja', 'css/app.css', 'body.escribiendo #app::after { content: ""; display: block; height: 55vh; }', '', ['teclado']],
  ['F-29 fotos enormes', 'css/app.css', 'button.foto-m { all: unset; box-sizing: border-box; flex: none; width: 40px;', 'button.foto-m { all: unset; box-sizing: border-box; flex: none; width: 100%;', ['medidas']],
  ['F-30 monto redondeado', 'js/cuadrar.js', 'd <= 50 || d <= M * 0.05 ? 2.5', '0 ? 2.5', ['cuadrar']],
  ['F-30 parecido sin preguntar', 'js/imagenes.js', "if (it.parecido && m.dec !== 'igual') it.falta.push('rep');", "if (0) it.falta.push('rep');", ['reglas']],
  ['F-30 solo la deuda anotada', 'js/imagenes.js', "...(e.mia && f.cur === 'PEN' && f.sig <= 0 ? [e.mia] : [])", '', ['reglas']],
  ['F-30 dos iguales no son uno', 'js/cuadrar.js', 'usados.add(e.id); m.igual = e.id;', 'm.igual = e.id;', ['cuadrar']],
  ['F-31 en proceso sin preguntar', 'js/imagenes.js', "else if (m.proceso && !m.pro) it.falta.push('pro');", '', ['reglas']],
  ['F-31 en proceso cobrado después', 'js/imagenes.js', 'e.t.proceso === true && enVentana', '0 && enVentana', ['reglas']],
  ['F-32 nombre en vez de mensaje', 'js/imagenes.js', "si('note', mensaje || nombre);", "si('note', nombre || mensaje);", ['reglas']],
  ['F-34 cuenta o tarjeta', 'js/imagenes.js', '(!producto || claseDe(a) === producto) && ', '', ['reglas']],
  ['F-34 soles o dólares', 'js/imagenes.js', '!mon || accCur(st, a.id) === mon', 'true', ['reglas']],
  ['F-35 tarjetas en Cuentas', 'js/app.js', "group('credit', 'Tarjetas de crédito'), ", '', ['vistas']],
  ['F-36 cuenta supuesta', 'js/registro.js', "|| x.type === 'owed' /* con qué pagó no se supone: se pregunta */", '', ['reglas']],
  ['F-36 deuda sin su pago', 'js/registro.js', "date: x.date, note: note || undefined, txnId: t.id, payments: [], createdAt: new Date().toISOString() })); return; }\n      const", "date: x.date, note: note || undefined, payments: [], createdAt: new Date().toISOString() })); return; }\n      const", ['reglas']],
  ['F-36 pago recibido hecho deuda', 'js/registro.js', "&& m.entra ? 'got' :", "&& 0 ? 'got' :", ['debe']],
  ['F-36 cuenta como gasto suyo', 'js/registro.js', 'categoryId: x.cat, split: { mine: d ? Math.max(0, x.amount - d.amount) : 0 }', 'categoryId: x.cat', ['reglas']],
  ['F-23 lo pendiente se pierde al bloquear', 'js/app.js', 'charlas.registrar.cierra?.(); guardaPendiente();', 'charlas.registrar.cierra?.();', ['conversar', 'capturas', 'cuadrar']],
  ['F-05 persona sin guardar', 'js/model.js', "export function rememberPerson(st, name, phone, kind) {", "export function rememberPerson(st, name, phone, kind) { return name;", ['deudas', 'pantallas']],
  ['F-09 pago ya anotado', 'js/model.js', "type = 'expense', cur = 'PEN' }, ref = today()) {\n", "type = 'expense', cur = 'PEN' }, ref = today()) { return null;\n", ['reglas']],
  ['F-12 un pago en varias filas', 'js/model.js', "if (!g || g.length < 2 ||", "if (1 || !g || g.length < 2 ||", ['logica', 'pantallas']],
  ['F-13 cuotas solo de bancos', 'js/model.js', "for (const pl of st.plans || []) if ((pl.dir === 'receive') === (dir === 'receive')) for (const c of", "for (const pl of st.plans || []) if (pl.withKind !== 'person' && (pl.dir === 'receive') === (dir === 'receive')) for (const c of", ['reglas']],
  ['F-18 fechas de tarjeta sin día hábil', 'js/model.js', "acc => acc.shift ?? /\\binterbank\\b/.test(norm(acc.name))", "acc => acc.shift ?? false", ['logica', 'pantallas']],
  ['F-24 el chat al revés', 'css/app.css', 'column-reverse', 'column', ['teclado']],
  ['F-27 consulta que ignora lo que no entiende', 'js/consultar.js', "return y || falla(`No existe", "return y || l[0] || falla(`No existe", ['reglas']],
  ['F-28 solo unas cuantas fotos', 'js/conversar.js', "export function enLotes(l, max) {", "export function enLotes(l, max) { l = l.slice(0, 4);", ['conversar', 'capturas']],
  ['F-08 presupuesto sin mes', 'js/model.js', 'return once !== undefined ? once : limitFrom(v, mk);', 'return limitFrom(v, mk);', ['logica', 'pantallas']],
  ['F-17 personas sin deuda a la vista', 'js/model.js', 'const o = debtOpen(d); if (o <= 0) continue; const e = at(d.person, false);', 'const o = debtOpen(d); const e = at(d.person, false);', ['vistas']],
  ['F-20 PIN sin recuperación', 'js/app.js', "btn(digits ? 'Olvidé mi PIN' : 'Olvidé mi contraseña', () => forgotScreen(d)", "btn('Entrar', () => {}", ['pin']],
  ['H-01 ahorro sin su pago', 'js/registro.js', "return v === 'save' || v === 'take' ? 'transfer' : m.entra", "return m.entra", ['reglas']],
  ['H-01 gasto fijo sin su pago', 'js/registro.js', "x.pago = x.type === 'fixed';", "x.pago = false;", ['reglas']],
  ['H-01 presupuesto en vez del pago', 'js/registro.js', "if (SIN_PAGO.includes(v) || (v === 'fixed'", "if ((v === 'fixed'", ['reglas']],
  ['H-01 dicho en el chat', 'js/claude.js', "if (SIN_PAGO.includes(type) && completa.some(y => y.img))", "if (0)", ['pago-foto']],
  ['H-06 cuotas desde una cuenta', 'js/registro.js', "return a ? a.kind === 'credit' :", "return a ? true :", ['pago-foto']],
  ['H-06 cuotas en otra tarjeta', 'js/registro.js', "it.txn.type === 'buy' && it.img ? 'medio' : 'acc'", "'acc'", ['pago-foto']],
  ['H-06 compra en cuotas registrada dos veces', 'js/imagenes.js', "if (k < 0) return true; const [pl]", "return true; const [pl]", ['reglas']],
  ['H-07 cuota de otra tarjeta', 'js/registro.js', "|| cuentaReal(it) === o.pl.accountId)", "|| true)", ['reglas']],
  ['H-07 cuota al revés', 'js/registro.js', "|| o.get === it.img.entra)", "|| true)", ['reglas']],
  ['H-02 lo que llegó como lo que salió', 'js/registro.js', "if (otra && !m.llega && x.amount)", "if (0)", ['reglas']],
  ['H-02 cambio visto en dos capturas', 'js/imagenes.js', "|| cambio(x, b)) &&", ") &&", ['reglas']],
  ['H-02 cambio ya registrado', 'js/imagenes.js', "v = m.llega ? x.toAmount : x.amount", "v = x.amount", ['reglas']],
  ['H-03 un pago en varias filas', 'js/model.js', "!(typeof t.group === 'string' || g.some(", "!(g.some(", ['reglas']],
  ['H-05 se vuelve a cargar sola', 'js/app.js', "if (primera) primera = false; else if (!reloaded)", "if (!reloaded)", ['pago-foto']],
  ['F-33 sin conversación previa', 'js/app.js', "(!chat.listos.has(x.dia) || porDecidir(x.items).length > 0)", 'false', ['conversar', 'capturas', 'cuadrar']],
];
export async function corre({ solo = null, a = 4 } = {}) {
  const l = DANOS.filter(d => !solo || solo.some(x => d[0].includes(x))), out = [], base = fs.mkdtempSync(path.join(os.tmpdir(), 'danos-')); let n = 0;
  const uno = async () => { while (n < l.length) { const k = n++, [nombre, f, era, queda, pruebas] = l[k], raiz = path.join(base, String(k)); fs.cpSync(RAIZ, raiz, { recursive: true, filter: x => !/\/(\.git|node_modules|tests)(\/|$)/.test(x) }); const s = fs.readFileSync(path.join(raiz, f), 'utf8'), veces = s.split(era).length - 1;
    if (veces !== 1) { out[k] = [nombre, 'viejo', veces]; continue; } fs.writeFileSync(path.join(raiz, f), s.replace(era, () => queda));
    out[k] = [nombre, await new Promise(r => { const p = spawn(process.execPath, ['--test', ...pruebas.map(x => `${x}.test.mjs`)], { cwd: aqui, env: { ...process.env, MG_RAIZ: raiz, MG_CASOS: '300', MG_VIDAS: '2' }, stdio: 'ignore' }); p.on('exit', c => r(c ? 'detectada' : 'no detectada')); })]; } };
  await Promise.all(Array.from({ length: a }, uno)); fs.rmSync(base, { recursive: true, force: true }); return out;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { const r = await corre({ solo: process.argv.slice(2).length ? process.argv.slice(2) : null }); for (const x of r) console.log(x.join(' · ')); process.exit(r.some(x => x[1] !== 'detectada') ? 1 : 0); }
