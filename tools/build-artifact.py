# Arma la copia de la app para publicarla como artifact de Claude (sin CSP propia, sin service worker,
# con tema claro/oscuro del visor). Uso: python3 tools/build-artifact.py <carpeta-de-salida> [ícono] [enlace de la app en Claude]
# El ícono es uno de tools/iconos.py (marea, cumbre…): cambia el nombre y el dibujo que se ven antes del PIN. El título y el ícono en la lista de Claude se ponen al publicar.
# El enlace sirve para el acceso en la pantalla de inicio. Es de cada dueño: nunca se escribe en el repositorio.
import re, shutil, pathlib, sys
src = pathlib.Path(__file__).resolve().parent.parent; out = pathlib.Path(sys.argv[1])
if out.exists() and any(out.iterdir()):
    prev = out / 'index.html'
    if not (prev.exists() and 'claude:search' in prev.read_text()): sys.exit('La carpeta de salida no está vacía y no es una copia anterior: elige otra.')
    shutil.rmtree(out)
out.mkdir(parents=True)
for d in ['js', 'fonts']: shutil.copytree(src / d, out / d)
ico = sys.argv[2] if len(sys.argv) > 2 else ''; enlace = sys.argv[3] if len(sys.argv) > 3 else ''
if enlace and not re.fullmatch(r'https://claude\.ai/[\w/-]+', enlace): sys.exit('El enlace debe ser el de la app en claude.ai')
(out / 'icons').mkdir() # todos: dentro de Claude también se elige en Ajustes, y el de 512 es la foto para la pantalla de inicio
for f in sorted((src / 'icons').glob('*-*.png')):
    if f.stem.endswith(('-192', '-512')): shutil.copy(f, out / 'icons' / f.name)
(out / 'css').mkdir()
css = (src / 'css/app.css').read_text()
def block_end(s, i):
    depth = 0
    for j in range(i, len(s)):
        if s[j] == '{': depth += 1
        elif s[j] == '}':
            depth -= 1
            if depth == 0: return j
    raise ValueError('unbalanced')
def prefix(body, pre_root, pre):
    rules = []
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', body):
        sels = [x.strip() for x in m.group(1).split(',')]
        ns = [(pre_root + x[5:]) if x.startswith(':root') else (pre_root if x == 'html' else pre + ' ' + x) for x in sels]
        rules.append(', '.join(ns) + ' {' + m.group(2) + '}')
    return '\n'.join(rules)
res = []; i = 0; pat = '@media (prefers-color-scheme: dark)'
while True:
    k = css.find(pat, i)
    if k < 0: res.append(css[i:]); break
    res.append(css[i:k]); ob = css.index('{', k); e = block_end(css, ob); body = css[ob + 1:e]
    res.append(pat + ' {\n' + prefix(body, ':root:not([data-theme=light])', ':root:not([data-theme=light])') + '\n}\n')
    res.append(prefix(body, ':root[data-theme=dark]', ':root[data-theme=dark]') + '\n')
    i = e + 1
css2 = ''.join(res) + '\n:root[data-theme=light] { color-scheme: light; }\n:root[data-theme=dark] { color-scheme: dark; }\n'
(out / 'css/app.css').write_text(css2)
html = (src / f'{ico or "index"}.html').read_text()
html = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n', '', html)
html = re.sub(r'<meta name="(apple-mobile-web-app-[a-z-]+|mobile-web-app-capable|theme-color)"[^>]*>\n', '', html)
html = re.sub(r'<link rel="(manifest|apple-touch-icon)"[^>]*>\n', '', html)
html = html.replace('<title>Mis Gastos</title>', '<title>Mis Gastos</title>\n<meta name="claude:search" content="Mis Gastos es una app personal de control de gastos en soles y dólares, con un diseño cálido de arena y turquesa. Registras gastos, ingresos, cuentas, tarjetas, cuotas, deudas con amigos y metas de ahorro, y le pides a Claude que registre o analice tus movimientos. Parecida a Monefy o a una libreta de gastos.">')
html = html.replace('<!doctype html>', '<!DOCTYPE html>')
if ico: html = re.sub(r'(<title>[^<]*</title>)', r'\1\n<meta name="claude:search" content="App personal con PIN. Guarda los registros de su dueño y los muestra en listas y gráficos.">', html, count=1)
if enlace: html, n = re.subn(r'(<[a-z]+ id="app")', rf'\1 data-enlace="{enlace}"', html); assert n == 1
(out / 'index.html').write_text(html)
print('built', sum(1 for _ in out.rglob('*') if _.is_file()), 'files')
