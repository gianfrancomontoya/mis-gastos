# Mis Gastos

App personal de gastos e ingresos en soles y dólares, para iPhone y Android (web app instalable).
Reemplaza a Monefy.

- **Privada**: no hay servidor, cuentas ni analítica. Los datos viven solo en el
  teléfono, en IndexedDB, cifrados con AES-256-GCM. La clave de datos se envuelve
  con una clave derivada del PIN (PBKDF2-SHA256, 600.000 rondas).
- **Sin conexiones externas**: Content-Security-Policy estricta (`default-src 'none'`,
  `connect-src 'self'`), sin scripts ni fuentes de terceros. Funciona sin internet
  gracias a un service worker que solo guarda los archivos de la app.
- **Este repositorio solo tiene código.** Nunca subas aquí respaldos ni CSV
  (el `.gitignore` los bloquea).

## Funciones
Registro rápido (gasto, ingreso, cuotas, dinero entre cuentas), cuentas con saldo,
deudas (lo que debes y lo que te deben, con personas, bancos u otras entidades, en un pago o en cuotas, con o sin intereses) con una lista de personas y su mensaje de WhatsApp, presupuestos por categoría que pueden cambiar cada mes, reportes por semana, mes, año o fechas elegidas, avisos en un solo lugar, gastos fijos como sugerencias que se
confirman, reportes con la evolución de seis meses y por categoría, búsqueda y filtros, importación desde
Monefy (CSV, sin duplicar), pegado de movimientos generados por cualquier IA
(ver `FORMATO-PEGAR.md`), respaldo cifrado, exportación completa en JSON y CSV, bloqueo con PIN y
bloqueo automático.

## Versión dentro de Claude
El mismo código se publica también como artifact en la cuenta de Claude de su dueño
(`python3 tools/build-artifact.py <salida>`). Ahí los datos van a la base de datos
privada del artifact para que Claude pueda registrar movimientos desde el chat y
analizarlos; el PIN solo bloquea la entrada. El esquema de datos, la exportación
y cómo registra Claude un movimiento están en `DATOS.md`.

## Usarla sin Claude
La app no depende de Claude: es HTML, CSS y JavaScript sin compilación ni dependencias.
1. En la versión de Claude: **Más → Respaldo → Exportar todo (JSON)**, o el respaldo cifrado.
2. En la app independiente: crear el PIN y **Más → Respaldo → Elegir archivo de respaldo**.
Se conserva todo. Fuera de Claude no existen los chats de Registrar y de Reportes ni el registro directo desde Claude;
en su lugar, **Más → Ajustes → Pegar desde tu IA** sirve con cualquier IA. Para leer los datos sin la app:
`python3 tools/leer_exportacion.py <archivo.json> <carpeta>`.
Para publicarla en otro lugar basta copiar esta carpeta a cualquier servidor web con HTTPS.

## Instalar
**iPhone:** abrir la dirección en **Safari** → Compartir → **Agregar a pantalla de inicio**, abrirla desde el ícono y crear el PIN.
(Los datos de Safari y los de la app del ícono son independientes en iOS.)

**Si olvidas el PIN:** al crearlo, la app da un código de recuperación. Con él, en "Olvidé mi PIN", se crea otro y los datos siguen iguales. Sin el código, solo queda restaurar un respaldo.

**Ícono discreto:** en Más → Ajustes → Ícono y nombre hay cinco íconos que no hablan de dinero, cada uno con su enlace. En iPhone el ícono de una app ya agregada no cambia: primero un respaldo cifrado, luego agregar la nueva, restaurar, comprobar, y al final borrar la anterior. Es solo apariencia: lo que protege los datos es el PIN.

**Android:** abrir la dirección en **Chrome** → **Instalar** (o ⋮ → Agregar a pantalla principal), abrirla desde el ícono y crear el PIN.

Cada persona usa su propia copia: los datos quedan cifrados solo en su teléfono y nadie más los ve, tampoco quien publicó la app.
Para pasar de un teléfono a otro, guardar un respaldo cifrado y restaurarlo en el nuevo.

## Desarrollo
Archivos estáticos, sin compilación. Para probar en local:
`python3 -m http.server` y abrir `http://localhost:8000`.
Pruebas (Node 22 o más y Python 3; datos inventados): `cd tests && npm ci --ignore-scripts && npm test`; también corren solas en GitHub con cada cambio.
Al publicar una versión nueva, cambiar `VERSION` en `sw.js` y `APP_VERSION` en `js/app.js`.
