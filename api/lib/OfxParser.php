<?php
/** Parses OFX/QFX (SGML 1.x and XML 2.x). */
class OfxParser {
    public static function parse(string $text): array {
        $out = ['accounts' => [], 'categories' => [], 'transactions' => [], 'investments' => []];
        if (!mb_check_encoding($text, 'UTF-8')) $text = mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
        $blocks = preg_split('#(?=<(?:STMTRS|CCSTMTRS)>)#i', $text);
        foreach ($blocks as $blk) {
            if (!preg_match('#^<(STMTRS|CCSTMTRS)>#i', $blk)) continue;
            $isCard = stripos($blk, '<CCSTMTRS>') === 0;
            $id = self::tag($blk, 'ACCTID') ?: 'Importada';
            $atype = strtoupper(self::tag($blk, 'ACCTTYPE') ?? '');
            $name = ($isCard ? 'Tarjeta ' : 'Cuenta ') . '…' . substr($id, -4);
            $type = $isCard ? 'CCard' : ($atype === 'SAVINGS' ? 'Savings' : 'Bank');
            $out['accounts'][] = ['name' => $name, 'type' => $type, 'external_id' => $id, 'balance' => self::money(self::tag($blk, 'BALAMT') ?? '')];
            if (preg_match_all('#<STMTTRN>(.*?)(?=</STMTTRN>|<STMTTRN>|</BANKTRANLIST>)#is', $blk, $ms)) {
                foreach ($ms[1] as $t) {
                    $d = self::tag($t, 'DTPOSTED') ?? '';
                    $date = preg_match('/^(\d{4})(\d{2})(\d{2})/', $d, $dm) ? "$dm[1]-$dm[2]-$dm[3]" : gmdate('Y-m-d');
                    $payee = self::tag($t, 'NAME') ?? self::tag($t, 'PAYEE') ?? '';
                    $out['transactions'][] = [
                        'account' => $name, 'date' => $date, 'amount' => self::money(self::tag($t, 'TRNAMT') ?? '0'),
                        'payee' => html_entity_decode($payee), 'memo' => html_entity_decode(self::tag($t, 'MEMO') ?? ''),
                        'category' => '', 'check' => self::tag($t, 'CHECKNUM') ?? '', 'status' => 'cleared',
                        'transfer' => null, 'tags' => [], 'splits' => [], 'external_id' => $id . ':' . (self::tag($t, 'FITID') ?? ''),
                    ];
                }
            }
        }
        return $out;
    }
    private static function tag(string $s, string $t): ?string {
        return preg_match('#<' . $t . '>\s*([^<\r\n]*)#i', $s, $m) ? trim($m[1]) : null;
    }
    private static function money(string $s): int { return (int)round((float)str_replace(',', '.', $s) * 100); }
}
