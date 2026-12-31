# Publicar FinPlanner

## Requisitos
- PHP 8.1 o superior con `pdo_sqlite` o `pdo_mysql`, `mbstring`, `openssl`, `curl`, `iconv`.
- Apache con `mod_rewrite` y `mod_headers` (o equivalente en Nginx: ver abajo). HTTPS obligatorio (passkeys, PWA y cookies seguras lo exigen).
- Base de datos: SQLite (por defecto, un solo archivo) o MySQL/MariaDB. Las 148 pruebas automáticas pasan en ambas (SQLite y MariaDB 10.11).

## Pasos
1. Sube todo el proyecto. **El DocumentRoot debe apuntar a `public/`**; `api/`, `database/`, `storage/` y `tests/` quedan fuera de la carpeta pública.
2. Da permiso de escritura al servidor sobre `storage/` (guarda la base SQLite, la clave `app.key`, adjuntos y respaldos). No lo hagas público.
3. Crea `api/config.local.php` (no se sube a git):
   ```php
   <?php return [
     'db_driver' => 'mysql',                       // omítelo para usar SQLite
     'mysql_dsn' => 'mysql:host=localhost;dbname=finplanner;charset=utf8mb4',
     'mysql_user' => 'usuario', 'mysql_pass' => 'clave',
     'app_key' => 'cadena-larga-aleatoria',        // cifra tokens bancarios y claves de IA; guárdala en un lugar seguro
     'mail_from' => 'finplanner@tudominio.com',    // remitente de los informes por correo
   ];
   ```
4. Abre el sitio y **crea tu cuenta**: la primera persona que se registra es el administrador y después el registro se cierra (para sumar a tu pareja usa Informes → Compartir con la familia).
5. Activa la verificación en dos pasos y/o una passkey en Ajustes → General.

## Tareas programadas (cron, una vez al día)
```
0 7 * * *  php /ruta/api/cron/reports.php                      # informes programados por correo
0 3 * * *  FP_BACKUP_PASSWORD='clave' php /ruta/api/cron/backup.php   # respaldo cifrado (conserva 14)
0 6 * * *  php /ruta/api/cron/sync.php                          # sincronización bancaria (si usas SimpleFIN)
0 8 * * *  php /ruta/api/cron/alerts.php                         # alertas
```
Sin cron todo sigue funcionando: los informes pendientes salen al abrir la app y puedes sincronizar a mano.

## Si olvidas la contraseña
`php api/tools/reset-password.php tu@correo.com "nueva contraseña"` (solo se ejecuta desde la consola del servidor; cierra las demás sesiones).

## Lista antes de abrirlo al público
- [ ] HTTPS activo y probado (el candado aparece y `Strict-Transport-Security` llega).
- [ ] `storage/` y `api/` no se pueden abrir desde el navegador (prueba `https://tudominio/api/bootstrap.php` y `/storage/app.key`: deben dar 404).
- [ ] Respaldo diario programado **y una restauración de prueba** (Ajustes → Datos y respaldo).
- [ ] Verificación en dos pasos activada y códigos de recuperación guardados.
- [ ] Un correo de prueba con «Enviar ahora» en Informes programados (depende del `mail()` de tu hosting; si no sale, pide a tu proveedor activar el envío).
- [ ] Probado en tu celular: instalar como app (Añadir a pantalla de inicio).

## Nginx (equivalente al .htaccess)
```
location / { try_files $uri /index.html; }
location /api/ { try_files $uri /api/index.php?$query_string; }
location ^~ /s/ { try_files /share.html =404; }
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
```

## Correo (recuperación de contraseña e informes)
- Se envía con `mail()` de PHP: en hosting compartido suele funcionar; en un VPS necesitas un MTA (postfix/msmtp). Define `FP_BASE_URL=https://tu-dominio.com` (o el ajuste `base_url`) para que los enlaces apunten a tu sitio.
- Prueba: pide «¿Olvidaste tu contraseña?» con tu correo y revisa también el spam. Si no llega, el servidor no está enviando correo.
- Para emergencias sin correo: `php api/tools/reset-password.php`.

## Bancos: Plaid (opcional)
- Crea cuenta en dashboard.plaid.com, copia `client_id` y `secret` (Sandbox para probar), actívalos en Ajustes → Conexiones bancarias y activa «Hosted Link» en el panel de Plaid. Para bancos reales hay que pedir acceso a Producción (Plaid lo aprueba y puede cobrar por conexión).
- SimpleFIN sigue disponible; puedes usar ambos.
