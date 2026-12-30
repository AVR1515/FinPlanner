<?php
/** Passkeys (WebAuthn) sin dependencias: atestación «none», firmas ES256 y RS256. */
class WebAuthn {
    public static function b64u(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
    public static function unb64u(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }
    public static function rpId(): string { return preg_replace('/:\d+$/', '', strtolower((string)($_SERVER['HTTP_HOST'] ?? 'localhost'))); }
    /** Decodificador CBOR mínimo. Devuelve [valor, nuevo offset]. */
    public static function cbor(string $d, int $o = 0): array {
        $b = ord($d[$o++]); $t = $b >> 5; $a = $b & 31;
        if ($a < 24) $n = $a; elseif ($a === 24) { $n = ord($d[$o]); $o += 1; } elseif ($a === 25) { $n = unpack('n', substr($d, $o, 2))[1]; $o += 2; } elseif ($a === 26) { $n = unpack('N', substr($d, $o, 4))[1]; $o += 4; } elseif ($a === 27) { $n = unpack('J', substr($d, $o, 8))[1]; $o += 8; } else throw new ApiError('CBOR no soportado');
        switch ($t) {
            case 0: return [$n, $o]; case 1: return [-1 - $n, $o];
            case 2: case 3: return [substr($d, $o, $n), $o + $n];
            case 4: $arr = []; for ($i = 0; $i < $n; $i++) { [$v, $o] = self::cbor($d, $o); $arr[] = $v; } return [$arr, $o];
            case 5: $m = []; for ($i = 0; $i < $n; $i++) { [$k, $o] = self::cbor($d, $o); [$v, $o] = self::cbor($d, $o); $m[$k] = $v; } return [$m, $o];
            case 7: return [$a === 21, $o];
        }
        throw new ApiError('CBOR no soportado');
    }
    private static function der(int $tag, string $c): string { $l = strlen($c); $len = $l < 128 ? chr($l) : ($l < 256 ? "\x81" . chr($l) : "\x82" . pack('n', $l)); return chr($tag) . $len . $c; }
    private static function derInt(string $n): string { $n = ltrim($n, "\x00"); if ($n === '' || ord($n[0]) > 127) $n = "\x00" . $n; return self::der(2, $n); }
    /** Clave pública COSE → PEM. */
    public static function coseToPem(array $k): string {
        $alg = $k[3] ?? null;
        if ($alg === -7 && ($k[1] ?? 0) === 2) { $spki = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . "\x04" . str_pad($k[-2], 32, "\x00", STR_PAD_LEFT) . str_pad($k[-3], 32, "\x00", STR_PAD_LEFT); }
        elseif ($alg === -257 && ($k[1] ?? 0) === 3) { $rsa = self::der(0x30, self::derInt($k[-1]) . self::derInt($k[-2])); $spki = self::der(0x30, self::der(0x30, hex2bin('06092a864886f70d0101010500')) . self::der(3, "\x00" . $rsa)); }
        else throw new ApiError('Tipo de llave no soportado');
        return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
    }
    /** Valida clientDataJSON (tipo, reto y origen). */
    public static function checkClient(string $json, string $type, string $challenge): void {
        $c = json_decode($json, true); if (!is_array($c) || ($c['type'] ?? '') !== $type) throw new ApiError('Respuesta de passkey inválida');
        if (!hash_equals($challenge, (string)($c['challenge'] ?? ''))) throw new ApiError('El reto no coincide; inténtalo de nuevo');
        $o = parse_url((string)($c['origin'] ?? '')); $h = strtolower($o['host'] ?? '');
        if ($h !== self::rpId() || (($o['scheme'] ?? '') !== 'https' && !in_array($h, ['localhost', '127.0.0.1'], true))) throw new ApiError('Origen no permitido para passkeys');
    }
    public static function parseAuthData(string $ad): array {
        if (strlen($ad) < 37) throw new ApiError('Datos de autenticación inválidos');
        $r = ['rpIdHash' => substr($ad, 0, 32), 'flags' => ord($ad[32]), 'count' => unpack('N', substr($ad, 33, 4))[1]];
        if (!hash_equals(hash('sha256', self::rpId(), true), $r['rpIdHash'])) throw new ApiError('Dominio de la passkey no coincide');
        if (!($r['flags'] & 1)) throw new ApiError('Falta verificación de presencia');
        return $r;
    }
    /** Registro: devuelve [credId(b64u), pem, count]. */
    public static function verifyRegistration(string $clientJSON, string $attObj, string $challenge): array {
        self::checkClient($clientJSON, 'webauthn.create', $challenge);
        [$att] = self::cbor($attObj); $ad = $att['authData'] ?? ''; $r = self::parseAuthData($ad);
        if (!($r['flags'] & 0x40)) throw new ApiError('La passkey no incluye credencial');
        $o = 37 + 16; $len = unpack('n', substr($ad, $o, 2))[1]; $o += 2; $cid = substr($ad, $o, $len); $o += $len; [$key] = self::cbor($ad, $o);
        return [self::b64u($cid), self::coseToPem($key), $r['count']];
    }
    /** Inicio de sesión: verifica la firma y devuelve el nuevo contador. */
    public static function verifyAssertion(string $clientJSON, string $authData, string $sig, string $pem, string $challenge, int $oldCount): int {
        self::checkClient($clientJSON, 'webauthn.get', $challenge); $r = self::parseAuthData($authData);
        $ok = openssl_verify($authData . hash('sha256', $clientJSON, true), $sig, $pem, OPENSSL_ALGO_SHA256); if ($ok !== 1) throw new ApiError('Firma de passkey inválida', 401);
        if ($oldCount > 0 && $r['count'] > 0 && $r['count'] <= $oldCount) throw new ApiError('Passkey clonada o repetida', 401);
        return $r['count'];
    }
}
