<?php
// Respaldo cifrado automático. Uso (cron, diario):  FP_BACKUP_PASSWORD='tu-clave' php api/cron/backup.php
// Carpeta: FP_BACKUP_DIR (por defecto storage/backups). Conserva los últimos 14 por usuario (FP_BACKUP_KEEP).
require __DIR__ . '/../bootstrap.php';
try { foreach (Backup::runAll((int)(getenv('FP_BACKUP_KEEP') ?: 14)) as $f) echo "ok $f\n"; } catch (Throwable $e) { fwrite(STDERR, 'Error: ' . $e->getMessage() . "\n"); exit(1); }
