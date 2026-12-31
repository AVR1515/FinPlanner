<?php
/** Proveedor Plaid (https://plaid.com/docs/). Usa «Hosted Link»: el usuario conecta su banco en una página de Plaid (sin cargar scripts externos),
 *  FinPlanner solo guarda el access_token cifrado. Requiere tus propias claves de Plaid (client_id + secret) en Ajustes → Conexiones. */
class Plaid {
    const KEY = 'plaid'; const NAME = 'Plaid'; const PREFIX = 'pl:';
    const URLS = ['sandbox' => 'https://sandbox.plaid.com', 'production' => 'https://production.plaid.com'];

    // ---------- credenciales ----------
    private static function settings(int $uid): array { $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$uid]) ?: '{}', true) ?: []; return is_array($s['plaid'] ?? null) ? $s['plaid'] : []; }
    public static function configured(int $uid): bool { $c = self::settings($uid); return !empty($c['client_id']) && !empty($c['secret']); }
    public static function status(int $uid): array { $c = self::settings($uid); return ['client_id' => $c['client_id'] ?? '', 'has_secret' => !empty($c['secret']), 'env' => $c['env'] ?? 'sandbox']; }
    public static function save(int $uid, string $clientId, ?string $secret, string $env): void {
        if (!isset(self::URLS[$env])) throw new ApiError('Entorno inválido (sandbox o production)');
        $clientId = trim($clientId); if (!preg_match('/^[A-Za-z0-9]{10,64}$/', $clientId)) throw new ApiError('El client_id de Plaid no parece válido');
        $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$uid]) ?: '{}', true) ?: []; $c = is_array($s['plaid'] ?? null) ? $s['plaid'] : [];
        $c['client_id'] = $clientId; $c['env'] = $env;
        if ($secret !== null && trim($secret) !== '') { if (!preg_match('/^[A-Za-z0-9_\-]{10,80}$/', trim($secret))) throw new ApiError('El secret de Plaid no parece válido'); $c['secret'] = encryptSecret(trim($secret)); }
        if (empty($c['secret'])) throw new ApiError('Falta el secret de Plaid');
        $s['plaid'] = $c; q('UPDATE users SET settings=? WHERE id=?', [json_encode($s), $uid]);
    }
    public static function clear(int $uid): void { $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$uid]) ?: '{}', true) ?: []; unset($s['plaid']); q('UPDATE users SET settings=? WHERE id=?', [json_encode($s), $uid]); }

    // ---------- HTTP ----------
    private static function call(int $uid, string $path, array $body): array {
        $c = self::settings($uid); if (empty($c['client_id']) || empty($c['secret'])) throw new ApiError('Primero guarda tus claves de Plaid en Ajustes → Conexiones', 400);
        $base = getenv('FP_PLAID_URL') ?: self::URLS[$c['env'] ?? 'sandbox'];
        $ch = curl_init(rtrim($base, '/') . $path);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_SLASHES), CURLOPT_TIMEOUT => 40, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'PLAID-CLIENT-ID: ' . $c['client_id'], 'PLAID-SECRET: ' . decryptSecret($c['secret'])]]);
        $raw = curl_exec($ch); if ($raw === false) { $e = curl_error($ch); curl_close($ch); throw new ApiError('No se pudo contactar a Plaid: ' . $e, 502); }
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch); $j = json_decode((string)$raw, true);
        if (!is_array($j)) throw new ApiError('Respuesta inválida de Plaid (' . $code . ')', 502);
        if ($code >= 400 || isset($j['error_code'])) { $ec = (string)($j['error_code'] ?? ''); $e = new ApiError(self::friendly($ec, (string)($j['error_message'] ?? 'Error de Plaid')), $code >= 400 ? $code : 400); $e->plaidCode = $ec; throw $e; }
        return $j;
    }
    private static function friendly(string $code, string $msg): string {
        return match ($code) {
            'ITEM_LOGIN_REQUIRED' => 'Tu banco pide iniciar sesión de nuevo: usa «Reconectar».',
            'INVALID_API_KEYS', 'INVALID_CLIENT_ID', 'INVALID_SECRET', 'UNAUTHORIZED_ENVIRONMENT' => 'Plaid rechazó tus claves (revisa client_id, secret y el entorno).',
            'RATE_LIMIT_EXCEEDED' => 'Plaid pide esperar un momento: reintenta en un minuto.',
            default => 'Plaid: ' . $msg . ($code ? " ($code)" : ''),
        };
    }
    private static function tokens(array $conn): array { $t = json_decode(decryptSecret((string)$conn['access_enc']), true); return is_array($t) ? $t : []; }

    // ---------- flujo de conexión (Hosted Link) ----------
    /** Crea el enlace de Plaid. Con $connId existente funciona como «reconectar» (modo actualización). */
    public static function start(int $uid, ?int $connId = null): array {
        $body = ['client_name' => 'FinPlanner', 'language' => 'es', 'country_codes' => ['US'], 'user' => ['client_user_id' => 'fp' . $uid], 'hosted_link' => new stdClass()];
        $tok = []; $conn = null;
        if ($connId) { $conn = one('SELECT * FROM bank_connections WHERE id=? AND user_id=? AND provider=?', [$connId, $uid, 'plaid']); if (!$conn) throw new ApiError('Conexión no encontrada', 404); $tok = self::tokens($conn); }
        if (!empty($tok['access_token'])) $body['access_token'] = $tok['access_token']; else { $body['products'] = ['transactions']; $body['transactions'] = ['days_requested' => 365]; }
        $r = self::call($uid, '/link/token/create', $body); if (empty($r['hosted_link_url']) || empty($r['link_token'])) throw new ApiError('Plaid no devolvió el enlace de conexión. Activa «Hosted Link» en tu panel de Plaid.', 502);
        $tok['link_token'] = $r['link_token']; $enc = encryptSecret(json_encode($tok));
        if ($conn) q('UPDATE bank_connections SET access_enc=? WHERE id=?', [$enc, $conn['id']]);
        else $connId = insert('bank_connections', ['user_id' => $uid, 'provider' => 'plaid', 'access_enc' => $enc, 'status' => 'pending', 'created_at' => now()]);
        return ['id' => (int)$connId, 'url' => $r['hosted_link_url']];
    }
    /** ¿Ya terminó el usuario en la página de Plaid? Si sí, canjea el token. */
    public static function finish(int $uid, int $connId): array {
        $conn = one('SELECT * FROM bank_connections WHERE id=? AND user_id=? AND provider=?', [$connId, $uid, 'plaid']); if (!$conn) throw new ApiError('Conexión no encontrada', 404);
        $tok = self::tokens($conn); if (empty($tok['link_token'])) throw new ApiError('Primero inicia la conexión', 400);
        $r = self::call($uid, '/link/token/get', ['link_token' => $tok['link_token']]); $public = null; $finished = false;
        foreach (($r['link_sessions'] ?? []) as $s) {
            $pt = $s['results']['item_add_results'][0]['public_token'] ?? ($s['on_success']['public_token'] ?? null);
            if ($pt) { $public = $pt; $finished = true; break; } if (!empty($s['finished_at']) && !empty($tok['access_token']) && empty($s['exit'])) $finished = true;
        }
        if (!$finished) return ['status' => 'waiting'];
        if ($public && empty($tok['access_token'])) { $x = self::call($uid, '/item/public_token/exchange', ['public_token' => $public]); $tok['access_token'] = $x['access_token']; $tok['item_id'] = $x['item_id'] ?? null; }
        if (empty($tok['access_token'])) return ['status' => 'waiting']; unset($tok['link_token']);
        q('UPDATE bank_connections SET access_enc=?, error=? WHERE id=?', [encryptSecret(json_encode($tok)), null, $connId]);
        if ($conn['status'] === 'error') q('UPDATE bank_connections SET status=? WHERE id=?', ['active', $connId]);
        return ['status' => 'done'];
    }
    /** Corta el acceso en Plaid (deja de facturarse el Item). Mejor esfuerzo. */
    public static function revoke(array $conn): void { try { $t = self::tokens($conn); if (!empty($t['access_token'])) self::call((int)$conn['user_id'], '/item/remove', ['access_token' => $t['access_token']]); } catch (Throwable $e) { error_log('Plaid revoke: ' . $e->getMessage()); } }

    // ---------- datos ----------
    private static function type(array $a): string {
        $t = $a['type'] ?? ''; $s = $a['subtype'] ?? '';
        if ($t === 'credit') return 'credit'; if ($t === 'loan') return $s === 'mortgage' ? 'mortgage' : 'loan';
        if ($t === 'investment') return in_array($s, ['401k', '403b', '457b', 'ira', 'roth', 'roth 401k', 'pension', 'sep ira', 'simple ira', 'keogh', 'retirement', '529', 'hsa'], true) ? 'retirement' : 'investment';
        if ($t === 'depository') return in_array($s, ['savings', 'cd', 'money market', 'cash management', 'hsa'], true) ? 'savings' : 'checking';
        return 'checking';
    }
    public static function fetch(array $conn, ?int $since, bool $balancesOnly = false): array {
        $uid = (int)$conn['user_id']; $tok = self::tokens($conn); if (empty($tok['access_token'])) throw new ApiError('Esta conexión de Plaid no se completó: usa «Reconectar».', 400);
        $at = $tok['access_token']; $acc = self::call($uid, '/accounts/get', ['access_token' => $at]); $org = null;
        if (!empty($acc['item']['institution_id'])) { try { $org = self::call($uid, '/institution/get_by_id', ['institution_id' => $acc['item']['institution_id'], 'country_codes' => ['US']])['institution']['name'] ?? null; } catch (Throwable $e) {} }
        $out = []; foreach ($acc['accounts'] as $a) {
            $ty = self::type($a); $cur = (float)($a['balances']['current'] ?? $a['balances']['available'] ?? 0); if (in_array($ty, ['credit', 'loan', 'mortgage'], true)) $cur = -$cur;
            $nm = trim(($a['official_name'] ?: $a['name'] ?: 'Cuenta') . (!empty($a['mask']) ? ' ••' . $a['mask'] : ''));
            $out[$a['account_id']] = ['id' => $a['account_id'], 'name' => $nm, 'org' => ['name' => $org ?? ''], 'currency' => $a['balances']['iso_currency_code'] ?? 'USD', 'balance' => $cur, 'type' => $ty, 'transactions' => []];
        }
        if ($balancesOnly) return ['accounts' => array_values($out), 'errors' => []];
        $cursor = (string)($conn['sync_cursor'] ?? ''); $more = false; $removed = []; $errors = []; $guard = 0; $start = $cursor;
        try {
            do {
                try { $r = self::call($uid, '/transactions/sync', array_filter(['access_token' => $at, 'cursor' => $cursor ?: null, 'count' => 500], fn($v) => $v !== null)); }
                catch (ApiError $e) { if (($e->plaidCode ?? '') === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' && $guard++ < 3) { $cursor = $start; $removed = []; $more = true; foreach ($out as &$o) $o['transactions'] = []; unset($o); continue; } throw $e; }
                foreach (['added' => false, 'modified' => true] as $k => $mod) foreach (($r[$k] ?? []) as $t) {
                    if (!isset($out[$t['account_id']])) continue;
                    $out[$t['account_id']]['transactions'][] = ['id' => $t['transaction_id'], 'amount' => -(float)$t['amount'], 'posted' => strtotime(($t['date'] ?? date('Y-m-d')) . ' 12:00:00 UTC'), 'description' => $t['name'] ?? ($t['merchant_name'] ?? ''), 'pending' => !empty($t['pending']), 'modified' => $mod];
                }
                foreach (($r['removed'] ?? []) as $t) $removed[] = $t['transaction_id'];
                $cursor = $r['next_cursor'] ?? $cursor; $more = !empty($r['has_more']);
            } while ($more && ++$guard < 40);
        } catch (ApiError $e) {
            if (($e->plaidCode ?? '') !== 'PRODUCT_NOT_READY') throw $e;
            $errors[] = 'Plaid aún está preparando tus movimientos; se importarán en la próxima sincronización.'; $cursor = $start; // nada que guardar todavía
        }
        return ['accounts' => array_values($out), 'errors' => $errors, 'removed' => $removed, 'cursor' => $cursor !== '' ? $cursor : null];
    }
}
