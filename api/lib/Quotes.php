<?php
/** Stock/fund quote providers. Returns [SYMBOL => ['price' => cents, 'prev' => cents|null, 'date' => Y-m-d]]. */
class Quotes {
    public const PROVIDERS = ['stooq' => 'Stooq (gratis, sin clave, acciones y ETF de EE. UU.)', 'finnhub' => 'Finnhub (clave gratuita, 60 req/min)'];

    public static function fetch(string $provider, array $symbols, ?string $key = null): array {
        $out = []; $errors = [];
        foreach (array_unique(array_map('strtoupper', $symbols)) as $s) {
            try {
                $q = $provider === 'finnhub' ? self::finnhub($s, (string)$key) : self::stooq($s);
                if ($q) $out[$s] = $q; else $errors[$s] = 'sin datos';
            } catch (Throwable $e) { $errors[$s] = $e->getMessage(); }
        }
        return ['quotes' => $out, 'errors' => $errors];
    }
    public static function stooq(string $sym): ?array {
        $body = self::http('https://stooq.com/q/l/?f=sd2t2ohlcv&h&e=csv&s=' . urlencode(strtolower($sym) . (str_contains($sym, '.') ? '' : '.us')));
        return self::parseStooq($body);
    }
    public static function parseStooq(string $csv): ?array {
        $lines = array_values(array_filter(array_map('trim', explode("\n", $csv))));
        if (count($lines) < 2) return null;
        $h = array_map('strtolower', str_getcsv($lines[0], ',', '"', '')); $r = str_getcsv($lines[1], ',', '"', '');
        $row = array_combine($h, array_pad($r, count($h), ''));
        $close = $row['close'] ?? 'N/D'; if (!is_numeric($close)) return null;
        return ['price' => (int)round((float)$close * 100), 'prev' => isset($row['open']) && is_numeric($row['open']) ? (int)round((float)$row['open'] * 100) : null, 'date' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $row['date'] ?? '') ? $row['date'] : gmdate('Y-m-d')];
    }
    public static function finnhub(string $sym, string $key): ?array {
        if ($key === '') throw new ApiError('Falta la clave de Finnhub');
        return self::parseFinnhub(self::http('https://finnhub.io/api/v1/quote?symbol=' . urlencode($sym) . '&token=' . urlencode($key)));
    }
    public static function parseFinnhub(string $json): ?array {
        $j = json_decode($json, true); if (!is_array($j) || empty($j['c'])) return null;
        return ['price' => (int)round($j['c'] * 100), 'prev' => !empty($j['pc']) ? (int)round($j['pc'] * 100) : null, 'date' => !empty($j['t']) ? gmdate('Y-m-d', (int)$j['t']) : gmdate('Y-m-d')];
    }
    private static function http(string $url): string {
        $ch = curl_init($url); curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_FOLLOWLOCATION => true, CURLOPT_USERAGENT => 'FinPlanner/1.0']);
        $b = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
        if ($b === false) throw new ApiError('Red: ' . $err, 502); if ($code === 429) throw new ApiError('Límite de peticiones excedido', 429); if ($code >= 400) throw new ApiError("HTTP $code", 502);
        return (string)$b;
    }

    /** Historial diario de cierres de un índice/ETF (Stooq) → [[fecha, centavos], …]. */
    public static function history(string $sym): array {
        return self::parseHistory(self::http('https://stooq.com/q/d/l/?i=d&s=' . urlencode(strtolower($sym) . (str_contains($sym, '.') ? '' : '.us'))));
    }
    public static function parseHistory(string $csv): array {
        $lines = array_values(array_filter(array_map('trim', explode("\n", $csv)))); if (count($lines) < 2) return []; $h = array_map('strtolower', str_getcsv($lines[0], ',', '"', '')); $di = array_search('date', $h); $ci = array_search('close', $h); if ($di === false || $ci === false) return [];
        $out = []; foreach (array_slice($lines, 1) as $l) { $r = str_getcsv($l, ',', '"', ''); if (isset($r[$di], $r[$ci]) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $r[$di]) && is_numeric($r[$ci])) $out[] = [$r[$di], (int)round((float)$r[$ci] * 100)]; } return $out;
    }
    /** Compara el rendimiento acumulado (TWR) del portafolio con el de un índice, en las mismas fechas. */
    public static function compare(array $port, array $prices): array {
        if (count($port) < 2 || !$prices) return ['dates' => [], 'portfolio' => [], 'index' => [], 'portfolio_return' => null, 'index_return' => null, 'diff' => null];
        usort($prices, fn($a, $b) => strcmp($a[0], $b[0])); $at = function (string $d) use ($prices) { $v = null; foreach ($prices as [$pd, $pc]) { if ($pd > $d) break; $v = $pc; } return $v ?? $prices[0][1]; };
        $base = $at($port[0]['date']); $dates = []; $p = []; $i = [];
        foreach ($port as $x) { $dates[] = $x['date']; $p[] = round((float)$x['twr'], 2); $i[] = round(($at($x['date']) / $base - 1) * 100, 2); }
        $pr = end($p); $ir = end($i); return ['dates' => $dates, 'portfolio' => $p, 'index' => $i, 'portfolio_return' => $pr, 'index_return' => $ir, 'diff' => round($pr - $ir, 2)];
    }
    /** Update securities + watchlist of a user. */
    public static function refresh(int $uid): array {
        $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$uid]) ?: '{}', true) ?: [];
        $provider = $s['quote_provider'] ?? 'stooq'; $key = !empty($s['quote_key']) ? decryptSecret($s['quote_key']) : null;
        $secs = all('SELECT id, symbol, price, prev_price, price_date FROM securities WHERE user_id=?', [$uid]); $wl = all('SELECT id, symbol, price FROM watchlist WHERE user_id=?', [$uid]);
        $res = self::fetch($provider, array_merge(array_column($secs, 'symbol'), array_column($wl, 'symbol')), $key); $n = 0;
        foreach ($secs as $x) if ($q = $res['quotes'][strtoupper($x['symbol'])] ?? null) { $prev = $q['prev'] ?? ((int)$x['price'] !== $q['price'] ? (int)$x['price'] : (int)$x['prev_price']); q('UPDATE securities SET price=?, prev_price=?, price_date=? WHERE id=?', [$q['price'], $prev, $q['date'], $x['id']]); Finance::recordPrice((int)$x['id'], (string)$q['date'], (int)$q['price']); $n++; }
        foreach ($wl as $x) if ($q = $res['quotes'][strtoupper($x['symbol'])] ?? null) { $prev = $q['prev'] ?? (int)$x['price']; q('UPDATE watchlist SET price=?, prev_close=? WHERE id=?', [$q['price'], $prev ?: $q['price'], $x['id']]); $n++; }
        return ['updated' => $n, 'errors' => $res['errors'], 'provider' => $provider];
    }
}
