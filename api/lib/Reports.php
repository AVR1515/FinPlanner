<?php
/** Analytical queries shared by dashboard, budget and reports. */
class Reports {
    /** Flattened spending rows: one per transaction or per split. Excludes transfers. */
    public static function flatSql(): string {
        return 'SELECT t.id tid, t.date, t.account_id, t.payee, COALESCE(s.category_id, t.category_id) cat, COALESCE(s.amount, t.amount) amount FROM transactions t LEFT JOIN splits s ON s.transaction_id=t.id WHERE t.user_id=? AND t.transfer_id IS NULL';
    }
    public static function monthRange(string $m): array {
        $s = $m . '-01'; return [$s, date('Y-m-t', strtotime($s))];
    }
    public static function categoryTree(int $uid): array {
        $rows = all('SELECT * FROM categories WHERE user_id=? ORDER BY name', [$uid]); $by = []; foreach ($rows as $r) $by[(int)$r['id']] = $r; return $by;
    }
    public static function rootOf(array $cats, ?int $id): ?int {
        $n = 0; while ($id && isset($cats[$id]) && $cats[$id]['parent_id'] && $n++ < 5) $id = (int)$cats[$id]['parent_id']; return $id;
    }
    /** Spending by root category in range → [catId => cents (positive)] */
    public static function spendByRoot(int $uid, string $from, string $to, ?int $account = null): array {
        $cats = self::categoryTree($uid);
        $sql = 'SELECT cat, SUM(amount) a FROM (' . self::flatSql() . ') f WHERE date>=? AND date<=? AND amount<0' . ($account ? ' AND account_id=' . (int)$account : '') . ' GROUP BY cat';
        $out = [];
        foreach (all($sql, [$uid, $from, $to]) as $r) { $root = self::rootOf($cats, $r['cat'] ? (int)$r['cat'] : null) ?? 0; $out[$root] = ($out[$root] ?? 0) + (-(int)$r['a']); }
        arsort($out); return $out;
    }
    public static function monthly(int $uid, int $months = 12): array {
        $start = date('Y-m-01', strtotime('-' . ($months - 1) . ' months'));
        $rows = all('SELECT SUBSTR(date,1,7) m, SUM(CASE WHEN amount>0 THEN amount ELSE 0 END) inc, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) exp FROM (' . self::flatSql() . ') f WHERE date>=? GROUP BY SUBSTR(date,1,7) ORDER BY m', [$uid, $start]);
        $by = array_column($rows, null, 'm'); $out = [];
        for ($i = $months - 1; $i >= 0; $i--) { $m = date('Y-m', strtotime(date('Y-m-01') . " -$i months")); $out[] = ['month' => $m, 'income' => (int)($by[$m]['inc'] ?? 0), 'expense' => (int)($by[$m]['exp'] ?? 0)]; }
        return $out;
    }
    public static function budgetFor(int $uid, string $month): array {
        $cats = self::categoryTree($uid);
        $rows = all('SELECT category_id, month, amount FROM budgets WHERE user_id=? AND month IN (?, ?)', [$uid, $month, 'default']);
        $def = []; $ovr = [];
        foreach ($rows as $r) { if ($r['month'] === 'default') $def[(int)$r['category_id']] = (int)$r['amount']; else $ovr[(int)$r['category_id']] = (int)$r['amount']; }
        [$from, $to] = self::monthRange($month); $spent = self::spendByRoot($uid, $from, $to);
        $prev = date('Y-m', strtotime($from . ' -1 month')); [$pf, $pt] = self::monthRange($prev); $pspent = self::spendByRoot($uid, $pf, $pt);
        $list = [];
        foreach ($cats as $c) {
            if ($c['parent_id'] || $c['kind'] !== 'expense') continue; $id = (int)$c['id'];
            $b = $ovr[$id] ?? $def[$id] ?? 0;
            $list[] = ['category_id' => $id, 'name' => $c['name'], 'color' => $c['color'], 'budget_type' => $c['budget_type'], 'budget' => $b, 'spent' => $spent[$id] ?? 0, 'prev_spent' => $pspent[$id] ?? 0, 'is_override' => isset($ovr[$id])];
        }
        usort($list, fn($a, $b) => [$b['budget'] > 0, $b['spent']] <=> [$a['budget'] > 0, $a['spent']]);
        $income = (int)val('SELECT COALESCE(SUM(amount),0) FROM (' . self::flatSql() . ') f WHERE date>=? AND date<=? AND amount>0', [$uid, $from, $to]);
        $expIncome = 0; foreach (all('SELECT amount, frequency FROM recurring WHERE user_id=? AND kind=? AND active=1', [$uid, 'income']) as $r) $expIncome += (int)($r['amount'] * ['weekly' => 4.33, 'biweekly' => 2.17, 'semimonthly' => 2, 'monthly' => 1, 'quarterly' => 1 / 3, 'yearly' => 1 / 12][$r['frequency']] ?? 1);
        return ['month' => $month, 'categories' => $list, 'income_actual' => $income, 'income_expected' => $expIncome];
    }
    public static function upcoming(int $uid, int $days = 30): array {
        $end = date('Y-m-d', strtotime("+$days days")); $out = [];
        foreach (all('SELECT * FROM recurring WHERE user_id=? AND active=1', [$uid]) as $r) {
            $d = $r['next_date']; $n = 0;
            while ($d <= $end && $n++ < 40) { $out[] = ['id' => (int)$r['id'], 'kind' => $r['kind'], 'name' => $r['name'], 'amount' => (int)$r['amount'], 'date' => $d, 'autopay' => (int)$r['autopay'], 'account_id' => $r['account_id'] ? (int)$r['account_id'] : null, 'first' => $n === 1]; $d = Finance::nextDate($d, $r['frequency']); }
        }
        usort($out, fn($a, $b) => strcmp($a['date'], $b['date'])); return $out;
    }
    public static function alerts(int $uid): array {
        $a = []; $m = date('Y-m'); $b = self::budgetFor($uid, $m);
        foreach ($b['categories'] as $c) if ($c['budget'] > 0) {
            $pct = $c['spent'] / $c['budget'];
            if ($pct > 1) $a[] = ['level' => 'danger', 'text' => "Sobregasto en {$c['name']}: " . round($pct * 100) . '% del presupuesto'];
            elseif ($pct > .85) $a[] = ['level' => 'warn', 'text' => "{$c['name']} está al " . round($pct * 100) . '% del presupuesto'];
        }
        foreach (Finance::balances($uid) as $x) if (in_array($x['type'], ['checking']) && !$x['closed'] && $x['balance'] < 50000) $a[] = ['level' => 'warn', 'text' => "Saldo bajo en {$x['name']}"];
        $big = one('SELECT payee, amount, date FROM transactions WHERE user_id=? AND transfer_id IS NULL AND amount<-50000 AND date>=? ORDER BY amount LIMIT 1', [$uid, date('Y-m-d', strtotime('-14 days'))]);
        if ($big) $a[] = ['level' => 'info', 'text' => 'Cargo grande reciente: ' . $big['payee']];
        $un = (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND category_id IS NULL AND is_split=0 AND transfer_id IS NULL', [$uid]);
        if ($un) $a[] = ['level' => 'info', 'text' => "$un transacciones sin categoría"];
        return $a;
    }
    public static function insights(int $uid): array {
        $cats = self::categoryTree($uid); $cur = self::spendByRoot($uid, date('Y-m-01'), date('Y-m-t')); $out = [];
        $f = date('Y-m-01', strtotime('-3 months')); $t = date('Y-m-t', strtotime('-1 month')); $avg = self::spendByRoot($uid, $f, $t);
        $dayFrac = max(1, (int)date('j')) / (int)date('t');
        foreach ($cur as $id => $v) { $a = ($avg[$id] ?? 0) / 3; if ($a > 5000 && $v / $dayFrac > $a * 1.25 && isset($cats[$id])) $out[] = ['text' => "Vas ritmo de gastar " . round(($v / $dayFrac / $a - 1) * 100) . "% más en {$cats[$id]['name']} que tu promedio"]; }
        return array_slice($out, 0, 3);
    }
}
