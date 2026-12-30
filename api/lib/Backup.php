<?php
/** Respaldo completo de un usuario y su cifrado con contraseña (PBKDF2-SHA256 + AES-256-GCM). */
class Backup {
    const TABLES = ['accounts', 'categories', 'transactions', 'rules', 'budgets', 'goals', 'recurring', 'securities', 'investment_tx', 'watchlist', 'refunds', 'credit_scores', 'saved_reports', 'spend_watch'];
    public static function export(int $u): array {
        $d = ['version' => 2, 'app' => 'FinPlanner', 'exported' => now()];
        foreach (self::TABLES as $t) $d[$t] = all("SELECT * FROM $t WHERE user_id=?", [$u]);
        $d['splits'] = all('SELECT s.* FROM splits s JOIN transactions t ON t.id=s.transaction_id WHERE t.user_id=?', [$u]);
        $d['security_prices'] = all('SELECT p.* FROM security_prices p JOIN securities s ON s.id=p.security_id WHERE s.user_id=?', [$u]);
        return $d;
    }
    public static function encrypt(string $plain, string $password): string {
        if (strlen($password) < 8) throw new ApiError('La contraseña del respaldo debe tener al menos 8 caracteres');
        $salt = random_bytes(16); $iv = random_bytes(12); $iter = 200000; $key = hash_pbkdf2('sha256', $password, $salt, $iter, 32, true); $tag = '';
        $c = openssl_encrypt(gzcompress($plain, 6), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        return json_encode(['fpenc' => 1, 'app' => 'FinPlanner', 'kdf' => 'pbkdf2-sha256', 'iter' => $iter, 'salt' => base64_encode($salt), 'iv' => base64_encode($iv), 'tag' => base64_encode($tag), 'data' => base64_encode($c)]);
    }
    public static function decrypt(string $envelope, string $password): string {
        $e = json_decode($envelope, true); if (!is_array($e) || ($e['fpenc'] ?? 0) !== 1) throw new ApiError('El archivo no es un respaldo cifrado de FinPlanner');
        $key = hash_pbkdf2('sha256', $password, base64_decode($e['salt']), min(1000000, (int)$e['iter']), 32, true);
        $plain = openssl_decrypt(base64_decode($e['data']), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, base64_decode($e['iv']), base64_decode($e['tag']));
        if ($plain === false) throw new ApiError('Contraseña incorrecta o archivo dañado', 401);
        $raw = @gzuncompress($plain); if ($raw === false) throw new ApiError('Archivo dañado'); return $raw;
    }
    public static function dir(): string { $d = getenv('FP_BACKUP_DIR') ?: (cfg('backup_dir') ?: __DIR__ . '/../../storage/backups'); if (!is_dir($d)) @mkdir($d, 0700, true); return $d; }
    public static function password(): string { return (string)(getenv('FP_BACKUP_PASSWORD') ?: cfg('backup_password')); }
    public static function files(int $u): array {
        $out = []; foreach (glob(self::dir() . "/finplanner-u$u-*.fpbak") ?: [] as $f) $out[] = ['name' => basename($f), 'size' => filesize($f), 'at' => date('Y-m-d H:i', filemtime($f))];
        usort($out, fn($a, $b) => strcmp($b['name'], $a['name'])); return $out;
    }
    /** Escribe el respaldo cifrado de cada usuario y conserva solo los últimos $keep. */
    public static function runAll(int $keep = 14): array {
        $pw = self::password(); if ($pw === '') throw new ApiError('Define FP_BACKUP_PASSWORD (o backup_password en config.local.php)'); $res = [];
        foreach (all('SELECT id FROM users') as $x) {
            $u = (int)$x['id']; $name = self::dir() . "/finplanner-u$u-" . date('Y-m-d_His') . '.fpbak';
            file_put_contents($name, self::encrypt(json_encode(self::export($u), JSON_UNESCAPED_UNICODE), $pw)); @chmod($name, 0600);
            foreach (array_slice(self::files($u), $keep) as $old) @unlink(self::dir() . '/' . $old['name']); $res[] = basename($name);
        }
        return $res;
    }
}
