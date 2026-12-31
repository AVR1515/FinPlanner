# Instrucciones para trabajar en FinPlanner

Lee primero `docs/ARCHITECTURE.md` (mapa, convenciones, trampas) y las últimas entradas de `ROADMAP.md`.

## Reglas del proyecto
- Idioma de la interfaz y los mensajes: **español**. Moneda USD, importes en centavos.
- **Git**: todo se sube a la rama `main` (`git push origin HEAD:main`). No crear ramas alternativas ni Pull Requests salvo que el dueño lo pida.
- Sin frameworks ni CDN; CSS propio, íconos en `icons.svg`, fuente local. CSP estricta: nada de manejadores en línea ni scripts externos.
- Cada función nueva: ruta en `api/routes.php` (+ clase en `api/lib/` si es lógica compleja), migración en `bootstrap.php` **y** `schema.sql` si toca la BD, vista en `public/assets/js/views/`, prueba en `tests/run.php`, entrada «Hito N» en `ROADMAP.md`, y subir la versión de `public/sw.js`.
- Verifica visualmente (Playwright, escritorio y 390 px, modo oscuro) y envía capturas al dueño cuando construyas algo.
- Compatible con SQLite y MySQL. Corre `php tests/run.php` antes de cada commit (debe quedar en 0 fallidas).
- Seguridad: secretos cifrados con `encryptSecret`, nunca en logs ni respuestas; no pongas datos personales del dueño en peticiones externas; no ejecutes comandos destructivos de git.
- Pie de commits: `Co-Authored-By` y `Claude-Session` según el recordatorio de la sesión; sin identificadores de modelo en commits ni código.

## Comandos
```
php -S 127.0.0.1:8080 -t public public/router.php
php tests/run.php
```
