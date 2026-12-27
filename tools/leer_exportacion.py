"""Lee el archivo de "Exportar todo (JSON)" sin usar la app: lo convierte en tablas CSV para Excel, una base de datos u otra IA.
Uso: python3 tools/leer_exportacion.py mis-gastos-AAAA-MM-DD.json carpeta-de-salida
Solo usa Python estándar. Sigue el esquema de DATOS.md."""
import csv, json, pathlib, sys

SIGNO = {'expense': -1, 'income': 1, 'lend': -1, 'reimburse': 1, 'repay': -1, 'borrow': 1}

def saldos(d):
    s = {a['id']: a.get('initial') or 0 for a in d['accounts']}
    for t in d['txns']:
        if t['type'] == 'transfer':
            if t['accountId'] in s: s[t['accountId']] -= t['amount']
            if t.get('toAccountId') in s: s[t['toAccountId']] += t.get('toAmount', t['amount'])
        elif t['accountId'] in s: s[t['accountId']] += SIGNO[t['type']] * t['amount']
    for a in d['accounts']:
        if a.get('kind') == 'invest': s[a['id']] = sum(h.get('value') or 0 for h in a.get('holdings', []))
    return s

def main(entrada, salida):
    f = json.loads(pathlib.Path(entrada).read_text(encoding='utf-8-sig'))
    if f.get('formato') != 'mis-gastos' or f.get('version') != 1: sys.exit('No es un archivo de "Exportar todo (JSON)" versión 1.')
    d = f['datos']; out = pathlib.Path(salida); out.mkdir(parents=True, exist_ok=True)
    cta = {a['id']: a['name'] for a in d['accounts']}; cat = {c['id']: c['name'] for c in d['categories']}; sal = saldos(d)
    def tabla(nombre, columnas, filas):
        with open(out / f'{nombre}.csv', 'w', newline='', encoding='utf-8-sig') as h:
            w = csv.writer(h); w.writerow(columnas); w.writerows(filas)
    m = lambda c: '' if c is None else f'{c / 100:.2f}'
    tabla('cuentas', ['nombre', 'tipo', 'moneda', 'saldo'], [[a['name'], a.get('kind', 'dinero'), a.get('currency', 'PEN'), m(sal[a['id']])] for a in d['accounts']])
    tabla('categorias', ['nombre', 'tipo', 'archivada'], [[c['name'], c['type'], bool(c.get('archived'))] for c in d['categories']])
    tabla('movimientos', ['id', 'fecha', 'tipo', 'cuenta', 'cuenta_destino', 'categoria', 'monto', 'monto_recibido', 'mi_parte', 'tipo_de_cambio', 'nota', 'persona', 'grupo'],
          [[t['id'], t['date'], t['type'], cta.get(t['accountId'], ''), cta.get(t.get('toAccountId'), ''), cat.get(t.get('categoryId'), ''), m(t['amount']), m(t.get('toAmount')),
            m(t['split'].get('mine') if t.get('split') else t['amount'] - t['capital'] if t.get('capital') else None), t.get('rate', ''), t.get('note', ''), t.get('person', ''), t.get('group', '')] for t in sorted(d['txns'], key=lambda t: t['date'])])
    tabla('deudas', ['persona', 'sentido', 'fecha', 'monto', 'pagado', 'nota'],
          [[x['person'], x['direction'], x['date'], m(x['amount']), m(sum(p['amount'] for p in x.get('payments', []))), x.get('note', '')] for x in d['debts']])
    tabla('cuotas', ['nombre', 'sentido', 'con', 'cuotas', 'monto_cuota', 'pagadas', 'primera_fecha', 'prestamo'],
          [[p['name'], p['dir'], p.get('person') or p.get('lender') or cta.get(p.get('accountId'), ''), p['n'], m(p['per']), len(p.get('paid') or {}), p['firstDate'], m(p.get('principal'))] for p in d.get('plans', [])])
    tabla('metas', ['nombre', 'objetivo', 'fecha_limite', 'cuenta'], [[g['name'], m(g['target']), g.get('deadline', ''), cta.get(g.get('accountId'), '')] for g in d.get('goals', [])])
    tabla('personas', ['nombre', 'celular', 'tipo'], [[p['name'], p.get('phone', ''), 'entidad' if p.get('kind') == 'entity' else 'persona'] for p in d.get('people', [])])
    # Un tope vale desde un mes en adelante, o solo un mes; en archivos de la 2.6 o antes es un número para todos los meses
    topes = [[cat.get(k, k), vale, mes, m(c)] for k, v in d.get('budgets', {}).items()
             for vale, mes, c in ([('todos los meses', '', v)] if not isinstance(v, dict) else
                                  [('desde', x, y) for x, y in sorted((v.get('from') or {}).items())] + [('solo', x, y) for x, y in sorted((v.get('only') or {}).items())])]
    tabla('presupuestos', ['categoria', 'vale', 'mes', 'limite_mensual'], topes)
    print(f'{len(d["txns"])} movimientos, {len(d["accounts"])} cuentas y {len(d["debts"])} deudas en {out}')
    print(json.dumps([{'id': k, 'saldo': v} for k, v in sal.items()]))

if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(*sys.argv[1:])
