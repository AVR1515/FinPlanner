# FinPlanner

Planificador financiero personal, web y PWA, compatible con Quicken / Simplifi.
**PHP 8 + SQL (SQLite o MySQL) · JavaScript vanilla · CSS propio sin frameworks · todo local (sin CDN).**

Guía técnica para retomar el proyecto: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Reglas de trabajo: [CLAUDE.md](CLAUDE.md) · Roadmap e historial: [ROADMAP.md](ROADMAP.md) · Proveedores bancarios: [docs/BANK-DATA-PROVIDERS.md](docs/BANK-DATA-PROVIDERS.md) · Migración desde Quicken: [docs/QUICKEN-MIGRATION.md](docs/QUICKEN-MIGRATION.md)

## Ejecutar en local

```bash
php -S localhost:8080 -t public public/router.php
```

Abre http://localhost:8080, crea una cuenta y pulsa **Cargar ejemplo** (o importa `docs/samples/sample-quicken.qif`).
La base de datos SQLite se crea sola en `storage/`. Para MySQL define `FP_DB_DRIVER=mysql`, `FP_MYSQL_DSN`, `FP_MYSQL_USER`, `FP_MYSQL_PASS` (o `api/config.local.php`).

## Qué incluye
Dashboard configurable, transacciones con centro de revisión (duplicados, comercios, reglas), cuentas, patrimonio, plan de gastos con rollover, metas, facturas y suscripciones, planificación (pronóstico, deudas, «¿puedo permitírmelo?», jubilación), inversiones (lotes, dividendos, asignación y rebalanceo, rendimiento vs. índice), informes con PDF y envío programado, IA opcional, hogar con roles, 2FA y passkeys, recuperación de contraseña por correo, respaldo cifrado, modo sin conexión, importación Quicken/Simplifi y conexión bancaria con **SimpleFIN y/o Plaid**.

## Estructura

| Ruta | Contenido |
|---|---|
| `public/` | Document root: SPA (`index.html`, `assets/`), PWA (`manifest`, `sw.js`), `api/index.php` |
| `api/` | Rutas REST, librerías (parsers, importador, SimpleFIN, informes) |
| `database/schema.sql` | Esquema portable SQLite/MySQL (importes en centavos) |
| `docs/` | Decisiones y notas |

## Despliegue (Apache; guía completa en docs/DEPLOY.md)
Apunta el DocumentRoot a `public/` (incluye `.htaccess`). Mantén `api/`, `database/` y `storage/` fuera del docroot. Usa HTTPS y programa `php api/cron/reports.php` a diario para los informes programados por correo, y `php api/cron/sync.php` a diario si usas SimpleFIN.

## Pruebas

`php tests/run.php` arranca un servidor temporal con una base de datos propia y ejecuta las pruebas automáticas.
