<?php
/** TOTP (RFC 6238, HMAC-SHA1, 6 dígitos, 30 s) sin dependencias. */
class Totp {
    private const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    public static function newSecret(int $bytes = 20): string { return self::b32(random_bytes($bytes)); }
    public static function b32(string $bin): string {
        $bits = ''; foreach (str_split($bin) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
        $out = ''; foreach (str_split($bits, 5) as $ch) $out .= self::ALPHA[bindec(str_pad($ch, 5, '0'))];
        return $out;
    }
    public static function unb32(string $s): string {
        $s = strtoupper(preg_replace('/[^A-Z2-7]/', '', $s)); $bits = '';
        foreach (str_split($s) as $c) $bits .= str_pad(decbin(strpos(self::ALPHA, $c)), 5, '0', STR_PAD_LEFT);
        $out = ''; foreach (str_split($bits, 8) as $b) if (strlen($b) === 8) $out .= chr(bindec($b));
        return $out;
    }
    public static function code(string $secret, ?int $t = null): string {
        $c = intdiv($t ?? time(), 30); $h = hash_hmac('sha1', pack('J', $c), self::unb32($secret), true);
        $o = ord($h[19]) & 15; $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
        return str_pad((string)($n % 1000000), 6, '0', STR_PAD_LEFT);
    }
    /** Acepta ±1 ventana. Devuelve el contador usado (para evitar reutilización) o null. */
    public static function verify(string $secret, string $code, int $lastUsed = 0): ?int {
        $code = preg_replace('/\D/', '', $code); if (strlen($code) !== 6) return null;
        $now = intdiv(time(), 30);
        for ($i = -1; $i <= 1; $i++) { $c = $now + $i; if ($c <= $lastUsed) continue; if (hash_equals(self::code($secret, $c * 30), $code)) return $c; }
        return null;
    }
    public static function uri(string $secret, string $email): string { return 'otpauth://totp/FinPlanner:' . rawurlencode($email) . '?secret=' . $secret . '&issuer=FinPlanner&algorithm=SHA1&digits=6&period=30'; }
}
