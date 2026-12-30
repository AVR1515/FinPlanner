<?php
/** Generic CSV parser with header detection (Quicken Classic reports, Simplifi, Mint, Monarch, banks). */
class CsvParser {
    private const MAP = [
        'date' => ['date', 'transaction date', 'posted date', 'posting date', 'fecha', 'post date'],
        'payee' => ['payee', 'description', 'name', 'merchant', 'original description', 'beneficiario', 'descripción', 'descripcion'],
        'amount' => ['amount', 'importe', 'monto', 'transaction amount', 'total'],
        'debit' => ['debit', 'withdrawal', 'débito', 'debito', 'withdrawals'],
        'credit' => ['credit', 'deposit', 'crédito', 'credito', 'deposits'],
        'category' => ['category', 'categoría', 'categoria'],
        'memo' => ['memo', 'notes', 'note', 'notas', 'nota', 'comment'],
        'account' => ['account', 'account name', 'cuenta'],
        'tags' => ['tags', 'tag', 'class', 'etiquetas'],
        'check' => ['check number', 'num', 'number', 'check no', 'cheque', 'check #', 'check'],
        'status' => ['status', 'clr', 'cleared', 'estado'],
        'type' => ['transaction type', 'type'],
        'exclusion' => ['exclusion', 'excluded', 'exclude', 'excluir'],
        'reviewed' => ['reviewed', 'revisado'],
        'split' => ['split', 'dividida'],
    ];
    public static function rows(string $text): array {
        $text = str_replace("\xC2\xA0", ' ', preg_replace('/^\xEF\xBB\xBF/', '', $text));
        if (!mb_check_encoding($text, 'UTF-8')) $text = mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
        $first = strtok($text, "\n");
        $delim = substr_count($first, ';') > substr_count($first, ',') ? ';' : (substr_count($first, "\t") > substr_count($first, ',') ? "\t" : ',');
        $fh = fopen('php://memory', 'r+'); fwrite($fh, $text); rewind($fh);
        $rows = [];
        while (($r = fgetcsv($fh, 0, $delim, '"', '')) !== false) { if (count($r) === 1 && trim((string)$r[0]) === '') continue; $rows[] = $r; }
        fclose($fh);
        return $rows;
    }
    public static function suggestMapping(array $header): array {
        $map = [];
        foreach ($header as $i => $h) {
            $k = strtolower(trim($h));
            foreach (self::MAP as $field => $names) if (!isset($map[$field]) && in_array($k, $names, true)) { $map[$field] = $i; }
        }
        return $map;
    }
    public static function parse(string $text, ?array $mapping = null, string $dateOrder = 'mdy', string $defaultAccount = 'Importada'): array {
        $rows = self::rows($text);
        $out = ['accounts' => [], 'categories' => [], 'transactions' => [], 'investments' => [], 'header' => [], 'mapping' => []];
        if (!$rows) return $out;
        // Skip leading junk until a row that looks like a header
        $hi = 0;
        foreach ($rows as $i => $r) { if (count(self::suggestMapping($r)) >= 2) { $hi = $i; break; } }
        $header = $rows[$hi]; $out['header'] = $header;
        $map = $mapping ?: self::suggestMapping($header);
        $out['mapping'] = $map;
        $g = fn($r, $f) => isset($map[$f]) && $map[$f] !== '' && isset($r[(int)$map[$f]]) ? trim($r[(int)$map[$f]]) : '';
        $acctNames = []; if (isset($map['account'])) foreach (array_slice($rows, $hi + 1) as $r) if (isset($r[(int)$map['account']])) $acctNames[mb_strtolower(trim($r[(int)$map['account']]))] = trim($r[(int)$map['account']]);
        foreach (array_slice($rows, $hi + 1) as $r) {
            $ds = $g($r, 'date'); if ($ds === '') continue;
            if (isset($map['amount']) && $map['amount'] !== '') $amt = QifParser::num(preg_replace('/[()]/', '', $g($r, 'amount'))) * (str_contains($g($r, 'amount'), '(') ? -1 : 1);
            else $amt = QifParser::num($g($r, 'credit')) - abs(QifParser::num($g($r, 'debit')));
            $type = strtolower($g($r, 'type'));
            if (in_array($type, ['debit', 'expense', 'withdrawal'], true) && $amt > 0 && isset($map['amount'])) $amt = -$amt;
            $acct = $g($r, 'account') ?: $defaultAccount;
            $cat = $g($r, 'category');
            $transfer = null;
            if (preg_match('/^\[(.+)\]$/', $cat, $m)) { $transfer = $m[1]; $cat = ''; }
            elseif (isset($acctNames[mb_strtolower($cat)]) && mb_strtolower($cat) !== mb_strtolower($acct)) { $transfer = $acctNames[mb_strtolower($cat)]; $cat = ''; }   // Simplifi marca la transferencia con el nombre de la otra cuenta
            elseif (in_array(mb_strtolower($cat), ['transfer', 'transferencia', 'na', 'n/a', 'uncategorized', 'sin categoría', 'sin categoria'], true)) $cat = '';
            $isSplit = in_array(strtolower($g($r, 'split')), ['yes', 'sí', 'si', 'true', '1'], true);
            $memo = $g($r, 'memo'); if ($isSplit && $memo === '') $memo = 'Dividida en Simplifi (el detalle de la división no se exporta)';
            $tags = array_values(array_filter(array_map('trim', preg_split('/[,:;]/', $g($r, 'tags')))));
            $out['transactions'][] = ['account' => $acct, 'date' => QifParser::date($ds, $dateOrder), 'amount' => $amt, 'payee' => $g($r, 'payee'),
                'memo' => $memo, 'category' => $cat,
                'excluded' => in_array(strtolower($g($r, 'exclusion')), ['yes', 'sí', 'si', 'true', '1'], true) ? 1 : 0, 'reviewed' => in_array(strtolower($g($r, 'reviewed')), ['yes', 'sí', 'si', 'true', '1'], true) ? 1 : 0, 'check' => $g($r, 'check'),
                'status' => in_array(strtolower($g($r, 'status')), ['r', 'reconciled', 'x'], true) ? 'reconciled' : 'cleared',
                'transfer' => $transfer, 'tags' => $tags, 'splits' => []];
            $out['accounts'][$acct] = ['name' => $acct, 'type' => 'Bank'];
        }
        $out['accounts'] = array_values($out['accounts']);
        return $out;
    }
}
