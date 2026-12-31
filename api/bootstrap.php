<?php
declare(strict_types=1);

$GLOBALS['cfg'] = require __DIR__ . '/config.php';
date_default_timezone_set('UTC');
spl_autoload_register(function ($c) { $f = __DIR__ . '/lib/' . $c . '.php'; if (is_file($f)) require $f; });

function cfg(string $k) { return $GLOBALS['cfg'][$k] ?? null; }

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    if (cfg('db_driver') === 'mysql') {
        $pdo = new PDO(cfg('mysql_dsn'), cfg('mysql_user'), cfg('mysql_pass'));
    } else {
        $path = cfg('sqlite_path');
        if (!is_dir(dirname($path))) mkdir(dirname($path), 0775, true);
        $pdo = new PDO('sqlite:' . $path);
        $pdo->exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
    }
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    migrate($pdo);
    return $pdo;
}

function migrate(PDO $pdo): void {
    $mysql = cfg('db_driver') === 'mysql';
    try { $pdo->query('SELECT 1 FROM users LIMIT 1'); } catch (Throwable $e) { migrateBase($pdo); }
    // Incremental migrations
    try { $pdo->query('SELECT reviewed FROM transactions LIMIT 1'); } catch (Throwable $e) {
        $pdo->exec('ALTER TABLE transactions ADD COLUMN reviewed INTEGER NOT NULL DEFAULT 1'); $pdo->exec('ALTER TABLE transactions ADD COLUMN excluded INTEGER NOT NULL DEFAULT 0');
    }
    try { $pdo->query('SELECT prev_price FROM securities LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE securities ADD COLUMN prev_price BIGINT NOT NULL DEFAULT 0'); }
    try { $pdo->query('SELECT 1 FROM security_prices LIMIT 1'); } catch (Throwable $e) {
        $pk = $mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $pdo->exec("CREATE TABLE security_prices (id $pk, security_id INTEGER NOT NULL, date VARCHAR(10) NOT NULL, price BIGINT NOT NULL)"); $pdo->exec('CREATE UNIQUE INDEX idx_secprice ON security_prices(security_id, date)');
    }
    try { $pdo->query('SELECT session_epoch FROM users LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE users ADD COLUMN session_epoch INTEGER NOT NULL DEFAULT 0'); }
    try { $pdo->query('SELECT 1 FROM login_log LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE login_log (id ' . ($mysql ? 'INTEGER PRIMARY KEY AUTO_INCREMENT' : 'INTEGER PRIMARY KEY AUTOINCREMENT') . ', user_id INTEGER NOT NULL, at VARCHAR(25) NOT NULL, ip VARCHAR(64), ua VARCHAR(255), ua_hash VARCHAR(40), new_device INTEGER NOT NULL DEFAULT 0)'); }
    foreach (['credit_limit' => 'BIGINT', 'apr' => 'INTEGER', 'due_day' => 'INTEGER'] as $col => $ty) { try { $pdo->query("SELECT $col FROM accounts LIMIT 1"); } catch (Throwable $e) { $pdo->exec("ALTER TABLE accounts ADD COLUMN $col $ty NOT NULL DEFAULT 0"); } }
    try { $pdo->query('SELECT tax_tag FROM transactions LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE transactions ADD COLUMN tax_tag VARCHAR(30)'); }
    try { $pdo->query('SELECT flagged FROM transactions LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE transactions ADD COLUMN flagged INTEGER NOT NULL DEFAULT 0'); }
    try { $pdo->query('SELECT id FROM tx_files LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE tx_files (id ' . ($mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT') . ', user_id INTEGER NOT NULL, transaction_id INTEGER NOT NULL, name VARCHAR(190) NOT NULL, mime VARCHAR(100) NOT NULL, size INTEGER NOT NULL, data ' . ($mysql ? 'LONGTEXT' : 'TEXT') . ' NOT NULL, created_at VARCHAR(25) NOT NULL)'); }
    try { $pdo->query('SELECT id FROM goal_contrib LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE goal_contrib (id ' . ($mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT') . ', user_id INTEGER NOT NULL, goal_id INTEGER NOT NULL, date VARCHAR(10) NOT NULL, amount BIGINT NOT NULL, note VARCHAR(200), created_at VARCHAR(25) NOT NULL)'); }
    try { $pdo->query('SELECT id FROM health_log LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE health_log (id ' . ($mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT') . ', user_id INTEGER NOT NULL, date VARCHAR(10) NOT NULL, score INTEGER NOT NULL, control INTEGER NOT NULL, growth INTEGER NOT NULL, resilience INTEGER NOT NULL)'); }
    $pk = $mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT'; $tx = $mysql ? 'LONGTEXT' : 'TEXT';
    try { $pdo->query('SELECT frequency FROM report_schedules LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE report_schedules (id ' . $pk . ', user_id INTEGER NOT NULL, name VARCHAR(160) NOT NULL, source VARCHAR(10) NOT NULL DEFAULT \'summary\', saved_id INTEGER, frequency VARCHAR(10) NOT NULL DEFAULT \'monthly\', dow INTEGER NOT NULL DEFAULT 1, dom INTEGER NOT NULL DEFAULT 1, recipients ' . $tx . ', attach_pdf INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1, last_sent VARCHAR(10), last_status VARCHAR(200), created_at VARCHAR(25) NOT NULL)'); $pdo->exec('CREATE INDEX idx_rsched_user ON report_schedules(user_id)'); }
    try { $pdo->query('SELECT sync_cursor FROM bank_connections LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE bank_connections ADD COLUMN sync_cursor ' . $tx); }
    try { $pdo->query('SELECT token_hash FROM password_resets LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE password_resets (id ' . $pk . ', user_id INTEGER NOT NULL, token_hash VARCHAR(64) NOT NULL, ip VARCHAR(45), expires_at VARCHAR(19) NOT NULL, created_at VARCHAR(19) NOT NULL)'); $pdo->exec('CREATE INDEX idx_pwreset_hash ON password_resets(token_hash)'); }
    try { $pdo->query('SELECT private_for FROM accounts LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE accounts ADD COLUMN private_for INTEGER'); }
    try { $pdo->query('SELECT paid_by FROM split_expenses LIMIT 1'); } catch (Throwable $e) {
        $pdo->exec('CREATE TABLE split_expenses (id ' . $pk . ', owner_id INTEGER NOT NULL, date VARCHAR(10) NOT NULL, description VARCHAR(200) NOT NULL, amount BIGINT NOT NULL, paid_by INTEGER NOT NULL, shares ' . $tx . ' NOT NULL, category VARCHAR(80), note ' . $tx . ', created_by INTEGER NOT NULL, created_at VARCHAR(25) NOT NULL)'); $pdo->exec('CREATE INDEX idx_split_owner ON split_expenses(owner_id, date)');
        $pdo->exec('CREATE TABLE split_settlements (id ' . $pk . ', owner_id INTEGER NOT NULL, date VARCHAR(10) NOT NULL, from_user INTEGER NOT NULL, to_user INTEGER NOT NULL, amount BIGINT NOT NULL, note VARCHAR(200), created_by INTEGER NOT NULL, created_at VARCHAR(25) NOT NULL)'); $pdo->exec('CREATE INDEX idx_settle_owner ON split_settlements(owner_id, date)'); }
    try { $pdo->query('SELECT role FROM household_members LIMIT 1'); } catch (Throwable $e) {
        $pdo->exec('CREATE TABLE household_members (id ' . $pk . ', owner_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role VARCHAR(10) NOT NULL DEFAULT \'viewer\', created_at VARCHAR(25) NOT NULL)'); $pdo->exec('CREATE INDEX idx_hh_user ON household_members(user_id)');
        $pdo->exec('CREATE TABLE household_invites (id ' . $pk . ', owner_id INTEGER NOT NULL, role VARCHAR(10) NOT NULL DEFAULT \'viewer\', label VARCHAR(120), token_hash VARCHAR(64) NOT NULL, token_enc ' . $tx . ' NOT NULL, expires_at VARCHAR(25) NOT NULL, used_by INTEGER, created_at VARCHAR(25) NOT NULL)'); $pdo->exec('CREATE INDEX idx_hhi_hash ON household_invites(token_hash)'); }
    try { $pdo->query('SELECT by_user FROM change_log LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE change_log ADD COLUMN by_user INTEGER'); }
    try { $pdo->query('SELECT token_hash FROM share_links LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE share_links (id ' . $pk . ', user_id INTEGER NOT NULL, label VARCHAR(120) NOT NULL, token_hash VARCHAR(64) NOT NULL, token_enc ' . $tx . ' NOT NULL, sections ' . $tx . ' NOT NULL, pin_hash VARCHAR(255), expires_at VARCHAR(25), revoked INTEGER NOT NULL DEFAULT 0, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, last_seen VARCHAR(25), created_at VARCHAR(25) NOT NULL)'); $pdo->exec('CREATE INDEX idx_share_hash ON share_links(token_hash)'); }
    try { $pdo->query('SELECT akey FROM alert_state LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE alert_state (id ' . $pk . ', user_id INTEGER NOT NULL, akey VARCHAR(120) NOT NULL, until VARCHAR(10) NOT NULL)'); }
    try { $pdo->query('SELECT label FROM bank_connections LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE bank_connections ADD COLUMN label VARCHAR(190)'); $pdo->exec('ALTER TABLE bank_connections ADD COLUMN ignored ' . $tx); }
    try { $pdo->query('SELECT id FROM index_prices LIMIT 1'); } catch (Throwable $e) { $pdo->exec("CREATE TABLE index_prices (id $pk, symbol VARCHAR(20) NOT NULL, date VARCHAR(10) NOT NULL, close BIGINT NOT NULL)"); }
    try { $pdo->query('SELECT id FROM passkeys LIMIT 1'); } catch (Throwable $e) { $pdo->exec("CREATE TABLE passkeys (id $pk, user_id INTEGER NOT NULL, cred_id VARCHAR(255) NOT NULL, pubkey $tx NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, name VARCHAR(80), created_at VARCHAR(25), last_used VARCHAR(25))"); }
    try { $pdo->query('SELECT id FROM change_log LIMIT 1'); } catch (Throwable $e) { $pdo->exec("CREATE TABLE change_log (id $pk, user_id INTEGER NOT NULL, at VARCHAR(25) NOT NULL, entity VARCHAR(20) NOT NULL, entity_id INTEGER NOT NULL, action VARCHAR(10) NOT NULL, label VARCHAR(200), before_json $tx, undone INTEGER NOT NULL DEFAULT 0)"); }
    try { $pdo->query('SELECT id FROM dup_dismissed LIMIT 1'); } catch (Throwable $e) { $pdo->exec('CREATE TABLE dup_dismissed (id ' . ($mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT') . ', user_id INTEGER NOT NULL, dkey VARCHAR(120) NOT NULL)'); }
    try { $pdo->query('SELECT rollover FROM categories LIMIT 1'); } catch (Throwable $e) { $pdo->exec('ALTER TABLE categories ADD COLUMN rollover INTEGER NOT NULL DEFAULT 0'); }
    try { $pdo->query('SELECT totp_enabled FROM users LIMIT 1'); } catch (Throwable $e) {
        $t = $mysql ? 'TEXT' : 'TEXT';
        $pdo->exec("ALTER TABLE users ADD COLUMN totp_secret $t"); $pdo->exec('ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0');
        $pdo->exec("ALTER TABLE users ADD COLUMN recovery_codes $t"); $pdo->exec('ALTER TABLE users ADD COLUMN totp_last INTEGER NOT NULL DEFAULT 0');
    }
    try { $pdo->query('SELECT 1 FROM saved_reports LIMIT 1'); } catch (Throwable $e) {
        $pk = $mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $pdo->exec("CREATE TABLE saved_reports (id $pk, user_id INTEGER NOT NULL, name VARCHAR(120) NOT NULL, config TEXT NOT NULL, created_at VARCHAR(25) NOT NULL)");
    }
    try { $pdo->query('SELECT 1 FROM spend_watch LIMIT 1'); } catch (Throwable $e) {
        $pk = $mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $pdo->exec("CREATE TABLE spend_watch (id $pk, user_id INTEGER NOT NULL, name VARCHAR(120) NOT NULL, config TEXT NOT NULL, color VARCHAR(9), created_at VARCHAR(25) NOT NULL)");
    }
    try { $pdo->query('SELECT 1 FROM refunds LIMIT 1'); } catch (Throwable $e) {
        $pk = $mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $pdo->exec("CREATE TABLE refunds (id $pk, user_id INTEGER NOT NULL, name VARCHAR(120) NOT NULL, amount BIGINT NOT NULL DEFAULT 0, expected_date VARCHAR(10), account_id INTEGER, status VARCHAR(10) NOT NULL DEFAULT 'waiting', note VARCHAR(255))");
        $pdo->exec("CREATE TABLE credit_scores (id $pk, user_id INTEGER NOT NULL, date VARCHAR(10) NOT NULL, score INTEGER NOT NULL, source VARCHAR(60))");
    }
    try { $pdo->query('SELECT 1 FROM reconciliations LIMIT 1'); } catch (Throwable $e) {
        $pk = $mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $pdo->exec("CREATE TABLE reconciliations (id $pk, user_id INTEGER NOT NULL, account_id INTEGER NOT NULL, statement_date VARCHAR(10) NOT NULL, ending_balance BIGINT NOT NULL, tx_count INTEGER NOT NULL DEFAULT 0, adjustment BIGINT NOT NULL DEFAULT 0, created_at VARCHAR(25) NOT NULL)");
    }
}
function migrateBase(PDO $pdo): void {
    $mysql = cfg('db_driver') === 'mysql';
    $sql = file_get_contents(__DIR__ . '/../database/schema.sql');
    $sql = str_replace(['{PK}', '{TEXT}'], [$mysql ? 'INTEGER AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT', $mysql ? 'LONGTEXT' : 'TEXT'], $sql);
    if ($mysql) $sql = str_replace('DOUBLE PRECISION', 'DOUBLE', $sql);
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) $pdo->exec($stmt);
}

/** Cuentas que la sesión actual NO puede ver (privadas de otra persona). Las consultas se filtran solas en q(). */
function hiddenAccounts(?array $set = null): array { static $h = []; if ($set !== null) $h = array_values(array_unique(array_map('intval', $set))); return $h; }
function scopeSql(string $sql): string {
    $h = hiddenAccounts(); if (!$h) return $sql; $ids = implode(',', $h); $t = ltrim($sql);
    $col = fn($tb) => $tb === 'accounts' ? 'id' : 'account_id';
    if (preg_match('/^(SELECT|WITH)\b/i', $t)) {
        return preg_replace_callback('/\b(FROM|JOIN)\s+(transactions|accounts|investment_tx)\b(\s+(?:AS\s+)?(?!(?:WHERE|LEFT|RIGHT|INNER|OUTER|CROSS|JOIN|ON|GROUP|ORDER|LIMIT|UNION|SET|AS|USING|HAVING)\b)[a-z_]\w*)?/i',
            fn($m) => $m[1] . ' (SELECT * FROM ' . $m[2] . ' WHERE ' . $col(strtolower($m[2])) . ' NOT IN (' . $ids . ')) ' . (isset($m[3]) && trim($m[3]) !== '' ? trim($m[3]) : $m[2]), $sql);
    }
    if (preg_match('/^(UPDATE|DELETE\s+FROM)\s+(transactions|accounts|investment_tx)\b/i', $t, $m)) {
        $c = $col(strtolower($m[2])); return preg_match('/\sWHERE\s/i', $sql) ? preg_replace('/\sWHERE\s/i', " WHERE $c NOT IN ($ids) AND ", $sql, 1) : $sql . " WHERE $c NOT IN ($ids)";
    }
    return $sql;
}
function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare(scopeSql($sql)); $s->execute($p); return $s; }
function all(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
function one(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ?: null; }
function val(string $sql, array $p = []) { $r = q($sql, $p)->fetch(PDO::FETCH_NUM); return $r ? $r[0] : null; }
function insert(string $table, array $data): int {
    $cols = implode(',', array_keys($data));
    $ph = implode(',', array_fill(0, count($data), '?'));
    q("INSERT INTO $table ($cols) VALUES ($ph)", array_values($data));
    return (int)db()->lastInsertId();
}
function now(): string { return gmdate('Y-m-d H:i:s'); }

class ApiError extends Exception { public ?string $plaidCode = null; public function __construct(string $m, public int $status = 400) { parent::__construct($m); } }

/** Content-Security-Policy estricta: sin scripts ni estilos externos; solo estilos en línea (atributos style). */
function cspHeader(): string { return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"; }
function securityHeaders(): void {
    header('Content-Security-Policy: ' . cspHeader()); header('X-Content-Type-Options: nosniff'); header('X-Frame-Options: DENY'); header('Referrer-Policy: same-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()'); header('Cross-Origin-Opener-Policy: same-origin');
    if (!empty($_SERVER['HTTPS'])) header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
}
function jsonOut($data, int $status = 200): never {
    http_response_code($status);
    securityHeaders(); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR);
    exit;
}
function body(): array {
    static $b = null;
    if ($b === null) { $raw = file_get_contents('php://input'); $b = $raw ? (json_decode($raw, true) ?: []) : []; }
    return $b;
}
function inp(string $k, $default = null) { $b = body(); return $b[$k] ?? $_GET[$k] ?? $default; }
function cents($v): int { return (int)round(((float)$v) * 100); }

// ---------- Sessions, auth, CSRF ----------
function startSession(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    session_name('fp_sid');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS'])]);
    session_start();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
}
/** Usuario que inició sesión (cuenta, 2FA, passkeys, contraseña). */
function actorId(): int {
    startSession();
    if (empty($_SESSION['uid'])) throw new ApiError('No autenticado', 401);
    $ep = val('SELECT session_epoch FROM users WHERE id=?', [(int)$_SESSION['uid']]);
    if ($ep === null || (int)$ep !== (int)($_SESSION['epoch'] ?? 0)) { $_SESSION = []; session_destroy(); throw new ApiError('Sesión cerrada. Inicia sesión de nuevo.', 401); }
    static $scoped = []; $a = (int)$_SESSION['uid'];
    if (!isset($scoped[$a])) { $scoped[$a] = 1; $h = household($a); hiddenAccounts(array_column(all('SELECT id FROM accounts WHERE user_id=? AND private_for IS NOT NULL AND private_for<>?', [$h['owner'], $a]), 'id')); }
    return $a;
}
/** Hogar del usuario: ['owner' => dueño de los datos, 'role' => admin|editor|viewer]. Quien no es miembro es administrador de lo suyo. */
function household(?int $actor = null): array {
    $actor ??= actorId(); static $cache = []; if (isset($cache[$actor])) return $cache[$actor];
    $m = one('SELECT owner_id, role FROM household_members WHERE user_id=?', [$actor]);
    return $cache[$actor] = $m ? ['owner' => (int)$m['owner_id'], 'role' => $m['role']] : ['owner' => $actor, 'role' => 'admin'];
}
/** Rutas que solo puede usar el administrador del hogar (conexiones, respaldos, accesos, IA, migración…). */
const ADMIN_ONLY = '#^/(share|connections|backup|data/|migration|household|report-schedules|ai/(settings|test)|quotes/settings|plaid|import/batches|sync)#';
/** Dueño de los datos con los que trabaja esta sesión; además aplica el rol (visor: solo lectura; editor: sin funciones de administración). */
function uid(): int {
    $h = household(); if ($h['role'] === 'admin') return $h['owner'];
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET'; $path = '/' . trim(preg_replace('#^.*?/api/index\.php|^.*?/api#', '', parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH)), '/');
    if (preg_match(ADMIN_ONLY, $path)) throw new ApiError('Esta función es solo para el administrador del hogar', 403);
    if ($h['role'] === 'viewer' && $method !== 'GET' && !preg_match('#^/ai/(chat|task)#', $path)) throw new ApiError('Tu acceso es de solo lectura: no puedes modificar datos', 403);
    return $h['owner'];
}
/** Abre la sesión del usuario y registra el inicio de sesión; avisa si es un dispositivo que no se había usado antes. */
function startLogin(int $id): bool {
    $_SESSION['uid'] = $id; $_SESSION['epoch'] = (int)val('SELECT session_epoch FROM users WHERE id=?', [$id]);
    $ua = substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255); $h = sha1($ua);
    $new = (int)val('SELECT COUNT(*) FROM login_log WHERE user_id=?', [$id]) > 0 && !val('SELECT 1 FROM login_log WHERE user_id=? AND ua_hash=?', [$id, $h]);
    insert('login_log', ['user_id' => $id, 'at' => now(), 'ip' => substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64), 'ua' => $ua, 'ua_hash' => $h, 'new_device' => $new ? 1 : 0]);
    return $new;
}
function checkCsrf(): void {
    startSession();
    if (in_array($_SERVER['REQUEST_METHOD'], ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        $t = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!hash_equals($_SESSION['csrf'], $t)) throw new ApiError('Token CSRF inválido', 403);
    }
}

// ---------- Secret encryption for bank tokens ----------
function appKey(): string {
    $k = cfg('app_key');
    if (!$k) {
        $f = __DIR__ . '/../storage/app.key';
        if (!is_file($f)) { @mkdir(dirname($f), 0775, true); file_put_contents($f, bin2hex(random_bytes(32))); @chmod($f, 0600); }
        $k = trim(file_get_contents($f));
    }
    return hash('sha256', $k, true);
}
function encryptSecret(string $plain): string {
    $iv = random_bytes(12); $tag = '';
    $c = openssl_encrypt($plain, 'aes-256-gcm', appKey(), OPENSSL_RAW_DATA, $iv, $tag);
    return base64_encode($iv . $tag . $c);
}
function decryptSecret(string $enc): string {
    $r = base64_decode($enc); $iv = substr($r, 0, 12); $tag = substr($r, 12, 16);
    return (string)openssl_decrypt(substr($r, 28), 'aes-256-gcm', appKey(), OPENSSL_RAW_DATA, $iv, $tag);
}
