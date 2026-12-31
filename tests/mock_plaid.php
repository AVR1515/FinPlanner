<?php
// Servidor de pruebas que imita la API de Plaid (se usa con FP_PLAID_URL). El estado se controla con archivos en un directorio temporal.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH); $port = $_SERVER['SERVER_PORT']; $dir = sys_get_temp_dir() . '/fp_plaid_' . $port; @mkdir($dir);
header('Content-Type: application/json'); $in = json_decode(file_get_contents('php://input'), true) ?: [];
function out($a, $code = 200) { http_response_code($code); echo json_encode($a); exit; }
if (($_SERVER['HTTP_PLAID_CLIENT_ID'] ?? '') !== 'testclient12345' || ($_SERVER['HTTP_PLAID_SECRET'] ?? '') !== 'testsecret1234567890') out(['error_type' => 'INVALID_INPUT', 'error_code' => 'INVALID_API_KEYS', 'error_message' => 'invalid'], 400);
if (is_file("$dir/login_required") && in_array($path, ['/accounts/get', '/transactions/sync'])) out(['error_type' => 'ITEM_ERROR', 'error_code' => 'ITEM_LOGIN_REQUIRED', 'error_message' => 'login'], 400);
$day = fn($n) => date('Y-m-d', strtotime("-$n days"));
switch ($path) {
    case '/link/token/create': file_put_contents("$dir/last_create", json_encode($in)); out(['link_token' => 'link-sandbox-abc', 'hosted_link_url' => 'https://hosted.plaid.test/abc', 'expiration' => '2099-01-01T00:00:00Z']);
    case '/link/token/get': out(['link_sessions' => is_file("$dir/finished") ? [['finished_at' => '2026-01-01T00:00:00Z', 'results' => ['item_add_results' => [['public_token' => 'public-sandbox-1']]]]] : []]);
    case '/item/public_token/exchange': out(['access_token' => 'access-sandbox-1', 'item_id' => 'item1']);
    case '/institution/get_by_id': out(['institution' => ['name' => 'Plaid Mock Bank']]);
    case '/item/remove': file_put_contents("$dir/removed", '1'); out(['request_id' => 'r']);
    case '/accounts/get': out(['item' => ['institution_id' => 'ins_1'], 'accounts' => [
        ['account_id' => 'P1', 'name' => 'Plaid Checking', 'official_name' => 'Total Checking', 'mask' => '0000', 'type' => 'depository', 'subtype' => 'checking', 'balances' => ['current' => 1500.25, 'iso_currency_code' => 'USD']],
        ['account_id' => 'P2', 'name' => 'Plaid Credit Card', 'mask' => '3333', 'type' => 'credit', 'subtype' => 'credit card', 'balances' => ['current' => 320.40, 'iso_currency_code' => 'USD']],
        ['account_id' => 'P3', 'name' => 'Plaid IRA', 'mask' => '4444', 'type' => 'investment', 'subtype' => 'ira', 'balances' => ['current' => 9000, 'iso_currency_code' => 'USD']]]]);
    case '/transactions/sync':
        $c = $in['cursor'] ?? ''; file_put_contents("$dir/calls", ($c ?: '-') . "\n", FILE_APPEND);
        $t1 = ['transaction_id' => 'T1', 'account_id' => 'P1', 'amount' => 12.50, 'date' => $day(2), 'name' => 'BLUEBOTTLE #123', 'pending' => false];
        $t2 = ['transaction_id' => 'T2', 'account_id' => 'P1', 'amount' => -2000, 'date' => $day(1), 'name' => 'ACME PAYROLL', 'pending' => false];
        $t3 = ['transaction_id' => 'T3', 'account_id' => 'P2', 'amount' => 45.00, 'date' => $day(1), 'name' => 'AMAZON PENDING', 'pending' => true];
        if ($c === '') out(['added' => [$t1], 'modified' => [], 'removed' => [], 'next_cursor' => 'p1', 'has_more' => true]);
        if ($c === 'p1') out(['added' => [$t2, $t3], 'modified' => [], 'removed' => [], 'next_cursor' => 'c1', 'has_more' => false]);
        if ($c === 'c1' && is_file("$dir/round2")) { $t1['amount'] = 13.50; $t4 = ['transaction_id' => 'T4', 'account_id' => 'P2', 'amount' => 45.00, 'date' => $day(0), 'name' => 'AMAZON', 'pending' => false]; out(['added' => [$t4], 'modified' => [$t1], 'removed' => [['transaction_id' => 'T3']], 'next_cursor' => 'c2', 'has_more' => false]); }
        out(['added' => [], 'modified' => [], 'removed' => [], 'next_cursor' => $c, 'has_more' => false]);
}
out(['error_code' => 'NOT_FOUND', 'error_message' => $path], 404);
