// Proceso 3 (vuelta): una cuenta de Claude vacía restaura el archivo que salió de la app independiente.
import fs from 'node:fs';
import path from 'node:path';
import { abrir, DbFalsa, espera } from './entorno.mjs';
const [,, dir, archivo] = process.argv; const db = new DbFalsa();
const a = await abrir({ modo: 'claude', db });
await a.hasta(() => a.boton('Crear mi PIN y empezar'), 'bienvenida'); await a.escribe('Mínimo 6', '480913'); await a.escribe('Repite', '480913'); await a.toca('Crear mi PIN y empezar');
await a.hasta(() => a.boton('Más'), 'Inicio'); await a.toca('Más'); await a.toca(/^Respaldo y exportar/); await a.toca('Restaurar un respaldo');
a.elegira({ nombre: archivo, datos: fs.readFileSync(path.join(dir, archivo), 'utf8') }); await a.toca('Elegir archivo', 80);
await a.hasta(() => a.boton('Reemplazar con este respaldo'), 'contenido'); await a.toca('Reemplazar con este respaldo'); await a.toca('Reemplazar'); await espera(400);
// Un movimiento que Claude registra desde el chat (receta de DATOS.md) debe aparecer en la app abierta
const mes = new Date().toISOString().slice(0, 7), doc = `data/users/prueba/mg/txns/${mes}`; const cfg = db.volcado()['data/users/prueba/mg'];
const antes = db.volcado(); const items = { ...antes[doc]?.items };
items['3f9c0a1b2c3d4e5f60718293'] = { type: 'expense', date: `${mes}-01`, amount: 2000, accountId: cfg.accounts[0].id, categoryId: cfg.categories[0].id, note: 'desde el chat', createdAt: new Date().toISOString(), source: 'claude' };
await db.doc(doc).set({ items }); await espera(50); await a.toca('Movimientos'); const seVe = /desde el chat/.test(a.pantalla());
fs.writeFileSync(path.join(dir, 'volver.json'), JSON.stringify({ docs: antes, seVe, red: a.red, errores: a.errores }));
process.exit(0);
