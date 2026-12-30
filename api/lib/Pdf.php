<?php
/** Generador de PDF mínimo (sin librerías): páginas A4, texto Helvetica, rectángulos, líneas y polilíneas. Coordenadas desde arriba-izquierda en puntos. */
class Pdf {
    public const W = 595.28, H = 841.89;
    private const WR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
    private const WB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
    private array $pages = []; private string $cur = ''; private array $meta;
    public function __construct(string $title = '', string $author = 'FinPlanner') { $this->meta = ['title' => $title, 'author' => $author]; $this->addPage(); }
    public function addPage(): void { if ($this->cur !== '' || $this->pages) $this->pages[] = $this->cur; $this->cur = ''; }
    public function pageCount(): int { return count($this->pages) + 1; }
    private static function enc(string $s): string { $c = @iconv('UTF-8', 'Windows-1252//TRANSLIT//IGNORE', $s); return $c === false ? preg_replace('/[^\x20-\x7e]/', '?', $s) : $c; }
    private static function esc(string $s): string { return str_replace(['\\', '(', ')', "\r"], ['\\\\', '\\(', '\\)', ''], self::enc($s)); }
    private static function rgb(string $hex): string { $h = ltrim($hex, '#'); if (strlen($h) === 3) $h = $h[0] . $h[0] . $h[1] . $h[1] . $h[2] . $h[2]; if (!preg_match('/^[0-9a-f]{6}$/i', $h)) $h = '000000'; return sprintf('%.3f %.3f %.3f', hexdec(substr($h, 0, 2)) / 255, hexdec(substr($h, 2, 2)) / 255, hexdec(substr($h, 4, 2)) / 255); }
    public function width(string $s, float $size, bool $bold = false): float { $t = $bold ? self::WB : self::WR; $w = 0; foreach (str_split(self::enc($s)) as $ch) { $o = ord($ch); $w += ($o >= 32 && $o <= 126) ? $t[$o - 32] : 556; } return $w * $size / 1000; }
    public function text(float $x, float $y, string $s, float $size = 10, string $color = '#111827', bool $bold = false, string $align = 'l'): void {
        if ($s === '') return; $w = $this->width($s, $size, $bold); if ($align === 'r') $x -= $w; elseif ($align === 'c') $x -= $w / 2;
        $this->cur .= sprintf("BT /%s %.2f Tf %s rg %.2f %.2f Td (%s) Tj ET\n", $bold ? 'F2' : 'F1', $size, self::rgb($color), $x, self::H - $y, self::esc($s));
    }
    /** Recorta con «…» para que quepa en $max puntos. */
    public function fit(string $s, float $max, float $size, bool $bold = false): string { if ($this->width($s, $size, $bold) <= $max) return $s; while (mb_strlen($s) > 1 && $this->width($s . '…', $size, $bold) > $max) $s = mb_substr($s, 0, -1); return rtrim($s) . '…'; }
    /** Texto con saltos de línea automáticos; devuelve la y final. */
    public function para(float $x, float $y, float $maxW, string $s, float $size = 10, string $color = '#374151', float $lead = 0): float {
        $lead = $lead ?: $size * 1.4; $line = '';
        foreach (preg_split('/\s+/', trim($s)) as $w) { $t = $line === '' ? $w : $line . ' ' . $w; if ($this->width($t, $size) > $maxW && $line !== '') { $this->text($x, $y, $line, $size, $color); $y += $lead; $line = $w; } else $line = $t; }
        if ($line !== '') { $this->text($x, $y, $line, $size, $color); $y += $lead; } return $y;
    }
    public function rect(float $x, float $y, float $w, float $h, ?string $fill = null, ?string $stroke = null, float $lw = 0.6): void {
        if ($w <= 0 || $h <= 0) return; $op = ($fill && $stroke) ? 'B' : ($fill ? 'f' : 'S'); $s = '';
        if ($fill) $s .= self::rgb($fill) . ' rg '; if ($stroke) $s .= self::rgb($stroke) . ' RG ' . $lw . ' w ';
        $this->cur .= sprintf("%s%.2f %.2f %.2f %.2f re %s\n", $s, $x, self::H - $y - $h, $w, $h, $op);
    }
    public function line(float $x1, float $y1, float $x2, float $y2, string $color = '#e5e7eb', float $lw = 0.6): void { $this->cur .= sprintf("%s RG %.2f w %.2f %.2f m %.2f %.2f l S\n", self::rgb($color), $lw, $x1, self::H - $y1, $x2, self::H - $y2); }
    public function poly(array $pts, string $color, float $lw = 1.6): void { if (count($pts) < 2) return; $d = ''; foreach ($pts as $i => [$x, $y]) $d .= sprintf('%.2f %.2f %s ', $x, self::H - $y, $i ? 'l' : 'm'); $this->cur .= sprintf("%s RG %.2f w 1 J 1 j %sS\n", self::rgb($color), $lw, $d); }
    public function output(): string {
        $pages = [...$this->pages, $this->cur]; $n = count($pages); $objs = []; // 1 catalog, 2 pages, 3 F1, 4 F2, 5 info, then page/content pairs
        $objs[1] = '<< /Type /Catalog /Pages 2 0 R >>'; $kids = []; for ($i = 0; $i < $n; $i++) $kids[] = (6 + $i * 2) . ' 0 R'; $objs[2] = '<< /Type /Pages /Kids [' . implode(' ', $kids) . "] /Count $n >>";
        $objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'; $objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
        $objs[5] = '<< /Title (' . self::esc($this->meta['title']) . ') /Author (' . self::esc($this->meta['author']) . ') /Producer (FinPlanner) /CreationDate (D:' . date('YmdHis') . ') >>';
        foreach ($pages as $i => $c) { $po = 6 + $i * 2; $objs[$po] = sprintf('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2f %.2f] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>', self::W, self::H, $po + 1); $objs[$po + 1] = "<< /Length " . strlen($c) . " >>\nstream\n" . $c . "endstream"; }
        $out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"; $off = []; ksort($objs); foreach ($objs as $k => $o) { $off[$k] = strlen($out); $out .= "$k 0 obj\n$o\nendobj\n"; }
        $x = strlen($out); $cnt = count($objs) + 1; $out .= "xref\n0 $cnt\n0000000000 65535 f \n"; foreach ($off as $o) $out .= sprintf("%010d 00000 n \n", $o);
        return $out . "trailer\n<< /Size $cnt /Root 1 0 R /Info 5 0 R >>\nstartxref\n$x\n%%EOF\n";
    }
}
