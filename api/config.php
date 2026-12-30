<?php
// Configuration. Override with environment variables or api/config.local.php (git-ignored).
$cfg = [
  'db_driver' => getenv('FP_DB_DRIVER') ?: 'sqlite',            // sqlite | mysql
  'sqlite_path' => getenv('FP_SQLITE') ?: __DIR__ . '/../storage/finplanner.sqlite',
  'mysql_dsn' => getenv('FP_MYSQL_DSN') ?: 'mysql:host=127.0.0.1;dbname=finplanner;charset=utf8mb4',
  'mysql_user' => getenv('FP_MYSQL_USER') ?: 'root',
  'mysql_pass' => getenv('FP_MYSQL_PASS') ?: '',
  'app_key' => getenv('FP_APP_KEY') ?: '',                       // used to encrypt bank tokens; auto-generated if empty
  'allow_registration' => true,
  'debug' => (bool)getenv('FP_DEBUG'),
];
if (is_file(__DIR__ . '/config.local.php')) { $cfg = array_replace($cfg, require __DIR__ . '/config.local.php'); }
return $cfg;
