<?php
/** Informes en PDF: resumen mensual y cualquier informe del constructor. Todo se dibuja con Pdf (sin librerías). */
class ReportPdf {
    private Pdf $p; private float $y = 0; private string $foot; private int $pg = 1;
    private const M = 42.0; private const BOTTOM = 790.0; private const IND = '#4f46e5';
    private const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    private const PAL = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#84cc16', '#f97316', '#64748b', '#06b6d4'];
    public static function money(int $c, bool $round = false): string { $s = '$' . number_format(abs($c) / 100, $round ? 0 : 2); return $c < 0 ? '−' . $s : $s; }
    public static function monthName(string $ym): string { return ucfirst(self::MES[(int)substr($ym, 5, 2) - 1]) . ' ' . substr($ym, 0, 4); }
    private static function dmy(string $d): string { return substr($d, 8, 2) . '/' . substr($d, 5, 2) . '/' . substr($d, 0, 4); }

    private function begin(string $title, string $sub, string $who): void {
        $this->p = new Pdf($title); $this->foot = $who; $this->pg = 1; $p = $this->p;
        $p->rect(0, 0, Pdf::W, 92, self::IND); $p->text(self::M, 34, 'FinPlanner', 11, '#c7d2fe', true); $p->text(Pdf::W - self::M, 34, date('d/m/Y'), 10, '#c7d2fe', false, 'r');
        $p->text(self::M, 64, $p->fit($title, Pdf::W - 2 * self::M, 23, true), 23, '#ffffff', true); $p->text(self::M, 82, $sub, 10.5, '#e0e7ff'); $this->y = 116;
    }
    private function footer(): void { $p = $this->p; $p->line(self::M, 812, Pdf::W - self::M, 812); $p->text(self::M, 826, $this->foot, 8, '#9ca3af'); $p->text(Pdf::W - self::M, 826, 'Página ' . $this->pg, 8, '#9ca3af', false, 'r'); }
    private function ensure(float $h): void { if ($this->y + $h <= self::BOTTOM) return; $this->footer(); $this->p->addPage(); $this->pg++; $this->y = 50; }
    private function section(string $t, string $note = ''): void { $this->ensure(40); $p = $this->p; $p->text(self::M, $this->y + 12, $t, 13, '#111827', true); if ($note) $p->text(Pdf::W - self::M, $this->y + 12, $note, 8.5, '#9ca3af', false, 'r'); $p->line(self::M, $this->y + 19, Pdf::W - self::M, $this->y + 19, '#e5e7eb'); $this->y += 32; }
    private function kpis(array $k): void {
        $this->ensure(70); $p = $this->p; $n = count($k); $gap = 10; $w = (Pdf::W - 2 * self::M - $gap * ($n - 1)) / $n;
        foreach ($k as $i => [$l, $v, $s, $c]) { $x = self::M + $i * ($w + $gap); $p->rect($x, $this->y, $w, 58, '#f9fafb', '#e5e7eb'); $p->text($x + 10, $this->y + 16, $l, 8.5, '#6b7280'); $p->text($x + 10, $this->y + 36, $p->fit($v, $w - 16, 17, true), 17, $c ?: '#111827', true); if ($s) $p->text($x + 10, $this->y + 50, $p->fit($s, $w - 16, 7.5), 7.5, '#6b7280'); }
        $this->y += 74;
    }
    /** Barras horizontales; cada fila: [etiqueta, valor, valor de comparación|null, color, texto]. */
    private function bars(array $rows, ?string $legendA = null, ?string $legendB = null, ?float $scale = null): void {
        $p = $this->p; $mx = 1; foreach ($rows as $r) $mx = max($mx, abs($r[1]), abs($r[2] ?? 0)); if ($scale) $mx = $scale; $lw = 130; $vw = 74; $bw = Pdf::W - 2 * self::M - $lw - $vw - 8; $cmp = $legendB !== null;
        if ($legendA) { $this->ensure(18); $p->rect(self::M, $this->y, 8, 8, self::IND); $p->text(self::M + 12, $this->y + 7, $legendA, 8, '#6b7280'); if ($cmp) { $x = self::M + 24 + $p->width($legendA, 8); $p->rect($x, $this->y, 8, 8, '#cbd5e1'); $p->text($x + 12, $this->y + 7, $legendB, 8, '#6b7280'); } $this->y += 16; }
        foreach ($rows as $i => $r) { $h = $cmp ? 22 : 17; $this->ensure($h + 2); $y = $this->y; $c = $r[3] ?: self::PAL[$i % 10];
            $p->text(self::M, $y + 10, $p->fit($r[0], $lw - 8, 9), 9, '#374151'); $p->rect(self::M + $lw, $y + 1, max(1.5, $bw * abs($r[1]) / $mx), 9, $c);
            if ($cmp && $r[2] !== null) $p->rect(self::M + $lw, $y + 12, max(1.5, $bw * abs($r[2]) / $mx), 5, '#cbd5e1');
            $p->text(Pdf::W - self::M, $y + 10, $r[4] ?? self::money((int)$r[1]), 9, '#111827', true, 'r'); $this->y += $h; }
        $this->y += 8;
    }
    /** Columnas agrupadas: labels[], series [[nombre, color, valores[]]]. */
    private function columns(array $labels, array $series, float $h = 130): void {
        $this->ensure($h + 40); $p = $this->p; $x0 = self::M + 38; $w = Pdf::W - self::M - $x0; $top = $this->y + 6; $base = $top + $h; $mx = 1; foreach ($series as $s) foreach ($s[2] as $v) $mx = max($mx, $v);
        for ($i = 0; $i <= 3; $i++) { $yy = $base - $h * $i / 3; $p->line($x0, $yy, $x0 + $w, $yy, '#eef0f3'); $p->text($x0 - 5, $yy + 3, '$' . self::short($mx * $i / 3 / 100), 7, '#9ca3af', false, 'r'); }
        $n = count($labels); $gw = $w / max(1, $n); $bw = min(22, $gw * 0.7 / count($series));
        foreach ($labels as $i => $l) { $gx = $x0 + $gw * $i + ($gw - $bw * count($series)) / 2; foreach ($series as $k => $s) { $bh = $h * $s[2][$i] / $mx; $p->rect($gx + $k * $bw, $base - $bh, $bw - 1.5, $bh, $s[1]); } $p->text($x0 + $gw * $i + $gw / 2, $base + 12, $l, 7.5, '#6b7280', false, 'c'); }
        $lx = $x0; foreach ($series as $s) { $p->rect($lx, $base + 20, 8, 8, $s[1]); $p->text($lx + 12, $base + 27, $s[0], 8, '#6b7280'); $lx += 24 + $p->width($s[0], 8); }
        $this->y = $base + 40;
    }
    private static function short(float $v): string { return $v >= 1000 ? round($v / 1000, 1) . 'k' : (string)round($v); }
    private function table(array $head, array $rows, array $w, array $al): void {
        $p = $this->p; $tot = array_sum($w); $sc = (Pdf::W - 2 * self::M) / $tot; $w = array_map(fn($x) => $x * $sc, $w);
        $draw = function (array $cells, bool $hd) use ($p, $w, $al) { $x = self::M; foreach ($cells as $i => $c) { $c = (string)$c; $c = $p->fit($c, $w[$i] - 8, 8.5, $hd); $p->text($al[$i] === 'r' ? $x + $w[$i] - 4 : $x + 4, $this->y + 11, $c, 8.5, $hd ? '#6b7280' : '#111827', $hd, $al[$i] === 'r' ? 'r' : 'l'); $x += $w[$i]; } };
        $this->ensure(40); $p->rect(self::M, $this->y, Pdf::W - 2 * self::M, 17, '#f3f4f6'); $draw($head, true); $this->y += 17;
        foreach ($rows as $i => $r) { if ($this->y + 16 > self::BOTTOM) { $this->ensure(1000); $p->rect(self::M, $this->y, Pdf::W - 2 * self::M, 17, '#f3f4f6'); $draw($head, true); $this->y += 17; } $draw($r, false); $p->line(self::M, $this->y + 16, Pdf::W - self::M, $this->y + 16, '#f0f1f3', 0.4); $this->y += 16; }
        $this->y += 10;
    }
    private function bullets(array $lines): void { $p = $this->p; foreach ($lines as $t) { $this->ensure(30); $p->rect(self::M, $this->y + 3, 4, 4, self::IND); $this->y = $p->para(self::M + 12, $this->y + 9, Pdf::W - 2 * self::M - 12, $t, 9.5, '#374151') - 4; } $this->y += 6; }
    private function done(): string { $this->footer(); return $this->p->output(); }
    private static function pct(int $a, int $b): ?int { return $b != 0 ? (int)round(($a - $b) / abs($b) * 100) : null; }

    /** Resumen mensual completo de $month (YYYY-MM). */
    public static function summary(int $u, string $month): string {
        $r = new self; $name = (string)val('SELECT name FROM users WHERE id=?', [$u]); [$from, $to] = Reports::monthRange($month); $pm = date('Y-m', strtotime($from . ' -1 month')); [$pf, $pt] = Reports::monthRange($pm);
        $r->begin('Resumen de ' . self::monthName($month), 'Ingresos, gastos, plan y metas del mes', 'Preparado para ' . $name . ' · FinPlanner');
        $inc = (int)val('SELECT COALESCE(SUM(amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount>0', [$u, $from, $to]); $exp = (int)val('SELECT COALESCE(SUM(-amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount<0', [$u, $from, $to]);
        $pinc = (int)val('SELECT COALESCE(SUM(amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount>0', [$u, $pf, $pt]); $pexp = (int)val('SELECT COALESCE(SUM(-amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount<0', [$u, $pf, $pt]);
        $sav = $inc - $exp; $rate = $inc > 0 ? (int)round($sav / $inc * 100) : null; $dx = self::pct($exp, $pexp); $di = self::pct($inc, $pinc);
        $r->kpis([['Ingresos', self::money($inc, true), $di !== null ? ($di >= 0 ? '+' : '-') . abs($di) . '% vs. mes anterior' : '', '#15803d'], ['Gastos', self::money($exp, true), $dx !== null ? ($dx >= 0 ? '+' : '-') . abs($dx) . '% vs. mes anterior' : '', '#b91c1c'], ['Ahorro', self::money($sav, true), $rate !== null ? $rate . '% de tus ingresos' : '', $sav >= 0 ? '#15803d' : '#b91c1c'], ['Patrimonio', self::money(Finance::networth($u)['net'], true), 'hoy', null]]);
        // Hallazgos
        $names = []; foreach (Reports::categoryTree($u) as $c) $names[(int)$c['id']] = ['n' => $c['name'], 'c' => $c['color']]; $cur = Reports::spendByRoot($u, $from, $to); $prv = Reports::spendByRoot($u, $pf, $pt); arsort($cur);
        $f = []; if ($rate !== null) $f[] = $rate < 0 ? 'Gastaste ' . self::money(-$sav, true) . ' más de lo que ingresaste este mes.' : 'Ahorraste el ' . $rate . '% de tus ingresos' . ($rate >= 20 ? ': excelente.' : ($rate < 10 ? ', por debajo del 10% recomendado.' : '.'));
        if ($dx !== null && abs($dx) >= 5) $f[] = 'Tus gastos ' . ($dx > 0 ? 'subieron ' : 'bajaron ') . abs($dx) . '% frente a ' . self::monthName($pm) . ' (' . self::money($pexp, true) . ' a ' . self::money($exp, true) . ').';
        if ($cur) { $k = array_key_first($cur); if (isset($names[$k]) && $exp > 0) $f[] = $names[$k]['n'] . ' fue tu mayor gasto: ' . self::money($cur[$k], true) . ' (' . (int)round($cur[$k] / $exp * 100) . '% del total).'; }
        $best = null; foreach ($cur as $k => $v) { $d = $v - ($prv[$k] ?? 0); if (isset($names[$k]) && max($v, $prv[$k] ?? 0) >= 2500 && (!$best || abs($d) > abs($best[1]))) $best = [$k, $d]; } if ($best && abs($best[1]) >= 2500) $f[] = 'El mayor cambio: ' . $names[$best[0]]['n'] . ' ' . ($best[1] > 0 ? 'subió ' : 'bajó ') . self::money(abs($best[1]), true) . ' respecto al mes anterior.';
        $b = Reports::budgetFor($u, $month); $cats = array_values(array_filter($b['categories'], fn($c) => $c['budget'] > 0)); $over = array_values(array_filter($cats, fn($c) => $c['spent'] > $c['budget']));
        if ($cats) $f[] = count($over) ? count($over) . ' de ' . count($cats) . ' categorías superaron su presupuesto: ' . implode(', ', array_map(fn($c) => $c['name'], array_slice($over, 0, 4))) . '.' : 'Todas tus categorías con plan se mantuvieron dentro del presupuesto.';
        if ($f) { $r->section('Lo más importante'); $r->bullets($f); }
        // Dónde se fue el dinero
        if ($cur) { $r->section('A dónde se fue el dinero', 'vs. ' . self::monthName($pm)); $rows = []; $i = 0; foreach (array_slice($cur, 0, 10, true) as $k => $v) { $rows[] = [$names[$k]['n'] ?? 'Sin categoría', $v, (int)($prv[$k] ?? 0), self::PAL[$i++ % 10], self::money($v, true)]; } $r->bars($rows, self::monthName($month), self::monthName($pm)); }
        // Plan de gastos
        if ($cats) { $r->section('Plan de gastos'); $tb = array_sum(array_column($cats, 'budget')); $ts = array_sum(array_column($cats, 'spent')); usort($cats, fn($a, $c) => $c['spent'] <=> $a['spent']); $rows = array_map(fn($c) => [$c['name'], self::money((int)$c['budget'], true), self::money((int)$c['spent'], true), self::money((int)$c['budget'] - (int)$c['spent'], true), $c['budget'] ? (int)round($c['spent'] / $c['budget'] * 100) . '%' : ''], array_slice($cats, 0, 12)); $rows[] = ['Total', self::money($tb, true), self::money($ts, true), self::money($tb - $ts, true), $tb ? (int)round($ts / $tb * 100) . '%' : '']; $r->table(['Categoría', 'Plan', 'Gastado', 'Restante', 'Uso'], $rows, [3, 1.4, 1.4, 1.4, 0.9], ['l', 'r', 'r', 'r', 'r']); }
        // Evolución
        $m6 = Reports::monthly($u, 6); if (count($m6) >= 2) { $r->section('Últimos 6 meses'); $r->columns(array_map(fn($x) => ucfirst(mb_substr(self::MES[(int)substr($x['month'], 5, 2) - 1], 0, 3)), $m6), [['Ingresos', '#16a34a', array_map(fn($x) => (int)$x['income'], $m6)], ['Gastos', '#e11d48', array_map(fn($x) => (int)$x['expense'], $m6)]]); }
        // Metas
        $goals = all('SELECT name, target, current, target_date FROM goals WHERE user_id=? ORDER BY target_date IS NULL, target_date', [$u]); if ($goals) { $r->section('Metas'); $rows = []; foreach (array_slice($goals, 0, 8) as $g) $rows[] = [$g['name'], 'meta ' . ($g['target_date'] ? self::dmy($g['target_date']) : '—'), min(100, $g['target'] ? (int)round($g['current'] / $g['target'] * 100) : 0), '#6366f1', self::money((int)$g['current'], true) . ' de ' . self::money((int)$g['target'], true)]; $r->bars(array_map(fn($x) => [$x[0], $x[2], null, $x[3], $x[4]], $rows), null, null, 100); }
        // Próximos pagos
        $up = array_values(array_filter(Reports::upcoming($u, 14), fn($e) => $e['kind'] !== 'transfer' && $e['date'] >= date('Y-m-d'))); usort($up, fn($a, $c) => strcmp($a['date'], $c['date'])); if ($up) { $r->section('Próximos 14 días'); $r->table(['Fecha', 'Concepto', 'Monto'], array_map(fn($e) => [self::dmy($e['date']), $e['name'], ($e['kind'] === 'income' ? '+' : '−') . self::money((int)$e['amount'])], array_slice($up, 0, 10)), [1, 4, 1.4], ['l', 'l', 'r']); }
        return $r->done();
    }

    /** Resuelve un rango relativo del constructor a fechas. */
    public static function rangeDates(string $k): array {
        $n = time(); $y = (int)date('Y', $n); $m = (int)date('n', $n); $iso = fn($t) => date('Y-m-d', $t);
        return match ($k) { 'month' => [date('Y-m-01'), date('Y-m-d')], 'last_month' => [$iso(mktime(0, 0, 0, $m - 1, 1, $y)), $iso(mktime(0, 0, 0, $m, 0, $y))], 'quarter' => [$iso(mktime(0, 0, 0, intdiv($m - 1, 3) * 3 + 1, 1, $y)), date('Y-m-d')], 'ytd' => ["$y-01-01", date('Y-m-d')], 'last3' => [$iso(mktime(0, 0, 0, $m - 2, 1, $y)), date('Y-m-d')], 'last6' => [$iso(mktime(0, 0, 0, $m - 5, 1, $y)), date('Y-m-d')], 'last_year' => [($y - 1) . '-01-01', ($y - 1) . '-12-31'], 'all' => ['2000-01-01', date('Y-m-d')], default => [$iso(mktime(0, 0, 0, $m - 11, 1, $y)), date('Y-m-d')] };
    }

    /** Un informe del constructor (config guardada por la pantalla de Informes). */
    public static function builder(int $u, array $f, string $title = ''): string {
        $range = (string)($f['range'] ?? 'last12'); [$from, $to] = $range === 'custom' ? [(string)($f['from'] ?? date('Y-01-01')), (string)($f['to'] ?? date('Y-m-d'))] : self::rangeDates($range);
        $cmp = (string)($f['cmp'] ?? 'none'); $metric = in_array($f['metric'] ?? '', ['count', 'avg'], true) ? $f['metric'] : 'sum'; $flow = in_array($f['flow'] ?? '', ['income', 'both'], true) ? $f['flow'] : 'expense'; $group = (string)($f['group'] ?? 'category');
        $run = Reports::run($u, ['metric' => $metric, 'flow' => $flow, 'group' => $group, 'from' => $from, 'to' => $to, 'account_ids' => $f['account_ids'] ?? [], 'category_ids' => $f['category_ids'] ?? [], 'text' => $f['text'] ?? '', 'tags' => array_values(array_filter(array_map('trim', explode(',', (string)($f['tags'] ?? ''))))), 'min' => ($f['min'] ?? '') === '' ? '' : (int)round((float)$f['min'] * 100), 'max' => ($f['max'] ?? '') === '' ? '' : (int)round((float)$f['max'] * 100), 'include_transfers' => !empty($f['include_transfers']), ...($cmp !== 'none' ? ['compare' => true, 'compare_mode' => $cmp, 'compare_from' => $f['cfrom'] ?? '', 'compare_to' => $f['cto'] ?? ''] : [])]);
        $grpName = ['category' => 'Categoría', 'subcategory' => 'Subcategoría', 'payee' => 'Comercio', 'account' => 'Cuenta', 'tag' => 'Etiqueta', 'month' => 'Mes', 'quarter' => 'Trimestre', 'year' => 'Año'][$group] ?? 'Grupo';
        $mname = $metric === 'count' ? 'Transacciones' : ($metric === 'avg' ? 'Promedio por transacción' : ($flow === 'income' ? 'Ingresos' : ($flow === 'both' ? 'Neto' : 'Gastos')));
        $fm = fn(int $v) => $metric === 'count' ? (string)$v : self::money($v, abs($v) >= 10000); $who = (string)val('SELECT name FROM users WHERE id=?', [$u]);
        $title = $title ?: ($mname . ' por ' . mb_strtolower($grpName)); $r = new self; $r->begin($title, self::dmy($from) . ' – ' . self::dmy($to) . ($cmp !== 'none' && !empty($run['prev']) ? '  ·  comparado con ' . self::dmy($run['prev']['from']) . ' – ' . self::dmy($run['prev']['to']) : ''), 'Preparado para ' . $who . ' · FinPlanner');
        $prev = $run['prev'] ?? null; $months = max(1, count($run['months'])); $rows = array_values(array_filter($run['rows'], fn($x) => $x['value'] != 0)); $time = in_array($group, ['month', 'quarter', 'year'], true);
        if (!$time) usort($rows, fn($a, $b) => abs($b['value']) <=> abs($a['value']));
        $pd = $prev ? self::pct((int)$run['metric_total'], (int)$prev['metric_total']) : null;
        $r->kpis([[$mname, $fm((int)$run['metric_total']), $pd !== null ? ($pd >= 0 ? '+' : '-') . abs($pd) . '% vs. comparación' : '', null], ['Transacciones', (string)$run['totals']['count'], $prev ? 'antes: ' . $prev['totals']['count'] : '', null], [$metric === 'sum' ? 'Promedio mensual' : 'Total en dólares', self::money($metric === 'sum' ? (int)round($run['metric_total'] / $months) : (int)($flow === 'income' ? $run['totals']['income'] : ($flow === 'both' ? $run['totals']['net'] : $run['totals']['expense'])), true), '', null], ['Mayor grupo', $rows ? $rows[0]['label'] : '—', $rows ? $fm((int)$rows[0]['value']) : '', null]]);
        // Hallazgos básicos
        $f2 = []; $sum = array_sum(array_map(fn($x) => abs($x['value']), $rows)) ?: 1;
        if ($rows && !$time && $metric === 'sum') { $f2[] = $rows[0]['label'] . ' es lo más grande: ' . $fm((int)$rows[0]['value']) . ' (' . (int)round(abs($rows[0]['value']) / $sum * 100) . '% del total).'; $acc = 0; $n = 0; foreach ($rows as $x) { $acc += abs($x['value']); $n++; if ($acc / $sum >= 0.8) break; } if (count($rows) >= 5) $f2[] = $n . ' de ' . count($rows) . ' grupos explican el 80% del total.'; }
        if ($prev && $metric === 'sum') { $pv = $prev['values']; $bd = null; foreach ($rows as $x) { $d = abs($x['value']) - abs($pv[$x['key']] ?? 0); if (max(abs($x['value']), abs($pv[$x['key']] ?? 0)) >= 2500 && (!$bd || abs($d) > abs($bd[1]))) $bd = [$x['label'], $d]; } if ($bd) $f2[] = 'Mayor cambio frente a la comparación: ' . $bd[0] . ' ' . ($bd[1] > 0 ? 'subió ' : 'bajó ') . self::money(abs($bd[1]), true) . '.'; }
        if ($f2) { $r->section('Hallazgos'); $r->bullets($f2); }
        if (!$rows) { $r->section('Sin datos'); $r->bullets(['No hay transacciones con esta configuración en el período elegido.']); return $r->done(); }
        $r->section($mname . ' por ' . mb_strtolower($grpName)); $show = array_slice($rows, 0, min(15, max(5, (int)($f['top'] ?? 10)))); $pvm = $prev ? array_column($prev['rows'], 'value', 'key') : [];
        $r->bars(array_map(fn($x) => [$x['label'], $x['value'], $prev ? ($pvm[$x['key']] ?? 0) : null, $x['color'] && !in_array(strtolower($x['color']), ['#94a3b8', '#9ca3af'], true) ? $x['color'] : null, $fm((int)$x['value'])], $show), $prev ? 'Actual' : null, $prev ? 'Comparación' : null);
        if (!$time && count($run['timeline']) >= 2) { $key = $flow === 'income' ? 'income' : ($flow === 'both' ? null : 'expense'); $r->section('Evolución mensual'); $tl = $run['timeline']; $r->columns(array_map(fn($t) => substr($t['period'], 5, 2) . '/' . substr($t['period'], 2, 2), $tl), [[$flow === 'both' ? 'Neto' : $mname, self::IND, array_map(fn($t) => max(0, $key ? (int)$t[$key] : (int)($t['income'] - $t['expense'])), $tl)]]); }
        $tot = array_sum(array_map(fn($x) => $x['value'], $rows)) ?: 1; $head = [$grpName, 'Transacc.', $mname, '%']; $w = [3, 1, 1.5, 0.8]; $al = ['l', 'r', 'r', 'r']; if ($prev) { array_push($head, 'Comparación', 'Dif.'); array_push($w, 1.5, 1.4); array_push($al, 'r', 'r'); }
        $r->section('Detalle'); $r->table($head, array_map(function ($x) use ($fm, $tot, $metric, $prev, $pvm) { $row = [$x['label'], (string)$x['count'], $fm((int)$x['value']), $metric === 'sum' ? number_format($x['value'] / $tot * 100, 1) . '%' : '']; if ($prev) { $pv = (int)($pvm[$x['key']] ?? 0); $row[] = $fm($pv); $d = (int)$x['value'] - $pv; $row[] = ($d >= 0 ? '+' : '−') . $fm(abs($d)); } return $row; }, array_slice($rows, 0, 40)), $w, $al);
        return $r->done();
    }
}
