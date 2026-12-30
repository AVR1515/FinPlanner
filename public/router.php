<?php
// Dev router for `php -S`: php -S localhost:8080 -t public public/router.php
$p = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($p, '/api/')) { require __DIR__ . '/api/index.php'; return true; }
if (str_starts_with($p, '/s/')) { require_once __DIR__ . '/../api/bootstrap.php'; securityHeaders(); header('Referrer-Policy: no-referrer'); header('X-Robots-Tag: noindex, nofollow'); header('Cache-Control: no-store'); header('Content-Type: text/html; charset=utf-8'); readfile(__DIR__ . '/share.html'); return true; }
if ($p !== '/' && is_file(__DIR__ . $p)) return false;
require_once __DIR__ . '/../api/bootstrap.php'; securityHeaders(); header('Content-Type: text/html; charset=utf-8'); readfile(__DIR__ . '/index.html'); return true;
