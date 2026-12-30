<?php
/** Parses Quicken Interchange Format (QIF). Returns normalized structure. */
class QifParser {
    public static function parse(string $text, string $dateOrder = 'mdy'): array {
        $text = preg_replace('/^\xEF\xBB\xBF/', '', $text);
        if (!mb_check_encoding($text, 'UTF-8')) $text = mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
        $lines = preg_split('/\r\n|\r|\n/', $text);
        $out = ['accounts' => [], 'categories' => [], 'transactions' => [], 'investments' => []];
        $section = ''; $acct = 'Importada'; $rec = []; $splits = []; $inAcctHeader = false;
        $flush = function () use (&$rec, &$splits, &$out, &$section, &$acct, $dateOrder) {
            if (!$rec && !$splits) return;
            $t = strtolower($section);
            if ($t === 'cat') {
                if (!empty($rec['N'])) $out['categories'][] = ['name' => $rec['N'], 'kind' => isset($rec['I']) ? 'income' : 'expense'];
            } elseif ($t === 'tag') {
            } elseif ($t === 'invst') {
                $out['investments'][] = ['account' => $acct, 'date' => self::date($rec['D'] ?? '', $dateOrder), 'action' => $rec['N'] ?? '',
                    'security' => $rec['Y'] ?? '', 'price' => self::num($rec['I'] ?? '0'), 'quantity' => self::num($rec['Q'] ?? '0'),
                    'amount' => self::num($rec['T'] ?? ($rec['U'] ?? '0')), 'fees' => self::num($rec['O'] ?? '0'), 'memo' => $rec['M'] ?? ''];
            } elseif (isset($rec['D'])) {
                $cat = $rec['L'] ?? ''; $transfer = null; $tags = [];
                if (preg_match('/^\[(.+)\]/', $cat, $m)) { $transfer = $m[1]; $cat = ''; }
                elseif (str_contains($cat, '/')) { [$cat, $cls] = explode('/', $cat, 2); $tags = array_filter(explode(':', $cls)); }
                $amount = self::num($rec['T'] ?? ($rec['U'] ?? '0'));
                $tx = ['account' => $acct, 'date' => self::date($rec['D'], $dateOrder), 'amount' => $amount,
                    'payee' => $rec['P'] ?? '', 'memo' => $rec['M'] ?? '', 'category' => $cat, 'check' => $rec['N'] ?? '',
                    'status' => (($rec['C'] ?? '') === 'X' || ($rec['C'] ?? '') === 'R') ? 'reconciled' : ((($rec['C'] ?? '') === '*' || ($rec['C'] ?? '') === 'c') ? 'cleared' : 'cleared'),
                    'transfer' => $transfer, 'tags' => $tags, 'splits' => $splits];
                $out['transactions'][] = $tx;
            }
            $rec = []; $splits = [];
        };
        $curSplit = null;
        foreach ($lines as $line) {
            $line = rtrim($line);
            if ($line === '') continue;
            $c = $line[0]; $v = substr($line, 1);
            if ($c === '!') {
                $flush();
                $h = strtolower(substr($line, 1));
                if ($h === 'account') { $inAcctHeader = true; $section = 'account'; }
                elseif (str_starts_with($h, 'type:')) { $inAcctHeader = false; $section = substr($line, 6); }
                elseif (str_starts_with($h, 'option:') || str_starts_with($h, 'clear:')) { /* ignore */ }
                continue;
            }
            if ($c === '^') {
                if ($inAcctHeader) {
                    if (!empty($rec['N'])) { $acct = $rec['N']; $out['accounts'][$acct] = ['name' => $acct, 'type' => $rec['T'] ?? 'Bank']; }
                    $rec = [];
                } else { $flush(); }
                continue;
            }
            if (in_array($c, ['S', 'E', '$'], true) && !$inAcctHeader) {
                if ($c === 'S') { $splits[] = ['category' => $v, 'amount' => 0, 'memo' => '']; }
                elseif ($c === 'E' && $splits) { $splits[count($splits) - 1]['memo'] = $v; }
                elseif ($c === '$' && $splits) { $splits[count($splits) - 1]['amount'] = self::num($v); }
                continue;
            }
            $rec[$c] = $v;
        }
        $flush();
        // Account type hints: if an !Type: section used without !Account, register default account
        foreach ($out['transactions'] as $t) if (!isset($out['accounts'][$t['account']])) $out['accounts'][$t['account']] = ['name' => $t['account'], 'type' => 'Bank'];
        $out['accounts'] = array_values($out['accounts']);
        return $out;
    }

    public static function num(string $s): int {
        $s = trim(str_replace([',', '$', ' '], '', $s));
        if ($s === '' ) return 0;
        return (int)round((float)$s * 100);
    }
    /** Converts "12/31'24", "12/31/2024", "31/12/24" to Y-m-d */
    public static function date(string $s, string $order = 'mdy'): string {
        $s = trim($s);
        if (preg_match('/^[A-Za-z]{3,9}\.? \d{1,2},? \d{4}$/', $s) && ($ts = strtotime($s)) !== false) return date('Y-m-d', $ts);
        if (preg_match('/^\d{1,2} [A-Za-z]{3,9}\.? \d{4}$/', $s) && ($ts = strtotime($s)) !== false) return date('Y-m-d', $ts);
        $s = str_replace(["'", ' '], ['/', ''], $s);
        if (!preg_match('#^(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})$#', $s, $m)) return gmdate('Y-m-d');
        [$a, $b, $c] = [(int)$m[1], (int)$m[2], (int)$m[3]];
        if ($a > 31) { $y = $a; $mo = $b; $d = $c; }
        elseif ($order === 'dmy') { $d = $a; $mo = $b; $y = $c; }
        else { $mo = $a; $d = $b; $y = $c; }
        if ($y < 100) $y += ($y > 70 ? 1900 : 2000);
        if ($mo > 12) { [$mo, $d] = [$d, $mo]; }
        return sprintf('%04d-%02d-%02d', $y, $mo, $d);
    }
    /** Heuristic: detect day-first if any value has first component > 12 */
    public static function detectOrder(string $text): string {
        if (preg_match_all('/^D(\d{1,2})[\/\'.\- ]+(\d{1,2})/m', $text, $mm, PREG_SET_ORDER)) {
            foreach ($mm as $m) { if ((int)$m[1] > 12) return 'dmy'; }
        }
        return 'mdy';
    }
}
