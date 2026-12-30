<?php
/** SimpleFIN Bridge client (https://www.simplefin.org/protocol.html). Read-only bank data. */
class SimpleFin {
    /** Exchange a setup token for an access URL. */
    public static function claim(string $setupToken): string {
        $url = base64_decode(trim($setupToken), true);
        if (!$url || !preg_match('#^https://#', $url)) throw new ApiError('Token de SimpleFIN inválido');
        $r = self::http($url, 'POST');
        if ($r['code'] !== 200 || !preg_match('#^https://#', trim($r['body']))) throw new ApiError('SimpleFIN rechazó el token (¿ya fue usado?)', 400);
        return trim($r['body']);
    }
    /** @return array{accounts: array, errors: array} */
    public static function accounts(string $accessUrl, ?int $startTs = null): array {
        $p = parse_url($accessUrl);
        $base = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '') . ($p['path'] ?? '');
        $url = rtrim($base, '/') . '/accounts' . ($startTs ? '?start-date=' . $startTs : '');
        $r = self::http($url, 'GET', rawurldecode($p['user'] ?? '') . ':' . rawurldecode($p['pass'] ?? ''));
        if ($r['code'] === 402) throw new ApiError('La suscripción de SimpleFIN Bridge requiere pago', 402);
        if ($r['code'] === 403) throw new ApiError('Acceso denegado por SimpleFIN: reconecta la cuenta', 403);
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

    /** Sync a stored connection: creates/updates accounts and imports new transactions. */
    public static function sync(int $uid, int $connId, bool $firstSync = false): array {
        $c = one('SELECT * FROM bank_connections WHERE id=? AND user_id=?', [$connId, $uid]);
        if (!$c) throw new ApiError('Conexión no encontrada', 404);
        try {
            $data = self::accounts(decryptSecret($c['access_enc']), time() - 86400 * ($firstSync ? 90 : 14));
        } catch (ApiError $e) {
            q('UPDATE bank_connections SET status=?, error=? WHERE id=?', ['error', $e->getMessage(), $connId]); throw $e;
        }
        $added = 0; $accts = 0; $catCache = []; $rules = all('SELECT * FROM rules WHERE user_id=?', [$uid]);
        foreach ($data['accounts'] as $a) {
            $ext = 'sf:' . $a['id'];
            $acct = one('SELECT * FROM accounts WHERE user_id=? AND external_id=?', [$uid, $ext]);
            $bal = (int)round((float)($a['balance'] ?? 0) * 100);
            $name = trim(($a['org']['name'] ?? '') . ' ' . ($a['name'] ?? 'Cuenta'));
            if (!$acct) {
                $type = (stripos($a['name'] ?? '', 'credit') !== false || stripos($a['name'] ?? '', 'card') !== false) ? 'credit' : (stripos($a['name'] ?? '', 'sav') !== false ? 'savings' : 'checking');
                $id = insert('accounts', ['user_id' => $uid, 'name' => $name, 'type' => $type, 'institution' => $a['org']['name'] ?? null, 'currency' => $a['currency'] ?? 'USD', 'opening_balance' => 0, 'external_id' => $ext, 'connection_id' => $connId, 'created_at' => now()]);
                $accts++;
            } else $id = (int)$acct['id'];
            $txs = $a['transactions'] ?? [];
            foreach ($txs as $t) {
                $x = $ext . ':' . $t['id'];
                if (one('SELECT id FROM transactions WHERE user_id=? AND external_id=?', [$uid, $x])) continue;
                $amt = (int)round((float)$t['amount'] * 100);
                [$payee, $cat, $tags] = Finance::applyRules($uid, $t['description'] ?? '', null, '', $rules);
                insert('transactions', ['user_id' => $uid, 'account_id' => $id, 'date' => gmdate('Y-m-d', (int)$t['posted']), 'amount' => $amt, 'payee' => $payee, 'original_payee' => $t['description'] ?? '', 'category_id' => $cat,
                    'status' => !empty($t['pending']) ? 'pending' : 'cleared', 'reviewed' => 0, 'external_id' => $x, 'tags' => $tags ?: null, 'created_at' => now()]);
                $added++;
            }
            // Align balance: opening = reported balance − sum(transactions)
            $sum = (int)val('SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=?', [$id]);
            q('UPDATE accounts SET opening_balance=?, last_synced=? WHERE id=?', [$bal - $sum, now(), $id]);
        }
        q('UPDATE bank_connections SET status=?, error=?, last_sync=? WHERE id=?', ['active', implode('; ', array_map(fn($e) => is_array($e) ? json_encode($e) : (string)$e, $data['errors'])) ?: null, now(), $connId]);
        Finance::snapshot($uid);
        return ['accounts_new' => $accts, 'transactions_new' => $added, 'warnings' => $data['errors']];
    }
}
