<?php
/** Limpieza de comercios: detecta nombres distintos del mismo lugar y los unifica. */
class Merchants {
    private const STOP = ['the', 'inc', 'llc', 'ltd', 'store', 'stores', 'www', 'com', 'purchase', 'payment', 'online', 'and', 'del', 'las', 'los', 'debit', 'card', 'pos', 'recurring', 'checkcard', 'visa', 'ach', 'eft', 'sq', 'tst', 'paypal', 'pmt', 'web', 'mobile', 'withdrawal', 'deposit'];
    private const GENERIC = ['auto', 'home', 'bill', 'cash', 'check', 'fee', 'fees', 'interest', 'transfer', 'tranf', 'atm', 'bank', 'life', 'health', 'food', 'gas', 'service', 'services', 'shop', 'market', 'restaurant', 'cafe', 'coffee', 'center', 'centro', 'tax', 'mortgage', 'loan', 'insurance', 'rent', 'direct'];

    /** Clave de agrupación: primera palabra "real" del nombre, sin números, tiendas ni prefijos de procesadores. */
    public static function key(string $payee): string {
        $s = mb_strtolower(trim($payee));
        $s = strtr($s, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n']);
        $s = preg_replace("/(?<=[a-z])['’\-](?=[a-z])/", '', $s);
        $s = preg_replace('/[^a-z\s]/', ' ', $s);
        foreach (preg_split('/\s+/', trim($s)) as $tok) { if (strlen($tok) >= 4 && !in_array($tok, self::STOP, true)) return $tok; }
        return '';
    }
    public static function title(string $key): string { return mb_convert_case($key, MB_CASE_TITLE, 'UTF-8'); }

    /** Grupos con 2 o más nombres distintos que comparten clave. */
    public static function suggest(int $u): array {
        $groups = [];
        foreach (all("SELECT payee, COUNT(*) c, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) total, MAX(date) last FROM transactions WHERE user_id=? AND transfer_id IS NULL AND payee IS NOT NULL AND payee<>'' GROUP BY payee", [$u]) as $x) {
            $k = self::key((string)$x['payee']); if ($k === '' || in_array($k, self::GENERIC, true)) continue;
            $groups[$k]['variants'][] = ['payee' => $x['payee'], 'count' => (int)$x['c'], 'total' => (int)$x['total'], 'last' => $x['last']];
        }
        $out = [];
        foreach ($groups as $k => $g) {
            $names = []; foreach ($g['variants'] as $v) $names[mb_strtolower(trim($v['payee']))] = 1; if (count($names) < 2) continue;
            usort($g['variants'], fn($a, $b) => $b['count'] <=> $a['count']);
            $out[] = ['key' => $k, 'name' => self::title($k), 'variants' => $g['variants'], 'count' => array_sum(array_column($g['variants'], 'count')), 'total' => array_sum(array_column($g['variants'], 'total'))];
        }
        usort($out, fn($a, $b) => $b['count'] <=> $a['count']);
        return array_slice($out, 0, 60);
    }

    /** Lista de comercios para fusionar a mano. */
    public static function list(int $u, string $search): array {
        $w = "user_id=? AND transfer_id IS NULL AND payee IS NOT NULL AND payee<>''"; $a = [$u];
        if ($search !== '') { $w .= ' AND LOWER(payee) LIKE ?'; $a[] = '%' . mb_strtolower($search) . '%'; }
        return all("SELECT payee, COUNT(*) c, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) total FROM transactions WHERE $w GROUP BY payee ORDER BY COUNT(*) DESC, payee LIMIT 120", $a);
    }

    /** Renombra los movimientos de esos nombres; conserva el original y devuelve lo necesario para deshacer. */
    public static function merge(int $u, string $name, array $payees, string $pattern = ''): array {
        $name = trim($name); if (mb_strlen($name) < 2 || mb_strlen($name) > 80) throw new ApiError('Escribe un nombre de 2 a 80 caracteres');
        $payees = array_values(array_unique(array_filter(array_map(fn($p) => is_string($p) ? trim($p) : '', $payees), fn($p) => $p !== '' && mb_strlen($p) <= 190))); if (!$payees) throw new ApiError('Elige al menos un comercio');
        $undo = []; $n = 0;
        foreach (array_chunk($payees, 50) as $chunk) {
            $in = implode(',', array_fill(0, count($chunk), '?'));
            foreach (all("SELECT id, payee, original_payee FROM transactions WHERE user_id=? AND transfer_id IS NULL AND payee IN ($in)", array_merge([$u], $chunk)) as $t) {
                if ($t['payee'] === $name) continue;
                q('UPDATE transactions SET payee=?, original_payee=? WHERE id=? AND user_id=?', [$name, $t['original_payee'] !== null && $t['original_payee'] !== '' ? $t['original_payee'] : $t['payee'], $t['id'], $u]);
                $undo[] = [(int)$t['id'], $t['payee'], $t['original_payee']]; $n++;
            }
        }
        $rule = null; $pattern = mb_strtolower(trim($pattern));
        if ($pattern !== '' && mb_strlen($pattern) >= 4) {
            $ex = one("SELECT id FROM rules WHERE user_id=? AND LOWER(pattern)=? AND match_type='contains'", [$u, $pattern]);
            if ($ex) { q('UPDATE rules SET rename_to=? WHERE id=?', [$name, $ex['id']]); $rule = ['id' => (int)$ex['id'], 'created' => false]; }
            else $rule = ['id' => insert('rules', ['user_id' => $u, 'match_type' => 'contains', 'pattern' => $pattern, 'rename_to' => $name, 'category_id' => null, 'tags' => null]), 'created' => true];
        }
        return ['updated' => $n, 'undo' => $undo, 'rule' => $rule];
    }

    public static function undo(int $u, array $items, ?int $ruleId): array {
        $n = 0; foreach ($items as $it) { if (!is_array($it) || count($it) < 3) continue; q('UPDATE transactions SET payee=?, original_payee=? WHERE id=? AND user_id=?', [(string)$it[1], $it[2] === null ? null : (string)$it[2], (int)$it[0], $u]); $n++; }
        if ($ruleId) q('DELETE FROM rules WHERE id=? AND user_id=?', [$ruleId, $u]);
        return ['restored' => $n];
    }
}
