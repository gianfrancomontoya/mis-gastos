# Mis Gastos

App personal de gastos e ingresos en soles y dólares, para iPhone (web app instalable).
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
Registro rápido (gasto, ingreso, transferencia), cuentas con saldo, divisiones y
préstamos, presupuestos mensuales con avisos, gastos fijos como sugerencias que se
confirman, reportes por mes y categoría, búsqueda y filtros, importación desde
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
1. En la versión de Claude: **Más → Respaldo y exportar → Exportar todo (JSON)**, o el respaldo cifrado.
2. En la app independiente: crear el PIN y **Más → Respaldo y exportar → Elegir archivo de respaldo**.
Se conserva todo. Fuera de Claude no existe "Pídele a Claude" ni el registro directo desde el chat;
en su lugar, **Más → Ajustes → Pegar desde tu IA** sirve con cualquier IA. Para leer los datos sin la app:
`python3 tools/leer_exportacion.py <archivo.json> <carpeta>`.
Para publicarla en otro lugar basta copiar esta carpeta a cualquier servidor web con HTTPS.

## Instalar en iPhone
1. Abrir la dirección de la app en **Safari**.
2. Compartir → **Agregar a pantalla de inicio**.
3. Abrir desde el ícono y crear el PIN. (Los datos de Safari y los de la app
   del ícono son independientes en iOS.)

## Desarrollo
Archivos estáticos, sin compilación. Para probar en local:
`python3 -m http.server` y abrir `http://localhost:8000`.
Pruebas (Node 22 o más y Python 3; datos inventados): `cd tests && npm ci --ignore-scripts && npm test`; también corren solas en GitHub con cada cambio.
Al publicar una versión nueva, cambiar `VERSION` en `sw.js` y `APP_VERSION` en `js/app.js`.
