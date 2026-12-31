# FinPlanner — guía técnica para retomar el proyecto

Documento pensado para una persona o una IA que vuelva al proyecto meses después. Léelo junto con `CLAUDE.md` (reglas de trabajo), `ROADMAP.md` (historial detallado de cada hito) y `docs/DEPLOY.md` (puesta en marcha).

## 1. Qué es
App web de finanzas personales tipo Quicken Simplifi / Mint, en español, USD, un hogar (administrador + miembros con roles). PWA. Sin frameworks ni CDN: **PHP 8.3 + PDO (SQLite en desarrollo, MySQL/MariaDB en producción) + JavaScript ES modules + CSS propio**. Importes siempre en **centavos enteros**.

## 2. Mapa del código
```
public/                  ← único directorio expuesto (DocumentRoot)
  index.html, sw.js, manifest, .htaccess, router.php (solo para php -S)
  api/index.php          ← front controller (carga api/bootstrap.php + routes.php)
  assets/css/app.css     ← todo el CSS (variables, modo oscuro, componentes)
  assets/js/main.js      ← arranque, barra superior, menús, auth, autosync, tour
  assets/js/core.js      ← get/post/put/del, state, modal(), toast(), confirmBox(), money(), icon(), formatos
  assets/js/charts.js    ← gráficas SVG propias (lineChart, barChart, donutBlock…)
  assets/js/views/*.js   ← una vista por pantalla/pestaña (render(el, {sub}))
  assets/img/icons.svg   ← sprite de íconos (id i-<nombre>)
api/
  bootstrap.php          ← DB, migraciones incrementales (migrate()), sesión, CSRF, cifrado, ApiError, ADMIN_ONLY
  routes.php             ← TODAS las rutas REST ($r->get/post/put/delete) y helpers (uid(), body(), inp(), q(), one(), all(), val(), insert())
  lib/                   ← clases autocargadas por nombre de archivo (ver §4)
  cron/                  ← sync.php, reports.php, backup.php, alerts.php
  tools/reset-password.php  ← recuperación de emergencia sin correo
database/schema.sql      ← esquema portable ({PK} y {TEXT} se sustituyen por driver)
tests/run.php            ← suite de pruebas de integración (mock_simplefin.php, mock_plaid.php)
docs/                    ← esta documentación
Dockerfile, render.yaml  ← despliegue de prueba en Render
```

## 3. Convenciones clave
- **Dinero**: enteros en centavos en BD y API; el front usa `money()`, `toCents()`, `toDollars()`.
- **Auth**: sesión PHP + cabecera `X-CSRF-Token` en toda petición que no sea GET. `uid()` = dueño de los datos (el administrador del hogar); `actorId()` = quien hace la acción. Roles: admin / editor / viewer (viewer solo GET). Rutas solo-admin en la constante `ADMIN_ONLY` (regex en `bootstrap.php`; ya incluye connections, backup, plaid, sync, share, household…).
- **Cuentas privadas**: `scopeSql()`/`hiddenAccounts()` reescriben los SELECT para ocultar cuentas privadas a otros miembros.
- **Secretos** (claves de IA, 2FA, Plaid, access URL de SimpleFIN): AES-256-GCM con `encryptSecret()/decryptSecret()`; la clave sale de `FP_APP_KEY` o `storage/app.key`. Nunca se devuelven al cliente ni se registran en logs.
- **Migraciones**: añade la tabla/columna en `database/schema.sql` **y** una migración idempotente en `migrate()` de `bootstrap.php` (try SELECT / catch → ALTER/CREATE) para instalaciones existentes.
- **Front**: sin manejadores en línea (CSP estricta: `script-src 'self'`). Todo con `addEventListener`. Cada vista exporta `render`. Textos en español. Todo botón/dato nuevo debe verse bien en móvil (390 px) y modo oscuro.
- **Service worker** (`public/sw.js`): sube la versión (`fp-vNN`) en cada cambio de assets. Excluye `/s/` y la API compartida.
- **Errores**: `throw new ApiError('mensaje en español', status)`.

## 4. Librerías (`api/lib`)
| Clase | Para qué |
|---|---|
| `Finance` | Saldos, patrimonio, posiciones de inversión, rendimiento (TWR/IRR), reglas (`applyRules`), snapshots |
| `Banks` | **Motor común de conexiones bancarias** (preview, applyLinks, sync, deduplicación, cursor, eliminados) |
| `SimpleFin`, `Plaid` | Proveedores bancarios (ver §5) |
| `Portfolio` | Lotes FIFO/promedio, ganancias realizadas, dividendos, asignación y rebalanceo |
| `Quotes` | Cotizaciones/historial (Stooq u otros) |
| `Importer`, `CsvParser`, `OfxParser`, `QifParser` | Importación Quicken/Simplifi/bancos |
| `Merchants` | Detección y fusión de comercios (con deshacer) |
| `Insights`, `Analysis` | Insights del dashboard, análisis de gasto |
| `Reports`, `ReportPdf`, `Pdf`, `Schedules`, `Mailer` | Informes, PDF propio, envío programado, correo (`mail()`) |
| `Backup` | Respaldo cifrado y restauración |
| `AI` | IA opcional (clave del usuario): asistente, recibos, categorización |
| `Totp`, `WebAuthn` | 2FA y passkeys |
| `Seeder` | Datos de ejemplo |

## 5. Bancos: cómo agregar un proveedor
`Banks::PROVIDERS` mapea clave → clase. Un proveedor implementa: `const KEY, NAME, PREFIX` (prefijo del `external_id`, p. ej. `sf:`/`pl:`), `static fetch(array $conn, ?int $sinceTs, bool $balancesOnly): array` con el formato normalizado documentado al inicio de `Banks.php` (cuentas con saldo en dólares —negativo si es deuda—, movimientos con importe negativo = gasto, `posted` timestamp; opcionales `type`, `modified`, `removed`, `cursor`), y `configured($uid)` si necesita claves. Después: rutas de alta en `routes.php`, tarjeta en `views/settings.js` → pestaña Conexiones, y un mock en `tests/` (ver `mock_plaid.php`).
- **SimpleFIN**: token de configuración → Access URL cifrada. ~$15/año.
- **Plaid**: claves propias del usuario en `users.settings.plaid`; **Hosted Link** (sin scripts externos); `transactions/sync` con `bank_connections.sync_cursor`; reconexión en modo actualización; `/item/remove` al desconectar. **Probado solo contra el simulador**, no contra Plaid real.
- Los `external_id` de movimientos son `PREFIX + id_cuenta + ':' + id_movimiento`.

## 6. Pantallas principales (qué vive dónde)
Dashboard (`dashboard.js`, widgets reordenables y presets) · Transacciones (`transactions.js`; pestaña **Revisión** = `review.js` con por revisar, sin categoría, montos grandes, duplicados, comercios, reglas sugeridas) · Cuentas · Patrimonio · Plan de gastos (`budget*.js`, rollover) · Metas · Facturas e ingresos (`bills.js`, calendario, suscripciones) · Planificación (`planning.js`: Panorama/`decisions.js`, ¿Puedo permitírmelo?/`afford.js`, deudas, qué pasaría si, jubilación) · Inversiones (`investments.js` + `invest-deep.js`: portafolio, saldos, rendimiento, lotes, dividendos, asignación) · Lista de seguimiento · Gastos · Gastos compartidos · Salud financiera · Asistente IA · Análisis · Informes (`reports.js`, constructor, programados `schedules.js`) · Ajustes (`settings.js`: general, categorías, reglas, migración, importar, conexiones, cotizaciones, IA, datos y respaldo).

## 7. Configuración (variables de entorno)
`FP_APP_KEY` (clave de cifrado) · `FP_DB_DRIVER`, `FP_MYSQL_DSN/USER/PASS`, `FP_SQLITE` · `FP_BASE_URL` (enlaces en correos) · `FP_BACKUP_DIR/KEEP/PASSWORD` · `FP_DEBUG` · pruebas/desarrollo: `FP_SIMPLEFIN_DEV=1`, `FP_PLAID_URL` (apunta Plaid a un simulador), `FP_MAIL_FILE` (escribe los correos a un archivo), `FP_TEST_MYSQL`. También `api/config.local.php`.
Cron sugeridos: `api/cron/sync.php` (bancos), `reports.php` (informes programados), `backup.php`, `alerts.php`.

## 8. Desarrollo y pruebas
```bash
php -S 127.0.0.1:8080 -t public public/router.php        # servidor local (FP_SIMPLEFIN_DEV=1 para el mock)
php tests/run.php                                          # 187 pruebas, servidor y BD temporales
FP_TEST_MYSQL='mysql:host=127.0.0.1;port=3307;dbname=finplanner;charset=utf8mb4' php tests/run.php   # contra MariaDB (usuario/clave fp/fp)
```
Las pruebas llaman a la API real con `call('MÉTODO','/ruta',body)`. Para cada función nueva: prueba de API + revisión visual con Playwright (escritorio y 390 px, sin errores de consola salvo 400/401 esperados). Compatibilidad SQLite **y** MySQL: evita `UPDATE … IN (SELECT … LIMIT)` y funciones solo de un motor.

## 9. Trampas conocidas
- `print(...) && exit` se evalúa mal en PHP; usa funciones.
- Operadores ternarios anidados sin paréntesis son error fatal en PHP 8.
- En MySQL, `error_log` necesita string (`(string)$e`).
- Cambios de contraseña/reset suben `users.session_epoch` para cerrar otras sesiones.
- El plan gratuito de Render borra los datos al reiniciar (solo para pruebas).
- `hosted.plaid.test` / Render no son alcanzables desde el sandbox de desarrollo de la IA.

## 10. Lo que NO está hecho (ideas para el futuro)
- Probar Plaid real y, si se quiere, Teller/otros proveedores (la capa ya lo permite).
- Multimoneda; aplicación nativa y notificaciones push; registro abierto con términos y privacidad; exportación para TurboTax.
- Metas conectadas al saldo de una cuenta; plan de salida de deudas ligado al plan de gastos.
- Inversiones: holdings desde Plaid, benchmark por cuenta, dividendos proyectados por calendario.
- Verificaciones solo posibles en producción: `mail()` real, SimpleFIN/Plaid con banco real, passkeys y PWA (requieren HTTPS y dominio), restauración de un respaldo.
