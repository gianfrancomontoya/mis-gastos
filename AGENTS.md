# Mis Gastos: guía para quien la modifique (persona o IA)

App web personal sin dependencias ni compilación. `README.md` explica qué es, `DATOS.md` el esquema.

## Comandos
- Probar: `cd tests && npm ci --ignore-scripts && npm test`. Todo en verde antes de publicar. GitHub las repite en cada cambio (`.github/workflows/pruebas.yml`), pero no frena la publicación: hay que mirarlas.
- Verla con datos inventados: `python3 -m http.server` y abrir `http://localhost:8000/?demo=1`. Con `&tema=oscuro` o `&tema=claro` se fuerza el tema.
- Copia para Claude: `python3 tools/build-artifact.py <carpeta vacía>`.

## Reglas
- Este repositorio es público: nunca datos reales, ni siquiera como ejemplo o en una prueba.
- El mismo código corre dentro y fuera de Claude. Todo lo que use `globalThis.claude` va detrás de `CLOUD`, con una alternativa que sirva sin Claude.
- Un campo nuevo del estado se agrega en `upgrade()` (js/model.js), en `CONFIG_FIELDS` (js/cloud.js) si no es movimiento ni deuda, en `DATOS.md` y en `tests/datos-prueba.mjs`.
- Dentro de Claude escriben a la vez la app, el chat y una tarea diaria. `js/cloud.js` junta los cambios campo por campo: no volver a guardar un documento entero sin releerlo, y correr `tests/sincronia.test.mjs`.
- Todo dato de un archivo, del chat o de la base puede venir mal: pasa por `legible()` o `problemIn()` (js/model.js), los colores por `safeColor()`, y se muestra con `h()`, nunca con HTML.
- Montos en céntimos enteros. Una transferencia o el pago de una tarjeta nunca es gasto.
- Nada de scripts, fuentes ni conexiones de terceros. No tocar `js/crypto.js` sin probar que un respaldo viejo se abra.
- Al publicar: subir `APP_VERSION` (js/app.js) y `VERSION` (sw.js) juntas; un archivo nuevo se agrega a `FILES` en `sw.js`.
- La rama `main` se publica sola en GitHub Pages: lo que se sube llega al teléfono de su dueño.

## Una pantalla, un propósito
Su dueño pide la mínima saturación. Antes de agregar algo a una pantalla, comprobar que ayuda a su propósito; si no, va a un toque de distancia (detalle, hoja o bloque cerrado con `fold`).
- Inicio: cuánto tengo, cómo va el mes y qué debo hacer. Movimientos: encontrar uno. Registrar: anotar en segundos (monto, descripción, categoría, fecha, cuenta). Reportes: en qué se va el dinero este mes. Más: llegar a lo que no se usa a diario. Cuentas: cuánto tengo y dónde. Divisiones: quién me debe.
- Los totales y las filas muestran lo que le costó a él (`countedAmount`), nunca el total pagado por todos.
- Una sola cifra grande por pantalla, y sin párrafos de explicación: eso vive en "Cómo funciona".
