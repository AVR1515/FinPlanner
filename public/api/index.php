<?php
declare(strict_types=1);
require __DIR__ . '/../../api/bootstrap.php';
try {
    $path = '/' . trim(preg_replace('#^.*?/api/index\.php|^.*?/api#', '', parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH)), '/');
    header('X-Content-Type-Options: nosniff'); header('Cache-Control: no-store');
    $router = require __DIR__ . '/../../api/routes.php';
    startSession(); checkCsrf();
    $out = $router->dispatch($_SERVER['REQUEST_METHOD'], $path);
    jsonOut($out ?? ['ok' => true]);
} catch (ApiError $e) {
    jsonOut(['error' => $e->getMessage()], $e->status);
} catch (Throwable $e) {
    error_log((string)$e);
    jsonOut(['error' => cfg('debug') ? $e->getMessage() . ' @' . basename($e->getFile()) . ':' . $e->getLine() : 'Error interno del servidor'], 500);
}
