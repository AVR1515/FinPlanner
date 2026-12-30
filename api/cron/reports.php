<?php
// Uso (cron, diario): php api/cron/reports.php — envía por correo los informes programados que ya tocan.
require __DIR__ . '/../bootstrap.php';
echo 'Informes enviados: ' . Schedules::runDue() . "\n";
