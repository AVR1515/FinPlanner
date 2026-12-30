<?php
/** Takes parsed QIF/OFX/CSV data and stores it (or previews it). */
class Importer {
    private const TYPE_MAP = ['bank' => 'checking', 'ccard' => 'credit', 'cash' => 'cash', 'oth a' => 'asset', 'oth l' => 'liability', 'invst' => 'investment', 'port' => 'investment', 'savings' => 'savings', 'mutual' => 'investment', '401(k)/403(b)' => 'retirement'];

    /** Los CSV no traen tipo de cuenta: se deduce del nombre (se puede cambiar después en Cuentas). */
    public static function inferType(string $n): string {
        $n = mb_strtolower($n);
        if (preg_match('/hipoteca|mortgage/u', $n)) return 'mortgage';
        if (preg_match('/loan|pr[eé]stamo|financ/u', $n)) return 'loan';
        if (preg_match('/savings|ahorro/u', $n)) return 'savings';
        if (preg_match('/wealthfront|brokerage|invest|robinhood|vanguard|fidelity|schwab/u', $n)) return 'investment';
        if (preg_match('/401|\bira\b|retire|jubilaci/u', $n)) return 'retirement';
        if (preg_match('/card|tarjeta|visa|mastercard|amex|american express|discover it|credit|cr[eé]dito/u', $n)) return 'credit';
        if (preg_match('/^casa$|^home$|house|vivienda|propiedad|veh[ií]culo|\bauto\b|\bcar\b|kia|toyota|honda|ford/u', $n)) return 'asset';
        return 'checking';
    }
    public static function run(int $uid, array $parsed, array $opt, bool $commit): array {
        $dedupe = $opt['dedupe'] ?? true; $targetAcct = !empty($opt['account_id']) ? (int)$opt['account_id'] : null;
        $res = ['accounts_new' => [], 'categories_new' => 0, 'total' => count($parsed['transactions']), 'imported' => 0, 'duplicates' => 0, 'investments' => 0, 'preview' => [], 'date_min' => null, 'date_max' => null];
        $acctIds = []; $catCache = []; $pending = [];
        $existing = array_column(all('SELECT id,name FROM accounts WHERE user_id=?', [$uid]), 'id', 'name');
        $existingL = array_change_key_case($existing, CASE_LOWER);
        $catBefore = (int)val('SELECT COUNT(*) FROM categories WHERE user_id=?', [$uid]);
        $rules = all('SELECT * FROM rules WHERE user_id=? ORDER BY id', [$uid]);
        $declared = array_column($parsed['accounts'], null, 'name');

        $resolve = function (string $name) use (&$acctIds, $existingL, $declared, $uid, $commit, $targetAcct, &$res) {
            if ($targetAcct) return $targetAcct;
            $k = strtolower($name);
            if (isset($acctIds[$k])) return $acctIds[$k];
            if (isset($existingL[$k])) return $acctIds[$k] = (int)$existingL[$k];
            $t = self::TYPE_MAP[strtolower($declared[$name]['type'] ?? 'bank')] ?? 'checking'; if ($t === 'checking') $t = self::inferType($name);
            $res['accounts_new'][] = ['name' => $name, 'type' => $t];
            if (!$commit) return $acctIds[$k] = -count($res['accounts_new']);
            return $acctIds[$k] = insert('accounts', ['user_id' => $uid, 'name' => $name, 'type' => $t, 'currency' => 'USD', 'opening_balance' => 0, 'external_id' => $declared[$name]['external_id'] ?? null, 'created_at' => now()]);
        };
        $batch = $commit ? insert('import_batches', ['user_id' => $uid, 'filename' => $opt['filename'] ?? '', 'format' => $opt['format'] ?? '', 'tx_count' => 0, 'created_at' => now()]) : 0;

        if ($commit) db()->beginTransaction();
        try {
            foreach ($parsed['transactions'] as $t) {
                $aid = $resolve($t['account']);
                $res['date_min'] = $res['date_min'] === null || $t['date'] < $res['date_min'] ? $t['date'] : $res['date_min'];
                $res['date_max'] = $res['date_max'] === null || $t['date'] > $res['date_max'] ? $t['date'] : $res['date_max'];
                $ext = $t['external_id'] ?? null;
                if ($dedupe && $aid > 0) {
                    if ($ext) $dup = one('SELECT id FROM transactions WHERE user_id=? AND external_id=?', [$uid, $ext]);
                    else $dup = one('SELECT id FROM transactions WHERE user_id=? AND account_id=? AND date=? AND amount=? AND LOWER(COALESCE(payee,\'\'))=? AND (batch_id IS NULL OR batch_id<>?)', [$uid, $aid, $t['date'], $t['amount'], strtolower($t['payee']), $batch]);
                    if ($dup && !$t['transfer']) { $res['duplicates']++; continue; }
                    if ($dup && $t['transfer']) { $res['duplicates']++; continue; }
                }
                if (count($res['preview']) < 15) $res['preview'][] = ['date' => $t['date'], 'account' => $t['account'], 'payee' => $t['payee'], 'category' => $t['splits'] ? 'Dividida (' . count($t['splits']) . ')' : ($t['category'] ?: ($t['transfer'] ? '[' . $t['transfer'] . ']' : '')), 'amount' => $t['amount']];
                $res['imported']++;
                if (!$commit) continue;
                $cat = $t['splits'] ? null : Finance::categoryByPath($uid, $t['category'], $catCache, $t['amount'] > 0 ? 1 : -1);
                [$payee, $cat, $tags] = Finance::applyRules($uid, $t['payee'], $cat, implode(',', $t['tags']), $rules);
                $id = insert('transactions', ['user_id' => $uid, 'account_id' => $aid, 'date' => $t['date'], 'amount' => $t['amount'], 'payee' => $payee, 'original_payee' => $t['payee'],
                    'category_id' => $cat, 'memo' => $t['memo'] ?: null, 'check_no' => $t['check'] ?: null, 'status' => $t['status'], 'external_id' => $ext, 'batch_id' => $batch,
                    'is_split' => $t['splits'] ? 1 : 0, 'tags' => $tags ?: null, 'reviewed' => (int)($t['reviewed'] ?? 0), 'excluded' => (int)($t['excluded'] ?? 0), 'created_at' => now()]);
                foreach ($t['splits'] as $s) insert('splits', ['transaction_id' => $id, 'category_id' => Finance::categoryByPath($uid, preg_replace('/\/.*/', '', $s['category']), $catCache, $s['amount'] > 0 ? 1 : -1), 'amount' => $s['amount'], 'memo' => $s['memo'] ?: null]);
                if ($t['transfer']) $pending[$id] = $t['transfer'];
            }
            if ($commit) {
                // Pair transfer legs
                foreach ($pending as $id => $target) {
                    $tx = one('SELECT * FROM transactions WHERE id=?', [$id]); if (!$tx || $tx['transfer_id']) continue;
                    $tid = $existingL[strtolower($target)] ?? ($acctIds[strtolower($target)] ?? null);
                    if (!$tid) { $tid = one('SELECT id FROM accounts WHERE user_id=? AND LOWER(name)=?', [$uid, strtolower($target)])['id'] ?? null; }
                    if (!$tid) continue;
                    $other = one('SELECT id FROM transactions WHERE user_id=? AND account_id=? AND date=? AND amount=? AND transfer_id IS NULL AND id<>? LIMIT 1', [$uid, $tid, $tx['date'], -$tx['amount'], $id]);
                    if ($other) { q('UPDATE transactions SET transfer_id=? WHERE id=?', [$other['id'], $id]); q('UPDATE transactions SET transfer_id=? WHERE id=?', [$id, $other['id']]); }
                    else q('UPDATE transactions SET memo=COALESCE(memo,?) WHERE id=?', ['Transferencia ↔ ' . $target, $id]);
                }
                // Investments
                $secCache = [];
                foreach ($parsed['investments'] as $iv) {
                    $aid = $resolve($iv['account']); $sid = null;
                    if ($iv['security'] !== '') {
                        $k = strtolower($iv['security']);
                        $sid = $secCache[$k] ??= (one('SELECT id FROM securities WHERE user_id=? AND (LOWER(symbol)=? OR LOWER(name)=?)', [$uid, $k, $k])['id'] ?? insert('securities', ['user_id' => $uid, 'symbol' => strtoupper(substr($iv['security'], 0, 12)), 'name' => $iv['security'], 'price' => $iv['price'], 'price_date' => $iv['date']]));
                    }
                    $act = match (strtolower($iv['action'])) { 'buy', 'buyx' => 'buy', 'sell', 'sellx' => 'sell', 'div', 'cgshort', 'cglong', 'cgmid' => 'div', 'reinvdiv', 'reinvint', 'reinvlg', 'reinvsh' => 'reinvest', 'shrsin' => 'add', 'shrsout' => 'remove', 'stksplit' => 'split', default => 'other' };
                    insert('investment_tx', ['user_id' => $uid, 'account_id' => $aid, 'security_id' => $sid, 'date' => $iv['date'], 'action' => $act, 'quantity' => $iv['quantity'] / 100, 'price' => $iv['price'], 'fees' => $iv['fees'], 'amount' => $iv['amount'], 'memo' => $iv['memo'] ?: null]);
                    if ($sid && $iv['price'] > 0) q('UPDATE securities SET price=?, price_date=? WHERE id=? AND (price_date IS NULL OR price_date<=?)', [$iv['price'], $iv['date'], $sid, $iv['date']]);
                    $res['investments']++;
                }
                q('UPDATE import_batches SET tx_count=? WHERE id=?', [$res['imported'], $batch]);
                // Opening balance for OFX accounts that report ending balance
                foreach ($parsed['accounts'] as $a) if (isset($a['balance']) && !$targetAcct && ($id = $acctIds[strtolower($a['name'])] ?? null) && $id > 0 && in_array($a['name'], array_column($res['accounts_new'], 'name'), true)) {
                    $sum = (int)val('SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=?', [$id]);
                    q('UPDATE accounts SET opening_balance=? WHERE id=?', [(int)$a['balance'] - $sum, $id]);
                }
                db()->commit();
                $res['categories_new'] = (int)val('SELECT COUNT(*) FROM categories WHERE user_id=?', [$uid]) - $catBefore;
                Finance::snapshot($uid);
            }
        } catch (Throwable $e) { if ($commit && db()->inTransaction()) db()->rollBack(); throw $e; }
        $res['investments'] = $res['investments'] ?: count($parsed['investments']);
        $res['batch_id'] = $batch;
        return $res;
    }
}
