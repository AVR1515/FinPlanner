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
        $carry = self::rolloverCarry($uid, $month, $cats);
        $list = [];
        foreach ($cats as $c) {
            if ($c['parent_id'] || $c['kind'] !== 'expense') continue; $id = (int)$c['id'];
            $b = $ovr[$id] ?? $def[$id] ?? 0;
            $list[] = ['rollover' => (int)($c['rollover'] ?? 0), 'carry' => $carry[$id] ?? 0, 'category_id' => $id, 'name' => $c['name'], 'color' => $c['color'], 'budget_type' => $c['budget_type'], 'budget' => $b, 'spent' => $spent[$id] ?? 0, 'prev_spent' => $pspent[$id] ?? 0, 'is_override' => isset($ovr[$id])];
        }
        usort($list, fn($a, $b) => [$b['budget'] > 0, $b['spent']] <=> [$a['budget'] > 0, $a['spent']]);
        $income = (int)val('SELECT COALESCE(SUM(amount),0) FROM (' . self::flatSql() . ') f WHERE date>=? AND date<=? AND amount>0', [$uid, $from, $to]);
        $expIncome = 0; foreach (all('SELECT amount, frequency FROM recurring WHERE user_id=? AND kind=? AND active=1', [$uid, 'income']) as $r) $expIncome += (int)($r['amount'] * ['weekly' => 4.33, 'biweekly' => 2.17, 'semimonthly' => 2, 'monthly' => 1, 'quarterly' => 1 / 3, 'yearly' => 1 / 12][$r['frequency']] ?? 1);
        return ['month' => $month, 'categories' => $list, 'income_actual' => $income, 'income_expected' => $expIncome];
    }
    /** Saldo arrastrado al inicio de $month por categoría con rollover: suma acumulada de (presupuesto − gasto) de los 12 meses previos. */
    public static function rolloverCarry(int $uid, string $month, array $cats): array {
        $ids = []; foreach ($cats as $c) if (!empty($c['rollover']) && !$c['parent_id']) $ids[] = (int)$c['id']; if (!$ids) return [];
        $rows = all('SELECT category_id, month, amount FROM budgets WHERE user_id=?', [$uid]); $def = []; $ovr = [];
        foreach ($rows as $r) { if ($r['month'] === 'default') $def[(int)$r['category_id']] = (int)$r['amount']; else $ovr[$r['month']][(int)$r['category_id']] = (int)$r['amount']; }
        $carry = array_fill_keys($ids, 0);
        for ($i = 12; $i >= 1; $i--) { $m = date('Y-m', strtotime(substr($month, 0, 7) . "-01 -$i months")); [$f, $t] = self::monthRange($m); $sp = self::spendByRoot($uid, $f, $t);
            foreach ($ids as $id) { $b = $ovr[$m][$id] ?? $def[$id] ?? 0; $carry[$id] = $b > 0 || $carry[$id] != 0 ? $carry[$id] + $b - ($sp[$id] ?? 0) : 0; } }
        return $carry;
    }
    public static function upcoming(int $uid, int $days = 30): array {
        $end = date('Y-m-d', strtotime("+$days days")); $out = [];
        foreach (all('SELECT * FROM recurring WHERE user_id=? AND active=1', [$uid]) as $r) {
            $d = $r['next_date']; $n = 0;
            while ($d <= $end && $n++ < 40) { $out[] = ['id' => (int)$r['id'], 'kind' => $r['kind'], 'name' => $r['name'], 'amount' => (int)$r['amount'], 'date' => $d, 'autopay' => (int)$r['autopay'], 'account_id' => $r['account_id'] ? (int)$r['account_id'] : null, 'first' => $n === 1]; $d = Finance::nextDate($d, $r['frequency']); }
        }
        usort($out, fn($a, $b) => strcmp($a['date'], $b['date'])); return $out;
    }
    public const ALERT_DEFAULTS = ['thresholds' => [80, 100], 'pace' => true, 'low_balance' => 500, 'big_charge' => 500, 'bills_days' => 3, 'uncategorized' => true, 'email' => false];
    public static function alertPrefs(int $uid): array {
        $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$uid]) ?: '{}', true) ?: [];
        return array_merge(self::ALERT_DEFAULTS, is_array($s['alert_prefs'] ?? null) ? $s['alert_prefs'] : []);
    }
    /** Alertas activas (sin las descartadas). Cada una: key estable, level, kind, text, link. */
    public static function alerts(int $uid, bool $all = false): array {
        $P = self::alertPrefs($uid); $a = []; $m = date('Y-m'); $b = self::budgetFor($uid, $m); $thr = array_values(array_filter(array_map('intval', (array)$P['thresholds'])));
        sort($thr); $dayFrac = max(1, (int)date('j')) / (int)date('t'); $tb = 0; $ts = 0;
        foreach ($b['categories'] as $c) if ($c['budget'] > 0) {
            $pct = $c['spent'] / $c['budget'] * 100; $tb += $c['budget']; $ts += $c['spent']; $hit = null; foreach ($thr as $t) if ($pct >= $t) $hit = $t;
            if ($hit !== null) $a[] = ['key' => "b:{$c['category_id']}:$m:$hit", 'kind' => 'budget', 'level' => $hit >= 100 ? 'danger' : 'warn', 'link' => '#/budget', 'text' => ($hit >= 100 ? "Te pasaste en {$c['name']}: " : "{$c['name']} va al ") . round($pct) . '% del presupuesto (' . self::usd($c['spent']) . ' de ' . self::usd($c['budget']) . ')'];
            elseif (!empty($P['pace']) && $dayFrac >= .25 && $c['spent'] / $dayFrac > $c['budget'] * 1.1 && $pct < 100) $a[] = ['key' => "p:{$c['category_id']}:$m", 'kind' => 'pace', 'level' => 'info', 'link' => '#/budget', 'text' => "A este ritmo superarás {$c['name']}: proyectas " . self::usd((int)round($c['spent'] / $dayFrac)) . ' vs. ' . self::usd($c['budget']) . ' presupuestados'];
        }
        if ($tb > 0 && $ts / $tb * 100 >= 100) $a[] = ['key' => "bt:$m", 'kind' => 'budget', 'level' => 'danger', 'link' => '#/budget', 'text' => 'Tu gasto total del mes ya superó el presupuesto total (' . self::usd($ts) . ' de ' . self::usd($tb) . ')'];
        $lb = (int)round(((float)$P['low_balance']) * 100);
        if ($lb > 0) foreach (Finance::balances($uid) as $x) if ($x['type'] === 'checking' && !$x['closed'] && $x['balance'] < $lb && ($x['last_tx'] ?? '') >= date('Y-m-d', strtotime('-90 days'))) $a[] = ['key' => "lb:{$x['id']}:" . date('Y-m'), 'kind' => 'balance', 'level' => 'warn', 'link' => '#/accounts', 'text' => "Saldo bajo en {$x['name']}: " . self::usd((int)$x['balance'])];
        $bc = (int)round(((float)$P['big_charge']) * 100);
        if ($bc > 0) foreach (all('SELECT id, payee, amount, date FROM transactions WHERE user_id=? AND transfer_id IS NULL AND amount<=? AND date>=? ORDER BY amount LIMIT 3', [$uid, -$bc, date('Y-m-d', strtotime('-14 days'))]) as $t) $a[] = ['key' => "big:{$t['id']}", 'kind' => 'charge', 'level' => 'info', 'link' => '#/transactions', 'text' => "Cargo grande: {$t['payee']} " . self::usd(-(int)$t['amount']) . ' el ' . $t['date']];
        $bd = (int)$P['bills_days'];
        if ($bd > 0) foreach (all('SELECT id, name, amount, next_date, autopay FROM recurring WHERE user_id=? AND kind=? AND active=1 AND next_date>=? AND next_date<=? ORDER BY next_date', [$uid, 'bill', date('Y-m-d'), date('Y-m-d', strtotime("+$bd days"))]) as $r) { $d = (int)round((strtotime($r['next_date']) - strtotime(date('Y-m-d'))) / 86400); $a[] = ['key' => "bill:{$r['id']}:{$r['next_date']}", 'kind' => 'bill', 'level' => $d <= 1 ? 'warn' : 'info', 'link' => '#/bills', 'text' => $r['name'] . ' (' . self::usd(abs((int)$r['amount'])) . ') ' . ($d === 0 ? 'vence hoy' : ($d === 1 ? 'vence mañana' : "vence en $d días")) . ($r['autopay'] ? ' · pago automático' : '')]; }
        if (!empty($P['uncategorized'])) { $un = (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND category_id IS NULL AND is_split=0 AND transfer_id IS NULL', [$uid]); if ($un) $a[] = ['key' => 'unc:' . date('Y-m'), 'kind' => 'review', 'level' => 'info', 'link' => '#/transactions', 'text' => "$un transacciones sin categoría"]; }
        if (!$all) { $off = array_column(all('SELECT akey FROM alert_state WHERE user_id=? AND until>=?', [$uid, date('Y-m-d')]), 'akey'); $a = array_values(array_filter($a, fn($x) => !in_array($x['key'], $off, true))); }
        $ord = ['danger' => 0, 'warn' => 1, 'info' => 2]; usort($a, fn($x, $y) => $ord[$x['level']] <=> $ord[$y['level']]); return $a;
    }
    public static function usd(int $c): string { return '$' . number_format(abs($c) / 100, abs($c) >= 100000 ? 0 : 2); }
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
        $clamp = fn($v) => max(0, min(1, $v)); $tips = []; $to100 = fn($v) => (int)round(100 * $clamp($v));
        $lab = fn($v) => $v >= 80 ? 'Excelente' : ($v >= 60 ? 'Bien' : ($v >= 40 ? 'Regular' : 'Necesita mejorar'));
        $b = self::budgetFor($uid, date('Y-m')); $budgeted = array_filter($b['categories'], fn($c) => $c['budget'] > 0);
        $adh = $budgeted ? count(array_filter($budgeted, fn($c) => $c['spent'] <= $c['budget'])) / count($budgeted) : 0.5;
        $tot = max(1, (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND transfer_id IS NULL AND date>=?', [$uid, date('Y-m-d', strtotime('-90 days'))]));
        $unc = (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND transfer_id IS NULL AND category_id IS NULL AND is_split=0 AND date>=?', [$uid, date('Y-m-d', strtotime('-90 days'))]);
        $overdue = (int)val('SELECT COUNT(*) FROM recurring WHERE user_id=? AND kind=? AND active=1 AND next_date<?', [$uid, 'bill', date('Y-m-d', strtotime('-3 days'))]);
        $m = self::monthly($uid, 7); array_pop($m); $inc = array_sum(array_column($m, 'income')); $exp = array_sum(array_column($m, 'expense')); $rate = $inc > 0 ? ($inc - $exp) / $inc : 0; $nm = max(1, count($m));
        // Control
        $ratio = $inc > 0 ? $exp / $inc : 1;
        $spendRate = $to100(0.5 * $clamp(1 - ($ratio - 0.5) / 0.5) + 0.35 * $adh + 0.15 * $clamp(1 - ($unc / $tot) * 4));
        $positive = count(array_filter($m, fn($x) => $x['income'] >= $x['expense'])) / $nm;
        $cashFlow = $to100(0.5 * $positive + 0.5 * $clamp($rate / 0.2));
        // Growth
        $h = Finance::networthSeries($uid); $trend = 0; $n = Finance::networth($uid);
        $cut = date('Y-m-d', strtotime('-12 months')); $h12 = array_values(array_filter($h, fn($x) => $x['date'] >= $cut)); if (count($h12) < 2) $h12 = $h;
        if (count($h12) > 1) { $a0 = $h12[0]['assets'] - $h12[0]['liabilities']; $trend = ($n['net'] - $a0) / max(100000, abs($a0)); $trend = max(-9.99, min(9.99, $trend)); }
        $nwScore = $to100(($n['net'] > 0 ? 0.3 : 0) + 0.7 * $clamp(($trend + 0.05) / 0.15));
        $dr = $n['assets'] > 0 ? $n['liabilities'] / $n['assets'] : ($n['liabilities'] > 0 ? 1 : 0);
        $debt = $to100(1 - $dr / 0.6);
        // Resilience
        $bal = array_filter(Finance::balances($uid), fn($a) => !$a['closed']); $sav = 0; $cash = 0;
        foreach ($bal as $a) { if ($a['type'] === 'savings') $sav += $a['balance']; if (in_array($a['type'], ['checking', 'cash'])) $cash += $a['balance']; }
        $avgExp = max(1, $exp / $nm); $months = ($sav + $cash) / $avgExp; $cm = $cash / $avgExp;
        $cushion = $to100($months / 6);
        $liquidity = $to100($cm < 1 ? $cm : ($cm <= 3 ? 1 : 1 - ($cm - 3) / 6));
        $pillar = fn($a, $b) => (int)round(($a + $b) / 2);
        $control = $pillar($spendRate, $cashFlow); $growth = $pillar($nwScore, $debt); $res = $pillar($cushion, $liquidity);
        if ($adh < 0.8) $tips[] = 'Ajusta las categorías que superan su plan de gastos.';
        if ($unc / $tot > 0.1) $tips[] = 'Categoriza tus transacciones pendientes.';
        if ($overdue) $tips[] = 'Tienes facturas vencidas: pagarlas evita cargos por mora.';
        if ($rate < 0.1) $tips[] = 'Intenta ahorrar al menos 10% de tus ingresos.';
        if ($months < 3) $tips[] = 'Construye un fondo de emergencia de 3 a 6 meses de gastos.';
        if ($dr > 0.5) $tips[] = 'Tu deuda es alta frente a tus activos; prioriza reducirla.';
        $score = (int)round(($control + $growth + $res) / 3);
        $sub = fn($k, $t, $q, $v, $why) => ['key' => $k, 'title' => $t, 'question' => $q, 'score' => $v, 'label' => $lab($v), 'detail' => $why];
        $pct = fn($x) => round($x * 100, 1);
        $stage = $dr > 0.5 ? 'Reduciendo deudas' : ($months < 3 ? 'Construyendo tu base' : ($rate >= 0.2 ? 'Acelerando tu crecimiento' : 'Construyendo patrimonio'));
        $today = date('Y-m-d'); if (!val('SELECT 1 FROM health_log WHERE user_id=? AND date=?', [$uid, $today])) insert('health_log', ['user_id' => $uid, 'date' => $today, 'score' => $score, 'control' => $control, 'growth' => $growth, 'resilience' => $res]); else q('UPDATE health_log SET score=?, control=?, growth=?, resilience=? WHERE user_id=? AND date=?', [$score, $control, $growth, $res, $uid, $today]);
        $log = all('SELECT date, score, control, growth, resilience FROM health_log WHERE user_id=? ORDER BY date DESC LIMIT 90', [$uid]); $log = array_reverse($log);
        $short6 = max(0, (int)round(6 * $avgExp - ($sav + $cash))); $short3 = max(0, (int)round(3 * $avgExp - ($sav + $cash)));
        $ccLim = 0; $ccUse = 0; foreach ($bal as $a) if ($a['type'] === 'credit' && (int)($a['credit_limit'] ?? 0) > 0) { $ccLim += (int)$a['credit_limit']; $ccUse += max(0, -$a['balance']); }
        $metrics = [
            ['key' => 'emergency', 'title' => 'Fondo de emergencia', 'value' => round($months, 1), 'unit' => 'meses', 'target' => 6, 'good' => $months >= 3, 'pct' => min(100, round($months / 6 * 100)), 'hint' => $months >= 6 ? 'Meta cumplida.' : 'Te faltan ' . number_format($short6 / 100, 0) . ' USD para 6 meses de gastos (' . number_format($short3 / 100, 0) . ' para 3).'],
            ['key' => 'savings_rate', 'title' => 'Tasa de ahorro', 'value' => $pct($rate), 'unit' => '%', 'target' => 20, 'good' => $rate >= 0.1, 'pct' => max(0, min(100, round($rate / 0.2 * 100))), 'hint' => $rate >= 0.2 ? 'Excelente ritmo.' : 'Para llegar al 20 % necesitarías ahorrar ' . number_format(max(0, 0.2 * $inc / $nm - ($inc - $exp) / $nm) / 100, 0) . ' USD más al mes.'],
            ['key' => 'debt_ratio', 'title' => 'Deuda sobre activos', 'value' => $pct($dr), 'unit' => '%', 'target' => 30, 'good' => $dr <= 0.3, 'pct' => max(0, min(100, round((1 - $dr) * 100))), 'invert' => true, 'hint' => $dr <= 0.3 ? 'Nivel saludable.' : 'Objetivo por debajo de 30 %.'],
            ['key' => 'credit_use', 'title' => 'Uso de crédito', 'value' => $ccLim ? round($ccUse / $ccLim * 100, 1) : null, 'unit' => '%', 'target' => 30, 'good' => $ccLim ? $ccUse / $ccLim <= 0.3 : null, 'pct' => $ccLim ? max(0, min(100, round((1 - $ccUse / $ccLim) * 100))) : 0, 'invert' => true, 'hint' => $ccLim ? ($ccUse / $ccLim <= 0.3 ? 'Por debajo del 30 % recomendado.' : 'Baja tus saldos para cuidar tu historial de crédito.') : 'Añade el límite de tus tarjetas en Cuentas.'],
            ['key' => 'plan_adherence', 'title' => 'Cumplimiento del plan', 'value' => round($adh * 100), 'unit' => '%', 'target' => 80, 'good' => $adh >= 0.8, 'pct' => round($adh * 100), 'hint' => 'Categorías dentro de su tope este mes.'],
        ];
        return ['history' => $log, 'metrics' => $metrics, 'score' => $score, 'label' => $lab($score), 'control' => $control, 'growth' => $growth, 'resilience' => $res, 'emergency_months' => round($months, 1), 'savings_rate' => $pct($rate), 'tips' => $tips, 'life_stage' => $stage,
            'pillars' => [
                ['key' => 'control', 'title' => 'Control', 'desc' => 'Tu manejo del dinero día a día.', 'score' => $control, 'subs' => [
                    $sub('spending_rate', 'Tasa de gasto', '¿Estoy gastando demasiado?', $spendRate, 'Gastas ' . $pct($ratio) . '% de tus ingresos; ' . count($budgeted) . ' categorías con plan, ' . round($adh * 100) . '% dentro del límite.'),
                    $sub('cash_flow', 'Flujo de efectivo', '¿Mis finanzas son estables mes a mes?', $cashFlow, 'En ' . round($positive * 100) . '% de los últimos meses ingresaste más de lo que gastaste. Tasa de ahorro: ' . $pct($rate) . '%.')]],
                ['key' => 'growth', 'title' => 'Crecimiento', 'desc' => 'Tu progreso hacia un mejor futuro financiero.', 'score' => $growth, 'subs' => [
                    $sub('net_worth', 'Patrimonio', '¿Mi patrimonio está creciendo lo suficiente?', $nwScore, 'Cambio de tu patrimonio en los últimos 12 meses: ' . $pct($trend) . '%.'),
                    $sub('debt', 'Deuda', '¿Tengo demasiada deuda?', $debt, 'Tu deuda equivale al ' . $pct($dr) . '% de tus activos (ideal: menos de 30%).')]],
                ['key' => 'resilience', 'title' => 'Resiliencia', 'desc' => 'Qué tan preparado estás para un imprevisto.', 'score' => $res, 'subs' => [
                    $sub('cushion', 'Colchón', '¿Tengo suficiente ahorrado para emergencias?', $cushion, 'Tu efectivo y ahorros cubren ' . round($months, 1) . ' meses de gastos (meta: 6).'),
                    $sub('liquidity', 'Liquidez', '¿Tengo la cantidad adecuada de efectivo disponible?', $liquidity, 'Tu efectivo corriente cubre ' . round($cm, 1) . ' meses de gastos (ideal: 1 a 3).')]]],
            'ways' => [
                ['title' => 'Patrimonio', 'desc' => 'Revisa los cambios en tus activos y pasivos.', 'href' => '#/networth', 'icon' => 'trending-up'],
                ['title' => 'Tasa de gasto', 'desc' => 'Revisa tus mayores gastos de los últimos seis meses.', 'href' => '#/spending', 'icon' => 'circle-dollar-sign'],
                ['title' => 'Colchón', 'desc' => 'Revisa cuánto cubren tus ahorros de tus gastos esenciales.', 'href' => '#/goals', 'icon' => 'piggy-bank'],
                ['title' => 'Deuda', 'desc' => 'Simula cómo pagar tus deudas más rápido.', 'href' => '#/planning', 'icon' => 'calculator'],
                ['title' => 'Plan de gastos', 'desc' => 'Ajusta tu plan para las categorías excedidas.', 'href' => '#/budget', 'icon' => 'piggy-bank']]];
    }
    /** Spending Plan: income, bills, planned spend, other spend and goals for a month. */
    public static function plan(int $uid, string $month): array {
        [$from, $to] = self::monthRange($month); $today = date('Y-m-d'); $cats = self::categoryTree($uid); $b = self::budgetFor($uid, $month);
        $prevDate = function (string $d, string $f) { $x = new DateTime($d); $map = ['weekly' => 'P7D', 'biweekly' => 'P14D', 'monthly' => 'P1M', 'quarterly' => 'P3M', 'yearly' => 'P1Y', 'semimonthly' => 'P15D']; return $x->sub(new DateInterval($map[$f] ?? 'P1M'))->format('Y-m-d'); };
        $tx = all('SELECT t.id, t.date, t.payee, t.amount, t.category_id, t.account_id, t.excluded, t.transfer_id, a.name account_name FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.user_id=? AND t.date>=? AND t.date<=? ORDER BY t.date DESC, t.id DESC', [$uid, date('Y-m-d', strtotime($from . ' -7 days')), date('Y-m-d', strtotime($to . ' +7 days'))]);
        $used = []; $items = ['income' => [], 'bill' => []]; $billRoots = [];
        foreach (all('SELECT * FROM recurring WHERE user_id=? AND active=1', [$uid]) as $r) {
            $d = $r['next_date']; $n = 0; while ($d >= $from && $n++ < 400) $d = $prevDate($d, $r['frequency']); $n = 0;
            while ($d <= $to && $n++ < 400) { if ($d >= $from) {
                $want = $r['kind'] === 'income' ? (int)$r['amount'] : -(int)$r['amount']; $hit = null;
                foreach ($tx as $t) if (!isset($used[$t['id']]) && (int)$t['amount'] === $want && abs(strtotime($t['date']) - strtotime($d)) <= 7 * 86400) { $hit = $t; break; }
                if ($hit) $used[$hit['id']] = 1;
                $status = $hit ? ($r['kind'] === 'income' ? 'received' : 'paid') : ($d < $today ? ($r['kind'] === 'income' ? 'late' : 'past') : 'upcoming');
                $cid = $r['category_id'] ? (int)$r['category_id'] : null; if ($r['kind'] === 'bill' && $cid) $billRoots[self::rootOf($cats, $cid)] = 1;
                $cn = $cid ? ($cats[$cid]['name'] ?? '') : ''; $sub = (bool)preg_match('/suscrip|stream|subscr/i', $cn . ' ' . ($cats[self::rootOf($cats, $cid)]['name'] ?? ''));
                $items[$r['kind']][] = ['id' => (int)$r['id'], 'name' => $r['name'], 'date' => $d, 'amount' => (int)$r['amount'], 'status' => $status, 'category' => $cn, 'subscription' => $sub, 'recurring' => true];
            } $d = Finance::nextDate($d, $r['frequency']); }
        }
        foreach ($tx as $t) { if ($t['date'] < $from || $t['date'] > $to || isset($used[$t['id']]) || $t['transfer_id'] || $t['excluded'] || (int)$t['amount'] <= 0) continue; $items['income'][] = ['id' => (int)$t['id'], 'name' => $t['payee'], 'date' => $t['date'], 'amount' => (int)$t['amount'], 'status' => 'received', 'category' => $cats[(int)$t['category_id']]['name'] ?? '', 'recurring' => false]; }
        foreach (['income', 'bill'] as $k) usort($items[$k], fn($a, $c) => strcmp($a['date'], $c['date']));
        $planned = []; $other = [];
        foreach ($b['categories'] as $c) { if (isset($billRoots[$c['category_id']])) continue; if ($c['budget'] > 0) $planned[] = $c; elseif ($c['spent'] > 0) $other[] = $c; }
        $spent = self::spendByRoot($uid, $from, $to); if (!empty($spent[0]) && empty($billRoots[0])) $other[] = ['category_id' => 0, 'name' => 'Sin categoría', 'color' => '#94a3b8', 'budget' => 0, 'spent' => $spent[0]];
        $otherIds = array_column($other, 'category_id'); $otherTx = [];
        foreach (all('SELECT * FROM (' . self::flatSql() . ') f WHERE date>=? AND date<=? AND amount<0 ORDER BY date DESC, tid DESC', [$uid, $from, $to]) as $r) { $root = self::rootOf($cats, $r['cat'] ? (int)$r['cat'] : null) ?? 0; if (in_array($root, $otherIds, true)) { $otherTx[] = ['id' => (int)$r['tid'], 'date' => $r['date'], 'payee' => $r['payee'], 'amount' => (int)$r['amount'], 'category' => $cats[$root]['name'] ?? 'Sin categoría', 'account' => (string)val('SELECT name FROM accounts WHERE id=?', [$r['account_id']])]; if (count($otherTx) >= 80) break; } }
        $goals = array_map(fn($g) => ['id' => (int)$g['id'], 'name' => $g['name'], 'target' => (int)$g['target'], 'current' => (int)$g['current'], 'monthly' => (int)$g['monthly'], 'color' => $g['color']], all('SELECT * FROM goals WHERE user_id=?', [$uid]));
        $excluded = (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND excluded=1 AND date>=? AND date<=?', [$uid, $from, $to]);
        $sum = fn($l, $k) => array_sum(array_column($l, $k)); $incT = $sum($items['income'], 'amount'); $billT = $sum($items['bill'], 'amount'); $plT = $sum($planned, 'budget'); $otT = $sum($other, 'spent'); $goT = $sum($goals, 'monthly');
        $over = 0; foreach ($planned as $c) $over += max(0, $c['spent'] - $c['budget']);
        return ['month' => $month, 'income' => ['total' => $incT, 'items' => $items['income']], 'bills' => ['total' => $billT, 'items' => $items['bill']], 'planned' => ['total' => $plT, 'spent' => $sum($planned, 'spent'), 'overspent' => $over, 'items' => $planned],
            'other' => ['total' => $otT, 'items' => $other, 'tx' => $otherTx], 'goals' => ['total' => $goT, 'items' => $goals], 'excluded' => $excluded, 'left' => $incT - $billT - $plT - $otT - $goT];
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

    /** Motor de informes: filtra transacciones y agrega por dimensión. Ver docs/reports.md */
    public static function run(int $uid, array $c): array {
        $from = (string)($c['from'] ?? date('Y-01-01')); $to = (string)($c['to'] ?? date('Y-m-d')); $flow = in_array($c['flow'] ?? '', ['expense', 'income', 'both'], true) ? $c['flow'] : 'expense';
        $group = (string)($c['group'] ?? 'category'); $cats = self::categoryTree($uid); $accts = array_column(all('SELECT id, name FROM accounts WHERE user_id=?', [$uid]), 'name', 'id');
        $agg = function (string $f, string $t) use ($uid, $c, $flow, $group, $cats, $accts, $from, $to) {
            $sql = 'SELECT t.id tid, t.date, t.account_id, t.payee, t.memo, t.tags, COALESCE(s.category_id, t.category_id) cat, COALESCE(s.amount, t.amount) amount FROM transactions t LEFT JOIN splits s ON s.transaction_id=t.id WHERE t.user_id=? AND t.date>=? AND t.date<=?'; $p = [$uid, $f, $t];
            if (empty($c['include_transfers'])) $sql .= ' AND t.transfer_id IS NULL'; if (empty($c['include_excluded'])) $sql .= ' AND t.excluded=0';
            $ids = array_values(array_filter(array_map('intval', (array)($c['account_ids'] ?? [])))); if ($ids) $sql .= ' AND t.account_id IN (' . implode(',', $ids) . ')';
            $terms = array_values(array_filter(array_map('trim', explode('|', (string)($c['text'] ?? ''))))); if ($terms) { $or = []; foreach ($terms as $q) { $or[] = '(t.payee LIKE ? OR t.memo LIKE ?)'; $p[] = "%$q%"; $p[] = "%$q%"; } $sql .= ' AND (' . implode(' OR ', $or) . ')'; }
            $catIds = array_map('intval', (array)($c['category_ids'] ?? [])); $tagsF = array_values(array_filter(array_map('trim', (array)($c['tags'] ?? []))));
            $min = isset($c['min']) && $c['min'] !== '' ? (int)$c['min'] : null; $max = isset($c['max']) && $c['max'] !== '' ? (int)$c['max'] : null;
            $rows = []; $tot = ['income' => 0, 'expense' => 0, 'count' => 0]; $tl = []; $detail = []; $pivot = [];
            foreach (all($sql . ' ORDER BY t.date DESC, t.id DESC', $p) as $r) {
                $a = (int)$r['amount']; if ($flow === 'expense' && $a >= 0) continue; if ($flow === 'income' && $a <= 0) continue;
                $abs = abs($a); if ($min !== null && $abs < $min) continue; if ($max !== null && $abs > $max) continue;
                $cat = $r['cat'] ? (int)$r['cat'] : 0; $root = self::rootOf($cats, $cat ?: null) ?? 0;
                if ($catIds && !in_array($cat, $catIds, true) && !in_array($root, $catIds, true)) continue;
                $rt = $r['tags'] ? array_values(array_filter(array_map('trim', explode(',', $r['tags'])))) : [];
                if ($tagsF && !array_intersect($tagsF, $rt)) continue;
                $month = substr($r['date'], 0, 7);
                $keys = match ($group) {
                    'category' => [[$root ?: 'x', $cats[$root]['name'] ?? 'Sin categoría', $cats[$root]['color'] ?? '#94a3b8']],
                    'subcategory' => [[$cat ?: 'x', $cat ? (($cats[$cat]['parent_id'] ?? null) ? ($cats[(int)$cats[$cat]['parent_id']]['name'] ?? '') . ' › ' : '') . $cats[$cat]['name'] : 'Sin categoría', $cats[$root]['color'] ?? '#94a3b8']],
                    'payee' => [[$r['payee'] ?: '—', $r['payee'] ?: 'Sin beneficiario', null]],
                    'tag' => $rt ? array_map(fn($x) => [$x, $x, null], $rt) : [['—', 'Sin etiqueta', null]],
                    'account' => [[$r['account_id'], $accts[$r['account_id']] ?? '?', null]],
                    'month' => [[$month, $month, null]], 'year' => [[substr($r['date'], 0, 4), substr($r['date'], 0, 4), null]],
                    'quarter' => [[substr($r['date'], 0, 4) . '-T' . (intdiv((int)substr($r['date'], 5, 2) - 1, 3) + 1), substr($r['date'], 0, 4) . ' T' . (intdiv((int)substr($r['date'], 5, 2) - 1, 3) + 1), null]],
                    default => [['all', 'Total', null]],
                };
                foreach ($keys as [$k, $label, $color]) {
                    $k = (string)$k; $rows[$k] ??= ['key' => $k, 'label' => $label, 'color' => $color, 'income' => 0, 'expense' => 0, 'count' => 0];
                    $a > 0 ? $rows[$k]['income'] += $a : $rows[$k]['expense'] += $abs; $rows[$k]['count']++;
                    $pivot[$k][$month] = ($pivot[$k][$month] ?? 0) + ($flow === 'both' ? $a : $abs);
                }
                $a > 0 ? $tot['income'] += $a : $tot['expense'] += $abs; $tot['count']++;
                $tl[$month] ??= ['period' => $month, 'income' => 0, 'expense' => 0]; $a > 0 ? $tl[$month]['income'] += $a : $tl[$month]['expense'] += $abs;
                if (count($detail) < 300) $detail[] = ['id' => (int)$r['tid'], 'date' => $r['date'], 'account' => $accts[$r['account_id']] ?? '', 'payee' => $r['payee'], 'category' => $cat ? ($cats[$cat]['name'] ?? '') : 'Sin categoría', 'amount' => $a];
            }
            return [$rows, $tot, $tl, $detail, $pivot];
        };
        [$rows, $tot, $tl, $detail, $pivot] = $agg($from, $to);
        $mt = in_array($c['metric'] ?? '', ['count', 'avg'], true) ? $c['metric'] : 'sum';
        $metric = function ($r) use ($flow, $mt) { $v = $flow === 'income' ? $r['income'] : ($flow === 'expense' ? $r['expense'] : $r['income'] - $r['expense']); return $mt === 'count' ? (int)$r['count'] : ($mt === 'avg' ? ($r['count'] ? (int)round($v / $r['count']) : 0) : $v); };
        $tv = fn($t) => $metric(['income' => $t['income'], 'expense' => $t['expense'], 'count' => $t['count']]);
        $out = array_values($rows); foreach ($out as &$r) { $r['net'] = $r['income'] - $r['expense']; $r['value'] = $metric($r); } unset($r);
        if (in_array($group, ['month', 'quarter', 'year'], true)) usort($out, fn($a, $b) => strcmp($a['key'], $b['key'])); else usort($out, fn($a, $b) => abs($b['value']) <=> abs($a['value']));
        $months = []; for ($d = strtotime(substr($from, 0, 7) . '-01'), $n = 0; $d <= strtotime($to) && $n < 60; $d = strtotime('+1 month', $d), $n++) $months[] = date('Y-m', $d);
        $res = ['metric' => $mt, 'metric_total' => $tv($tot), 'rows' => $out, 'totals' => $tot + ['net' => $tot['income'] - $tot['expense']], 'timeline' => array_map(fn($m) => $tl[$m] ?? ['period' => $m, 'income' => 0, 'expense' => 0], $months), 'detail' => $detail, 'months' => $months,
            'matrix' => array_map(fn($r) => ['key' => $r['key'], 'label' => $r['label'], 'color' => $r['color'], 'values' => array_map(fn($m) => (int)($pivot[$r['key']][$m] ?? 0), $months)], $group === 'month' ? [] : array_slice($out, 0, 40))];
        if (!empty($c['compare']) || !empty($c['compare_mode'])) {
            $mode = in_array($c['compare_mode'] ?? '', ['year', 'custom'], true) ? $c['compare_mode'] : 'prev';
            if ($mode === 'year') { $pf = date('Y-m-d', strtotime($from . ' -1 year')); $pt = date('Y-m-d', strtotime($to . ' -1 year')); }
            elseif ($mode === 'custom' && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($c['compare_from'] ?? '')) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($c['compare_to'] ?? ''))) { $pf = $c['compare_from']; $pt = $c['compare_to']; }
            else { $days = max(1, (int)((strtotime($to) - strtotime($from)) / 86400) + 1); $pt = date('Y-m-d', strtotime($from) - 86400); $pf = date('Y-m-d', strtotime($pt) - ($days - 1) * 86400); }
            [$pr, $ptot, $ptl] = $agg($pf, $pt);
            $prows = array_values(array_map(fn($r) => ['key' => $r['key'], 'label' => $r['label'], 'color' => $r['color'], 'value' => $metric($r), 'count' => (int)$r['count']], $pr));
            $res['prev'] = ['mode' => $mode, 'from' => $pf, 'to' => $pt, 'totals' => $ptot + ['net' => $ptot['income'] - $ptot['expense']], 'metric_total' => $tv($ptot), 'values' => array_map($metric, $pr), 'rows' => $prows, 'timeline' => array_values($ptl)];
        }
        return $res;
    }
}
