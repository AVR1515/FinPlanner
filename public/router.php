<?php
// Dev router for `php -S`: php -S localhost:8080 -t public public/router.php
$p = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($p, '/api/')) { require __DIR__ . '/api/index.php'; return true; }
if ($p !== '/' && is_file(__DIR__ . $p)) return false;
readfile(__DIR__ . '/index.html'); return true;
