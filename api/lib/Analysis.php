<?php
/** Análisis avanzado de gastos e ingresos para una sola persona: patrones, anomalías, recurrentes y proyecciones. */
class Analysis {
    private static function median(array $a): float { sort($a); $n = count($a); if (!$n) return 0; return $n % 2 ? $a[intdiv($n, 2)] : ($a[$n / 2 - 1] + $a[$n / 2]) / 2; }
    private static function norm(?string $p): string { return trim(preg_replace('/\s+(#?\d{2,}|[A-Z]{2})$/u', '', preg_replace('/[^a-z0-9& ]+/', ' ', strtolower((string)$p)))); }

    public static function run(int $uid, int $months = 6): array {
        $months = max(2, min(24, $months));
        $cats = Reports::categoryTree($uid);
        $rootOf = fn($c) => Reports::rootOf($cats, $c ? (int)$c : null) ?? 0;
        $rname = fn($r) => $r && isset($cats[$r]) ? $cats[$r]['name'] : 'Sin categoría';
        $rcolor = fn($r) => $r && isset($cats[$r]) ? ($cats[$r]['color'] ?: '#94a3b8') : '#94a3b8';
        $today = date('Y-m-d'); $thisM = date('Y-m'); $day = (int)date('j'); $dim = (int)date('t');
        $start24 = date('Y-m-01', strtotime('-23 months'));
        $rows = all('SELECT date, payee, cat, amount FROM (' . Reports::flatSql() . ') f WHERE date>=? ORDER BY date', [$uid, $start24]);
        $mAgo = fn(int $n) => date('Y-m', strtotime(date('Y-m-01') . " -$n months"));

        // Agregados mensuales y por categoría
        $mon = []; $monCat = []; $daily = []; $dowSum = array_fill(0, 7, 0); $dowDays = array_fill(0, 7, 0); $cum = [];
        foreach ($rows as $r) {
            $m = substr($r['date'], 0, 7); $a = (int)$r['amount'];
            $mon[$m]['inc'] = ($mon[$m]['inc'] ?? 0) + max(0, $a); $mon[$m]['exp'] = ($mon[$m]['exp'] ?? 0) + max(0, -$a);
            if ($a < 0) { $rt = $rootOf($r['cat']); $monCat[$m][$rt] = ($monCat[$m][$rt] ?? 0) - $a; $daily[$r['date']] = ($daily[$r['date']] ?? 0) - $a; $cum[$m][(int)substr($r['date'], 8, 2)] = ($cum[$m][(int)substr($r['date'], 8, 2)] ?? 0) - $a; }
        }
        $inc = fn($m) => (int)($mon[$m]['inc'] ?? 0); $exp = fn($m) => (int)($mon[$m]['exp'] ?? 0);

        // Calendario de calor (últimos 365 días) y día de la semana
        $heat = []; $d1 = strtotime('-364 days');
        for ($t = $d1; $t <= time(); $t += 86400) { $d = date('Y-m-d', $t); $v = $daily[$d] ?? 0; $heat[] = [$d, $v]; if ($t >= strtotime('-365 days')) { $w = (int)date('w', $t); $dowSum[$w] += $v; $dowDays[$w]++; } }
        $dow = []; foreach (range(0, 6) as $w) $dow[] = ['dow' => $w, 'avg' => $dowDays[$w] ? (int)round($dowSum[$w] / $dowDays[$w]) : 0, 'total' => $dowSum[$w]];

        // Flujo: de dónde viene el dinero y a dónde va (últimos $months meses incl. actual)
        $mlist = []; for ($i = $months - 1; $i >= 0; $i--) $mlist[] = $mAgo($i);
        $fi = 0; $fe = 0; $fc = []; foreach ($mlist as $m) { $fi += $inc($m); $fe += $exp($m); foreach ($monCat[$m] ?? [] as $c => $v) $fc[$c] = ($fc[$c] ?? 0) + $v; }
        arsort($fc); $top = array_slice($fc, 0, 8, true); $rest = array_sum($fc) - array_sum($top);
        $flowCats = []; foreach ($top as $c => $v) $flowCats[] = ['name' => $rname($c), 'color' => $rcolor($c), 'amount' => $v];
        if ($rest > 0) $flowCats[] = ['name' => 'Otros', 'color' => '#94a3b8', 'amount' => $rest];
        $flow = ['income' => $fi, 'expense' => $fe, 'saved' => $fi - $fe, 'cats' => $flowCats, 'months' => $months];

        // Tasa de ahorro mensual (12 meses)
        $sav = []; for ($i = 11; $i >= 0; $i--) { $m = $mAgo($i); $sav[] = ['month' => $m, 'income' => $inc($m), 'expense' => $exp($m), 'rate' => $inc($m) > 0 ? round((($inc($m) - $exp($m)) / $inc($m)) * 100, 1) : null]; }

        // Año contra año
        $yoy = []; $y = (int)date('Y'); for ($mm = 1; $mm <= 12; $mm++) { $a = sprintf('%d-%02d', $y, $mm); $b = sprintf('%d-%02d', $y - 1, $mm); $yoy[] = ['m' => $mm, 'cur' => $mm <= (int)date('n') ? $exp($a) : null, 'prev' => $exp($b)]; }

        // Ritmo del mes: acumulado diario contra el promedio de los 3 meses anteriores
        $acc = function (string $m) use ($cum, $dim) { $o = []; $s = 0; for ($d = 1; $d <= 31; $d++) { $s += $cum[$m][$d] ?? 0; $o[$d] = $s; } return $o; };
        $curAcc = $acc($thisM); $refAcc = array_fill(1, 31, 0); $nRef = 0;
        foreach ([1, 2, 3] as $i) { $m = $mAgo($i); if ($exp($m) > 0) { $nRef++; foreach ($acc($m) as $d => $v) $refAcc[$d] += $v; } }
        $pace = ['days' => $dim, 'day' => $day, 'cur' => array_slice($curAcc, 0, $day), 'ref' => []];
        for ($d = 1; $d <= $dim; $d++) $pace['ref'][] = $nRef ? (int)round($refAcc[$d] / $nRef) : 0;
        $spent = $curAcc[$day]; $refTo = $nRef ? $refAcc[$day] / $nRef : 0; $refTot = $nRef ? $refAcc[$dim] / $nRef : 0;
        $pace['spent'] = $spent; $pace['projected'] = (int)round($refTo > 0 ? $spent * ($refTot / $refTo) : ($spent / max(1, $day)) * $dim); $pace['avg_total'] = (int)round($refTot);

        // Tendencias por categoría: últimos 3 meses completos contra los 3 anteriores
        $trend = []; $allC = []; foreach ($monCat as $mc) foreach ($mc as $c => $_) $allC[$c] = 1;
        foreach (array_keys($allC) as $c) {
            $a = 0; $b = 0; foreach ([1, 2, 3] as $i) { $a += $monCat[$mAgo($i)][$c] ?? 0; } foreach ([4, 5, 6] as $i) { $b += $monCat[$mAgo($i)][$c] ?? 0; }
            $a /= 3; $b /= 3; if (max($a, $b) < 5000) continue;
            $trend[] = ['name' => $rname($c), 'color' => $rcolor($c), 'recent' => (int)$a, 'before' => (int)$b, 'change' => $b > 0 ? round((($a - $b) / $b) * 100, 1) : null, 'delta' => (int)($a - $b)];
        }
        usort($trend, fn($x, $y) => abs($y['delta']) <=> abs($x['delta'])); $trend = array_slice($trend, 0, 10);

        // Anomalías: categorías que van muy por encima de su promedio y transacciones inusuales
        $anom = [];
        foreach ($monCat[$thisM] ?? [] as $c => $_) {
            $to = 0; foreach ($rows as $r) { if (substr($r['date'], 0, 7) === $thisM && (int)$r['amount'] < 0 && $rootOf($r['cat']) === $c) $to -= (int)$r['amount']; }
            $avg = 0; $n = 0; foreach (range(1, 6) as $i) { $m = $mAgo($i); if (!isset($mon[$m])) continue; $s = 0; foreach ($rows as $r) { if (substr($r['date'], 0, 7) === $m && (int)$r['amount'] < 0 && (int)substr($r['date'], 8, 2) <= $day && $rootOf($r['cat']) === $c) $s -= (int)$r['amount']; } $avg += $s; $n++; }
            $avg = $n ? $avg / $n : 0; if ($avg > 0 && $to > $avg * 1.4 && $to - $avg >= 7500) $anom[] = ['type' => 'category', 'name' => $rname($c), 'color' => $rcolor($c), 'amount' => $to, 'usual' => (int)$avg, 'ratio' => round($to / $avg, 1)];
        }
        $byCat = []; foreach ($rows as $r) if ((int)$r['amount'] < 0 && $r['date'] < date('Y-m-d', strtotime('-45 days'))) $byCat[$rootOf($r['cat'])][] = -(int)$r['amount'];
        foreach ($rows as $r) {
            if ((int)$r['amount'] >= 0 || $r['date'] < date('Y-m-d', strtotime('-45 days'))) continue; $c = $rootOf($r['cat']); $s = $byCat[$c] ?? []; if (count($s) < 8) continue;
            $mean = array_sum($s) / count($s); $sd = sqrt(array_sum(array_map(fn($x) => ($x - $mean) ** 2, $s)) / count($s)); $v = -(int)$r['amount'];
            if ($v >= 5000 && $v > $mean + 3 * $sd) $anom[] = ['type' => 'tx', 'name' => $r['payee'] ?: 'Sin beneficiario', 'category' => $rname($c), 'date' => $r['date'], 'amount' => $v, 'usual' => (int)$mean, 'ratio' => $mean > 0 ? round($v / $mean, 1) : null];
        }
        usort($anom, fn($x, $y) => ($y['ratio'] ?? 0) <=> ($x['ratio'] ?? 0)); $anom = array_slice($anom, 0, 10);

        // Pagos recurrentes / suscripciones detectados en el historial
        $g = []; foreach ($rows as $r) if ((int)$r['amount'] < 0 && $r['payee']) $g[self::norm($r['payee'])][] = ['d' => $r['date'], 'a' => -(int)$r['amount'], 'p' => $r['payee'], 'c' => $r['cat']];
        $subs = [];
        foreach ($g as $k => $list) {
            if ($k === '' || count($list) < 3) continue; $iv = []; for ($i = 1; $i < count($list); $i++) $iv[] = (strtotime($list[$i]['d']) - strtotime($list[$i - 1]['d'])) / 86400;
            $med = self::median($iv); $per = null; $perD = 0;
            if ($med >= 27 && $med <= 34) { $per = 'Mensual'; $perD = 12; } elseif ($med >= 85 && $med <= 96) { $per = 'Trimestral'; $perD = 4; } elseif ($med >= 350 && $med <= 380) { $per = 'Anual'; $perD = 1; } elseif ($med >= 13 && $med <= 15) { $per = 'Quincenal'; $perD = 26; }
            if (!$per) continue; $am = array_column($list, 'a'); $ma = self::median($am); if ($ma <= 0) continue;
            $stable = count(array_filter($am, fn($x) => abs($x - $ma) / $ma <= 0.12)) / count($am); if ($stable < 0.7) continue;
            $last = end($list); if ((strtotime($today) - strtotime($last['d'])) / 86400 > $med * 1.8) continue; // ya no se paga
            $prev = count($list) > 1 ? $list[count($list) - 2]['a'] : $last['a'];
            $subs[] = ['name' => $last['p'], 'period' => $per, 'amount' => $last['a'], 'annual' => (int)round($last['a'] * $perD), 'last' => $last['d'], 'next' => date('Y-m-d', strtotime($last['d'] . ' +' . (int)round($med) . ' days')), 'count' => count($list), 'category' => $rname($rootOf($last['c'])), 'change' => $prev > 0 ? round((($last['a'] - $prev) / $prev) * 100, 1) : 0];
        }
        usort($subs, fn($x, $y) => $y['annual'] <=> $x['annual']);

        // Comercios principales
        $cut = $mlist[0] . '-01'; $pcut = date('Y-m-01', strtotime($cut . " -$months months")); $mer = []; $pm = [];
        foreach ($rows as $r) { if ((int)$r['amount'] >= 0 || !$r['payee']) continue; $k = self::norm($r['payee']); if ($r['date'] >= $cut) { $mer[$k]['n'] = $r['payee']; $mer[$k]['t'] = ($mer[$k]['t'] ?? 0) - (int)$r['amount']; $mer[$k]['c'] = ($mer[$k]['c'] ?? 0) + 1; } elseif ($r['date'] >= $pcut) $pm[$k] = ($pm[$k] ?? 0) - (int)$r['amount']; }
        uasort($mer, fn($x, $y) => $y['t'] <=> $x['t']); $merchants = []; foreach (array_slice($mer, 0, 12, true) as $k => $x) $merchants[] = ['name' => $x['n'], 'total' => $x['t'], 'count' => $x['c'], 'avg' => (int)round($x['t'] / $x['c']), 'prev' => $pm[$k] ?? 0];

        // Resumen en lenguaje natural
        $ins = [];
        $last3 = array_slice($sav, -4, 3); $rates = array_filter(array_column($last3, 'rate'), fn($x) => $x !== null);
        if ($rates) $ins[] = ['tone' => array_sum($rates) / count($rates) >= 20 ? 'pos' : (array_sum($rates) / count($rates) >= 10 ? 'info' : 'neg'), 'text' => 'Tu tasa de ahorro promedio en los últimos 3 meses es de ' . round(array_sum($rates) / count($rates), 1) . '% (meta recomendada: 20%).'];
        if ($pace['avg_total'] > 0) { $diff = $pace['projected'] - $pace['avg_total']; $ins[] = ['tone' => $diff > 0 ? 'neg' : 'pos', 'text' => 'A este ritmo cerrarás el mes en $' . number_format($pace['projected'] / 100, 0) . ', ' . ($diff > 0 ? 'por encima' : 'por debajo') . ' de tu promedio reciente en $' . number_format(abs($diff) / 100, 0) . '.']; }
        foreach ($trend as $t) if ($t['delta'] > 5000 && ($t['change'] ?? 0) > 20) { $ins[] = ['tone' => 'neg', 'text' => $t['name'] . ' subió ' . $t['change'] . '% frente a los 3 meses anteriores (+$' . number_format($t['delta'] / 100, 0) . '/mes).']; break; }
        foreach (array_reverse($trend) as $t) if ($t['delta'] < -5000 && ($t['change'] ?? 0) < -15) { $ins[] = ['tone' => 'pos', 'text' => $t['name'] . ' bajó ' . abs($t['change']) . '% frente a los 3 meses anteriores (−$' . number_format(abs($t['delta']) / 100, 0) . '/mes).']; break; }
        $ann = array_sum(array_column($subs, 'annual')); if ($subs) $ins[] = ['tone' => 'info', 'text' => 'Tienes ' . count($subs) . ' pagos recurrentes detectados que suman $' . number_format($ann / 100, 0) . ' al año.'];
        foreach ($subs as $s) if ($s['change'] > 3) { $ins[] = ['tone' => 'neg', 'text' => $s['name'] . ' aumentó ' . $s['change'] . '% en su último cobro.']; break; }
        $maxDow = $dow; usort($maxDow, fn($x, $y) => $y['avg'] <=> $x['avg']); $dn = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
        if ($maxDow[0]['avg'] > 0) $ins[] = ['tone' => 'info', 'text' => 'Gastas más los ' . $dn[$maxDow[0]['dow']] . ' (promedio $' . number_format($maxDow[0]['avg'] / 100, 0) . ' por día).'];
        if ($anom) $ins[] = ['tone' => 'neg', 'text' => count($anom) . ' ' . (count($anom) === 1 ? 'gasto inusual detectado' : 'gastos inusuales detectados') . ' recientemente.'];

        return compact('flow', 'heat', 'dow', 'sav', 'yoy', 'pace', 'trend', 'subs', 'merchants') + ['anomalies' => $anom, 'insights' => $ins, 'subs_total' => ['annual' => $ann ?? 0, 'monthly' => (int)round(($ann ?? 0) / 12)]];
    }
}
