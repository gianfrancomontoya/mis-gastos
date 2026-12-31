# Dibuja las imágenes de prueba de la lectura con Claude: python3 dibuja.py casos.json carpeta
# Son neutras a propósito: sin logos ni colores de ningún banco, y con el aviso de que los datos son inventados. No imitan un comprobante real.
import json, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
F = '/usr/share/fonts/opentype/inter/Inter-%s.otf'
W = 780
def letra(n, peso='Regular'): return ImageFont.truetype(F % peso, n)
def ancho(d, t, f): return d.textlength(t, font=f)
def corta(d, t, f, w):
    if ancho(d, t, f) <= w: return t
    while t and ancho(d, t + '…', f) > w: t = t[:-1]
    return t + '…'
def dibuja(x, ruta):
    fondo, tinta, gris, raya = ('#15181A', '#F2F3F3', '#9BA3A6', '#2B3033') if x.get('oscuro') else ('#FFFFFF', '#1B1F21', '#6A7276', '#E4E7E8')
    k = x.get('letra', 1); im = Image.new('RGB', (W, 3000), fondo); d = ImageDraw.Draw(im); y = 0
    d.rectangle([0, 0, W, 44], fill='#7A5C00'); d.text((W / 2, 22), 'IMAGEN DE PRUEBA · DATOS INVENTADOS', font=letra(20, 'SemiBold'), fill='#FFFFFF', anchor='mm'); y = 80
    s = lambda n: int(n * k); est = x.get('estilo', 'lista')
    d.text((40, y), x['titulo'], font=letra(s(38), 'Bold'), fill=tinta); y += s(54)
    for t in x.get('sub', []): d.text((40, y), t, font=letra(s(25)), fill=gris); y += s(36)
    y += 20
    if est == 'lista':
        for sec in x['secciones']:
            if sec.get('t'): d.text((40, y + 8), sec['t'], font=letra(s(25), 'SemiBold'), fill=gris); y += s(50)
            for f in sec['filas']:
                m = f['m']; fm = letra(s(29), 'SemiBold'); d.text((W - 40, y + s(12)), m, font=fm, fill=tinta, anchor='ra'); libre = W - 110 - ancho(d, m, fm)
                d.text((40, y + s(10)), corta(d, f['n'], letra(s(29), 'Medium'), libre), font=letra(s(29), 'Medium'), fill=tinta); y += s(48)
                for t in f.get('s', []): d.text((40, y), corta(d, t, letra(s(23)), W - 80), font=letra(s(23)), fill=gris); y += s(32)
                y += s(16); d.line([40, y, W - 40, y], fill=raya, width=2); y += s(6)
    elif est == 'comprobante':
        d.text((40, y), x['monto'], font=letra(72, 'Bold'), fill=tinta); y += 110
        for a, b in x['datos']:
            if a: d.text((40, y), a, font=letra(24), fill=gris); y += 34
            d.text((40, y), b, font=letra(30, 'Medium'), fill=tinta); y += 62
    else: # boleta
        f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 25)
        for a, b in x['lineas']: d.text((40, y), a, font=f, fill=tinta); d.text((W - 40, y), b, font=f, fill=tinta, anchor='ra'); y += 40
    for t in x.get('pie', []): y += 14; d.text((40, y), t, font=letra(s(23)), fill=gris); y += s(32)
    alto = y - x['corte'] if x.get('corte') else max(y + 50, 900); im = im.crop((0, 0, W, alto))
    if x.get('gira'): im = im.rotate(x['gira'], expand=True, fillcolor='#8C8478', resample=Image.BICUBIC)
    if x.get('borrosa'): im = im.filter(ImageFilter.GaussianBlur(x['borrosa']))
    im.save(ruta)
for c in json.load(open(sys.argv[1])):
    for n, x in enumerate(c['imgs']): dibuja(x, f"{sys.argv[2]}/{c['id']}-{n + 1}.png")
