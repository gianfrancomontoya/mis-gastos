// Proceso 2: app independiente, sin nada de Claude. Crea su PIN, restaura el archivo, se cierra y se vuelve a abrir.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, espera, RAIZ } from './entorno.mjs';
import { pathToFileURL } from 'node:url';
const [,, dir, archivo] = process.argv;
let a = await abrir({ modo: 'solo' });
await a.hasta(() => a.boton('Crear mi bóveda'), 'bienvenida'); await a.escribe('Mínimo 6', '739204'); await a.escribe('Repite', '739204'); await a.toca('Crear mi bóveda'); await a.codigo();
await a.hasta(() => a.boton('Más'), 'Inicio'); await a.toca('Más'); await a.toca(/^Respaldo/); await a.toca(/^Elegir archivo de/);
a.elegira({ nombre: archivo, datos: fs.readFileSync(path.join(dir, archivo), 'utf8') }); await a.toca('Elegir archivo', 80);
if (a.boton('Abrir respaldo')) { await a.escribe('Contraseña del respaldo', 'frase de prueba larga'); await a.toca('Abrir respaldo'); }
await a.hasta(() => a.boton('Reemplazar con este respaldo'), 'contenido del archivo');
await a.toca('Reemplazar con este respaldo'); await a.toca('Reemplazar'); await espera(300);
const { get } = await import(pathToFileURL(path.join(RAIZ, 'js/db.js')).href);
const crudo = JSON.stringify([await get('vault'), await get('meta')]);
// "Cerrar" y volver a abrir: otra copia de la app que solo tiene lo guardado en el teléfono
const primera = a; a = await abrir({ modo: 'solo' });
await a.hasta(() => a.boton('Abrir'), 'PIN al reabrir'); await a.escribe('PIN', '000111'); await a.toca('Abrir'); await a.hasta(() => /PIN incorrecto/.test(a.pantalla()), 'rechazo del PIN malo');
await a.escribe('PIN', '739204'); await a.toca('Abrir'); await a.hasta(() => a.boton('Más'), 'Inicio al reabrir');
const { unlockVault, decryptJson } = await import(pathToFileURL(path.join(RAIZ, 'js/crypto.js')).href);
const st = await decryptJson(await unlockVault('739204', await get('meta')), await get('vault'));
// Recorre las pestañas y registra algo nuevo sin Claude
const vistas = []; for (const t of ['Inicio', 'Deudas', 'Reportes', 'Más']) { await a.toca(t); vistas.push([t, a.pantalla().length > 80]); }
await a.toca('Ajustes'); await a.toca(/^Pegar desde/); await a.escribe('| gasto |', 'hoy | gasto | 12.30 | Taxi | Yape | prueba sin Claude'); await a.toca('Revisar'); await a.toca('Guardar 1'); await espera(200);
const st2 = await decryptJson(await unlockVault('739204', await get('meta')), await get('vault'));
fs.writeFileSync(path.join(dir, `solo-${archivo}`), JSON.stringify({ st, vistas, nuevos: st2.txns.length - st.txns.length, ultimo: st2.txns.at(-1), crudo, red: [...primera.red, ...a.red], errores: [...primera.errores, ...a.errores], hayClaude: 'claude' in globalThis }));
process.exit(0);
