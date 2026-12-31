# Formato "Pegar desde tu IA" (Mis Gastos v1)

Cualquier IA (Claude u otra) genera estas líneas en el chat; el dueño de la app las
copia y las pega en **Más → Ajustes → Pegar desde tu IA**. Ahí mismo, "Copiar instrucciones
para la IA" copia este formato con sus categorías y cuentas. La app muestra una vista previa y nada se guarda
hasta que él toca "Guardar".

Un movimiento por línea, campos separados por `|`. Líneas vacías o que empiezan
con `#` se ignoran. Moneda: soles (PEN) siempre.

```
fecha | gasto | monto | categoría | cuenta | nota
fecha | ingreso | monto | categoría | cuenta | nota
fecha | transferencia | monto | Origen > Destino | nota
fecha | me debe | monto | Persona | nota
fecha | le debo | monto | Persona | nota
fecha | gasto | monto | categoría | cuenta | nota | dividir: Ana 30, Luis 30
fecha | gasto | monto | categoría | cuenta | nota | dividir: Ana, Luis
```

- **fecha**: `AAAA-MM-DD`, `hoy` o `ayer` (también acepta `d/m/aaaa`).
- **tipo**: `gasto`, `ingreso`, `transferencia`, `me debe` o `le debo`.
- **me debe / le debo**: deudas de antes, que no salieron de sus cuentas; van a Deudas y no tocan sus saldos.
  Si él pagó algo que otra persona le debe completo, no es `me debe`: es un `gasto` con su cuenta y
  `dividir:` por todo el monto (`gasto | 30 | Taxi | Yape | taxi | dividir: Ana 30`). Si no dijo con qué pagó, pregúntale.
  `le debo` es algo que otra persona pagó por él (en su mensaje de WhatsApp aparece restando).
- **monto**: positivo, con punto decimal (`15.50`); acepta coma (`15,50`) y `S/`.
- **categoría / cuenta**: se comparan sin importar mayúsculas ni tildes. Si no
  existen, la vista previa avisa que se crearán (útil para detectar errores de
  escritura). Usa los nombres que ya tiene en la app.
- **nota**: texto libre, opcional.
- **dólares**: el monto va en la moneda de la cuenta (si la cuenta es en dólares, el
  monto es en dólares). Para un cambio de moneda usa `transferencia` y agrega al final
  `| recibí 186` con lo que llegó a la otra cuenta; si no lo pones, la app usa su tipo
  de cambio guardado. Las divisiones (`dividir:`) solo se aplican a cuentas en soles.
- **tarjetas de crédito**: son cuentas. Una compra con tarjeta es `gasto` con la tarjeta
  como cuenta. Pagar la tarjeta es `transferencia` del banco a la tarjeta
  (`BCP > Visa BCP`), nunca un gasto, para no contar dos veces.
- **dividir** (solo gastos, siempre al final): con montos = lo que debe cada
  persona; sin montos = partes iguales entre él y los nombrados. La app registra
  el gasto completo en su cuenta, cuenta como gasto solo su parte y anota a cada
  persona en Divisiones como "te debe".

Categorías por defecto. Gastos: Comida, Restaurante, Transporte, Taxi, Casa,
Servicios, Salud, Higiene, Ropa, Entretenimiento, Comunicaciones, Regalos,
Deportes, Mascotas, Viajes, Educación, Otros. Ingresos: Sueldo, Trabajos extra,
Regalos recibidos, Otros ingresos. Cuentas por defecto: Efectivo, Yape, Tarjeta
de débito. Él puede haber creado, renombrado o unido otras: si no estás seguro,
pregúntale o pídele que mire la lista al pie de la pantalla "Pegar desde tu IA".

Ejemplo:

```
hoy | gasto | 14.50 | Restaurante | Efectivo | Menú
hoy | gasto | 2.50 | Transporte | Efectivo | Pasaje
ayer | ingreso | 2500 | Sueldo | Tarjeta de débito | Sueldo diciembre
2026-12-18 | gasto | 90 | Restaurante | Yape | Cena cumple | dividir: Ana 30, Luis 30
2026-12-18 | transferencia | 100 | Efectivo > Yape | Recarga
2026-12-19 | transferencia | 50 | Dólares > BCP | Cambio | recibí 186
2026-12-01 | me debe | 100 | Ana | Deuda anterior
2026-12-15 | le debo | 10 | Ana | taxi
```

Entrega las líneas en un solo bloque de código para que pueda copiarlas de una vez.
