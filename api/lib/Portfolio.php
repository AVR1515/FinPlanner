<?php
/** Análisis profundo del portafolio: lotes, ganancias realizadas, dividendos, asignación y rebalanceo. */
class Portfolio {
    /** Recorre las transacciones y arma lotes abiertos y ventas realizadas. $method: fifo | avg */
    public static function lots(int $u, string $method = 'fifo'): array {
        $secs = []; foreach (all('SELECT * FROM securities WHERE user_id=?', [$u]) as $s) $secs[(int)$s['id']] = $s;
        $open = []; $realized = [];
        foreach (all('SELECT * FROM investment_tx WHERE user_id=? AND security_id IS NOT NULL ORDER BY date, id', [$u]) as $t) {
            $k = $t['account_id'] . ':' . $t['security_id']; $q = (float)$t['quantity']; $amt = abs((int)$t['amount']); $fees = (int)$t['fees']; $open[$k] ??= [];
            switch ($t['action']) {
                case 'buy': case 'reinvest': case 'add': if ($q > 0) $open[$k][] = ['date' => $t['date'], 'qty' => $q, 'basis' => (float)($amt + $fees), 'account_id' => (int)$t['account_id'], 'security_id' => (int)$t['security_id']]; break;
                case 'split': if ($q > 0) foreach ($open[$k] as &$l) $l['qty'] *= $q; unset($l); break;
                case 'sell': case 'remove':
                    $sell = $q; $proceeds = $t['action'] === 'sell' ? max(0, $amt - $fees) : 0; $total = $q; if ($total <= 0) break;
                    $avg = 0; if ($method === 'avg') { $tq = array_sum(array_column($open[$k], 'qty')); $tb = array_sum(array_column($open[$k], 'basis')); $avg = $tq > 0 ? $tb / $tq : 0; }
                    foreach ($open[$k] as $i => &$l) {
                        if ($sell <= 1e-9) break; $take = min($sell, $l['qty']); if ($take <= 1e-9) continue;
                        $basis = $method === 'avg' ? $avg * $take : $l['basis'] * ($take / $l['qty']); $share = $proceeds * ($take / $total);
                        $days = (int)round((strtotime($t['date']) - strtotime($l['date'])) / 86400);
                        if ($t['action'] === 'sell') $realized[] = ['date' => $t['date'], 'acquired' => $l['date'], 'account_id' => (int)$t['account_id'], 'security_id' => (int)$t['security_id'], 'symbol' => $secs[(int)$t['security_id']]['symbol'] ?? '?', 'qty' => $take, 'proceeds' => (int)round($share), 'basis' => (int)round($basis), 'gain' => (int)round($share - $basis), 'days' => $days, 'term' => $days > 365 ? 'long' : 'short'];
                        $l['basis'] -= $method === 'avg' ? $l['basis'] * ($take / $l['qty']) : $basis; $l['qty'] -= $take; $sell -= $take;
                    } unset($l);
                    $open[$k] = array_values(array_filter($open[$k], fn($l) => $l['qty'] > 1e-9)); break;
            }
        }
        $lots = []; $today = date('Y-m-d');
        foreach ($open as $list) foreach ($list as $l) {
            $s = $secs[$l['security_id']] ?? null; if (!$s) continue; $value = (int)round($l['qty'] * (int)$s['price']); $basis = (int)round($l['basis']); $days = (int)round((strtotime($today) - strtotime($l['date'])) / 86400);
            $lots[] = ['account_id' => $l['account_id'], 'security_id' => $l['security_id'], 'symbol' => $s['symbol'], 'name' => $s['name'], 'type' => $s['type'], 'date' => $l['date'], 'qty' => round($l['qty'], 6), 'basis' => $basis, 'price' => (int)$s['price'], 'value' => $value, 'gain' => $value - $basis, 'gain_pct' => $basis > 0 ? round(($value - $basis) / $basis * 100, 2) : 0, 'days' => $days, 'term' => $days > 365 ? 'long' : 'short', 'to_long' => max(0, 366 - $days)];
        }
        usort($lots, fn($a, $b) => [$a['symbol'], $a['date']] <=> [$b['symbol'], $b['date']]); usort($realized, fn($a, $b) => strcmp($b['date'], $a['date']));
        return ['lots' => $lots, 'realized' => $realized];
    }

    public static function realizedSummary(array $realized): array {
        $by = []; foreach ($realized as $r) { $y = substr($r['date'], 0, 4); $by[$y] ??= ['year' => $y, 'short' => 0, 'long' => 0, 'total' => 0, 'proceeds' => 0, 'basis' => 0, 'count' => 0]; $by[$y][$r['term']] += $r['gain']; $by[$y]['total'] += $r['gain']; $by[$y]['proceeds'] += $r['proceeds']; $by[$y]['basis'] += $r['basis']; $by[$y]['count']++; }
        krsort($by); return array_values($by);
    }

    /** Dividendos: serie mensual (24 meses), por título, últimos 12 meses, rendimiento y proyección. */
    public static function income(int $u, array $positions): array {
        $secs = array_column(all('SELECT id, symbol, name FROM securities WHERE user_id=?', [$u]), null, 'id');
        $monthly = []; for ($i = 23; $i >= 0; $i--) $monthly[date('Y-m', strtotime(date('Y-m-01') . " -$i months"))] = 0;
        $ttm = 0; $by = []; $from = date('Y-m-d', strtotime('-365 days'));
        foreach (all("SELECT security_id, date, amount FROM investment_tx WHERE user_id=? AND action='div' ORDER BY date", [$u]) as $d) {
            $a = abs((int)$d['amount']); $m = substr($d['date'], 0, 7); if (isset($monthly[$m])) $monthly[$m] += $a;
            $sid = (int)$d['security_id']; $sym = $secs[$sid]['symbol'] ?? 'Otros'; $by[$sym] ??= ['symbol' => $sym, 'name' => $secs[$sid]['name'] ?? '', 'ttm' => 0, 'total' => 0, 'last' => null, 'payments' => 0];
            $by[$sym]['total'] += $a; $by[$sym]['last'] = $d['date']; $by[$sym]['payments']++; if ($d['date'] >= $from) { $by[$sym]['ttm'] += $a; $ttm += $a; }
        }
        $held = []; $value = 0; $cost = 0; foreach ($positions as $p) { $held[$p['symbol']] = ($held[$p['symbol']] ?? 0) + $p['value']; $value += $p['value']; $cost += $p['cost']; }
        $proj = 0; foreach ($by as $sym => &$b) { $b['held'] = isset($held[$sym]); $b['yield'] = ($held[$sym] ?? 0) > 0 ? round($b['ttm'] / $held[$sym] * 100, 2) : null; if ($b['held']) $proj += $b['ttm']; } unset($b);
        usort($by, fn($a, $b) => $b['ttm'] <=> $a['ttm']);
        return ['monthly' => array_map(fn($m, $v) => ['month' => $m, 'amount' => $v], array_keys($monthly), $monthly), 'by_security' => array_values($by), 'ttm' => $ttm, 'projected' => $proj, 'yield' => $value > 0 ? round($proj / $value * 100, 2) : 0, 'yield_on_cost' => $cost > 0 ? round($proj / $cost * 100, 2) : 0, 'per_month' => (int)round($proj / 12)];
    }

    /** Asignación por clase de activo, concentración y rebalanceo contra tus objetivos. */
    public static function allocation(int $u, array $positions, array $accounts, array $targets): array {
        $cls = []; $total = 0; foreach ($positions as $p) { $cls[$p['type']] = ($cls[$p['type']] ?? 0) + $p['value']; $total += $p['value']; }
        $cash = 0; foreach ($accounts as $a) { $in = 0; foreach ($positions as $p) if ($p['account_id'] == $a['id']) $in += $p['value']; $cash += max(0, $a['balance'] - $in); }
        if ($cash > 0) { $cls['cash'] = ($cls['cash'] ?? 0) + $cash; $total += $cash; }
        $rows = []; foreach (array_unique(array_merge(array_keys($cls), array_keys($targets))) as $c) { $v = (int)($cls[$c] ?? 0); $t = isset($targets[$c]) ? (float)$targets[$c] : null; $rows[] = ['type' => $c, 'value' => $v, 'pct' => $total > 0 ? round($v / $total * 100, 1) : 0, 'target' => $t, 'drift' => $t !== null && $total > 0 ? round($v / $total * 100 - $t, 1) : null, 'trade' => $t !== null ? (int)round($total * $t / 100 - $v) : null]; }
        usort($rows, fn($a, $b) => $b['value'] <=> $a['value']);
        $top = $positions; usort($top, fn($a, $b) => $b['value'] <=> $a['value']); $agg = []; foreach ($top as $p) $agg[$p['symbol']] = ($agg[$p['symbol']] ?? 0) + $p['value'];
        arsort($agg); $conc = []; foreach (array_slice($agg, 0, 8, true) as $sym => $v) $conc[] = ['symbol' => $sym, 'value' => $v, 'pct' => $total > 0 ? round($v / $total * 100, 1) : 0];
        $by = []; foreach ($accounts as $a) { $v = 0; foreach ($positions as $p) if ($p['account_id'] == $a['id']) $v += $p['value']; $by[] = ['id' => (int)$a['id'], 'name' => $a['name'], 'value' => (int)$a['balance'], 'invested' => $v]; }
        return ['total' => $total, 'classes' => $rows, 'top' => $conc, 'accounts' => $by, 'target_sum' => round(array_sum(array_map('floatval', $targets)), 1)];
    }
}
