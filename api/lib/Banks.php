<?php
/** Motor común de conexiones bancarias: vincula cuentas e importa movimientos para cualquier proveedor (SimpleFIN, Plaid…).
 *  Cada proveedor es una clase con KEY, NAME, PREFIX y fetch($conn, $sinceTs, $balancesOnly) que devuelve el formato normalizado:
 *  ['accounts' => [['id','name','org'=>['name'],'currency','balance'(dólares, negativo si es deuda),'type'?,'transactions'=>[['id','amount'(dólares, negativo = gasto),'posted'(ts),'description','pending','modified'?]]]], 'errors' => [], 'removed'? => [ids], 'cursor'? => string] */
class Banks {
    const PROVIDERS = ['simplefin' => SimpleFin::class, 'plaid' => Plaid::class];
    public static function impl(string $key): string { return self::PROVIDERS[$key] ?? throw new ApiError('Proveedor bancario desconocido: ' . $key, 400); }
    /** Lista de proveedores con su estado (para la pantalla de conexiones). */
    public static function catalog(int $uid): array {
        $out = []; foreach (self::PROVIDERS as $k => $cls) $out[] = ['key' => $k, 'name' => $cls::NAME, 'ready' => $k === 'simplefin' ? true : $cls::configured($uid)];
        return $out;
    }
    /** Cuentas que ofrece el banco (solo saldos), con sugerencia de a cuál de tus cuentas corresponde y el vínculo actual. */
    public static function preview(int $uid, int $connId): array {
        $c = one('SELECT * FROM bank_connections WHERE id=? AND user_id=?', [$connId, $uid]); if (!$c) throw new ApiError('Conexión no encontrada', 404);
        $P = self::impl($c['provider']); $data = $P::fetch($c, null, true); $ign = json_decode((string)($c['ignored'] ?? '[]'), true) ?: [];
        $mine = all('SELECT id, name, type, external_id FROM accounts WHERE user_id=? AND closed=0', [$uid]); $norm = fn($x) => preg_split('/[^a-z0-9]+/', strtolower(strtr((string)$x, ['®' => '', '™' => ''])), -1, PREG_SPLIT_NO_EMPTY);
        $stop = ['card', 'account', 'cuenta', 'the', 'and', 'bank', 'visa', 'credit', 'checking', 'savings']; $used = []; $out = [];
        foreach ($data['accounts'] as $a) {
            $ext = $P::PREFIX . $a['id']; $cur = null; foreach ($mine as $m) if ($m['external_id'] === $ext) $cur = (int)$m['id'];
            $words = array_values(array_diff($norm(($a['org']['name'] ?? '') . ' ' . ($a['name'] ?? '')), $stop)); $best = null; $bs = 0;
            if (!$cur) foreach ($mine as $m) { if ($m['external_id'] && $m['external_id'] !== $ext) continue; $mw = array_diff($norm($m['name']), $stop); $sc = 0; foreach ($words as $w) if (in_array($w, $mw, true) && strlen($w) >= 3) $sc += preg_match('/^\d+$/', $w) ? 3 : 1; if ($sc > $bs) { $bs = $sc; $best = (int)$m['id']; } }
            if ($best && isset($used[$best])) $best = null; if ($best) $used[$best] = 1;
            $out[] = ['sf_id' => $a['id'], 'name' => $a['name'] ?? '', 'org' => $a['org']['name'] ?? '', 'balance' => (int)round((float)($a['balance'] ?? 0) * 100), 'linked_account_id' => $cur, 'ignored' => in_array($a['id'], $ign, true), 'suggested_account_id' => $cur ? null : $best];
        }
        return ['id' => $connId, 'accounts' => $out, 'mine' => array_map(fn($m) => ['id' => (int)$m['id'], 'name' => $m['name'], 'type' => $m['type'], 'linked' => str_starts_with((string)$m['external_id'], $P::PREFIX)], $mine), 'warnings' => $data['errors']];
    }
    /** Guarda cómo se vincula cada cuenta del banco: link (a una cuenta tuya), new (crear) o ignore. */
    public static function applyLinks(int $uid, int $connId, array $links): void {
        $c = one('SELECT * FROM bank_connections WHERE id=? AND user_id=?', [$connId, $uid]); if (!$c) throw new ApiError('Conexión no encontrada', 404); $ign = [];
        foreach ($links as $l) {
            $P = self::impl($c['provider']); $sf = (string)($l['sf_id'] ?? ''); if ($sf === '') continue; $ext = $P::PREFIX . $sf; $act = $l['action'] ?? 'new';
            if ($act === 'ignore') { $ign[] = $sf; q('UPDATE accounts SET external_id=NULL, connection_id=NULL WHERE user_id=? AND external_id=?', [$uid, $ext]); }
            elseif ($act === 'link') { $aid = (int)($l['account_id'] ?? 0); if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$aid, $uid])) throw new ApiError('Cuenta inválida'); q('UPDATE accounts SET external_id=NULL, connection_id=NULL WHERE user_id=? AND external_id=? AND id<>?', [$uid, $ext, $aid]); q('UPDATE accounts SET external_id=?, connection_id=? WHERE id=?', [$ext, $connId, $aid]); }
        }
        q('UPDATE bank_connections SET ignored=?, status=? WHERE id=?', [json_encode($ign), 'active', $connId]);
    }

    /** Sync a stored connection: creates/updates accounts and imports new transactions. */
    public static function sync(int $uid, int $connId, bool $firstSync = false): array {
        $c = one('SELECT * FROM bank_connections WHERE id=? AND user_id=?', [$connId, $uid]);
        if (!$c) throw new ApiError('Conexión no encontrada', 404); $P = self::impl($c['provider']);
        try {
            $data = $P::fetch($c, time() - 86400 * ($firstSync ? 90 : 14));
        } catch (ApiError $e) {
            q('UPDATE bank_connections SET status=?, error=? WHERE id=?', ['error', $e->getMessage(), $connId]); throw $e;
        }
        $added = 0; $accts = 0; $linked = 0; $catCache = []; $rules = all('SELECT * FROM rules WHERE user_id=?', [$uid]); $ign = json_decode((string)($c['ignored'] ?? '[]'), true) ?: []; $orgs = [];
        foreach ($data['accounts'] as $a) {
            if (in_array($a['id'], $ign, true)) continue; $ext = $P::PREFIX . $a['id']; if (!empty($a['org']['name'])) $orgs[$a['org']['name']] = 1;
            $acct = one('SELECT * FROM accounts WHERE user_id=? AND external_id=?', [$uid, $ext]);
            $bal = (int)round((float)($a['balance'] ?? 0) * 100);
            $name = trim(($a['org']['name'] ?? '') . ' ' . ($a['name'] ?? 'Cuenta'));
            if (!$acct) {
                $type = !empty($a['type']) ? $a['type'] : ((stripos($a['name'] ?? '', 'credit') !== false || stripos($a['name'] ?? '', 'card') !== false) ? 'credit' : (stripos($a['name'] ?? '', 'sav') !== false ? 'savings' : 'checking'));
                $id = insert('accounts', ['user_id' => $uid, 'name' => $name, 'type' => $type, 'institution' => $a['org']['name'] ?? null, 'currency' => $a['currency'] ?? 'USD', 'opening_balance' => 0, 'external_id' => $ext, 'connection_id' => $connId, 'created_at' => now()]);
                $accts++;
            } else $id = (int)$acct['id'];
            $txs = $a['transactions'] ?? [];
            foreach ($txs as $t) {
                $x = $ext . ':' . $t['id'];
                if ($ex = one('SELECT id FROM transactions WHERE user_id=? AND external_id=?', [$uid, $x])) { if (!empty($t['modified'])) q('UPDATE transactions SET amount=?, date=?, status=? WHERE id=?', [(int)round((float)$t['amount'] * 100), gmdate('Y-m-d', (int)$t['posted']), !empty($t['pending']) ? 'pending' : 'cleared', $ex['id']]); continue; }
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
        foreach (($data['removed'] ?? []) as $rid) q('DELETE FROM transactions WHERE user_id=? AND external_id LIKE ? AND reviewed=0', [$uid, $P::PREFIX . '%:' . preg_replace('/[^A-Za-z0-9_\-]/', '', (string)$rid)]);
        if (isset($data['cursor'])) q('UPDATE bank_connections SET sync_cursor=? WHERE id=?', [$data['cursor'], $connId]);
        q('UPDATE bank_connections SET status=?, error=?, last_sync=?, label=? WHERE id=?', ['active', implode('; ', array_map(fn($e) => is_array($e) ? json_encode($e) : (string)$e, $data['errors'])) ?: null, now(), $orgs ? mb_substr(implode(', ', array_keys($orgs)), 0, 180) : ($c['label'] ?? null), $connId]);
        Finance::snapshot($uid);
        return ['accounts_new' => $accts, 'transactions_new' => $added, 'transactions_linked' => $linked, 'warnings' => $data['errors']];
    }
}
