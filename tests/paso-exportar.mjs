// Proceso 1: app dentro de Claude (simulada). Entra con PIN y baja los tres archivos.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, DbFalsa, RAIZ } from './entorno.mjs';
import { aDocumentos } from './datos-prueba.mjs';
import { pathToFileURL } from 'node:url';
const [,, dir] = process.argv; const st = JSON.parse(fs.readFileSync(path.join(dir, 'original.json'), 'utf8'));
const { makeLock } = await import(pathToFileURL(path.join(RAIZ, 'js/cloud.js')).href);
st.lock = await makeLock('480913', 'digits');
const a = await abrir({ modo: 'claude', db: new DbFalsa(aDocumentos(st)) });
await a.hasta(() => a.boton('Abrir'), 'pantalla de PIN'); await a.escribe('PIN', '480913'); await a.toca('Abrir');
await a.hasta(() => a.boton('Más'), 'Inicio'); await a.toca('Más'); await a.toca(/^Respaldo y exportar/);
await a.toca('Exportar todo (JSON)', 80); await a.toca('Exportar movimientos (CSV)', 80);
await a.escribe('Contraseña del respaldo', 'frase de prueba larga'); await a.escribe('Repítela', 'frase de prueba larga'); await a.toca('Crear respaldo cifrado');
await a.hasta(() => a.boton('Guardar archivo de respaldo'), 'respaldo listo'); await a.toca('Guardar archivo de respaldo', 80);
for (const f of a.archivos) fs.writeFileSync(path.join(dir, f.nombre.startsWith('mis-gastos-respaldo') ? 'cifrado.json' : f.nombre.endsWith('.csv') ? 'movimientos.csv' : 'abierto.json'), f.datos);
fs.writeFileSync(path.join(dir, 'exportar.log.json'), JSON.stringify({ red: a.red, errores: a.errores, archivos: a.archivos.map(f => f.nombre) }));
process.exit(0);
