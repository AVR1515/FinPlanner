<?php
/** SimpleFIN Bridge client (https://www.simplefin.org/protocol.html). Read-only bank data. */
class SimpleFin {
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


    /** Cuentas que ofrece el banco (solo saldos), con sugerencia de a cuál de tus cuentas corresponde y el vínculo actual. */
    public static function preview(int $uid, int $connId): array {
        $c = one('SELECT * FROM bank_connections WHERE id=? AND user_id=?', [$connId, $uid]); if (!$c) throw new ApiError('Conexión no encontrada', 404);
        $data = self::accounts(decryptSecret($c['access_enc']), null, true); $ign = json_decode((string)($c['ignored'] ?? '[]'), true) ?: [];
        $mine = all('SELECT id, name, type, external_id FROM accounts WHERE user_id=? AND closed=0', [$uid]); $norm = fn($x) => preg_split('/[^a-z0-9]+/', strtolower(strtr((string)$x, ['®' => '', '™' => ''])), -1, PREG_SPLIT_NO_EMPTY);
        $stop = ['card', 'account', 'cuenta', 'the', 'and', 'bank', 'visa', 'credit', 'checking', 'savings']; $used = []; $out = [];
        foreach ($data['accounts'] as $a) {
            $ext = 'sf:' . $a['id']; $cur = null; foreach ($mine as $m) if ($m['external_id'] === $ext) $cur = (int)$m['id'];
            $words = array_values(array_diff($norm(($a['org']['name'] ?? '') . ' ' . ($a['name'] ?? '')), $stop)); $best = null; $bs = 0;
            if (!$cur) foreach ($mine as $m) { if ($m['external_id'] && $m['external_id'] !== $ext) continue; $mw = array_diff($norm($m['name']), $stop); $sc = 0; foreach ($words as $w) if (in_array($w, $mw, true) && strlen($w) >= 3) $sc += preg_match('/^\d+$/', $w) ? 3 : 1; if ($sc > $bs) { $bs = $sc; $best = (int)$m['id']; } }
            if ($best && isset($used[$best])) $best = null; if ($best) $used[$best] = 1;
            $out[] = ['sf_id' => $a['id'], 'name' => $a['name'] ?? '', 'org' => $a['org']['name'] ?? '', 'balance' => (int)round((float)($a['balance'] ?? 0) * 100), 'linked_account_id' => $cur, 'ignored' => in_array($a['id'], $ign, true), 'suggested_account_id' => $cur ? null : $best];
        }
        return ['id' => $connId, 'accounts' => $out, 'mine' => array_map(fn($m) => ['id' => (int)$m['id'], 'name' => $m['name'], 'type' => $m['type'], 'linked' => str_starts_with((string)$m['external_id'], 'sf:')], $mine), 'warnings' => $data['errors']];
    }
    /** Guarda cómo se vincula cada cuenta del banco: link (a una cuenta tuya), new (crear) o ignore. */
    public static function applyLinks(int $uid, int $connId, array $links): void {
        $c = one('SELECT * FROM bank_connections WHERE id=? AND user_id=?', [$connId, $uid]); if (!$c) throw new ApiError('Conexión no encontrada', 404); $ign = [];
        foreach ($links as $l) {
            $sf = (string)($l['sf_id'] ?? ''); if ($sf === '') continue; $ext = 'sf:' . $sf; $act = $l['action'] ?? 'new';
            if ($act === 'ignore') { $ign[] = $sf; q('UPDATE accounts SET external_id=NULL, connection_id=NULL WHERE user_id=? AND external_id=?', [$uid, $ext]); }
            elseif ($act === 'link') { $aid = (int)($l['account_id'] ?? 0); if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$aid, $uid])) throw new ApiError('Cuenta inválida'); q('UPDATE accounts SET external_id=NULL, connection_id=NULL WHERE user_id=? AND external_id=? AND id<>?', [$uid, $ext, $aid]); q('UPDATE accounts SET external_id=?, connection_id=? WHERE id=?', [$ext, $connId, $aid]); }
        }
        q('UPDATE bank_connections SET ignored=?, status=? WHERE id=?', [json_encode($ign), 'active', $connId]);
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
        $added = 0; $accts = 0; $linked = 0; $catCache = []; $rules = all('SELECT * FROM rules WHERE user_id=?', [$uid]); $ign = json_decode((string)($c['ignored'] ?? '[]'), true) ?: []; $orgs = [];
        foreach ($data['accounts'] as $a) {
            if (in_array($a['id'], $ign, true)) continue; $ext = 'sf:' . $a['id']; if (!empty($a['org']['name'])) $orgs[$a['org']['name']] = 1;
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
                $amt = (int)round((float)$t['amount'] * 100); $day = gmdate('Y-m-d', (int)$t['posted']);
                // Si ya existe el mismo movimiento (p. ej. importado antes por CSV), se enlaza en vez de duplicarlo.
                $dup = null; $bd = PHP_INT_MAX; foreach (all('SELECT id, date FROM transactions WHERE user_id=? AND account_id=? AND amount=? AND external_id IS NULL AND date>=? AND date<=?', [$uid, $id, $amt, gmdate('Y-m-d', strtotime($day . ' -3 days')), gmdate('Y-m-d', strtotime($day . ' +3 days'))]) as $cand) { $dd = abs(strtotime($cand['date']) - strtotime($day)); if ($dd < $bd) { $bd = $dd; $dup = $cand; } }
                if ($dup) { q('UPDATE transactions SET external_id=? WHERE id=?', [$x, $dup['id']]); $linked++; continue; }
                [$payee, $cat, $tags] = Finance::applyRules($uid, $t['description'] ?? '', null, '', $rules);
                insert('transactions', ['user_id' => $uid, 'account_id' => $id, 'date' => gmdate('Y-m-d', (int)$t['posted']), 'amount' => $amt, 'payee' => $payee, 'original_payee' => $t['description'] ?? '', 'category_id' => $cat,
                    'status' => !empty($t['pending']) ? 'pending' : 'cleared', 'reviewed' => 0, 'external_id' => $x, 'tags' => $tags ?: null, 'created_at' => now()]);
                $added++;
            }
            // Align balance: opening = reported balance − sum(transactions)
            $sum = (int)val('SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=?', [$id]);
            q('UPDATE accounts SET opening_balance=?, last_synced=? WHERE id=?', [$bal - $sum, now(), $id]);
        }
        q('UPDATE bank_connections SET status=?, error=?, last_sync=?, label=? WHERE id=?', ['active', implode('; ', array_map(fn($e) => is_array($e) ? json_encode($e) : (string)$e, $data['errors'])) ?: null, now(), $orgs ? mb_substr(implode(', ', array_keys($orgs)), 0, 180) : ($c['label'] ?? null), $connId]);
        Finance::snapshot($uid);
        return ['accounts_new' => $accts, 'transactions_new' => $added, 'transactions_linked' => $linked, 'warnings' => $data['errors']];
    }
}
