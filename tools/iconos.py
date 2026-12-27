# Una página por cada ícono neutro, a partir de index.html y manifest.webmanifest. Uso: python3 tools/iconos.py (después de cambiar uno de los dos)
# Por qué una página y no un cambio con JavaScript: Safari toma el ícono y el nombre del HTML de la página que se agrega (apple-touch-icon
# manda sobre el manifiesto), y así no depende de en qué momento los lee. Los dibujos están en tools/iconos/*.svg; los PNG, en icons/.
import json, pathlib
raiz = pathlib.Path(__file__).resolve().parent.parent
ICONOS = {'marea': ('Marea', '#2b2f6b'), 'cumbre': ('Cumbre', '#f2785c'), 'maceta': ('Maceta', '#fdeccb'), 'cometa': ('Cometa', '#3f9fd6'), 'faro': ('Faro', '#123c4a')}
def pagina(k):
    s = (raiz / 'index.html').read_text(); nombre = ICONOS[k][0]
    for a, b in [('<title>Mis Gastos</title>', f'<title>{nombre}</title>'), ('app-title" content="Mis Gastos"', f'app-title" content="{nombre}"'), ('href="manifest.webmanifest"', f'href="{k}.webmanifest"'),
                 ('icons/icon-192.png', f'icons/{k}-192.png'), ('icons/apple-touch-icon.png', f'icons/{k}-180.png'), ('data-icono="" data-nombre="Mis Gastos"', f'data-icono="{k}" data-nombre="{nombre}"'),
                 ('<div class="logo">S/</div>', f'<img class="logo-i" src="icons/{k}-192.png" alt="">')]:
        assert s.count(a) == 1, a; s = s.replace(a, b)
    return s
def manifiesto(k):
    m = json.loads((raiz / 'manifest.webmanifest').read_text()); nombre, color = ICONOS[k]; del m['description']
    m.update(id=f'./{k}.html', name=nombre, short_name=nombre, start_url=f'./{k}.html', theme_color=color)
    for i in m['icons']: i['src'] = i['src'].replace('icon-', f'{k}-')
    return json.dumps(m, ensure_ascii=False, indent=2) + '\n'
if __name__ == '__main__':
    for k in ICONOS: (raiz / f'{k}.html').write_text(pagina(k)); (raiz / f'{k}.webmanifest').write_text(manifiesto(k))
