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

// ---------- Modo oscuro: que todo se lea (contraste WCAG) ----------
const css = lee('css/app.css'); const tokens = t => Object.fromEntries([...t.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]])); const corte = css.indexOf('@media (prefers-color-scheme: dark)');
const oscuro = { ...tokens(css.slice(0, corte)), ...tokens(css.slice(corte, css.indexOf('* { box-sizing'))) };
const rgb = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const lum = c => c.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
test('modo oscuro: los textos se leen sobre cada fondo', () => { for (const [t, f] of [['text', 'bg'], ['text', 'card'], ['muted', 'bg'], ['muted', 'card'], ['muted', 'chip'], ['accent', 'card'], ['accent', 'accent-soft'], ['pos', 'card'], ['neg', 'card'], ['warn', 'warn-soft'], ['accent-ink', 'accent']]) assert.ok(contraste(rgb(oscuro[t]), rgb(oscuro[f])) >= 4.5, `${t} sobre ${f}`);
  const wa = css.match(/\.btn\.wa \{ background: (#[0-9a-f]{6})/)[1], osc = css.slice(css.indexOf('/* Modo oscuro:')); assert.ok(contraste(rgb(osc.match(/\.btn\.wa \{ color: (#[0-9a-f]{6})/)[1]), rgb(wa)) >= 4.5, 'WhatsApp');
  assert.match(osc, /::placeholder \{ color: var\(--muted\)/);
  const tinta = css.match(/\.btn\.danger-solid \{ color: (#[0-9a-f]{6}); \}\n  \.toast/)[1]; for (const f of ['coral', 'neg']) assert.ok(contraste(rgb(tinta), rgb(oscuro[f])) >= 4.5, f); });
test('color: cada ícono se distingue sobre su ficha y cada texto sobre su panel, en claro y oscuro', async () => { const { inkOn } = await import('../js/util.js'); const claro = tokens(css.slice(0, corte));
  for (const c of new Set([...(lee('js/app.js') + lee('js/model.js')).matchAll(/'(#[0-9a-fA-F]{6})'/g)].map(m => m[1].toLowerCase()))) assert.ok(contraste(rgb(c), rgb(inkOn(c))) >= 3, c);
  const mezcla = (a, b, k) => a.map((v, i) => v * k + b[i] * (1 - k)), blanco = [255, 255, 255];
  for (const [, n, g] of css.matchAll(/--g-(home|out|in|rep): (linear-gradient[^;]+)/g)) for (const [x] of g.matchAll(/#[0-9a-f]{6}/g)) assert.ok(contraste(mezcla(blanco, rgb(x), 0.94), rgb(x)) >= 4.5, `${n} ${x}`);
  const color = css.slice(css.indexOf('2.8: color')), bloque = (t, sec) => tokens(t.match(new RegExp(`data-sec=${sec}\\] \\{([^}]+)`))[1]), k = color.indexOf('@media');
  for (const [tema, base, parte] of [['claro', claro, color.slice(0, k)], ['oscuro', oscuro, color.slice(k)]]) {
    for (const f of ['pos-soft', 'neg-soft']) { assert.ok(contraste(rgb(base.text), rgb(base[f])) >= 4.5, `${tema} ${f}`); assert.ok(contraste(mezcla(rgb(base.text), rgb(base[f]), 0.82), rgb(base[f])) >= 4.5, `${tema} etiqueta ${f}`); }
    assert.ok(contraste(rgb(base['accent-ink']), rgb(base.accent)) >= 4.5, tema + ' opción elegida');
    for (const x of [base, ...['debts', 'reports', 'more'].map(q => bloque(parte, q))]) { assert.ok(contraste(rgb(x.sec), rgb(x['sec-soft'])) >= 4.5, `${tema} pestaña ${x.sec}`); for (const w of ['wash-1', 'wash-2']) assert.ok(contraste(rgb(base.text), rgb(x[w])) >= 4.5, `${tema} fondo ${x[w]}`); } } });
test('las pruebas de GitHub no pueden escribir ni usan acciones sin fijar', () => { const y = lee('.github/workflows/pruebas.yml'); assert.match(y, /permissions:\n  contents: read\n/); assert.doesNotMatch(y, /secrets\.|write/); for (const [, a] of y.matchAll(/uses: (\S+)/g)) assert.match(a, /@[0-9a-f]{40}$/); });
test('el repositorio no lleva datos: ni CSV ni respaldos', () => { const anda = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (['.git', 'node_modules'].includes(e.name) ? [] : e.isDirectory() ? anda(path.join(d, e.name)) : [path.relative(raiz, path.join(d, e.name))])); assert.deepEqual(anda(raiz).filter(f => /\.(csv|json)$/.test(f)).sort(), ['tests/hallazgos.json', 'tests/lectura/resultado.json', 'tests/package-lock.json', 'tests/package.json', 'tests/pantallas/resultado.json']); });
test('íconos neutros: cada página está al día con index.html, y ni ella ni sus archivos hablan de dinero', () => { const claves = [...lee('js/app.js').match(/const ICONOS = \[(.+)\];/)[1].matchAll(/\['([a-z]+)', '([^']+)'\]/g)].map(x => [x[1], x[2]]); assert.equal(claves.length, 5); const sw = lee('sw.js');
  const cambia = (t, k, n) => t.replaceAll('Mis Gastos', n).replace('data-icono=""', `data-icono="${k}"`).replace('"manifest.webmanifest"', `"${k}.webmanifest"`).replaceAll('icons/icon-192', `icons/${k}-192`).replace('icons/apple-touch-icon', `icons/${k}-180`).replace('<div class="logo">S/</div>', `<img class="logo-i" src="icons/${k}-192.png" alt="">`);
  for (const [k, n] of claves) { assert.equal(lee(`${k}.html`), cambia(lee('index.html'), k, n), `${k}: correr tools/iconos.py`); const m = JSON.parse(lee(`${k}.webmanifest`)); assert.deepEqual([m.name, m.short_name, m.start_url, m.id, m.scope], [n, n, `./${k}.html`, `./${k}.html`, './']); assert.doesNotMatch(lee(`${k}.html`) + lee(`${k}.webmanifest`), /[Gg]asto|>S\/<|dinero|finanza/);
    for (const f of [`${k}.html`, `${k}.webmanifest`, ...m.icons.map(i => i.src), `icons/${k}-180.png`]) assert.ok(sw.includes(`'./${f}'`), f); for (const s of [180, 192, 512]) assert.equal(fs.readFileSync(path.join(raiz, `icons/${k}-${s}.png`)).readUInt32BE(16), s); } });
