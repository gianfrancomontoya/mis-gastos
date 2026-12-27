// ¿La app y TODOS sus datos salen de Claude, funcionan solos y pueden volver? Con datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { canon, RAIZ } from './entorno.mjs';
import { estadoCompleto, resumen, comparable, desdeDocumentos } from './datos-prueba.mjs';
const aqui = path.dirname(fileURLToPath(import.meta.url)); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mis-gastos-'));
const paso = (s, ...a) => execFileSync(process.execPath, [path.join(aqui, s), dir, ...a], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
const lee = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const st = await estadoCompleto(); fs.writeFileSync(path.join(dir, 'original.json'), JSON.stringify(st));
// (sin palabras cortas como "Yape": cuatro letras pueden salir por azar en un texto cifrado y la prueba fallaría sin motivo)
const igual = async (otro, que) => {
  const a = comparable(otro), b = comparable(st); // se compara campo por campo para que un fallo diga dónde
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) assert.ok(canon(a[k]) === canon(b[k]), `${que}: cambió "${k}"`);
  const ra = await resumen(otro), rb = await resumen(st); for (const k of Object.keys(rb)) assert.ok(canon(ra[k]) === canon(rb[k]), `${que}: no coincide el cálculo de "${k}"`);
};

test('los datos de prueba usan todo lo que la app guarda', () => {
  assert.deepEqual([...new Set(st.txns.map(t => t.type))].sort(), ['expense', 'income', 'lend', 'reimburse', 'repay', 'transfer']);
  assert.ok(st.txns.some(t => t.split) && st.txns.some(t => t.toAmount) && st.txns.some(t => t.rate) && st.accounts.some(a => a.kind === 'credit') && st.accounts.some(a => a.holdings));
  for (const k of ['debts', 'plans', 'goals', 'recurring', 'dismissedRecurring', 'people']) assert.ok(st[k].length, k); assert.ok(Object.keys(st.budgets).length);
});
test('1. dentro de Claude: entra con PIN y baja JSON, CSV y respaldo cifrado', () => {
  paso('paso-exportar.mjs'); const l = lee('exportar.log.json'); assert.deepEqual(l.errores, []); assert.equal(l.archivos.length, 3);
  const j = lee('abierto.json'); assert.equal(j.formato, 'mis-gastos'); assert.equal(j.datos.lock, undefined, 'el PIN no debe salir');
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'cifrado.json'), 'utf8'), /Persona A|Restaurante|Tarjeta de d/);
  assert.equal(fs.readFileSync(path.join(dir, 'movimientos.csv'), 'utf8').trim().split('\r\n').length, st.txns.length + 1);
});
for (const f of ['cifrado.json', 'abierto.json']) test(`2. fuera de Claude: la app independiente recupera todo desde ${f}`, async () => {
  paso('paso-independiente.mjs', f); const r = lee(`solo-${f}`);
  assert.equal(r.hayClaude, false); assert.deepEqual(r.red, [], 'no debe conectarse a nada'); assert.deepEqual(r.errores, []);
  await igual(r.st, f); assert.ok(r.vistas.every(v => v[1])); assert.equal(r.nuevos, 1); assert.equal(r.ultimo.amount, 1230);
  assert.doesNotMatch(r.crudo, /Persona A|Restaurante|Tarjeta de d/, 'en el teléfono debe quedar cifrado');
});
test('3. de vuelta: una cuenta de Claude vacía recupera todo y ve lo que se registra desde el chat', async () => {
  paso('paso-volver.mjs', 'abierto.json'); const r = lee('volver.json'); assert.deepEqual(r.errores, []); await igual(desdeDocumentos(r.docs), 'vuelta'); assert.ok(r.seVe);
});
test('4. un programa ajeno a la app lee el JSON y llega a los mismos saldos', async () => {
  const py = execFileSync('python3', [path.join(RAIZ, 'tools/leer_exportacion.py'), path.join(dir, 'abierto.json'), path.join(dir, 'tablas')], { encoding: 'utf8' });
  const suyo = Object.fromEntries(JSON.parse(py.trim().split('\n').at(-1)).map(x => [x.id, x.saldo])); assert.deepEqual(suyo, (await resumen(st)).saldos);
  assert.ok(fs.existsSync(path.join(dir, 'tablas/movimientos.csv')));
});
