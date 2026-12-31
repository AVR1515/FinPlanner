<?php
/** SimpleFIN Bridge client (https://www.simplefin.org/protocol.html). Read-only bank data. */
class SimpleFin {
    const KEY = 'simplefin'; const NAME = 'SimpleFIN Bridge'; const PREFIX = 'sf:';
    /** Adaptador al motor común: devuelve cuentas y movimientos con el formato normalizado de Banks. */
    public static function fetch(array $conn, ?int $since, bool $balancesOnly = false): array { return self::accounts(decryptSecret($conn['access_enc']), $since, $balancesOnly); }
    /** Exchange a setup token for an access URL. */
    /** Solo https hacia hosts de SimpleFIN (evita que un token manipulado haga peticiones a la red interna). En pruebas: FP_SIMPLEFIN_DEV=1. */
    public static function checkUrl(string $url): void {
        $p = parse_url($url); $h = strtolower($p['host'] ?? ''); $dev = getenv('FP_SIMPLEFIN_DEV') === '1';
        if ($dev && in_array($h, ['127.0.0.1', 'localhost'], true)) return;
        if (($p['scheme'] ?? '') !== 'https' || !preg_match('/(^|\.)simplefin\.org$/', $h)) throw new ApiError('El token no apunta a SimpleFIN Bridge (simplefin.org)');
    }
    public static function claim(string $setupToken): string {
        $url = base64_decode(preg_replace('/\s+/', '', $setupToken), true);
        if (!$url) throw new ApiError('Token de SimpleFIN inválido'); self::checkUrl($url);
        $r = self::http($url, 'POST'); $acc = trim($r['body']);
        if ($r['code'] !== 200 || !preg_match('#^https?://#', $acc)) throw new ApiError('SimpleFIN rechazó el token (¿ya fue usado? Genera uno nuevo en bridge.simplefin.org)', 400);
        self::checkUrl($acc); return $acc;
    }
    /** @return array{accounts: array, errors: array} */
    public static function accounts(string $accessUrl, ?int $startTs = null, bool $balancesOnly = false): array {
        self::checkUrl($accessUrl);
        $p = parse_url($accessUrl);
        $base = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '') . ($p['path'] ?? '');
        $url = rtrim($base, '/') . '/accounts?pending=1' . ($balancesOnly ? '&balances-only=1' : ($startTs ? '&start-date=' . $startTs : ''));
        $r = self::http($url, 'GET', rawurldecode($p['user'] ?? '') . ':' . rawurldecode($p['pass'] ?? ''));
        if ($r['code'] === 402) throw new ApiError('La suscripción de SimpleFIN Bridge requiere pago', 402);
        if ($r['code'] === 403 || $r['code'] === 401) throw new ApiError('SimpleFIN rechazó el acceso: genera un token nuevo y usa «Reconectar»', 403);
        if ($r['code'] !== 200) throw new ApiError('SimpleFIN respondió ' . $r['code']);
        $j = json_decode($r['body'], true);
        if (!is_array($j)) throw new ApiError('Respuesta inválida de SimpleFIN');
        return ['accounts' => $j['accounts'] ?? [], 'errors' => $j['errors'] ?? []];
    }
    private static function http(string $url, string $method, ?string $userpwd = null): array {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_TIMEOUT => 30, CURLOPT_FOLLOWLOCATION => false, CURLOPT_HTTPHEADER => ['Content-Length: 0']]);
        if ($userpwd) curl_setopt($ch, CURLOPT_USERPWD, $userpwd);
        $body = curl_exec($ch);
        if ($body === false) { $e = curl_error($ch); curl_close($ch); throw new ApiError('No se pudo contactar SimpleFIN: ' . $e, 502); }
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
        return ['code' => $code, 'body' => (string)$body];
    }

    // preview/applyLinks/sync viven ahora en Banks (motor común a todos los proveedores).
    public static function preview(int $uid, int $connId): array { return Banks::preview($uid, $connId); }
    public static function applyLinks(int $uid, int $connId, array $links): void { Banks::applyLinks($uid, $connId, $links); }
    public static function sync(int $uid, int $connId, bool $firstSync = false): array { return Banks::sync($uid, $connId, $firstSync); }
}
