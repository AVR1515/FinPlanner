<?php
// Servidor de pruebas que imita SimpleFIN Bridge (solo con FP_SIMPLEFIN_DEV=1).
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH); $port = $_SERVER['SERVER_PORT']; $m = $_SERVER['REQUEST_METHOD'];
if ($m === 'POST' && str_starts_with($path, '/claim/')) { echo "http://u:p@127.0.0.1:$port/sf"; exit; }
if ($m === 'GET' && $path === '/sf/accounts') {
    header('Content-Type: application/json'); $bo = isset($_GET['balances-only']); $day = strtotime(date('Y-m-d') . ' -2 days') + 43200;
    $a1 = ['id' => 'A1', 'name' => 'Checking', 'org' => ['name' => 'Mock Bank'], 'currency' => 'USD', 'balance' => '123.45'];
    $a2 = ['id' => 'A2', 'name' => 'Savings', 'org' => ['name' => 'Mock Bank'], 'currency' => 'USD', 'balance' => '900.00'];
    if (!$bo) { $a1['transactions'] = [['id' => 't1', 'posted' => $day, 'amount' => '-50.00', 'description' => 'STORE'], ['id' => 't2', 'posted' => $day, 'amount' => '-12.00', 'description' => 'NEW COFFEE']]; $a2['transactions'] = [['id' => 't3', 'posted' => $day, 'amount' => '5.00', 'description' => 'INTEREST']]; }
    echo json_encode(['errors' => [], 'accounts' => [$a1, $a2]]); exit;
}
http_response_code(404);
