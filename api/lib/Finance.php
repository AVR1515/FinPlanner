<?php
/** Core domain helpers. */
class Finance {
    public const ASSET_TYPES = ['checking', 'savings', 'cash', 'investment', 'retirement', 'asset'];
    public const LIABILITY_TYPES = ['credit', 'loan', 'mortgage', 'liability'];

    public static function defaultCategories(): array {
        return [
            ['Salario', 'income', '#16a34a', []], ['Otros ingresos', 'income', '#22c55e', ['Intereses', 'Reembolsos', 'Regalos recibidos', 'Negocio']],
            ['Vivienda', 'expense', '#6366f1', ['Hipoteca/Renta', 'Mantenimiento', 'Seguro del hogar', 'Impuesto de propiedad']],
            ['Servicios', 'expense', '#0ea5e9', ['Electricidad', 'Agua', 'Internet', 'Teléfono', 'Gas']],
            ['Comida', 'expense', '#f59e0b', ['Supermercado', 'Restaurantes', 'Café', 'Delivery']],
            ['Transporte', 'expense', '#14b8a6', ['Gasolina', 'Seguro del auto', 'Mantenimiento auto', 'Transporte público', 'Estacionamiento']],
            ['Salud', 'expense', '#ef4444', ['Médico', 'Farmacia', 'Seguro médico', 'Gimnasio']],
            ['Compras', 'expense', '#a855f7', ['Ropa', 'Electrónica', 'Hogar', 'Regalos']],
            ['Entretenimiento', 'expense', '#ec4899', ['Streaming', 'Cine y eventos', 'Viajes', 'Pasatiempos']],
            ['Educación', 'expense', '#3b82f6', []], ['Mascotas', 'expense', '#84cc16', []],
            ['Cuidado personal', 'expense', '#f97316', []], ['Impuestos', 'expense', '#64748b', []],
            ['Seguros', 'expense', '#0891b2', []], ['Deudas', 'expense', '#dc2626', ['Intereses', 'Pago de préstamo']],
            ['Ahorro e inversión', 'expense', '#059669', []], ['Donaciones', 'expense', '#d946ef', []], ['Sin categoría', 'expense', '#94a3b8', []],
        ];
    }
    public static function seedCategories(int $uid): void {
        foreach (self::defaultCategories() as [$name, $kind, $color, $subs]) {
            $id = insert('categories', ['user_id' => $uid, 'name' => $name, 'kind' => $kind, 'color' => $color, 'budget_type' => in_array($name, ['Vivienda', 'Servicios', 'Seguros', 'Deudas']) ? 'fixed' : 'flex']);
            foreach ($subs as $s) insert('categories', ['user_id' => $uid, 'name' => $s, 'parent_id' => $id, 'kind' => $kind, 'color' => $color]);
        }
    }
    /** Finds or creates a category from "Parent:Child" path. */
    public static function categoryByPath(int $uid, string $path, array &$cache, ?int $amountSign = null): ?int {
        $path = trim($path); if ($path === '') return null;
        $key = strtolower($path); if (isset($cache[$key])) return $cache[$key];
        $parts = array_map('trim', explode(':', $path)); $parent = null; $id = null; $acc = '';
        foreach ($parts as $p) {
            $acc .= strtolower($p) . ':';
            if (isset($cache[$acc])) { $id = $cache[$acc]; $parent = $id; continue; }
            $row = one('SELECT id FROM categories WHERE user_id=? AND LOWER(name)=? AND ' . ($parent ? 'parent_id=?' : 'parent_id IS NULL'), $parent ? [$uid, strtolower($p), $parent] : [$uid, strtolower($p)]);
            if (!$row && !$parent) $row = one('SELECT id FROM categories WHERE user_id=? AND LOWER(name)=?', [$uid, strtolower($p)]);
            $id = $row ? (int)$row['id'] : insert('categories', ['user_id' => $uid, 'name' => $p, 'parent_id' => $parent, 'kind' => ($amountSign ?? -1) > 0 ? 'income' : 'expense', 'color' => '#94a3b8']);
            $cache[$acc] = $id; $parent = $id;
        }
        return $cache[$key] = $id;
    }
    public static function applyRules(int $uid, string $payee, ?int $cat, string $tags = '', ?array $rules = null): array {
        $rules ??= all('SELECT * FROM rules WHERE user_id=? ORDER BY id', [$uid]);
        foreach ($rules as $r) {
            $p = strtolower($r['pattern']); $s = strtolower($payee);
            $hit = match ($r['match_type']) { 'equals' => $s === $p, 'starts' => str_starts_with($s, $p), default => $p !== '' && str_contains($s, $p) };
            if ($hit) {
                if ($r['rename_to']) $payee = $r['rename_to'];
                if ($r['category_id'] && !$cat) $cat = (int)$r['category_id'];
                if ($r['tags']) $tags = trim($tags . ',' . $r['tags'], ',');
                break;
            }
        }
        return [$payee, $cat, $tags];
    }
    /** Account balance in cents (investment accounts include holdings market value). */
    public static function balances(int $uid): array {
        $accts = all('SELECT * FROM accounts WHERE user_id=? ORDER BY sort, id', [$uid]);
        $sums = array_column(all('SELECT account_id, SUM(amount) s, COUNT(*) c, MAX(date) d FROM transactions WHERE user_id=? GROUP BY account_id', [$uid]), null, 'account_id');
        $hold = self::holdingsValueByAccount($uid);
        foreach ($accts as &$a) {
            $s = $sums[$a['id']] ?? ['s' => 0, 'c' => 0, 'd' => null];
            $a['balance'] = (int)$a['opening_balance'] + (int)$s['s'] + ($hold[$a['id']] ?? 0);
            $a['tx_count'] = (int)$s['c']; $a['last_tx'] = $s['d'];
            $a['is_asset'] = in_array($a['type'], self::ASSET_TYPES, true);
            foreach (['id', 'closed', 'hidden', 'sort'] as $k) $a[$k] = (int)$a[$k];
            $a['opening_balance'] = (int)$a['opening_balance'];
        }
        return $accts;
    }
    public static function positions(int $uid, ?int $accountId = null): array {
        $sql = 'SELECT i.account_id, i.security_id, s.symbol, s.name, s.type, s.price, s.prev_price, s.price_date, i.action, i.quantity, i.amount, i.fees FROM investment_tx i LEFT JOIN securities s ON s.id=i.security_id WHERE i.user_id=?';
        $p = [$uid]; if ($accountId) { $sql .= ' AND i.account_id=?'; $p[] = $accountId; }
        $sql .= ' ORDER BY i.date, i.id';
        $pos = [];
        foreach (all($sql, $p) as $r) {
            if (!$r['security_id']) continue;
            $k = $r['account_id'] . ':' . $r['security_id'];
            $pos[$k] ??= ['account_id' => (int)$r['account_id'], 'security_id' => (int)$r['security_id'], 'symbol' => $r['symbol'], 'name' => $r['name'], 'type' => $r['type'], 'price' => (int)$r['price'], 'prev_price' => (int)$r['prev_price'], 'price_date' => $r['price_date'], 'quantity' => 0.0, 'cost' => 0.0, 'income' => 0];
            $q = (float)$r['quantity']; $a = abs((int)$r['amount']);
            switch ($r['action']) {
                case 'buy': case 'reinvest': case 'add': $pos[$k]['quantity'] += $q; $pos[$k]['cost'] += $a + (int)$r['fees']; break;
                case 'sell': case 'remove':
                    $avg = $pos[$k]['quantity'] > 0 ? $pos[$k]['cost'] / $pos[$k]['quantity'] : 0;
                    $pos[$k]['quantity'] -= $q; $pos[$k]['cost'] -= $avg * $q; break;
                case 'split': if ($q > 0) $pos[$k]['quantity'] *= $q; break;
                case 'div': $pos[$k]['income'] += $a; break;
            }
        }
        $out = [];
        foreach ($pos as $p) {
            if ($p['quantity'] < 1e-9) continue;
            $p['value'] = (int)round($p['quantity'] * $p['price']); $p['cost'] = (int)round($p['cost']);
            $p['day_change'] = $p['prev_price'] > 0 ? (int)round($p['quantity'] * ($p['price'] - $p['prev_price'])) : 0;
            $p['day_pct'] = $p['prev_price'] > 0 ? round(($p['price'] - $p['prev_price']) / $p['prev_price'] * 100, 2) : 0;
            $p['gain'] = $p['value'] - $p['cost'];
            $p['gain_pct'] = $p['cost'] > 0 ? round($p['gain'] / $p['cost'] * 100, 2) : 0;
            $out[] = $p;
        }
        return $out;
    }
    public static function recordPrice(int $secId, string $date, int $price): void {
        if ($price <= 0 || !$date) return; $ex = val('SELECT id FROM security_prices WHERE security_id=? AND date=?', [$secId, $date]);
        if ($ex) q('UPDATE security_prices SET price=? WHERE id=?', [$price, $ex]); else insert('security_prices', ['security_id' => $secId, 'date' => $date, 'price' => $price]);
    }
    /** Portfolio market value per date = shares held × last known price. */
    /** Valor del portafolio por día y rendimiento diario (TWR, sin efecto de aportes): r = Σ q_prev·Δprecio / Σ q_prev·precio_prev */
    public static function portfolioHistory(int $uid, string $from = '0000-00-00', ?int $account = null): array {
        $sql = 'SELECT security_id, date, action, quantity FROM investment_tx WHERE user_id=? AND security_id IS NOT NULL'; $pa = [$uid];
        if ($account) { $sql .= ' AND account_id=?'; $pa[] = $account; }
        $txs = all($sql . ' ORDER BY date, id', $pa); if (!$txs) return [];
        $ids = array_unique(array_column($txs, 'security_id')); $prices = []; $dates = [];
        foreach ($ids as $id) foreach (all('SELECT date, price FROM security_prices WHERE security_id=? ORDER BY date', [$id]) as $r) { $prices[$id][] = [$r['date'], (int)$r['price']]; $dates[$r['date']] = 1; }
        ksort($dates); $out = [];
        $by = []; foreach ($txs as $t) $by[$t['security_id']][] = $t;
        $prevQ = []; $prevP = []; $cum = 1.0; $started = false;
        foreach (array_keys($dates) as $d) {
            $total = 0.0; $num = 0.0; $den = 0.0; $curQ = []; $curP = [];
            foreach ($by as $sid => $list) {
                $q = 0.0; foreach ($list as $t) { if ($t['date'] > $d) break; $x = (float)$t['quantity']; if (in_array($t['action'], ['buy', 'reinvest', 'add'])) $q += $x; elseif (in_array($t['action'], ['sell', 'remove'])) $q -= $x; }
                $pr = 0; foreach ($prices[$sid] ?? [] as [$pd, $pp]) { if ($pd > $d) break; $pr = $pp; }
                $curQ[$sid] = $q; $curP[$sid] = $pr;
                if (isset($prevQ[$sid]) && $prevQ[$sid] > 1e-9 && $prevP[$sid] > 0) { $num += $prevQ[$sid] * ($pr - $prevP[$sid]); $den += $prevQ[$sid] * $prevP[$sid]; }
                if ($q >= 1e-9) $total += $q * $pr;
            }
            $r = $den > 0 ? $num / $den : 0.0; $prevQ = $curQ; $prevP = $curP;
            if ($total <= 0) continue;
            if ($started) $cum *= (1 + $r); $started = true;
            if ($d >= $from) $out[] = ['date' => $d, 'value' => (int)round($total), 'r' => round($r, 6), 'idx' => $cum];
        }
        if ($out) { $base = $out[0]['idx']; foreach ($out as &$o) { $o['twr'] = round(($o['idx'] / $base - 1) * 100, 3); unset($o['idx']); } unset($o); }
        return $out;
    }
    /** Rendimiento ponderado por dinero (IRR) del periodo: tasa diaria que iguala flujos y valor final; devuelve % del periodo. */
    public static function irr(int $uid, string $from, ?int $account = null): ?array {
        $h = self::portfolioHistory($uid, $from, $account); if (count($h) < 2) return null;
        $d0 = $h[0]['date']; $d1 = $h[count($h) - 1]['date']; $v0 = $h[0]['value']; $v1 = $h[count($h) - 1]['value'];
        $sql = 'SELECT date, action, amount FROM investment_tx WHERE user_id=? AND date>? AND date<=? AND action IN (\'buy\',\'sell\',\'div\',\'add\',\'remove\')'; $p = [$uid, $d0, $d1];
        if ($account) { $sql .= ' AND account_id=?'; $p[] = $account; }
        $day = fn($d) => (int)((strtotime($d) - strtotime($d0)) / 86400); $cf = [[0, -$v0]];
        foreach (all($sql, $p) as $t) { $a = abs((int)$t['amount']); $cf[] = [$day($t['date']), in_array($t['action'], ['buy', 'add']) ? -$a : $a]; }
        $n = max(1, $day($d1)); $cf[] = [$n, $v1];
        $f = function (float $r) use ($cf) { $s = 0.0; foreach ($cf as [$t, $v]) $s += $v / pow(1 + $r, $t); return $s; };
        $lo = -0.2; $hi = 0.2; if ($f($lo) * $f($hi) > 0) return null;
        for ($i = 0; $i < 80; $i++) { $m = ($lo + $hi) / 2; if ($f($lo) * $f($m) <= 0) $hi = $m; else $lo = $m; }
        $r = ($lo + $hi) / 2; return ['period' => round((pow(1 + $r, $n) - 1) * 100, 3), 'days' => $n];
    }
    public static function holdingsValueByAccount(int $uid): array {
        $r = []; foreach (self::positions($uid) as $p) $r[$p['account_id']] = ($r[$p['account_id']] ?? 0) + $p['value']; return $r;
    }
    public static function networth(int $uid): array {
        $a = 0; $l = 0;
        foreach (self::balances($uid) as $x) { if ($x['closed']) continue; if ($x['is_asset']) $a += $x['balance']; else $l += -$x['balance']; }
        return ['assets' => $a, 'liabilities' => $l, 'net' => $a - $l];
    }
    /** Patrimonio reconstruido semana a semana a partir de las transacciones (saldo inicial + movimientos), sin depender de capturas guardadas. */
    public static function networthHistory(int $uid): array {
        $accts = array_values(array_filter(self::balances($uid), fn($a) => !$a['closed'])); if (!$accts) return [];
        $rows = all('SELECT date, account_id, SUM(amount) s FROM transactions WHERE user_id=? GROUP BY date, account_id ORDER BY date', [$uid]); if (!$rows) return [];
        $run = []; foreach ($accts as $a) $run[$a['id']] = (int)$a['opening_balance'];
        $inv = []; foreach (self::portfolioHistory($uid) as $p) $inv[$p['date']] = $p['value']; ksort($inv); $invDates = array_keys($inv);
        $holdNow = self::holdingsValueByAccount($uid); $out = []; $i = 0; $n = count($rows);
        $d = strtotime($rows[0]['date']); $end = strtotime(date('Y-m-d')); $step = 7 * 86400; $pts = [];
        for ($t = $d; $t < $end; $t += $step) $pts[] = $t; $pts[] = $end;
        if (count($pts) > 400) { $k = (int)ceil(count($pts) / 400); $pts = array_values(array_filter($pts, fn($x, $j) => $j % $k === 0 || $x === $end, ARRAY_FILTER_USE_BOTH)); }
        foreach ($pts as $t) {
            $ds = date('Y-m-d', $t); while ($i < $n && $rows[$i]['date'] <= $ds) { if (isset($run[$rows[$i]['account_id']])) $run[$rows[$i]['account_id']] += (int)$rows[$i]['s']; $i++; }
            $invV = 0; foreach ($invDates as $idt) { if ($idt > $ds) break; $invV = $inv[$idt]; }
            $a = 0; $l = 0; $parts = []; foreach ($accts as $x) { $b = $run[$x['id']]; if ($x['is_asset']) { $a += $b; } else { $l += -$b; $b = -$b; } $parts[$x['type']] = ($parts[$x['type']] ?? 0) + $b; }
            if ($holdNow) { $a += $invV; $parts['investment'] = ($parts['investment'] ?? 0) + $invV; }
            $out[] = ['date' => $ds, 'assets' => $a, 'liabilities' => $l, 'parts' => $parts];
        }
        return $out;
    }
    /** Serie para gráficas: lo reconstruido hasta la primera captura guardada, y las capturas después. */
    public static function networthSeries(int $uid): array {
        $snaps = all('SELECT date, assets, liabilities FROM networth_snapshots WHERE user_id=? ORDER BY date', [$uid]); $built = self::networthHistory($uid);
        if (hiddenAccounts()) return $built;
        if (!$snaps) return $built; $first = $snaps[0]['date'];
        return array_merge(array_values(array_filter($built, fn($b) => $b['date'] < $first)), $snaps);
    }
    public static function snapshot(int $uid): void {
        if (hiddenAccounts()) return;
        $n = self::networth($uid); $d = gmdate('Y-m-d');
        q('DELETE FROM networth_snapshots WHERE user_id=? AND date=?', [$uid, $d]);
        insert('networth_snapshots', ['user_id' => $uid, 'date' => $d, 'assets' => $n['assets'], 'liabilities' => $n['liabilities']]);
    }
    public static function nextDate(string $date, string $freq): string {
        $d = new DateTime($date);
        $map = ['weekly' => 'P7D', 'biweekly' => 'P14D', 'monthly' => 'P1M', 'quarterly' => 'P3M', 'yearly' => 'P1Y'];
        if ($freq === 'semimonthly') { return $d->modify('+15 days')->format('Y-m-d'); }
        if ($freq === 'monthly') { $day = (int)$d->format('j'); $d->modify('first day of next month'); $d->setDate((int)$d->format('Y'), (int)$d->format('n'), min($day, (int)$d->format('t'))); return $d->format('Y-m-d'); }
        return $d->add(new DateInterval($map[$freq] ?? 'P1M'))->format('Y-m-d');
    }
}
