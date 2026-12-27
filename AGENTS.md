# Mis Gastos: guía para quien la modifique (persona o IA)

App web personal sin dependencias ni compilación. `README.md` explica qué es, `DATOS.md` el esquema.

## Comandos
- Probar: `cd tests && npm ci --ignore-scripts && npm test`. Todo en verde antes de publicar. GitHub las repite en cada cambio (`.github/workflows/pruebas.yml`), pero no frena la publicación: hay que mirarlas.
- Verla con datos inventados: `python3 -m http.server` y abrir `http://localhost:8000/?demo=1`. Con `&tema=oscuro` o `&tema=claro` se fuerza el tema.
- Copia para Claude: `python3 tools/build-artifact.py <carpeta vacía>`.

## Reglas
- Este repositorio es público: nunca datos reales, ni siquiera como ejemplo o en una prueba.
- El mismo código corre dentro y fuera de Claude. Todo lo que use `globalThis.claude` va detrás de `CLOUD`, con una alternativa que sirva sin Claude.
- Un campo nuevo del estado se agrega en `newState()`, `upgrade()` y `problemIn()` (js/model.js), en `CONFIG_FIELDS` (js/cloud.js) si no es movimiento ni deuda, en `DATOS.md` y en `tests/datos-prueba.mjs`.
- Dentro de Claude escriben a la vez la app, el chat y una tarea diaria. `js/cloud.js` junta los cambios campo por campo: no volver a guardar un documento entero sin releerlo, y correr `tests/sincronia.test.mjs`.
- Todo dato de un archivo, del chat o de la base puede venir mal: pasa por `legible()` o `problemIn()` (js/model.js), los colores por `safeColor()`, y se muestra con `h()`, nunca con HTML.
- Montos en céntimos enteros. Una transferencia o el pago de una tarjeta nunca es gasto.
- Nada de scripts, fuentes ni conexiones de terceros. No tocar `js/crypto.js` sin probar que un respaldo viejo se abra.
- Al publicar: subir `APP_VERSION` (js/app.js) y `VERSION` (sw.js) juntas; un archivo nuevo se agrega a `FILES` en `sw.js`.
- La rama `main` se publica sola en GitHub Pages: lo que se sube llega al teléfono de su dueño.

## Una pantalla, un propósito
Su dueño pide la mínima saturación. Antes de agregar algo a una pantalla, comprobar que ayuda a su propósito; si no, va a un toque de distancia (detalle, hoja o bloque cerrado con `fold`).
- Inicio: cuánto tengo y qué se movió en el periodo. Avisos (campana): lo que falta hacer, y nada de eso en Inicio. Buscar (lupa): encontrar un movimiento. Registrar: anotar en segundos todo lo que mueve dinero. Deudas: cuánto me deben y cuánto debo, a personas y a bancos (tarjetas, préstamos, cuotas). Reportes: entender un periodo, de lo general al detalle. Más: lo que no se usa a diario. Cuentas: cuánto tengo y dónde; lo que debo se ve en Deudas. Presupuestos: un mes a la vez, y cada mes tiene el suyo.
- Que la persona no piense: lo que la app ya sabe se propone o se llena solo (descripciones, lugares, reparto, cuenta de la última cuota), y lo que registra con un toque se puede deshacer.
- Los totales y las filas muestran lo que le costó a él (`countedAmount`), nunca el total pagado por todos.
- Una sola cifra grande por pantalla, y sin párrafos de explicación: eso vive en "Cómo funciona".

- Una función vive en un solo lugar. Claude aparece solo en Reportes (preguntar, en el encabezado) y en Registrar (registrar con palabras), y solo si `sample` responde: fuera de Claude no queda ningún botón que no sirva.
- Pagar una cuota o un gasto fijo es registrar: `F.link` en `VIEWS.edit` une el movimiento con lo pendiente. `pendingFor` reconoce por nombre exacto; ante la duda no une.

## Sirve para cualquier persona y teléfono
- Nada supone el nombre, el teléfono ni las cuentas de su dueño. Las instrucciones cambian con `ANDROID` e `IOS`.
- Fuera de Claude, el botón Atrás de Android cierra la hoja o vuelve una pantalla (`syncHistory`): una hoja nueva se abre con `sheet` o `dialog` para que funcione.

## Reglas de diseño (desde la 2.8)
Pedidas por su dueño y contrastadas con guías públicas. Cumplirlas en toda pantalla nueva:
- **Nada se mueve de su sitio.** Un título, un monto o un mes largo se corta o se achica; no empuja a otro elemento. Flechas en los bordes (`navBar`), cifras y filtros en columnas iguales (`cifras`, `.filtros`), renglones que aparecen y desaparecen con alto reservado (`.slot`, `.err`, `.cambio`). (web.dev, Cumulative Layout Shift.)
- **Ninguna opción depende del largo de una lista.** Agregar, buscar y cambiar de vista van arriba; aceptar y guardar quedan fijos (`sheet` con `top` y `foot`, `.pie`). Toda lista que puede crecer usa `finder` o `many`. Probar con 8 000 elementos. (NN/g: lo que queda bajo una lista sin fin no se alcanza.)
- **Un solo botón para agregar.** `addBtn`, arriba de la lista, con el nombre de lo que agrega. El "+" sin texto no se usa; en la barra inferior va con la palabra Registrar. (Apple, Buttons: texto cuando dice más que un ícono; WCAG 3.2.4: misma función, misma forma.)
- **Opciones muchas: en una hoja con buscador**, nunca extendidas en el formulario (`iconField`, `colorField`, `catSheet`). Pocas y fijas (hasta 5): `seg`. (Apple, Segmented controls.)
- **Textos objetivos.** Etiquetas con sustantivos y botones con verbos; sin preguntas ni frases de confianza. Una palabra por cosa: Gastos, Ingresos, Transferencia, Presupuesto, Deudas, Cuotas, Registrar, Descripción. (Apple, Writing.)
- **Antes de registrar un pago pendiente, comprobar que no esté ya anotado** (`maybePaid`), y preguntar. (WCAG 3.3.4, prevención de errores.)
- Todo lo que se toca mide 44 px o más. (Apple, Accessibility.)
- **Color con significado.** Cada sección tiene el suyo (`SECTION` en app.js, `data-sec` en css): Inicio turquesa, Deudas coral, Reportes azul, Más ocre; cambia el fondo, la pestaña y la cifra principal (`.sumup`, `.gran`). Los botones son siempre turquesa, lo que entra es verde (`entra`) y lo que sale es coral (`sale`), y siempre lo dice también el texto (WCAG 1.4.1). Las fichas van a color lleno; `inkOn` elige la tinta del ícono. Una prueba mide el contraste en claro y oscuro (WCAG 1.4.3 y 1.4.11): si agregas un color, agrégalo ahí.
- **Tema** (`setTheme`): Automático, Claro u Oscuro en Ajustes. Todo color nuevo necesita su versión en `@media (prefers-color-scheme: dark)`.
- El periodo es uno solo para Inicio y Reportes (`period`, `periodBar`), y se elige siempre igual, también en Buscar.
