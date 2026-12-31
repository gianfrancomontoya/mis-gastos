// Huella del código del que depende una comprobación que no corre sola (la lectura con Claude y las pantallas en un navegador).
// Si ese código cambia, la huella cambia y lo que se comprobó antes ya no vale: hay que repetirlo.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const RAIZ = process.env.MG_RAIZ || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DE = { lectura: ['js/claude.js', 'js/imagenes.js', 'js/conversar.js', 'js/cuadrar.js', 'js/registro.js'], pantallas: ['css/app.css', 'js/app.js', 'index.html'] };
export const huella = que => { const h = createHash('sha256'); for (const f of DE[que]) h.update(fs.readFileSync(path.join(RAIZ, f))); return h.digest('hex').slice(0, 16); };
