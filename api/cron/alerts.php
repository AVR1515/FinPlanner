<?php
// Uso (cron, diario): php api/cron/alerts.php — envía por correo las alertas importantes nuevas a quien activó «Resumen por correo».
require __DIR__ . '/../bootstrap.php';
foreach (all('SELECT id, email, name FROM users') as $u) {
    $uid = (int)$u['id']; if (empty(Reports::alertPrefs($uid)['email'])) continue;
    $new = []; foreach (Reports::alerts($uid) as $a) { if ($a['level'] === 'info') continue; if (one('SELECT id FROM alert_state WHERE user_id=? AND akey=?', [$uid, 'mail:' . $a['key']])) continue; $new[] = $a; }
    if (!$new) continue;
    $body = "Hola {$u['name']},\n\nEstas alertas de FinPlanner necesitan tu atención:\n\n" . implode("\n", array_map(fn($a) => '• ' . $a['text'], $new)) . "\n";
    if (@mail($u['email'], 'FinPlanner: ' . count($new) . ' alerta(s)', $body, 'Content-Type: text/plain; charset=UTF-8')) { foreach ($new as $a) insert('alert_state', ['user_id' => $uid, 'akey' => 'mail:' . $a['key'], 'until' => date('Y-m-d', strtotime('+45 days'))]); echo "user $uid: " . count($new) . " alertas enviadas\n"; }
    else echo "user $uid: no se pudo enviar el correo (¿mail() configurado en el servidor?)\n";
}
