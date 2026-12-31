<?php
/** Envío de correo con mail() de PHP (texto + adjunto opcional). Devuelve true si el servidor aceptó el mensaje. */
class Mailer {
    public static function valid(string $e): bool { return (bool)filter_var($e, FILTER_VALIDATE_EMAIL) && !preg_match('/[\r\n,;<>]/', $e); }
    public static function from(): string { $h = cfg('mail_from') ?: ('noreply@' . preg_replace('/^www\./', '', $_SERVER['SERVER_NAME'] ?? (gethostname() ?: 'localhost'))); return self::valid($h) ? $h : 'noreply@localhost'; }
    private static function enc(string $s): string { return '=?UTF-8?B?' . base64_encode($s) . '?='; }
    public static function send(array $to, string $subject, string $text, ?array $attach = null): bool {
        $to = array_values(array_filter($to, [self::class, 'valid'])); if (!$to) return false;
        if ($f = getenv('FP_MAIL_FILE')) { file_put_contents($f, 'TO: ' . implode(',', $to) . "\nSUBJECT: $subject\n\n$text\n---\n", FILE_APPEND); return true; } // modo prueba: escribe el correo en un archivo $b = 'fp' . bin2hex(random_bytes(8));
        $h = 'From: ' . self::enc('FinPlanner') . ' <' . self::from() . ">\r\nMIME-Version: 1.0\r\n"; $body = '';
        if ($attach) { $h .= "Content-Type: multipart/mixed; boundary=\"$b\"\r\n"; $body = "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($text)) . "--$b\r\nContent-Type: application/pdf; name=\"" . $attach[0] . "\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"" . $attach[0] . "\"\r\n\r\n" . chunk_split(base64_encode($attach[1])) . "--$b--\r\n"; }
        else { $h .= "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n"; $body = chunk_split(base64_encode($text)); }
        return @mail(implode(',', $to), self::enc($subject), $body, $h);
    }
}
