<?php
/** Resumen inteligente del Dashboard: cifras comparadas, ritmo del mes, cambios relevantes y flujo proyectado. Todo calculado, sin IA. */
class Insights {
    private static function spend(int $u, string $from, string $to): int { return (int)val('SELECT COALESCE(SUM(-amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount<0', [$u, $from, $to]); }
    private static function income(int $u, string $from, string $to): int { return (int)val('SELECT COALESCE(SUM(amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount>0', [$u, $from, $to]); }
    private static function shift(string $date, string $mod): string { return date('Y-m-d', strtotime($date . ' ' . $mod)); }
    /** Mismo tramo (1..día N) del mes anterior, acotado al largo de ese mes. */
    private static function prevWindow(string $today, string $mod): array {
        $d = (int)date('j', strtotime($today)); $first = date('Y-m-01', strtotime(date('Y-m-01', strtotime($today)) . ' ' . $mod)); $dim = (int)date('t', strtotime($first));
        return [$first, date('Y-m-', strtotime($first)) . str_pad((string)min($d, $dim), 2, '0', STR_PAD_LEFT)];
    }
    private static function pctChange(int $cur, int $prev): ?int { return $prev > 0 ? (int)round(($cur - $prev) / $prev * 100) : null; }

    public static function home(int $u, string $since = ''): array {
        $today = date('Y-m-d'); $first = date('Y-m-01'); $day = (int)date('j'); $dim = (int)date('t'); $left = $dim - $day + 1;
        [$pf, $pt] = self::prevWindow($today, '-1 month'); [$yf, $yt] = self::prevWindow($today, '-12 months');
        $spent = self::spend($u, $first, $today); $inc = self::income($u, $first, $today);
        $pSpent = self::spend($u, $pf, $pt); $pInc = self::income($u, $pf, $pt); $ySpent = self::spend($u, $yf, $yt); $yInc = self::income($u, $yf, $yt);
        // Series de 12 meses para los minigráficos
        $m = Reports::monthly($u, 12); $sSpent = array_map(fn($x) => (int)$x['expense'], $m); $sInc = array_map(fn($x) => (int)$x['income'], $m);
        $series = Finance::networthSeries($u); $nwNow = Finance::networth($u)['net']; $byM = [];
        foreach ($series as $p) $byM[substr($p['date'], 0, 7)] = (int)$p['assets'] - (int)$p['liabilities']; ksort($byM); $nwSpark = array_slice(array_values($byM), -12);
        $ago = $nwNow; $cut = self::shift($today, '-30 days'); foreach ($series as $p) { if ($p['date'] <= $cut) $ago = (int)$p['assets'] - (int)$p['liabilities']; }
        // Ritmo del mes
        $hist = array_slice($sSpent, 0, -1); $hist3 = array_slice($hist, -3); $avg3 = $hist3 ? (int)round(array_sum($hist3) / count($hist3)) : 0;
        $projected = $day >= 3 ? (int)round($spent / $day * $dim) : null; $paceVsAvg = ($projected !== null && $avg3 > 0) ? (int)round(($projected - $avg3) / $avg3 * 100) : null;
        // Presupuesto: cuánto puedes gastar hoy
        $b = Reports::budgetFor($u, date('Y-m')); $cats = array_values(array_filter($b['categories'], fn($c) => $c['budget'] > 0)); $planned = array_sum(array_column($cats, 'budget')); $bSpent = array_sum(array_column($cats, 'spent'));
        $allow = $planned > 0 ? (int)floor(max(0, $planned - $bSpent) / $left) : null; $over = $planned > 0 && $bSpent > $planned;
        // Próximos 7 días
        $wk = array_values(array_filter(Reports::upcoming($u, 7), fn($e) => $e['kind'] !== 'transfer' && $e['date'] >= $today)); usort($wk, fn($a, $c) => strcmp($a['date'], $c['date']));
        $wkOut = array_sum(array_map(fn($e) => $e['kind'] === 'income' ? 0 : (int)$e['amount'], $wk)); $wkIn = array_sum(array_map(fn($e) => $e['kind'] === 'income' ? (int)$e['amount'] : 0, $wk));
        $overdue = (int)val('SELECT COUNT(*) FROM recurring WHERE user_id=? AND active=1 AND kind<>? AND next_date<?', [$u, 'income', $today]);
        // Desde la última visita
        $new = null; if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $since) && $since < $today) $new = ['since' => $since, 'count' => (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND date>?', [$u, $since]), 'spent' => self::spend($u, self::shift($since, '+1 day'), $today)];
        // Qué cambió: categorías (mismo tramo del mes anterior)
        $names = []; foreach (Reports::categoryTree($u) as $c) $names[(int)$c['id']] = ['name' => $c['name'], 'color' => $c['color']];
        $cur = Reports::spendByRoot($u, $first, $today); $prv = Reports::spendByRoot($u, $pf, $pt); $ch = [];
        foreach (array_unique(array_merge(array_keys($cur), array_keys($prv))) as $id) { $c = (int)($cur[$id] ?? 0); $p = (int)($prv[$id] ?? 0); if (max($c, $p) < 2500 || !isset($names[$id])) continue; $ch[] = ['name' => $names[$id]['name'], 'color' => $names[$id]['color'], 'cur' => $c, 'prev' => $p, 'diff' => $c - $p, 'pct' => self::pctChange($c, $p)]; }
        usort($ch, fn($a, $c) => abs($c['diff']) <=> abs($a['diff'])); $up = array_slice(array_values(array_filter($ch, fn($x) => $x['diff'] > 0)), 0, 3); $down = array_slice(array_values(array_filter($ch, fn($x) => $x['diff'] < 0)), 0, 3);
        // Comercios nuevos y compras grandes
        $newMerch = array_map(fn($r) => ['payee' => $r['payee'], 'total' => (int)$r['t'], 'count' => (int)$r['n'], 'first' => $r['f']], all('SELECT payee, SUM(-amount) t, COUNT(*) n, MIN(date) f FROM transactions WHERE user_id=? AND amount<0 AND transfer_id IS NULL AND excluded=0 AND payee<>\'\' GROUP BY payee HAVING MIN(date)>=? AND SUM(-amount)>=3000 ORDER BY t DESC LIMIT 4', [$u, self::shift($today, '-30 days')]));
        $big = array_map(fn($r) => ['date' => $r['date'], 'payee' => $r['payee'], 'amount' => (int)$r['a']], all('SELECT date, payee, -amount a FROM transactions WHERE user_id=? AND amount<0 AND transfer_id IS NULL AND excluded=0 AND date>=? ORDER BY amount LIMIT 3', [$u, $first]));
        // Flujo proyectado (60 días)
        $f = forecastCompute($u, 60, 0, false);
        $proj = ['dates' => $f['dates'], 'expected' => $f['series']['expected'], 'cautious' => $f['series']['cautious'], 'optimistic' => $f['series']['optimistic'], 'start' => $f['start'], 'lowest' => $f['lowest'], 'first_below' => $f['first_below'], 'events' => array_slice($f['events'], 0, 8), 'daily_spend' => $f['daily_spend']];
        // Fondo de emergencia: meses de gastos cubiertos con efectivo y ahorros
        $liq = 0; foreach (Finance::balances($u) as $a) if (!$a['closed'] && in_array($a['type'], ['checking', 'cash', 'savings'], true)) $liq += (int)$a['balance'];
        $mexp = $avg3 > 0 ? $avg3 : (int)round($f['daily_spend'] * 30); $emer = ['liquid' => $liq, 'avg_expense' => $mexp, 'months' => $mexp > 0 ? round(max(0, $liq) / $mexp, 1) : null, 'need3' => max(0, $mexp * 3 - $liq), 'need6' => max(0, $mexp * 6 - $liq)];
        // Frases del resumen
        $lines = [];
        if ($allow !== null) $lines[] = $over ? ['tone' => 'neg', 'icon' => 'alert-triangle', 'text' => 'Ya superaste tu plan de gastos del mes en ' . self::m($bSpent - $planned) . '.', 'link' => '#/budget']
            : ['tone' => 'pos', 'icon' => 'piggy-bank', 'text' => 'Puedes gastar ' . self::m($allow) . ' al día el resto del mes (' . self::m(max(0, $planned - $bSpent)) . ' libres de ' . self::m($planned) . ').', 'link' => '#/budget'];
        if ($paceVsAvg !== null && abs($paceVsAvg) >= 8) $lines[] = ['tone' => $paceVsAvg > 0 ? 'warn' : 'pos', 'icon' => $paceVsAvg > 0 ? 'trending-up' : 'trending-down', 'text' => 'A este ritmo cerrarás el mes en ' . self::m($projected) . ', ' . abs($paceVsAvg) . '% ' . ($paceVsAvg > 0 ? 'por encima' : 'por debajo') . ' de tu promedio de los últimos 3 meses.'];
        if ($wk) $lines[] = ['tone' => 'info', 'icon' => 'calendar-clock', 'text' => 'Esta semana: ' . count($wk) . ' movimiento' . (count($wk) === 1 ? '' : 's') . ' programado' . (count($wk) === 1 ? '' : 's') . ($wkOut ? ', salen ' . self::m($wkOut) : '') . ($wkIn ? ', entran ' . self::m($wkIn) : '') . '.', 'link' => '#/bills/calendar'];
        if ($overdue) $lines[] = ['tone' => 'neg', 'icon' => 'alert-triangle', 'text' => $overdue . ' factura' . ($overdue === 1 ? '' : 's') . ' con fecha vencida sin registrar.', 'link' => '#/bills'];
        if ($f['first_below']) $lines[] = ['tone' => 'neg', 'icon' => 'alert-triangle', 'text' => 'Tu saldo en efectivo podría quedar negativo el ' . $f['first_below']['date'] . '.', 'link' => '#/planning/forecast'];
        if ($up) $lines[] = ['tone' => 'warn', 'icon' => 'trending-up', 'text' => $up[0]['name'] . ' va ' . self::m($up[0]['diff']) . ' por encima del mismo tramo del mes pasado' . ($up[0]['pct'] !== null ? ' (+' . $up[0]['pct'] . '%).' : '.')];
        return ['today' => $today, 'day' => $day, 'days_in_month' => $dim, 'days_left' => $left,
            'kpis' => ['spent' => ['now' => $spent, 'prev' => $pSpent, 'year' => $ySpent, 'pct' => self::pctChange($spent, $pSpent), 'pct_year' => self::pctChange($spent, $ySpent), 'spark' => $sSpent],
                'income' => ['now' => $inc, 'prev' => $pInc, 'year' => $yInc, 'pct' => self::pctChange($inc, $pInc), 'pct_year' => self::pctChange($inc, $yInc), 'spark' => $sInc],
                'saved' => ['now' => $inc - $spent, 'prev' => $pInc - $pSpent, 'rate' => $inc > 0 ? (int)round(($inc - $spent) / $inc * 100) : null],
                'networth' => ['now' => $nwNow, 'ago' => $ago, 'diff' => $nwNow - $ago, 'spark' => $nwSpark]],
            'pace' => ['projected' => $projected, 'avg3' => $avg3, 'vs_avg_pct' => $paceVsAvg, 'month_pct' => (int)round($day / $dim * 100), 'plan_pct' => $planned > 0 ? (int)round($bSpent / $planned * 100) : null],
            'allowance' => ['daily' => $allow, 'planned' => $planned, 'spent' => $bSpent, 'left' => max(0, $planned - $bSpent), 'over' => $over],
            'week' => ['events' => array_slice($wk, 0, 5), 'out' => $wkOut, 'in' => $wkIn, 'overdue' => $overdue],
            'since' => $new, 'changes' => ['up' => $up, 'down' => $down, 'new_merchants' => $newMerch, 'big' => $big], 'projection' => $proj, 'emergency' => $emer, 'lines' => $lines];
    }
    private static function m(int $c): string { return '$' . number_format($c / 100, abs($c) >= 100000 ? 0 : 2); }
}
