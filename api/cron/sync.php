<?php
// Usage (cron, daily): php api/cron/sync.php
require __DIR__ . '/../bootstrap.php';
foreach (all("SELECT id, user_id FROM bank_connections WHERE status IN ('active','error')") as $c) {
    try { $r = SimpleFin::sync((int)$c['user_id'], (int)$c['id']); echo "conn {$c['id']}: +{$r['transactions_new']} tx\n"; }
    catch (Throwable $e) { echo "conn {$c['id']}: " . $e->getMessage() . "\n"; }
}
foreach (all('SELECT DISTINCT user_id FROM securities UNION SELECT DISTINCT user_id FROM watchlist') as $u) {
    try { $r = Quotes::refresh((int)$u['user_id']); echo "quotes user {$u['user_id']}: {$r['updated']} updated\n"; } catch (Throwable $e) { echo 'quotes: ' . $e->getMessage() . "\n"; }
}
