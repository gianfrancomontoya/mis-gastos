// Lo que hace que la app sea independiente, privada y publicable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const raiz = path.resolve(import.meta.dirname, '..'); const lee = f => fs.readFileSync(path.join(raiz, f), 'utf8'); const js = fs.readdirSync(path.join(raiz, 'js'));
test('la versión es la misma en la app y en el service worker', () => assert.equal(lee('js/app.js').match(/APP_VERSION = '([^']+)'/)[1], lee('sw.js').match(/mis-gastos-v([^']+)'/)[1]));
test('el service worker guarda todos los archivos para funcionar sin internet', () => { const sw = lee('sw.js'); for (const f of js) assert.ok(sw.includes(`./js/${f}`), f); for (const [, f] of sw.matchAll(/'\.\/([^']+)'/g)) assert.ok(fs.existsSync(path.join(raiz, f)), f); });
test('la política de seguridad bloquea todo lo externo', () => { const h = lee('index.html'); assert.match(h, /default-src 'none'/); assert.match(h, /connect-src 'self'/); assert.doesNotMatch(h, /unsafe-|https?:\/\//); });
test('el código no carga nada de terceros', () => { const otros = new Set(); for (const f of js) for (const [, u] of lee('js/' + f).matchAll(/https?:\/\/([a-z0-9.-]+)/g)) otros.add(u); assert.deepEqual([...otros].sort(), ['lucide.dev', 'wa.me', 'www.w3.org']); }); // crédito de los íconos, abrir WhatsApp y el nombre del formato SVG: ninguno se carga
test('lo propio de Claude está detrás del modo Claude', () => { for (const f of js.filter(f => f !== 'app.js' && f !== 'cloud.js')) assert.doesNotMatch(lee('js/' + f), /globalThis\.claude/, f); });
