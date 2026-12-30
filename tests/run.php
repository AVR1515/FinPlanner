<?php
/** Pruebas automáticas de FinPlanner: `php tests/run.php`. Arranca su propio servidor con una BD temporal. */
require __DIR__ . '/../api/lib/Totp.php';
$pass = 0; $fail = 0;
function t(string $name, bool $ok, string $extra = ''): void { global $pass, $fail; $ok ? $pass++ : $fail++; echo ($ok ? "  ✓ " : "  ✗ ") . $name . ($ok ? '' : "  $extra") . "\n"; }

echo "Unitarias\n";
t('TOTP vector RFC 6238 (t=59)', Totp::code('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59) === '287082');
t('Base32 ida y vuelta', Totp::unb32(Totp::b32('hola mundo!')) === 'hola mundo!');
$s = Totp::newSecret(); $c = Totp::code($s);
t('TOTP verifica el código actual', Totp::verify($s, $c) !== null);
t('TOTP rechaza reutilización', Totp::verify($s, $c, intdiv(time(), 30) + 1) === null);
t('TOTP rechaza código erróneo', Totp::verify($s, $c === '000000' ? '111111' : '000000') === null);

$port = random_int(20000, 29999); $db = sys_get_temp_dir() . '/fp_test_' . getmypid() . '.sqlite'; @unlink($db);
$proc = proc_open(['php', '-S', "127.0.0.1:$port", '-t', __DIR__ . '/../public', __DIR__ . '/../public/router.php'], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes, null, ['FP_SQLITE' => $db, 'FP_APP_KEY' => 'test-key', 'FP_SIMPLEFIN_DEV' => '1', 'PATH' => getenv('PATH')]);
$mport = $port + 1; $mproc = proc_open(['php', '-S', "127.0.0.1:$mport", __DIR__ . '/mock_simplefin.php'], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $mpipes);
register_shutdown_function(function () use ($proc, $mproc, $db) { proc_terminate($proc); proc_terminate($mproc); @unlink($db); });
for ($i = 0; $i < 50; $i++) { if (@fsockopen('127.0.0.1', $port)) break; usleep(100000); }

$jar = []; $csrf = '';
function call(string $m, string $path, ?array $body = null, bool $raw = false) {
    global $port, $jar, $csrf;
    $h = "Content-Type: application/json\r\nX-CSRF-Token: $csrf\r\n"; if ($jar) $h .= 'Cookie: ' . implode('; ', array_map(fn($k, $v) => "$k=$v", array_keys($jar), $jar)) . "\r\n";
    $ctx = stream_context_create(['http' => ['method' => $m, 'header' => $h, 'content' => $body !== null ? json_encode($body) : '', 'ignore_errors' => true]]);
    $res = file_get_contents("http://127.0.0.1:$port/api$path", false, $ctx); $hdr = $http_response_header ?? [];
    foreach ($hdr as $l) if (stripos($l, 'Set-Cookie:') === 0) { [$kv] = explode(';', substr($l, 11)); [$k, $v] = array_map('trim', explode('=', $kv, 2)); $jar[$k] = $v; }
    preg_match('/ (\d{3})/', $hdr[0] ?? '', $mm); $d = json_decode($res, true);
    return $raw ? [(int)($mm[1] ?? 0), $hdr, $res] : [(int)($mm[1] ?? 0), $d];
}
echo "API\n";
[$code, $me] = call('GET', '/auth/me'); $csrf = $me['csrf'] ?? '';
t('GET /auth/me sin sesión → user null', $code === 200 && $me['user'] === null);
[$code] = call('GET', '/accounts'); t('endpoint protegido sin sesión → 401', $code === 401 || $code === 404);
[$code, $r] = call('POST', '/auth/register', ['name' => 'T', 'email' => 'bad', 'password' => 'x']); t('registro inválido → 400', $code === 400);
[$code, $r] = call('POST', '/auth/register', ['name' => 'Test', 'email' => 't@example.com', 'password' => 'password123']); $csrf = $r['csrf'] ?? $csrf; t('registro', $code === 200 && !empty($r['ok']));
[$code] = call('POST', '/auth/register', ['name' => 'Otro', 'email' => 'otro@example.com', 'password' => 'password123']); t('instalación personal: segundo registro → 403', $code === 403);
$csrf0 = $csrf; $csrf = 'malo'; [$code] = call('POST', '/goals', ['name' => 'x']); t('CSRF inválido → 403', $code === 403); $csrf = $csrf0;
[$code, $r] = call('POST', '/demo/load'); t('datos de ejemplo', $code === 200);
[$code, $d] = call('GET', '/dashboard'); t('dashboard devuelve cuentas y salud', $code === 200 && !empty($d['accounts']) && isset($d['health']));
[$code, $nw] = call('GET', '/networth'); $net0 = $nw['current']['net'] ?? null; t('patrimonio calculado', $net0 !== null);

$y = date('Y');
foreach (['category', 'payee', 'month', 'account', 'subcategory'] as $g) {
    [, $rep] = call('POST', '/reports/run', ['flow' => 'expense', 'group' => $g, 'from' => "$y-01-01", 'to' => date('Y-m-d')]);
    $sum = array_sum(array_column($rep['rows'], 'value')); t("informe agrupado por $g: suma de filas = total", $sum === $rep['totals']['expense'], "$sum vs {$rep['totals']['expense']}");
}
[, $rep] = call('POST', '/reports/run', ['flow' => 'both', 'group' => 'none', 'from' => "$y-01-01", 'to' => date('Y-m-d')]); t('ingresos − gastos = neto', $rep['totals']['net'] === $rep['totals']['income'] - $rep['totals']['expense']);
[, $a] = call('POST', '/reports/run', ['flow' => 'expense', 'group' => 'none', 'from' => "$y-01-01", 'to' => date('Y-m-d')]);
[, $bb] = call('POST', '/reports/run', ['flow' => 'expense', 'group' => 'none', 'from' => "$y-01-01", 'to' => date('Y-m-d'), 'min' => 5000]); t('filtro de monto reduce el total', $bb['totals']['expense'] <= $a['totals']['expense']);
[, $c1] = call('POST', '/reports/run', ['flow' => 'expense', 'group' => 'none', 'from' => "$y-01-01", 'to' => date('Y-m-d'), 'compare' => true]); t('comparación incluye periodo previo', isset($c1['prev']['totals']));
[$code, $h] = call('GET', '/investments/history?range=1Y'); t('historial de inversiones', $code === 200 && count($h['series']) > 10);
[$code, $irr] = call('GET', '/investments/irr?range=6M'); t('IRR calculado', $code === 200 && isset($irr['total']['period']));

echo "Respaldo y restauración\n";
[$code, , $json] = call('GET', '/export/json', null, true); $bk = json_decode($json, true); t('exportar JSON v2', $code === 200 && ($bk['version'] ?? 0) === 2 && count($bk['transactions']) > 100);
$ntx = count($bk['transactions']); $nacc = count($bk['accounts']);
call('POST', '/data/reset', ['categories' => 1]); [, $e] = call('GET', '/networth'); t('reset vacía las cuentas', count($e['accounts']) === 0);
[$code, $rs] = call('POST', '/data/restore', $bk); t('restaurar respaldo', $code === 200 && ($rs['counts']['transactions'] ?? 0) === $ntx, json_encode($rs));
[, $nw2] = call('GET', '/networth'); t('patrimonio idéntico tras restaurar', ($nw2['current']['net'] ?? null) === $net0, ($nw2['current']['net'] ?? 'null') . " vs $net0");
[, $rep2] = call('POST', '/reports/run', ['flow' => 'expense', 'group' => 'category', 'from' => "$y-01-01", 'to' => date('Y-m-d')]); [, $rep1] = call('POST', '/reports/run', ['flow' => 'expense', 'group' => 'none', 'from' => "$y-01-01", 'to' => date('Y-m-d')]); t('gastos idénticos tras restaurar', $rep2['totals']['expense'] === $a['totals']['expense']);
[$code] = call('POST', '/data/restore', ['hola' => 1]); t('respaldo inválido rechazado', $code === 400);

echo "Centro de migración\n";
call('POST', '/data/reset', ['categories' => 1]);
$csv = "Date,Description,Amount,Category,Account\n"; $dt = strtotime('-200 days');
for ($i = 0; $i < 200; $i++) { $d = date('Y-m-d', $dt + $i * 86400); if ($i % 30 === 0) { $csv .= "$d,Payroll,3000,Paycheck,Checking\n"; $csv .= "$d,Pago tarjeta,-500,,Checking\n$d,Pago recibido,500,,Visa\n"; } if ($i % 4 === 0) $csv .= "$d,Trader Joes,-" . (80 + $i % 7) . ",Groceries,Visa\n"; }
[$code, $im] = call('POST', '/import/commit', ['text' => $csv, 'filename' => 't.csv', 'options' => ['date_order' => 'ymd']]); t('importar CSV tipo Simplifi', $code === 200 && $im['imported'] > 50, json_encode($im));
[, $sm] = call('GET', '/migration/summary'); t('resumen detecta pares de transferencias', $sm['transfer_pairs'] >= 6 && $sm['tx_count'] === $im['imported'], json_encode($sm['transfer_pairs']));
[, $tr] = call('POST', '/migration/transfers'); [, $sm2] = call('GET', '/migration/summary'); t('enlazar transferencias deja 0 pendientes', $tr['linked'] >= 6 && $sm2['transfer_pairs'] === 0);
$ids = array_column($sm2['accounts'], 'id', 'name'); [, $bl] = call('POST', '/migration/balances', ['balances' => [$ids['Checking'] => 123456]]); [, $sm3] = call('GET', '/migration/summary');
t('ajustar saldo deja el saldo exacto', $bl['adjusted'] === 1 && array_column($sm3['accounts'], 'balance', 'name')['Checking'] === 123456);
[, $nh] = call('GET', '/networth'); $h = $nh['history']; $last = end($h); t('historial de patrimonio reconstruido desde las transacciones', count($h) > 20 && $last['assets'] - $last['liabilities'] === $nh['current']['net'], count($h) . ' pts');
[, $pa] = call('POST', '/migration/accounts', ['items' => [['name' => 'Checking', 'type' => 'checking', 'balance' => 50000], ['name' => 'Apple Card', 'type' => 'credit', 'balance' => -27152], ['name' => 'Wealthfront Investment', 'type' => 'investment', 'balance' => 61029], ['name' => 'FEDERAL HOUSING ADMINISTR...', 'type' => 'mortgage', 'balance' => -13804495], ['name' => 'Casa', 'type' => 'asset', 'balance' => 14000000]]]);
[, $sm5] = call('GET', '/migration/summary'); $bb = array_column($sm5['accounts'], 'balance', 'name');
t('pegar cuentas de Simplifi: crea las que faltan y ajusta saldos exactos', $pa['created'] === 4 && $pa['adjusted'] === 1 && $bb['Checking'] === 50000 && $bb['FEDERAL HOUSING ADMINISTR'] === -13804495 && $bb['Casa'] === 14000000, json_encode([$pa, $bb]));
[, $ru] = call('POST', '/migration/rules', ['apply' => 1]); [, $ru2] = call('POST', '/migration/rules', ['apply' => 1]); t('aprender reglas es idempotente', $ru['created'] >= 1 && $ru2['created'] === 0);
[, $bu] = call('POST', '/migration/budget', ['months' => 6]); [, $bu2] = call('POST', '/migration/budget', ['months' => 6]); t('generar plan es idempotente', $bu['created'] >= 1 && $bu2['created'] === 0);
[, $anyTx] = call('GET', '/transactions?limit=1'); $tid = $anyTx['rows'][0]['id'];
call('PUT', '/transactions/' . $tid, ['flagged' => 1, 'excluded' => 1, 'reviewed' => 0, 'check_no' => '1234']);
[, $tg] = call('GET', '/transactions/' . $tid); t('editar transacción: marca, excluir, revisada y cheque', $tg['flagged'] == 1 && $tg['excluded'] == 1 && $tg['reviewed'] == 0 && $tg['check_no'] === '1234');
$png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
[, $up] = call('POST', '/transactions/' . $tid . '/files', ['name' => 'recibo.png', 'mime' => 'image/png', 'data' => $png]); [, $fl] = call('GET', '/transactions/' . $tid . '/files');
[$bc] = call('POST', '/transactions/' . $tid . '/files', ['name' => 'x.exe', 'mime' => 'application/x-msdownload', 'data' => $png]);
t('adjuntos: subir, listar y rechazar tipos no permitidos', !empty($up['id']) && count($fl) === 1 && $fl[0]['name'] === 'recibo.png' && $bc >= 400);
[, $ai] = call('GET', '/accounts/insights'); t('insights de cuentas: serie de 12 meses por cuenta', count($ai['accounts']) >= 1 && count($ai['accounts'][0]['series']) === 12);
[, $gg] = call('POST', '/goals', ['name' => 'Viaje', 'kind' => 'save', 'target' => 100000, 'current' => 0, 'monthly' => 10000, 'target_date' => date('Y-m-d', strtotime('+10 months')), 'color' => '#4f46e5']); $gid = $gg['id'];
[, $gc] = call('POST', "/goals/$gid/contributions", ['amount' => 25000, 'date' => date('Y-m-d'), 'note' => 'bono']); [, $gl] = call('GET', "/goals/$gid/contributions");
[, $gs] = call('GET', '/goals'); $gcur = null; foreach ($gs as $x) if ($x['id'] == $gid) $gcur = $x['current'];
call('DELETE', '/goal-contributions/' . $gc['id']); [, $gs2] = call('GET', '/goals'); $gcur2 = null; foreach ($gs2 as $x) if ($x['id'] == $gid) $gcur2 = $x['current'];
t('metas: aportes suman al progreso y se pueden quitar', count($gl) === 1 && (int)$gcur === 25000 && (int)$gcur2 === 0, json_encode([$gcur, $gcur2]));
[, $accF] = call('GET', '/bootstrap'); $chk = null; foreach ($accF['accounts'] as $a) if ($a['type'] === 'checking') $chk = $a;
call('POST', '/recurring', ['kind' => 'income', 'name' => 'Nómina', 'amount' => 100000, 'frequency' => 'biweekly', 'next_date' => date('Y-m-d', strtotime('+3 days')), 'account_id' => $chk['id'], 'active' => 1]);
call('POST', '/recurring', ['kind' => 'bill', 'name' => 'Renta', 'amount' => 90000, 'frequency' => 'monthly', 'next_date' => date('Y-m-d', strtotime('+5 days')), 'account_id' => $chk['id'], 'active' => 1]);
[, $fc] = call('GET', '/forecast?days=60&min=' . ($chk['balance'] + 1000000));
t('pronóstico: 3 escenarios, eventos y alerta de saldo mínimo', count($fc['series']['expected']) === 61 && count($fc['events']) >= 3 && $fc['series']['cautious'][60] <= $fc['series']['expected'][60] && $fc['series']['expected'][60] <= $fc['series']['optimistic'][60] && $fc['first_below'] !== null, json_encode([$fc['start'], $fc['daily_spend'], count($fc['events'])]));
[, $dA] = call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => date('Y-m-d'), 'amount' => -4321, 'payee' => 'Café Prueba Dup']);
[, $dB] = call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => date('Y-m-d'), 'amount' => -4321, 'payee' => 'CAFE PRUEBA DUP', 'category_id' => null, 'memo' => 'nota extra']);
[, $dg] = call('GET', '/duplicates'); $grp = null; foreach ($dg['groups'] as $g) if (in_array($dA['id'], array_column($g['rows'], 'id'))) $grp = $g;
[, $mg] = call('POST', '/duplicates/merge', ['keep' => $dA['id'], 'remove' => [$dB['id']]]); [, $kept] = call('GET', '/transactions/' . $dA['id']); [$gone] = call('GET', '/transactions/' . $dB['id']);
t('duplicados: detecta, fusiona y copia la nota al conservado', $grp !== null && $mg['removed'] === 1 && $kept['memo'] === 'nota extra' && $gone === 404, json_encode([$grp !== null, $mg]));
[, $dC] = call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => date('Y-m-d'), 'amount' => -7777, 'payee' => 'Igual Real']); call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => date('Y-m-d'), 'amount' => -7777, 'payee' => 'Igual Real']);
[, $d2] = call('GET', '/duplicates'); $g2 = null; foreach ($d2['groups'] as $g) if (in_array($dC['id'], array_column($g['rows'], 'id'))) $g2 = $g; call('POST', '/duplicates/dismiss', ['key' => $g2['key']]); [, $d3] = call('GET', '/duplicates');
t('duplicados: descartar un grupo lo oculta', $g2 !== null && $d3['count'] === $d2['count'] - 1);
$yy = (int)date('Y') - 1; $taxIds = [];
[, $tx1] = call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => "$yy-03-10", 'amount' => -25000, 'payee' => 'Clínica Prueba', 'tax_tag' => 'medical']); [, $tx2] = call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => "$yy-05-02", 'amount' => 500000, 'payee' => 'Cliente Freelance']); call('PUT', '/transactions/' . $tx2['id'], ['tax_tag' => 'taxable_income']);
[, $tx] = call('GET', '/tax/summary?year=' . $yy); t('impuestos: etiquetas fiscales por año con totales', $tx['deductions'] === 25000 && $tx['income'] === 500000 && count($tx['rows']) === 2, json_encode([$tx['deductions'], $tx['income']]));
for ($i = 0; $i < 5; $i++) call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => date('Y-m-d', strtotime("-$i month -3 days")), 'amount' => -1599, 'payee' => 'Streamfake Plus', 'no_rules' => 1]);
[, $sb] = call('GET', '/subscriptions'); $sf = null; foreach ($sb['items'] as $x) if ($x['key'] === 'streamfakeplus') $sf = $x;
t('suscripciones: detecta cargo mensual estable', $sf !== null && $sf['cadence'] === 'monthly' && $sf['amount'] === 1599 && $sf['annual'] === 1599 * 12 && $sf['status'] === 'active', json_encode($sf));
[, $an] = call('GET', '/reports-annual?year=' . $yy); t('resumen anual: 12 meses, totales y años', count($an['months']) === 12 && $an['income'] >= 500000 && in_array($yy, $an['years']), json_encode([$an['income'], $an['years']]));
[, $rm] = call('GET', '/report-month?month=' . date('Y-m')); t('reporte mensual: ingresos, gastos, patrimonio y tarjetas', isset($rm['income'], $rm['expense'], $rm['networth']['end']) && is_array($rm['cards']) && $rm['tx_count'] > 0, json_encode([$rm['income'], $rm['expense']]));
// --- Fase 5: respaldo cifrado, registro de cambios, passkeys ---
[, $enc] = call('POST', '/backup/encrypted', ['password' => 'clave-segura-123']); [, $dec] = call('POST', '/backup/decrypt', ['content' => $enc['content'], 'password' => 'clave-segura-123']); [$badc] = call('POST', '/backup/decrypt', ['content' => $enc['content'], 'password' => 'otra-clave-999']);
t('respaldo cifrado: ida y vuelta, sin texto plano y rechaza clave errónea', isset($dec['accounts']) && count($dec['transactions']) > 0 && !str_contains($enc['content'], 'Clínica Prueba') && $badc === 401);
[, $c1] = call('POST', '/transactions', ['account_id' => $chk['id'], 'date' => date('Y-m-d'), 'amount' => -1234, 'payee' => 'Deshacer Uno', 'no_rules' => 1]); call('PUT', '/transactions/' . $c1['id'], ['payee' => 'Cambiado', 'amount' => -9999]);
[, $ch] = call('GET', '/changes'); $upd = null; foreach ($ch as $x) if ($x['entity_id'] === $c1['id'] && $x['action'] === 'update') $upd = $x; call('POST', '/changes/' . $upd['id'] . '/undo'); [, $back] = call('GET', '/transactions/' . $c1['id']);
t('cambios: deshacer una edición restaura el valor anterior', $upd !== null && $back['payee'] === 'Deshacer Uno' && (int)$back['amount'] === -1234, json_encode($back['payee']));
call('DELETE', '/transactions/' . $c1['id']); [$gone1] = call('GET', '/transactions/' . $c1['id']); [, $ch] = call('GET', '/changes'); $del = null; foreach ($ch as $x) if ($x['entity_id'] === $c1['id'] && $x['action'] === 'delete' && !$x['undone']) $del = $x; call('POST', '/changes/' . $del['id'] . '/undo'); [, $again] = call('GET', '/transactions/' . $c1['id']);
t('cambios: deshacer una eliminación la restaura con el mismo id', $gone1 === 404 && $again['payee'] === 'Deshacer Uno');
require_once __DIR__ . '/../api/lib/WebAuthn.php'; $ec = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]); $det = openssl_pkey_get_details($ec); $pem = WebAuthn::coseToPem([1 => 2, 3 => -7, -1 => 1, -2 => $det['ec']['x'], -3 => $det['ec']['y']]); $msg = 'datos'; openssl_sign($msg, $sig, $ec, OPENSSL_ALGO_SHA256);
t('passkeys: clave ES256 de COSE a PEM verifica una firma real', openssl_verify($msg, $sig, $pem, OPENSSL_ALGO_SHA256) === 1);
$rs = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]); $rd = openssl_pkey_get_details($rs); $pem2 = WebAuthn::coseToPem([1 => 3, 3 => -257, -1 => $rd['rsa']['n'], -2 => $rd['rsa']['e']]); openssl_sign($msg, $sig2, $rs, OPENSSL_ALGO_SHA256);
t('passkeys: clave RS256 de COSE a PEM verifica una firma real', openssl_verify($msg, $sig2, $pem2, OPENSSL_ALGO_SHA256) === 1);
[$m] = WebAuthn::cbor(hex2bin('a3010203262001')); t('passkeys: decodificador CBOR (mapa con enteros negativos)', $m === [1 => 2, 3 => -7, -1 => 1]);
require_once __DIR__ . '/../api/lib/Quotes.php'; $cmp = Quotes::compare([['date' => '2026-01-01', 'twr' => 0], ['date' => '2026-02-01', 'twr' => 5.0], ['date' => '2026-03-01', 'twr' => 8.0]], [['2025-12-31', 10000], ['2026-02-01', 10200], ['2026-03-01', 10500]]);
t('rendimiento vs. índice: compara TWR contra el índice en las mismas fechas', $cmp['index_return'] === 5.0 && $cmp['portfolio_return'] === 8.0 && $cmp['diff'] === 3.0, json_encode($cmp));
t('rendimiento vs. índice: interpreta el CSV histórico de Stooq', Quotes::parseHistory("Date,Open,High,Low,Close,Volume\n2026-01-02,1,2,0,512.34,100\n2026-01-05,1,2,0,N/D,1\n") === [['2026-01-02', 51234]]);
[$rc1] = call('POST', '/ai/receipt', ['mime' => 'application/pdf', 'image' => 'AAAA']); [$rc2] = call('POST', '/ai/receipt', ['mime' => 'image/jpeg', 'image' => base64_encode(str_repeat('x', 500))]);
t('recibos IA: rechaza formatos no admitidos y exige la IA activada', $rc1 === 400 && $rc2 === 400);
[, $ss] = call('GET', '/sync/status'); [, $sa] = call('POST', '/sync/all', ['auto' => 1]); t('sincronización: estado y actualizar todo sin conexiones', $ss['connections'] === 0 && $sa['connections'] === 0 && $sa['errors'] === []);
(new PDO('sqlite:' . $db))->exec("INSERT INTO bank_connections (user_id, provider, access_enc, status, created_at) VALUES (1, 'simplefin', 'zzzz', 'active', '2026-01-01')"); [, $sb2] = call('POST', '/sync/all', ['auto' => 0]);
t('sincronización: un error de conexión se informa sin romper el resto', $sb2['connections'] === 1 && $sb2['synced'] === 0 && count($sb2['errors']) === 1, json_encode($sb2['errors']));
(new PDO('sqlite:' . $db))->exec('DELETE FROM bank_connections');
for (usleep(300000), $i = 0; $i < 20 && !@fsockopen('127.0.0.1', $mport); $i++) usleep(100000);
[$bad] = call('POST', '/connections/simplefin', ['token' => base64_encode('http://10.0.0.5/claim/x')]); t('SimpleFIN: rechaza tokens que no apuntan a simplefin.org', $bad === 400);
[, $mb] = call('POST', '/accounts', ['name' => 'Mock Bank Checking', 'type' => 'checking']); $day2 = date('Y-m-d', strtotime('-3 days')); call('POST', '/transactions', ['account_id' => $mb['id'], 'date' => $day2, 'amount' => -5000, 'payee' => 'Store', 'no_rules' => 1]);
[, $pv] = call('POST', '/connections/simplefin', ['token' => base64_encode("http://127.0.0.1:$mport/claim/tok")]);
$a1 = array_values(array_filter($pv['accounts'], fn($x) => $x['sf_id'] === 'A1'))[0] ?? null; [, $lst0] = call('GET', '/connections');
t('SimpleFIN: la conexión queda pendiente y sugiere vincular con la cuenta existente', count($pv['accounts']) === 2 && $a1['suggested_account_id'] === $mb['id'] && $lst0[0]['status'] === 'pending', json_encode($a1));
[, $res] = call('POST', '/connections/' . $pv['id'] . '/links', ['links' => [['sf_id' => 'A1', 'action' => 'link', 'account_id' => $mb['id']], ['sf_id' => 'A2', 'action' => 'ignore']]]);
[, $bal] = call('GET', '/bootstrap'); $mbal = null; $names = []; foreach ($bal['accounts'] as $x) { $names[] = $x['name']; if ($x['id'] === $mb['id']) $mbal = $x['balance']; }
t('SimpleFIN: enlaza el movimiento repetido, importa el nuevo y ajusta el saldo', $res['transactions_new'] === 1 && $res['transactions_linked'] === 1 && $res['accounts_new'] === 0 && $mbal === 12345 && !in_array('Mock Bank Savings', $names), json_encode([$res, $mbal]));
[, $res2] = call('POST', '/connections/' . $pv['id'] . '/links', ['links' => [['sf_id' => 'A1', 'action' => 'link', 'account_id' => $mb['id']], ['sf_id' => 'A2', 'action' => 'ignore']]]); [, $lst1] = call('GET', '/connections');
t('SimpleFIN: volver a sincronizar no duplica y la conexión queda activa con etiqueta', $res2['transactions_new'] === 0 && $lst1[0]['status'] === 'active' && $lst1[0]['label'] === 'Mock Bank' && $lst1[0]['accounts'] === 1, json_encode($lst1[0]));
(new PDO('sqlite:' . $db))->exec('DELETE FROM bank_connections');
[, $al0] = call('GET', '/alerts'); [, $pf] = call('GET', '/alerts/prefs'); t('alertas: devuelven key, level y link; prefs con valores por defecto', is_array($al0) && ($al0 === [] || isset($al0[0]['key'], $al0[0]['link'])) && $pf['thresholds'] === [80, 100] && $pf['bills_days'] === 3, json_encode($pf));
[, $cat] = call('POST', '/categories', ['name' => 'AlertaTest', 'kind' => 'expense']); [, $bm] = call('GET', '/budget?month=' . date('Y-m')); call('PUT', '/budget', ['category_id' => $cat['id'], 'month' => date('Y-m'), 'amount' => 10000]);
[, $ab] = call('POST', '/accounts', ['name' => 'Alert Acct', 'type' => 'checking']); call('POST', '/transactions', ['account_id' => $ab['id'], 'date' => date('Y-m-d'), 'amount' => -8500, 'payee' => 'Gasto alerta', 'category_id' => $cat['id'], 'no_rules' => 1]);
[, $al1] = call('GET', '/alerts'); $mine = array_values(array_filter($al1, fn($x) => str_contains($x['text'], 'AlertaTest')));
t('alertas: umbral 80% de presupuesto se dispara', count($mine) === 1 && $mine[0]['level'] === 'warn' && $mine[0]['kind'] === 'budget', json_encode($mine));
call('POST', '/transactions', ['account_id' => $ab['id'], 'date' => date('Y-m-d'), 'amount' => -3000, 'payee' => 'Gasto alerta 2', 'category_id' => $cat['id'], 'no_rules' => 1]);
[, $al2] = call('GET', '/alerts'); $m2 = array_values(array_filter($al2, fn($x) => str_contains($x['text'], 'AlertaTest'))); t('alertas: al pasar del 100% escala a peligro', count($m2) === 1 && $m2[0]['level'] === 'danger', json_encode($m2));
call('POST', '/alerts/dismiss', ['key' => $m2[0]['key']]); [, $al3] = call('GET', '/alerts'); t('alertas: descartar la oculta', count(array_filter($al3, fn($x) => str_contains($x['text'], 'AlertaTest'))) === 0);
call('POST', '/alerts/restore'); call('PUT', '/alerts/prefs', ['thresholds' => [50], 'pace' => 0, 'low_balance' => 0, 'big_charge' => 0, 'bills_days' => 0, 'uncategorized' => 0, 'email' => 0]); [, $al4] = call('GET', '/alerts'); [, $pf2] = call('GET', '/alerts/prefs');
t('alertas: las preferencias cambian lo que se avisa', $pf2['thresholds'] === [50] && count(array_filter($al4, fn($x) => $x['kind'] !== 'budget')) === 0, json_encode($pf2));
call('PUT', '/alerts/prefs', ['thresholds' => [80, 100], 'pace' => 1, 'low_balance' => 500, 'big_charge' => 500, 'bills_days' => 3, 'uncategorized' => 1, 'email' => 0]);
[, $oa] = call('POST', '/accounts', ['name' => 'Offline Acct', 'type' => 'checking']); $ob = ['account_id' => $oa['id'], 'date' => date('Y-m-d'), 'amount' => -1234, 'payee' => 'Capturada offline', 'client_id' => 'abc-123', 'no_rules' => 1];
[, $o1] = call('POST', '/transactions', $ob); [, $o2] = call('POST', '/transactions', $ob); [, $oc] = call('GET', '/transactions?q=' . urlencode('Capturada offline'));
t('sin conexión: reenviar con el mismo client_id no duplica la transacción', $o1['id'] === $o2['id'] && !empty($o2['duplicate']) && count($oc['rows']) === 1, json_encode([$o1, $o2, count($oc['rows'])]));
[, $ra] = call('POST', '/accounts', ['name' => 'Rules Acct', 'type' => 'checking']); [, $rc] = call('POST', '/categories', ['name' => 'CatRegla', 'kind' => 'expense']);
foreach ([1, 2, 3, 4] as $i) call('POST', '/transactions', ['account_id' => $ra['id'], 'date' => date('Y-m-d'), 'amount' => -1000 * $i, 'payee' => 'Zeta Market #' . (100 + $i), 'category_id' => $rc['id'], 'no_rules' => 1]);
foreach ([1, 2] as $i) call('POST', '/transactions', ['account_id' => $ra['id'], 'date' => date('Y-m-d'), 'amount' => -500, 'payee' => 'ZETA MARKET ' . $i, 'no_rules' => 1]);
[, $sg] = call('GET', '/rules/suggest'); $zs = array_values(array_filter($sg, fn($x) => $x['pattern'] === 'zeta market'));
t('reglas inteligentes: sugiere la regla por consistencia de categoría', count($zs) === 1 && $zs[0]['category_id'] === $rc['id'] && $zs[0]['count'] === 6 && $zs[0]['uncategorized'] === 2 && $zs[0]['consistency'] === 100, json_encode($zs));
[, $pv2] = call('GET', '/rules/preview?pattern=zeta+market&category_id=' . $rc['id']); t('reglas inteligentes: vista previa cuenta coincidencias y sin categoría', $pv2['matches'] === 6 && $pv2['uncategorized'] === 2, json_encode($pv2));
[, $ot] = call('GET', '/transactions?q=' . urlencode('Zeta Market #101')); $tid = $ot['rows'][0]['id'];
[, $fr] = call('POST', '/rules/from-tx', ['transaction_id' => $tid, 'apply' => 'uncategorized']); [, $ot2] = call('GET', '/transactions?uncategorized=1&q=zeta');
t('reglas inteligentes: crea la regla y la aplica a las sin categoría', $fr['pattern'] === 'zeta market' && $fr['applied'] === 2 && count($ot2['rows']) === 0 && $fr['shadowed_by'] === null, json_encode($fr));
[, $sg2] = call('GET', '/rules/suggest'); [, $fr2] = call('POST', '/rules/from-tx', ['transaction_id' => $tid]);
t('reglas inteligentes: ya no se sugiere y repetir actualiza en vez de duplicar', count(array_filter($sg2, fn($x) => $x['pattern'] === 'zeta market')) === 0 && $fr2['updated_rule'] === true && $fr2['rule_id'] === $fr['rule_id']);
[, $po] = call('GET', '/rules/preview?transaction_id=' . $tid); t('reglas inteligentes: no vuelve a ofrecer una regla que ya existe', $po['offer'] === false, json_encode($po));
[, $ob2] = call('POST', '/transactions', ['account_id' => $ra['id'], 'date' => date('Y-m-d'), 'amount' => -900, 'payee' => 'Nuevo Comercio Raro', 'category_id' => $rc['id'], 'no_rules' => 1]); [, $po2] = call('GET', '/rules/preview?transaction_id=' . $ob2['id']);
t('reglas inteligentes: ofrece regla para un beneficiario nuevo con su impacto', $po2['offer'] === true && $po2['pattern'] === 'nuevo comercio raro' && $po2['matches'] === 1, json_encode($po2));
$cm = date('Y-m', strtotime('+10 days')); $cd = $cm . '-15'; if ($cd < date('Y-m-d')) $cd = date('Y-m-d', strtotime('+3 days')); $cm = substr($cd, 0, 7);
call('POST', '/recurring', ['kind' => 'bill', 'name' => 'Alquiler Cal', 'amount' => 90000, 'frequency' => 'monthly', 'next_date' => $cd]); call('POST', '/recurring', ['kind' => 'income', 'name' => 'Nómina Cal', 'amount' => 200000, 'frequency' => 'monthly', 'next_date' => $cd]);
call('POST', '/goals', ['name' => 'Meta Cal', 'target' => 500000, 'current' => 100000, 'target_date' => $cm . '-' . date('d', strtotime($cd))]);
[, $cl] = call('GET', '/calendar?month=' . $cm); $kinds = array_count_values(array_column(array_filter($cl['events'], fn($e) => in_array($e['name'], ['Alquiler Cal', 'Nómina Cal', 'Meta Cal'], true)), 'kind'));
t('calendario: devuelve factura, ingreso y meta del mes con signos correctos', ($kinds['bill'] ?? 0) === 1 && ($kinds['income'] ?? 0) === 1 && ($kinds['goal'] ?? 0) === 1 && $cl['summary']['bills_due'] >= 90000 && $cl['summary']['income_expected'] >= 200000, json_encode([$kinds, $cl['summary']]));
t('calendario: incluye saldo proyectado por día y movimientos reales', count($cl['projected']) >= 1 && is_array($cl['actual']), json_encode(array_slice($cl['projected'], 0, 1)));
[, $cp] = call('GET', '/calendar?month=2020-03'); t('calendario: un mes pasado funciona y no trae proyección', $cp['projected'] === [] && is_array($cp['events']));
[, $wb] = call('GET', '/whatif/base'); t('what-if: base con patrimonio, ingresos y gastos', isset($wb['net'], $wb['income'], $wb['expense']) && is_array($wb['debts']));
[, $cats] = call('GET', '/categories'); $food = null; foreach ($cats as $c) if ($c['name'] === 'Groceries' || $c['name'] === 'Comida') $food = $c; $food = $food ?? $cats[0];
call('PUT', '/categories/' . $food['id'], ['rollover' => 1]); call('PUT', '/budget', ['category_id' => (int)$food['id'], 'month' => 'default', 'amount' => 100000]);
[, $bd] = call('GET', '/budget?month=' . date('Y-m')); $row = null; foreach ($bd['categories'] as $c) if ($c['category_id'] == $food['id']) $row = $c;
t('rollover: la categoría arrastra saldo de meses previos', $row && $row['rollover'] === 1 && $row['carry'] !== 0, json_encode($row));
[$code, $an] = call('GET', '/analysis'); t('análisis responde con estructura completa', $code === 200 && isset($an['flow'], $an['heat'], $an['subs'], $an['insights']));

call('POST', '/data/reset', ['categories' => 1]);
$sf = "Date,Reviewed,Account,Payee,Category,Split,Exclusion,Recurring,Amount\n\"Dec 29, 2026\",no,Apple\xC2\xA0Card,Walgreens,Dining & Drinks:Desserts,no,no,no, -4.65\n\"Dec 29, 2026\",no,Apple\xC2\xA0Card,Walgreens,Dining & Drinks:Desserts,no,no,no, -4.65\n\"Dec 20, 2026\",yes,Checking,Pay Apple Card,Apple Card,no,yes,no, -100.00\n\"Dec 20, 2026\",yes,Apple\xC2\xA0Card,Payment,Checking,no,yes,no, 100.00\n\"Dec 11, 2026\",yes,Apple\xC2\xA0Card,Walgreens,NA,yes,no,no, -58.85\n\"Nov 7, 2026\",yes,Checking,Payroll,Paycheck,no,no,no, 2000.00\n";
[, $pv] = call('POST', '/import/preview', ['text' => $sf, 'filename' => 'sf.csv']); t('Simplifi: fechas "Mon d, yyyy" bien leídas', $pv['date_min'] === '2026-11-07' && $pv['date_max'] === '2026-12-29', json_encode([$pv['date_min'], $pv['date_max']]));
[, $im2] = call('POST', '/import/commit', ['text' => $sf, 'filename' => 'sf.csv']); t('Simplifi: filas idénticas del mismo archivo no se pierden', $im2['imported'] === 6 && $im2['duplicates'] === 0);
[, $nm] = call('GET', '/migration/summary'); $ty = array_column($nm['accounts'], 'type', 'name'); t('Simplifi: tipo de cuenta deducido y nombres con espacio duro limpios', ($ty['Apple Card'] ?? '') === 'credit' && ($ty['Checking'] ?? '') === 'checking', json_encode($ty));
[, $rp] = call('POST', '/reports/run', ['flow' => 'both', 'group' => 'none', 'from' => '2026-01-01', 'to' => '2026-12-31']); t('Simplifi: transferencia enlazada no cuenta como gasto', $rp['totals']['expense'] === 465 + 465 + 5885 && $rp['totals']['income'] === 200000, json_encode($rp['totals']));
[$code, $im3] = call('POST', '/import/commit', ['text' => $sf, 'filename' => 'sf.csv']); t('Simplifi: reimportar el mismo archivo no duplica', $im3['imported'] === 0, json_encode($im3['imported']));

echo "Seguridad\n";
[, $ss] = call('GET', '/auth/sessions'); t('historial de inicios de sesión registrado', count($ss) >= 1);
call('POST', '/auth/logout-all'); [$code] = call('GET', '/dashboard'); t('cerrar todas las sesiones invalida la sesión', $code === 401);
[, $me] = call('GET', '/auth/me'); $csrf = $me['csrf'] ?? $csrf; [$code, $lg2] = call('POST', '/auth/login', ['email' => 't@example.com', 'password' => 'password123']); $csrf = $lg2['csrf'] ?? $csrf; t('se puede volver a iniciar sesión después', $code === 200);

[, $h, ] = call('GET', '/auth/me', null, true); $csp = ''; foreach ($h as $l) if (stripos($l, 'Content-Security-Policy') === 0) $csp = $l; t('API envía CSP', str_contains($csp, "script-src 'self'"));
[, $st] = call('POST', '/auth/2fa/setup'); $sec = $st['secret'] ?? ''; t('2FA setup entrega secreto', strlen($sec) >= 16);
[$code] = call('POST', '/auth/2fa/enable', ['code' => '000000']); t('2FA rechaza código incorrecto al activar', $code === 400);
[$code, $en] = call('POST', '/auth/2fa/enable', ['code' => Totp::code($sec)]); t('2FA activada con 8 códigos de recuperación', $code === 200 && count($en['recovery_codes'] ?? []) === 8);
call('POST', '/auth/logout'); $jar = []; [, $me] = call('GET', '/auth/me'); $csrf = $me['csrf'];
[, $lg] = call('POST', '/auth/login', ['email' => 't@example.com', 'password' => 'password123']); $csrf = $lg['csrf'] ?? $csrf; t('login pide segundo factor', !empty($lg['need_2fa']));
[$code] = call('GET', '/dashboard'); t('sin segundo factor no hay acceso', $code === 401);
[$code] = call('POST', '/auth/2fa', ['code' => '123456']); t('código 2FA erróneo → 401', $code === 401);
[$code, $ok] = call('POST', '/auth/2fa', ['code' => $en['recovery_codes'][0]]); $csrf = $ok['csrf'] ?? $csrf; t('código de recuperación permite entrar', $code === 200);
call('POST', '/auth/logout'); $jar = []; [, $me] = call('GET', '/auth/me'); $csrf = $me['csrf']; call('POST', '/auth/login', ['email' => 't@example.com', 'password' => 'password123']);
[$code] = call('POST', '/auth/2fa', ['code' => $en['recovery_codes'][0]]); t('código de recuperación no se reutiliza', $code === 401);

echo "\n$pass correctas, $fail fallidas\n"; exit($fail ? 1 : 0);
