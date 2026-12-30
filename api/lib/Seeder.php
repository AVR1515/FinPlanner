<?php
/** Generates realistic sample data so the app can be explored without importing anything. */
class Seeder {
    public static function run(int $uid): void {
        mt_srand(42);
        $cats = [];
        foreach (all('SELECT id,name,parent_id FROM categories WHERE user_id=?', [$uid]) as $c) $cats[$c["name"]] ??= (int)$c["id"];
        $mk = fn($n, $t, $inst, $open, $extra = []) => insert('accounts', array_merge(['user_id' => $uid, 'name' => $n, 'type' => $t, 'institution' => $inst, 'currency' => 'USD', 'opening_balance' => cents($open), 'created_at' => now()], $extra));
        $chk = $mk('Cheques Principal', 'checking', 'First National', 3200);
        $sav = $mk('Ahorros Emergencia', 'savings', 'First National', 8500);
        $cc = $mk('Visa Rewards', 'credit', 'Capital Bank', -820);
        $inv = $mk('Brokerage', 'investment', 'Vanguard', 0);
        $ret = $mk('401(k)', 'retirement', 'Fidelity', 0);
        $home = $mk('Casa', 'asset', null, 325000);
        $mort = $mk('Hipoteca', 'mortgage', 'Wells Fargo', -218400);
        $car = $mk('Préstamo auto', 'loan', 'Toyota Financial', -11250);

        $today = new DateTime('today'); $start = (clone $today)->modify('first day of this month')->modify('-11 months');
        $tx = function ($acct, $date, $amt, $payee, $cat, $memo = null) use ($uid) {
            insert('transactions', ['user_id' => $uid, 'account_id' => $acct, 'date' => $date->format('Y-m-d'), 'amount' => cents($amt), 'payee' => $payee, 'original_payee' => $payee, 'category_id' => $cat, 'memo' => $memo, 'status' => 'cleared', 'created_at' => now()]);
        };
        $xfer = function ($from, $to, $date, $amt, $label) use ($uid) {
            $a = insert('transactions', ['user_id' => $uid, 'account_id' => $from, 'date' => $date->format('Y-m-d'), 'amount' => -cents($amt), 'payee' => $label, 'status' => 'cleared', 'created_at' => now()]);
            $b = insert('transactions', ['user_id' => $uid, 'account_id' => $to, 'date' => $date->format('Y-m-d'), 'amount' => cents($amt), 'payee' => $label, 'transfer_id' => $a, 'status' => 'cleared', 'created_at' => now()]);
            q('UPDATE transactions SET transfer_id=? WHERE id=?', [$b, $a]);
        };
        $groc = ['Whole Foods', 'Trader Joe\'s', 'Costco', 'Safeway', 'Publix']; $rest = ['Chipotle', 'Olive Garden', 'Sushi Palace', 'Taco Bell', 'Pizza Hut', 'Local Bistro'];
        $gas = ['Shell', 'Chevron', 'Exxon', 'BP']; $shop = ['Amazon', 'Target', 'Best Buy', 'Home Depot', 'Nike', 'IKEA'];
        $d = clone $start;
        while ($d <= $today) {
            $y = (int)$d->format('Y'); $m = (int)$d->format('n'); $dim = (int)$d->format('t');
            $at = fn($day) => (new DateTime())->setDate($y, $m, min($day, $dim));
            $past = fn(DateTime $x) => $x <= $today;
            foreach ([1, 15] as $pd) { $dt = $at($pd + ($pd == 15 ? 0 : 0)); if ($past($dt)) $tx($chk, $dt, 2850 + ($m > 6 ? 100 : 0), 'ACME Corp Nómina', $cats['Salario']); }
            if ($past($at(1))) $tx($chk, $at(1), -1685, 'Wells Fargo Hipoteca', $cats['Hipoteca/Renta'] ?? $cats['Vivienda']);
            if ($past($at(3))) $tx($chk, $at(3), -412.5, 'Toyota Financial', $cats['Pago de préstamo']);
            if ($past($at(5))) $tx($chk, $at(5), -(95 + mt_rand(0, 6000) / 100), 'Duke Energy', $cats['Electricidad']);
            if ($past($at(7))) $tx($chk, $at(7), -64.99, 'Comcast Internet', $cats['Internet']);
            if ($past($at(9))) $tx($chk, $at(9), -85, 'Verizon Wireless', $cats['Teléfono']);
            if ($past($at(11))) $tx($chk, $at(11), -140, 'GEICO', $cats['Seguro del auto']);
            if ($past($at(12))) $tx($cc, $at(12), -15.49, 'Netflix', $cats['Streaming']);
            if ($past($at(14))) $tx($cc, $at(14), -10.99, 'Spotify', $cats['Streaming']);
            if ($past($at(16))) $tx($cc, $at(16), -49.99, 'Planet Fitness', $cats['Gimnasio']);
            for ($i = 0; $i < 5; $i++) { $dt = $at(2 + $i * 6); if ($past($dt)) $tx($cc, $dt, -(55 + mt_rand(0, 9000) / 100), $groc[array_rand($groc)], $cats['Supermercado']); }
            for ($i = 0; $i < 6; $i++) { $dt = $at(mt_rand(1, 28)); if ($past($dt)) $tx($cc, $dt, -(12 + mt_rand(0, 5500) / 100), $rest[array_rand($rest)], $cats['Restaurantes']); }
            for ($i = 0; $i < 3; $i++) { $dt = $at(mt_rand(1, 28)); if ($past($dt)) $tx($cc, $dt, -(35 + mt_rand(0, 3000) / 100), $gas[array_rand($gas)], $cats['Gasolina']); }
            for ($i = 0; $i < 2; $i++) { $dt = $at(mt_rand(1, 28)); if ($past($dt)) $tx($cc, $dt, -(20 + mt_rand(0, 16000) / 100), $shop[array_rand($shop)], $cats['Compras']); }
            for ($i = 0; $i < 4; $i++) { $dt = $at(mt_rand(1, 28)); if ($past($dt)) $tx($cc, $dt, -(4 + mt_rand(0, 300) / 100), 'Starbucks', $cats['Café']); }
            if ($m % 3 == 0 && $past($at(20))) $tx($chk, $at(20), -(60 + mt_rand(0, 8000) / 100), 'CVS Pharmacy', $cats['Farmacia']);
            if ($m == 12 && $past($at(18))) $tx($cc, $at(18), -(180 + mt_rand(0, 20000) / 100), 'Regalos Navidad', $cats['Regalos']);
            if ($past($at(25))) $xfer($chk, $sav, $at(25), 400, 'Transferencia a ahorros');
            if ($past($at(26))) $xfer($chk, $cc, $at(26), 900 + mt_rand(0, 300), 'Pago Visa Rewards');
            if ($past($at(28))) $tx($sav, $at(28), round(8500 * 0.0035, 2), 'Interés ganado', $cats['Intereses']);
            $d->modify('first day of next month');
        }
        q('UPDATE accounts SET opening_balance=? WHERE id=?', [cents(-218400 + 11800), $mort]);

        q('UPDATE transactions SET reviewed=0 WHERE user_id=? AND transfer_id IS NULL AND date>=? AND id%3=0', [$uid, (clone $today)->modify('-30 days')->format('Y-m-d')]);
        foreach (all('SELECT id FROM transactions WHERE user_id=? AND reviewed=0 AND amount<0 AND transfer_id IS NULL ORDER BY date DESC LIMIT 5', [$uid]) as $x) q('UPDATE transactions SET category_id=NULL WHERE id=?', [$x['id']]);
        // Securities & holdings
        $sec = [];
        foreach ([['VTI', 'Vanguard Total Stock Market ETF', 'etf', 268.40], ['AAPL', 'Apple Inc.', 'stock', 232.15], ['MSFT', 'Microsoft Corp.', 'stock', 441.20], ['BND', 'Vanguard Total Bond ETF', 'etf', 72.30], ['VXUS', 'Vanguard Total Intl Stock ETF', 'etf', 62.85], ['FXAIX', 'Fidelity 500 Index Fund', 'fund', 198.10]] as [$s, $n, $t, $p])
            $sec[$s] = insert('securities', ['user_id' => $uid, 'symbol' => $s, 'name' => $n, 'type' => $t, 'price' => cents($p), 'prev_price' => cents($p * (1 + (mt_rand(-150, 150) / 10000))), 'price_date' => $today->format('Y-m-d')]);
        foreach ($sec as $sym => $sid) { // ~400 days of synthetic daily prices ending at today's price
            $cur = (int)val('SELECT price FROM securities WHERE id=?', [$sid]); $pr = $cur / 100; $seq = [];
            for ($i = 0; $i <= 400; $i++) { $dt = (clone $today)->modify("-$i days"); if ((int)$dt->format('N') >= 6) continue; $seq[] = [$dt->format('Y-m-d'), (int)round($pr * 100)]; $pr = $pr / (1 + (mt_rand(-110, 120) / 10000)); }
            foreach (array_reverse($seq) as [$dd, $pp]) insert('security_prices', ['security_id' => $sid, 'date' => $dd, 'price' => $pp]);
        }
        $buy = function ($acct, $s, $date, $qty, $price) use ($uid, $sec) {
            insert('investment_tx', ['user_id' => $uid, 'account_id' => $acct, 'security_id' => $sec[$s], 'date' => $date, 'action' => 'buy', 'quantity' => $qty, 'price' => cents($price), 'fees' => 0, 'amount' => cents($qty * $price)]);
        };
        $y0 = (int)$today->format('Y') - 1;
        $buy($inv, 'VTI', "$y0-02-10", 40, 232.10); $buy($inv, 'VTI', "$y0-08-12", 25, 251.55); $buy($inv, 'AAPL', "$y0-03-05", 30, 172.40);
        $buy($inv, 'MSFT', "$y0-05-20", 12, 398.75); $buy($inv, 'BND', "$y0-04-15", 60, 73.40); $buy($inv, 'VXUS', "$y0-09-09", 80, 57.25);
        $buy($ret, 'FXAIX', "$y0-01-15", 210, 168.20); $buy($ret, 'FXAIX', "$y0-09-15", 95, 184.60); $buy($ret, 'BND', "$y0-06-01", 120, 72.10);
        insert('investment_tx', ['user_id' => $uid, 'account_id' => $inv, 'security_id' => $sec['VTI'], 'date' => "$y0-12-20", 'action' => 'div', 'quantity' => 0, 'price' => 0, 'fees' => 0, 'amount' => 21450]);
        foreach ([['NVDA', 'NVIDIA Corp.', 138.20, 135.60, 120], ['GOOGL', 'Alphabet Inc.', 178.55, 180.10, 165], ['TSLA', 'Tesla Inc.', 352.10, 345.00, null], ['VOO', 'Vanguard S&P 500 ETF', 512.30, 509.80, 480], ['SCHD', 'Schwab US Dividend ETF', 28.15, 28.30, 26]] as [$s, $n, $p, $pc, $tp])
            insert('watchlist', ['user_id' => $uid, 'symbol' => $s, 'name' => $n, 'price' => cents($p), 'prev_close' => cents($pc), 'target_price' => $tp ? cents($tp) : null]);

        // Budgets (monthly defaults)
        foreach (['Vivienda' => 2000, 'Servicios' => 420, 'Comida' => 950, 'Transporte' => 480, 'Salud' => 160, 'Compras' => 250, 'Entretenimiento' => 120, 'Deudas' => 420, 'Seguros' => 150] as $n => $a)
            insert('budgets', ['user_id' => $uid, 'category_id' => $cats[$n], 'month' => 'default', 'amount' => cents($a)]);
        // Goals
        $g = fn($n, $k, $t, $c, $date, $mo, $col, $acct = null) => insert('goals', ['user_id' => $uid, 'name' => $n, 'kind' => $k, 'target' => cents($t), 'current' => cents($c), 'account_id' => $acct, 'target_date' => $date, 'monthly' => cents($mo), 'color' => $col, 'created_at' => now()]);
        $g('Fondo de emergencia (6 meses)', 'save', 18000, 0, null, 400, '#16a34a', $sav);
        $g('Vacaciones Europa', 'save', 6000, 2350, ($y0 + 2) . '-06-01', 300, '#6366f1');
        $g('Enganche nuevo auto', 'save', 8000, 1200, ($y0 + 2) . '-12-01', 250, '#f59e0b');
        $g('Liquidar préstamo auto', 'debt', 11250, 0, ($y0 + 2) . '-12-01', 412, '#ef4444', $car);
        // Recurring
        $r = fn($k, $n, $a, $f, $day, $acct, $cat) => insert('recurring', ['user_id' => $uid, 'kind' => $k, 'name' => $n, 'amount' => cents($a), 'frequency' => $f, 'next_date' => (function () use ($day, $today) { $d = (clone $today)->setDate((int)$today->format('Y'), (int)$today->format('n'), $day); if ($d < $today) $d->modify('+1 month'); return $d->format('Y-m-d'); })(), 'account_id' => $acct, 'category_id' => $cat, 'autopay' => 1]);
        $r('income', 'ACME Corp Nómina', 2950, 'semimonthly', 1, $chk, $cats['Salario']);
        $r('bill', 'Hipoteca', 1685, 'monthly', 1, $chk, $cats['Vivienda']); $r('bill', 'Préstamo auto', 412.5, 'monthly', 3, $chk, $cats['Deudas']);
        $r('bill', 'Electricidad', 120, 'monthly', 5, $chk, $cats['Electricidad']); $r('bill', 'Internet', 64.99, 'monthly', 7, $chk, $cats['Internet']);
        $r('bill', 'Teléfono', 85, 'monthly', 9, $chk, $cats['Teléfono']); $r('bill', 'Seguro del auto', 140, 'monthly', 11, $chk, $cats['Seguro del auto']);
        $r('bill', 'Netflix', 15.49, 'monthly', 12, $cc, $cats['Streaming']); $r('bill', 'Spotify', 10.99, 'monthly', 14, $cc, $cats['Streaming']);
        $r('bill', 'Planet Fitness', 49.99, 'monthly', 16, $cc, $cats['Gimnasio']);
        // Rules
        foreach ([['starbucks', 'Starbucks', 'Café'], ['amazon', 'Amazon', 'Compras'], ['shell', 'Shell', 'Gasolina']] as [$p, $n, $c]) insert('rules', ['user_id' => $uid, 'match_type' => 'contains', 'pattern' => $p, 'rename_to' => $n, 'category_id' => $cats[$c]]);
        // Net worth history (monthly back-dated using current as anchor)
        $nw = Finance::networth($uid);
        for ($i = 11; $i >= 0; $i--) {
            $dt = (clone $today)->modify("-$i months")->format('Y-m-d');
            $f = 1 - $i * 0.011 + mt_rand(-30, 30) / 10000;
            insert('networth_snapshots', ['user_id' => $uid, 'date' => $dt, 'assets' => (int)($nw['assets'] * (1 - $i * 0.0085)), 'liabilities' => (int)($nw['liabilities'] * (1 + $i * 0.0035))]);
        }
        q('DELETE FROM networth_snapshots WHERE user_id=? AND date=?', [$uid, $today->format('Y-m-d')]);
        Finance::snapshot($uid);
    }
}
