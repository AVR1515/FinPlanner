<?php
/** Informes programados: calcula cuándo toca enviar, genera el PDF y lo manda por correo. */
class Schedules {
    /** Última fecha (≤ hoy) en la que le tocaba salir a este envío. */
    public static function lastOccurrence(array $s, ?string $today = null): string {
        $t = strtotime($today ?? date('Y-m-d'));
        if ($s['frequency'] === 'weekly') { $dow = max(1, min(7, (int)$s['dow'])); $d = (int)date('N', $t); return date('Y-m-d', $t - (($d - $dow + 7) % 7) * 86400); }
        $dom = max(1, min(28, (int)$s['dom'])); $cur = date('Y-m-', $t) . str_pad((string)$dom, 2, '0', STR_PAD_LEFT); return $cur <= date('Y-m-d', $t) ? $cur : date('Y-m-', strtotime(date('Y-m-01', $t) . ' -1 month')) . str_pad((string)$dom, 2, '0', STR_PAD_LEFT);
    }
    public static function nextOccurrence(array $s): string {
        $t = strtotime(date('Y-m-d')); $last = self::lastOccurrence($s); if ($last > date('Y-m-d') ) return $last;
        $step = $s['frequency'] === 'weekly' ? '+7 days' : '+1 month'; $n = date('Y-m-d', strtotime($last . ' ' . $step)); if ($s['frequency'] === 'monthly') $n = date('Y-m-', strtotime($last . ' +1 month')) . str_pad((string)max(1, min(28, (int)$s['dom'])), 2, '0', STR_PAD_LEFT);
        return $n > date('Y-m-d') ? $n : date('Y-m-d', strtotime($n . ' ' . $step));
    }
    public static function isDue(array $s): bool {
        if (!(int)$s['active']) return false; $occ = self::lastOccurrence($s); if ($occ < substr((string)$s['created_at'], 0, 10)) return false;
        return empty($s['last_sent']) || $s['last_sent'] < $occ;
    }
    /** @return array{0:string,1:string,2:string,3:string} [nombre de archivo, PDF, asunto, texto] */
    public static function build(array $s): array {
        $u = (int)$s['user_id']; $name = trim((string)$s['name']) ?: 'Informe';
        $slug = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower(@iconv('UTF-8', 'ASCII//TRANSLIT', $name) ?: 'informe')), '-') ?: 'informe'; $date = date('Y-m-d'); $who = explode(' ', trim((string)val('SELECT name FROM users WHERE id=?', [$u])))[0];
        $cfg = null; $title = $name;
        if ($s['source'] === 'saved') { $row = one('SELECT * FROM saved_reports WHERE id=? AND user_id=?', [(int)$s['saved_id'], $u]); if (!$row) throw new ApiError('El informe guardado ya no existe'); $c = json_decode((string)$row['config'], true) ?: []; $cfg = $c['cfg'] ?? []; if (($c['view'] ?? '') === 'monthly') { $cfg = null; } }
        if ($cfg === null) { $month = $s['frequency'] === 'monthly' ? date('Y-m', strtotime(date('Y-m-01') . ' -1 month')) : date('Y-m'); $pdf = ReportPdf::summary($u, $month); $title = 'Resumen de ' . ReportPdf::monthName($month);
            $inc = (int)val('SELECT COALESCE(SUM(amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount>0', [$u, ...Reports::monthRange($month)]); $exp = (int)val('SELECT COALESCE(SUM(-amount),0) FROM (' . Reports::flatSql() . ') f WHERE date>=? AND date<=? AND amount<0', [$u, ...Reports::monthRange($month)]);
            $text = "Hola $who,\n\nAdjuntamos tu resumen de " . ReportPdf::monthName($month) . ".\n\n• Ingresos: " . ReportPdf::money($inc, true) . "\n• Gastos: " . ReportPdf::money($exp, true) . "\n• Ahorro: " . ReportPdf::money($inc - $exp, true) . "\n\nEl PDF trae el detalle por categoría, plan de gastos, metas y próximos pagos.\n\n— FinPlanner\n"; return ["finplanner-$slug-$date.pdf", $pdf, $title, $text]; }
        $pdf = ReportPdf::builder($u, $cfg, $name);
        return ["finplanner-$slug-$date.pdf", $pdf, $name, "Hola $who,\n\nAdjuntamos tu informe «$name» generado el " . date('d/m/Y') . ".\n\n— FinPlanner\n"];
    }
    /** Genera y envía; registra el resultado. Devuelve [enviado, mensaje]. */
    public static function send(array $s): array {
        $to = array_values(array_filter(array_map('trim', explode(',', (string)$s['recipients'])), [Mailer::class, 'valid'])); if (!$to) $to = [(string)val('SELECT email FROM users WHERE id=?', [(int)$s['user_id']])];
        try { [$file, $pdf, $subject, $text] = self::build($s); $ok = Mailer::send($to, 'FinPlanner: ' . $subject, $text, (int)$s['attach_pdf'] ? [$file, $pdf] : null); $msg = $ok ? 'Enviado a ' . implode(', ', $to) : 'El servidor no pudo enviar el correo (revisa mail() en tu hosting)'; }
        catch (Throwable $e) { $ok = false; $msg = $e instanceof ApiError ? $e->getMessage() : 'No se pudo generar el informe'; if (!($e instanceof ApiError)) error_log($e); }
        q('UPDATE report_schedules SET last_sent=?, last_status=? WHERE id=?', [$ok ? date('Y-m-d') : ($s['last_sent'] ?: null), ($ok ? '✓ ' : '✗ ') . date('d/m H:i') . ' · ' . mb_substr($msg, 0, 150), $s['id']]);
        return [$ok, $msg];
    }
    public static function runDue(?int $user = null): int {
        $n = 0; foreach (all('SELECT * FROM report_schedules WHERE active=1' . ($user ? ' AND user_id=' . (int)$user : '')) as $s) { if (!self::isDue($s)) continue; [$ok] = self::send($s); if ($ok) $n++; else q('UPDATE report_schedules SET last_sent=? WHERE id=?', [self::lastOccurrence($s), $s['id']]); } return $n;
    }
}
