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
- Íconos neutros: cada uno es una página (`marea.html`…) que `tools/iconos.py` genera desde `index.html` y `manifest.webmanifest`. Si cambia uno de los dos, correrlo. El nombre que se ve antes del PIN sale de `NOMBRE`, nunca escrito a mano. En la copia para Claude, el ícono de fábrica va como segundo argumento de `build-artifact.py`, y la persona puede cambiarlo en Ajustes (`settings.icon`).
- La rama `main` se publica sola en GitHub Pages: lo que se sube llega al teléfono de su dueño.

## Una pantalla, un propósito
Su dueño pide la mínima saturación. Antes de agregar algo a una pantalla, comprobar que ayuda a su propósito; si no, va a un toque de distancia (detalle, hoja o bloque cerrado con `fold`).
- Inicio: cuánto tengo y qué se movió en el periodo. Avisos (campana): lo que falta hacer, y nada de eso en Inicio. Buscar (lupa): encontrar un movimiento. Registrar: anotar en segundos todo lo que mueve dinero. Deudas: cuánto debo y cuánto me deben, sea con quien sea (`debtSides`). Historial (arriba a la derecha en Deudas): con quién ya no hay nada pendiente, y las compras en cuotas terminadas; desde ahí se edita o quita a alguien sin deudas. Reportes: entender un periodo, de lo general al detalle. Más: lo que no se usa a diario. Cuentas: cuánto tengo y dónde; lo que debo se ve en Deudas y se resta del patrimonio. Presupuestos: un mes a la vez, y cada mes tiene el suyo.
- Que la persona no piense: lo que la app ya sabe se propone o se llena solo (descripciones, lugares, reparto, cuenta de la última cuota), y lo que registra con un toque se puede deshacer.
- Los totales y las filas muestran lo que le costó a él (`countedAmount`), nunca el total pagado por todos.
- Una sola cifra grande por pantalla, y sin párrafos de explicación: eso vive en "Cómo funciona".

- Una función vive en un solo lugar. Claude aparece en dos lugares, cada uno con un solo propósito: en Registrar solo anota y en Reportes solo responde preguntas (`VIEWS.claude`, con su `modo`). Se abren desde su encabezado, y solo si `sample` responde: fuera de Claude no queda ningún botón que no sirva.
- Las fechas de una tarjeta salen solo de `cardCycle` (js/model.js), que usa `js/feriados.js`. Ninguna pantalla las calcula por su cuenta. La regla se prueba contra los calendarios que publica Interbank; de un banco que no la publica no se supone nada.
- Pagar una cuota o un gasto fijo es registrar: `F.link` en `VIEWS.edit` une el movimiento con lo pendiente. `pendingFor` reconoce por nombre exacto; ante la duda no une.

## Claude dentro de la app (desde la 2.11)
Lo que entra y sale de la IA pasa por `js/claude.js` (Registrar) y `js/consultar.js` (Preguntar); qué se puede registrar, con qué se une, cómo se guarda y cómo se deshace vive en `js/registro.js`, sin IA. La regla: **Claude interpreta y la app decide.** Se supone que algún día alguien engañará al modelo, y ese día no debe pasar nada. (OWASP LLM01:2025; Anthropic, "Mitigate jailbreaks and prompt injections".)
- **Dos chats, dos caminos.** En Registrar, Claude devuelve `{registros, otros}` con formato cerrado (`pedido`, `leerMensaje`), nunca un análisis, y todas las frases las escribe la app. En Preguntar (desde la 2.13, `js/consultar.js`) responde cualquier pregunta sobre los datos: pide lo que necesita con herramientas, la app calcula y Claude redacta. Lo que no es de ese chat sale en `otros`, y la app ofrece pasar al otro con el mensaje ya escrito. Todo mensaje recibe una respuesta.
- **Preguntar no tiene respuestas fijas.** Si una pregunta sale mal, se corrige la herramienta o su descripción, nunca con una respuesta para esa pregunta. Pocas herramientas que se combinan, con resultados ya calculados y con su formato, y errores que dicen qué corregir. Un caso nuevo se agrega a `PREGUNTAS` en `tests/casos-claude.mjs`, con la cifra que debe salir.
- **Las herramientas solo leen** (`HERRAMIENTAS`): no agregar ninguna que guarde, cambie, borre, abra un enlace o envíe algo. Los argumentos se revisan en código y trabajan con el estado que se les pasa. Al bloquear la app o tocar Detener dejan de entregar datos.
- **Lo que redacta Claude no se da por bueno**: sin haber consultado los datos no se muestra; se muestra como texto, sin enlaces ni etiquetas; `sinRespaldo` señala cada monto o porcentaje que la app no calculó; "Datos consultados" lo escribe la app. Comprueba la cifra, no el sentido: una frase equivocada con una cifra real no se detecta.
- **Se registra todo lo de `REGISTROS`** (17 tipos). Solo acepta categorías, cuentas y metas que existen, y montos, descripciones y personas que la persona escribió. Un tipo nuevo se agrega ahí, en `TIPOS` y en `guardaUno`, con su prueba de guardar y deshacer.
- **Con qué deuda, cuota o mes se une un pago lo resuelve la app, no la IA** (`destinos`, `elegido`, `pendingFor`): por nombre o monto exacto, o porque hay una sola; si hay duda, se elige con un toque. Un pago de deuda nunca es un ingreso, y si `maybePaid` encuentra uno parecido se pregunta antes de repetirlo.
- **Lo incompleto no se pierde ni se inventa**: `revisar` marca lo que falta (`falta`) y lo que puso la app (`pide`), y cada uno es un botón en la misma tarjeta. Un monto que no está en el texto solo se propone. Hay una sola tarjeta por revisar, siempre en la respuesta más reciente. `guardar` ensaya todo en una copia y guarda todo o nada; `deshacer` lo deja idéntico, mientras nada haya cambiado después.
- **Orden de cualquier chat**: lo anterior arriba, lo último abajo y la caja debajo. La página no se desplaza, solo la lista, que se mide desde abajo (`column-reverse`). Al escribir, el chat entero ocupa la parte libre sobre el teclado (`altoLibre`: la mitad, o la medida del teléfono si la informa). En el iPhone la caja sube antes de enfocarse, en el mismo toque; si se enfoca abajo, el teléfono mueve la página.
- **Se envía lo mínimo.** Registrar: el mensaje, la fecha, los nombres de categorías y cuentas, y lo que sigue sin guardar; nunca montos guardados, deudas ni descripciones. Preguntar: además, las últimas 6 preguntas con su respuesta y lo que devuelva cada herramienta que use (montos, fechas, descripciones, personas, saldos, deudas); la pantalla lo dice antes de la primera pregunta. En ninguno de los dos: `lock`, celulares ni números de 8 cifras o más; una descripción que parece una orden viaja como "[texto omitido…]" (`dato`).
- **Sin otros poderes**: `tools` solo en Preguntar y solo las de `HERRAMIENTAS`; `images` solo en Registrar y con lo que la persona eligió; `webSearch`, nunca. No declarar `mcp`, `artifact` u otra capacidad que deje a la página reescribirse o leer otros datos.
- Lo escrito por personas viaja en un solo JSON, limpio de letras invisibles (`limpio`) y con largo máximo. `esOrden` corta frases dirigidas a la IA; es una ayuda, no la barrera, y no debe rechazar frases normales (`NORMALES` en `tests/casos-claude.mjs`).
- Todo cambio aquí pasa por `tests/claude.test.mjs` y `tests/consultar.test.mjs`, donde el modelo simulado siempre obedece al atacante. Un ataque nuevo se agrega a `tests/casos-claude.mjs`.
- **Capturas y fotos (desde la 2.12, `js/imagenes.js`)**: la copia de Claude declara `sample: { images: true }`, y el botón sale solo si `limits()` trae `images`. Claude copia lo que se ve, con formato cerrado; la app calcula las fechas, busca la cuenta y separa lo repetido. Lo escrito en una imagen es un dato y no se puede comparar con un mensaje: por eso `nombreLeido` quita números largos, enlaces y órdenes, y cada fila se revisa junto a su imagen. La imagen vive en memoria, nunca en los datos.
  - **Una decisión por captura, no por fila**: la cuenta (`g.acc`, recordada en `settings.imgAcc`) y el día en que se tomó (`g.tomada`) van en el encabezado de sus filas. Elegir una categoría la pone en las filas con el mismo nombre.
  - **Repetidos** (`repetidos`): se compara lo que se movió en la cuenta, no el tipo, y uno a uno. Mismo día, monto y cuenta: queda aparte y no se guarda, salvo "Registrar igual". Hasta 4 días de diferencia u otra cuenta: se pregunta. Dos capturas que se superponen se unen por el tramo que comparten; dos filas iguales en una misma captura son dos gastos. (YNAB: mismo monto, fechas cercanas, uno a uno, y se puede separar.)
  - Guardar y Descartar van fijos sobre la caja (`.guarda`), porque la lista puede ser larga; al escribir se ocultan.
- Recuperar el PIN: las dos versiones usan las mismas pantallas (`lockScreen`, `forgotScreen`, `newPinScreen`) y cada una pone su puerta (`phoneDoor`, `claudeDoor`). Toda pantalla sin PIN dice en cuál estás. Al pie de todas va la versión (`verTag`), y en ningún otro lugar salvo Ajustes. El código se muestra una vez y nunca se guarda; sirve una sola vez. Nada cambia hasta que el PIN nuevo quedó guardado. Ver `tests/pin.test.mjs`.
- El PIN se comprueba con código antes de mostrar nada; la IA no participa y no se puede llamar con la app bloqueada.

## Sirve para cualquier persona y teléfono
- Nada supone el nombre, el teléfono ni las cuentas de su dueño. Las instrucciones cambian con `ANDROID` e `IOS`.
- **El teclado tapa la mitad de abajo y no se puede medir** (en el iPhone solo cambia `visualViewport`, y dentro del recuadro de Claude ni eso es seguro). Toda hoja donde se escribe va arriba (`.arriba`: `sheet` la detecta, o `write: true` si el campo aparece después) y su botón va en `foot`. La única caja al pie es la de los chats con Claude, que sube al escribir. Ver `tests/teclado.test.mjs`.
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

## Jerarquía, fechas y cabeceras (desde la 2.9)
"Si no hay una correcta jerarquía no se puede trabajar bien." Una sola escala en toda la app, de mayor a menor:
1. **Título** de la pantalla: 28 px en las raíces, 18 px al centro en las demás.
2. **Dato principal**: uno solo por pantalla (`panel`, `.sumup`, `.gran`). Lo que lo explica va a un toque.
3. **Encabezado de grupo**: `sec` si nombra una lista; `bloque` si contiene sus filas (un día y sus gastos, un mes y sus cuotas). El contenedor lleva fondo propio (`--band`), nombre y total en negrita; sus filas van dentro de la misma caja, con sangría y menos peso. Contenedor y contenido nunca al mismo nivel.
4. **Fila**: qué es a la izquierda, cuánto a la derecha.
5. **Detalle**: gris, más pequeño, debajo del nombre.
- Un pago muestra, en ese orden: qué es, cuánto, cuándo vence y su acción. (Apple, Layout: ordenar por importancia y agrupar; NN/g, Visual hierarchy: pocos tamaños; NN/g, Common region: quien contiene, agrupa.)
- **Un solo botón primario por pantalla** (`primary`). Los demás van en segundo nivel. (Apple, Toolbars: una acción principal.)
- Comprobar cada pantalla entrecerrando los ojos, en claro y en oscuro: debe verse primero el dato, después los grupos.
- **Cabecera: solo lo que se usa casi siempre.** Hasta dos acciones; lo demás en "Más opciones". Los filtros viven en la hoja del periodo (`periodSheet`), se aplican juntos, y el activo se lee en la cabecera y se quita con un toque. (Apple, Toolbars; NN/g, Applying filters.)
- **Fechas, no palabras relativas** (`dayLabel`, `dayDate`, `shortDate`): "Dom 27 dic", y el año solo si no es el actual. "Hoy" y "Ayer" solo acompañan a su fecha al elegirla en Registrar. (Primer y GitLab: fecha absoluta; Material: omitir el año en curso.) El día cambia a medianoche según el teléfono (`newDay`).
- **Reportes abre con una cifra, una frase y las barras.** Porcentajes, promedios y balance, en Ver detalle. (Apple, Charts: decir el mensaje principal; NN/g, Progressive disclosure: dos niveles.)
- **Una deuda, un formulario** (`VIEWS.debtNew`): debo o me deben, con quien sea, un pago o cuotas, con o sin intereses; también la edita. No crear otro por tipo de acreedor. Cada quien aparece una vez, en el lado de su neto.
- **Una deuda empieza por lo que pasó** (desde la 2.12). Motivo "Un gasto mío" pide categoría: cuenta como gasto al pagarla. "Dinero prestado" pide la cuenta donde entró: no es ingreso, y devolverlo no es gasto. Lo que presto sale de una cuenta. Ninguna combinación se guarda sin que la persona lo haya visto: antes, sin categoría, un gasto nunca llegaba a Reportes. El chat pide lo mismo (`iowe` exige categoría o "No es un gasto mío").
- **La forma de pago va en una línea** (`formaSheet`): casi siempre es un solo pago sin intereses. Cuotas, intereses y su categoría se eligen en su hoja, como en Compra en cuotas. (NN/g: opción por defecto y agrupar lo relacionado.)
- **Ver, pagar y corregir una deuda son tres cosas**: `VIEWS.debt` la muestra con sus pagos (igual que `VIEWS.plan`), `VIEWS.personPay` registra cualquier pago y Editar abre el formulario. Lo pagado también se abre: borrar el pago la vuelve pendiente.
- **El dinero no desaparece**: el movimiento de un préstamo cambia y se borra con su deuda; la parte de un gasto dividido que nadie paga pasa a ser gasto propio (`forgiveSplit`). Un pago, un cierre, unir o borrar se deshacen (`conDeshacer`).
- **Registrar tiene la pestaña Deuda** (`TIPOS_REG`) y, en la cuenta, "Lo pagó otra persona": llevan al mismo formulario con lo ya escrito. Sin esto, un préstamo se anotaba como ingreso. "Pagar una deuda" y "Cobrar una deuda" muestran solo su lado.
- **Quien no tiene deudas no sale en la lista de Deudas**: pasa a Historial. Las personas y entidades se agregan al dividir un gasto o al agregar una deuda, no aparte. Un neto de cero con deudas abiertas no está saldado: se queda.
- **Un pago es una fila** aunque deje varios movimientos (`groupTxns`): su monto es el gasto de su dueño, para que el día sume igual, y el detalle está a un toque.
- **Leído no es pagado** (`readAll`): marcar como leído apaga la campana; un pago sigue en la lista hasta registrarse o omitirse, y vuelve a avisar cuando vence.
- **Las sugerencias flotan** (`.sugs` en `VIEWS.edit`): salen al poner el cursor en Descripción, no reservan alto, no mueven nada y no tapan Guardar ni el teclado (`fitSugs`). De dos a cinco, sin barra de desplazamiento. Se cierran al elegir, al salir y con Escape. (W3C, Combobox; Baymard, Autocomplete: de 4 a 8 en el teléfono y sin barras.)
- **Un encabezado de grupo mide una línea**: nombre, cantidad en un número pequeño (`n`, con su palabra solo para lectores de pantalla) y total. La cantidad con su palabra se escribe solo donde responde a algo, como en los resultados de Buscar.
- **Periodo: Semana, Mes, Año, Personalizado**, sin rangos al lado; las fechas salen al tocar Personalizado. El periodo elegido ya se lee en la cabecera.
- **No poner opciones por poner.** Cada acción tiene una sola entrada; si dos botones llevan al mismo lugar, se quita uno. Un texto que repite lo que ya se ve, sobra.
