<?php
// Uso: php api/tools/reset-password.php correo@ejemplo.com "nueva contraseña"
// Restablece la contraseña desde el servidor (si olvidaste la tuya) y cierra todas las sesiones abiertas.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../bootstrap.php';
[$self, $email, $pass] = $argv + [null, null, null];
if (!$email || !$pass || strlen($pass) < 8) { fwrite(STDERR, "Uso: php api/tools/reset-password.php correo \"contraseña de 8+ caracteres\"\n"); exit(1); }
$id = val('SELECT id FROM users WHERE email=?', [strtolower(trim($email))]);
if (!$id) { fwrite(STDERR, "No existe un usuario con ese correo.\n"); exit(1); }
q('UPDATE users SET password_hash=?, session_epoch=session_epoch+1 WHERE id=?', [password_hash($pass, PASSWORD_DEFAULT), $id]);
q('DELETE FROM login_attempts');
echo "Contraseña actualizada para $email. Si tienes verificación en dos pasos, sigue activa.\n";
