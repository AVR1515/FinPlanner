<?php
/** Analytical queries shared by dashboard, budget and reports. */
class Reports {
    /** Flattened spending rows: one per transaction or per split. Excludes transfers. */
    public static function flatSql(): string {
        return 'SELECT t.id tid, t.date, t.account_id, t.payee, COALESCE(s.category_id, t.category_id) cat, COALESCE(s.amount, t.amount) amount FROM transactions t LEFT JOIN splits s ON s.transaction_id=t.id WHERE t.user_id=? AND t.transfer_id IS NULL AND t.excluded=0';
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

    public static function spentSince(int $uid, string $from): int {
        return (int)-val('SELECT COALESCE(SUM(amount),0) FROM (' . self::flatSql() . ') f WHERE date>=? AND amount<0', [$uid, $from]);
    }
    /** Counts/totals that need the user's attention. */
    public static function review(int $uid): array {
        $since = date('Y-m-d', strtotime('-30 days'));
        $row = fn($where, $p = []) => one("SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM transactions t WHERE t.user_id=? AND t.transfer_id IS NULL AND $where", array_merge([$uid], $p));
        $un = $row('t.reviewed=0 AND t.date>=?', [$since]); $unc = $row('t.category_id IS NULL AND t.is_split=0'); $big = $row('ABS(t.amount)>=50000 AND t.date>=?', [$since]);
        $names = array_map('strtolower', array_column(all('SELECT name FROM recurring WHERE user_id=? AND kind=?', [$uid, 'bill']), 'name')); $bc = 0; $bs = 0;
        foreach (all('SELECT payee, amount FROM transactions WHERE user_id=? AND transfer_id IS NULL AND amount<0 AND date>=?', [$uid, $since]) as $t) if (in_array(strtolower((string)$t['payee']), $names, true)) { $bc++; $bs += (int)$t['amount']; }
        return ['unreviewed' => ['count' => (int)$un['c'], 'sum' => (int)$un['s']], 'uncategorized' => ['count' => (int)$unc['c'], 'sum' => (int)$unc['s']], 'large' => ['count' => (int)$big['c'], 'sum' => (int)$big['s']], 'bills' => ['count' => $bc, 'sum' => $bs], 'total_unreviewed' => (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND reviewed=0', [$uid])];
    }
    /** Financial health score: Control, Growth, Resilience (0-100 each). */
    public static function health(int $uid): array {
        $clamp = fn($v) => max(0, min(1, $v)); $tips = [];
        // Control: budget adherence, categorised spending, no overdue bills
        $b = self::budgetFor($uid, date('Y-m')); $budgeted = array_filter($b['categories'], fn($c) => $c['budget'] > 0);
        $adh = $budgeted ? count(array_filter($budgeted, fn($c) => $c['spent'] <= $c['budget'])) / count($budgeted) : 0.5;
        $tot = max(1, (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND transfer_id IS NULL AND date>=?', [$uid, date('Y-m-d', strtotime('-90 days'))]));
        $unc = (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND transfer_id IS NULL AND category_id IS NULL AND is_split=0 AND date>=?', [$uid, date('Y-m-d', strtotime('-90 days'))]);
        $overdue = (int)val('SELECT COUNT(*) FROM recurring WHERE user_id=? AND kind=? AND active=1 AND next_date<?', [$uid, 'bill', date('Y-m-d', strtotime('-3 days'))]);
        $control = (int)round(100 * (0.5 * $adh + 0.3 * $clamp(1 - ($unc / $tot) * 4) + 0.2 * ($overdue ? 0.3 : 1)));
        if ($adh < 0.8) $tips[] = 'Ajusta las categorías que superan su plan de gastos.'; if ($unc / $tot > 0.1) $tips[] = 'Categoriza tus transacciones pendientes.'; if ($overdue) $tips[] = 'Tienes facturas vencidas sin registrar.';
        // Growth: savings rate (last 3 full months) and net worth trend
        $m = self::monthly($uid, 4); array_pop($m); $inc = array_sum(array_column($m, 'income')); $exp = array_sum(array_column($m, 'expense')); $rate = $inc > 0 ? ($inc - $exp) / $inc : 0;
        $h = all('SELECT assets, liabilities FROM networth_snapshots WHERE user_id=? ORDER BY date', [$uid]); $trend = 0;
        if (count($h) > 1) { $a = $h[0]['assets'] - $h[0]['liabilities']; $z = end($h); $z = $z['assets'] - $z['liabilities']; $trend = $a != 0 ? ($z - $a) / abs($a) : 0; }
        $growth = (int)round(100 * (0.6 * $clamp($rate / 0.2) + 0.4 * $clamp($trend / 0.1)));
        if ($rate < 0.1) $tips[] = 'Intenta ahorrar al menos 10% de tus ingresos.';
        // Resilience: emergency fund months + debt/asset ratio
        $bal = Finance::balances($uid); $liquid = 0; foreach ($bal as $a) if (!$a['closed'] && in_array($a['type'], ['checking', 'savings', 'cash'])) $liquid += $a['balance'];
        $avgExp = max(1, count($m) ? $exp / count($m) : 1); $months = $liquid / $avgExp; $n = Finance::networth($uid); $ratio = $n['assets'] > 0 ? $n['liabilities'] / $n['assets'] : 1;
        $res = (int)round(100 * (0.6 * $clamp($months / 6) + 0.4 * (1 - $clamp($ratio / 0.6))));
        if ($months < 3) $tips[] = 'Construye un fondo de emergencia de 3 a 6 meses de gastos.';
        $score = (int)round(($control + $growth + $res) / 3);
        return ['score' => $score, 'label' => $score >= 80 ? 'Excelente' : ($score >= 60 ? 'Bueno' : ($score >= 40 ? 'Regular' : 'Por mejorar')), 'control' => $control, 'growth' => $growth, 'resilience' => $res, 'emergency_months' => round($months, 1), 'savings_rate' => round($rate * 100, 1), 'tips' => array_slice($tips, 0, 3)];
    }
    /** Spending analysis by period with optional comparison to the prior period. */
    public static function spending(int $uid, string $period, int $offset, ?int $account, string $group): array {
        $range = function (int $off) use ($period) {
            $base = new DateTime('first day of this month');
            if ($period === 'month') { $s = (clone $base)->modify(($off) . ' months'); $e = (clone $s)->modify('last day of this month'); $lbl = $s->format('Y-m'); }
            elseif ($period === 'quarter') { $q = (int)floor(((int)$base->format('n') - 1) / 3); $s = (clone $base)->setDate((int)$base->format('Y'), $q * 3 + 1, 1)->modify(($off * 3) . ' months'); $e = (clone $s)->modify('+2 months')->modify('last day of this month'); $lbl = 'T' . (intdiv((int)$s->format('n') - 1, 3) + 1) . ' ' . $s->format('Y'); }
            else { $s = (clone $base)->setDate((int)$base->format('Y') + $off, 1, 1); $e = (clone $s)->setDate((int)$s->format('Y'), 12, 31); $lbl = $s->format('Y'); }
            return [$s->format('Y-m-d'), $e->format('Y-m-d'), $lbl];
        };
        $n = $period === 'month' ? 12 : ($period === 'quarter' ? 4 : 3); $series = [];
        for ($i = $n - 1; $i >= 0; $i--) { [$f, $t, $l] = $range($offset - $i); $series[] = ['label' => $l, 'from' => $f, 'to' => $t, 'spent' => (int)-val('SELECT COALESCE(SUM(amount),0) FROM (' . self::flatSql() . ') f WHERE date>=? AND date<=? AND amount<0' . ($account ? ' AND account_id=' . $account : ''), [$uid, $f, $t])]; }
        [$from, $to, $label] = $range($offset); [$pf, $pt, $plabel] = $range($offset - 1);
        $by = function ($f, $t) use ($uid, $account, $group) {
            if ($group === 'category') return self::spendByRoot($uid, $f, $t, $account);
            $out = [];
            if ($group === 'payee') { foreach (all('SELECT payee p, SUM(amount) a FROM (' . self::flatSql() . ") x WHERE date>=? AND date<=? AND amount<0 AND payee<>''" . ($account ? ' AND account_id=' . $account : '') . ' GROUP BY payee', [$uid, $f, $t]) as $r) $out[$r['p']] = -(int)$r['a']; }
            else { foreach (all('SELECT tags, amount FROM transactions WHERE user_id=? AND tags IS NOT NULL AND amount<0 AND transfer_id IS NULL AND excluded=0 AND date>=? AND date<=?' . ($account ? ' AND account_id=' . $account : ''), [$uid, $f, $t]) as $r) foreach (explode(',', $r['tags']) as $tg) if ($tg !== '') $out[$tg] = ($out[$tg] ?? 0) - (int)$r['amount']; }
            arsort($out); return $out;
        };
        $cur = $by($from, $to); $prv = $by($pf, $pt); $cats = self::categoryTree($uid); $rows = [];
        foreach ($cur + array_fill_keys(array_keys($prv), 0) as $k => $v) {
            $name = $group === 'category' ? ($cats[$k]['name'] ?? 'Sin categoría') : ($k ?: 'Sin nombre'); $rows[] = ['key' => $k, 'name' => $name, 'color' => $group === 'category' ? ($cats[$k]['color'] ?? '#94a3b8') : null, 'amount' => (int)($cur[$k] ?? 0), 'prev' => (int)($prv[$k] ?? 0)];
        }
        usort($rows, fn($a, $b) => $b['amount'] <=> $a['amount']);
        $income = (int)val('SELECT COALESCE(SUM(amount),0) FROM (' . self::flatSql() . ') f WHERE date>=? AND date<=? AND amount>0' . ($account ? ' AND account_id=' . $account : ''), [$uid, $from, $to]);
        $spent = array_sum($cur); $months = $period === 'month' ? 1 : ($period === 'quarter' ? 3 : 12); $planned = 0; foreach (self::budgetFor($uid, substr($from, 0, 7))['categories'] as $c) $planned += $c['budget']; $planned *= $months;
        $unc = (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND category_id IS NULL AND is_split=0 AND transfer_id IS NULL AND amount<0 AND date>=? AND date<=?', [$uid, $from, $to]);
        return ['period' => $period, 'label' => $label, 'prev_label' => $plabel, 'from' => $from, 'to' => $to, 'series' => $series, 'income' => $income, 'spent' => $spent, 'prev_spent' => array_sum($prv), 'planned' => $planned, 'overspent' => $planned > 0 ? max(0, $spent - $planned) : null, 'savings_rate' => $income > 0 ? round(($income - $spent) / $income * 100, 1) : null, 'uncategorized' => $unc, 'rows' => $rows];
    }
}
