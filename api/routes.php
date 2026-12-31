<?php
$r = new Router();

// ---------- Auth ----------
$r->get('/auth/me', function () {
    startSession();
    $u = !empty($_SESSION['uid']) ? one('SELECT id,email,name,settings,totp_enabled FROM users WHERE id=?', [$_SESSION['uid']]) : null;
    $hh = null;
    if ($u) { $own = json_decode($u['settings'] ?: '{}', true) ?: []; $h = household((int)$u['id']);
        if ($h['owner'] !== (int)$u['id']) { $base = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$h['owner']]) ?: '{}', true) ?: []; unset($base['credit_score'], $base['credit_score_date']); $own = array_merge($base, $own); }
        $u['settings'] = $own ?: new stdClass(); $hh = ['role' => $h['role'], 'owner_name' => (string)val('SELECT name FROM users WHERE id=?', [$h['owner']]), 'is_owner' => $h['owner'] === (int)$u['id']]; }
    return ['user' => $u, 'household' => $hh, 'csrf' => $_SESSION['csrf'], 'registration' => (int)val('SELECT COUNT(*) FROM users') === 0];
});
$r->post('/auth/register', function () {
    startSession();
    $inv = null; $itok = (string)inp('invite');
    if ($itok !== '') { $inv = preg_match('/^[A-Za-z0-9_-]{40,50}$/', $itok) ? one('SELECT * FROM household_invites WHERE token_hash=?', [hash('sha256', $itok)]) : null; if (!$inv || $inv['used_by'] || $inv['expires_at'] < gmdate('Y-m-d\TH:i:s')) throw new ApiError('Esta invitación no es válida o ya venció. Pide una nueva.', 410); }
    elseif ((int)val('SELECT COUNT(*) FROM users') > 0) throw new ApiError('Esta instalación es personal: el registro está cerrado', 403);
    $email = strtolower(trim((string)inp('email'))); $name = trim((string)inp('name')); $pw = (string)inp('password');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw new ApiError('Correo inválido');
    if (strlen($pw) < 8) throw new ApiError('La contraseña debe tener al menos 8 caracteres');
    if (one('SELECT id FROM users WHERE email=?', [$email])) throw new ApiError('Ese correo ya está registrado');
    $id = insert('users', ['email' => $email, 'name' => $name ?: explode('@', $email)[0], 'password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'settings' => '{}', 'created_at' => now()]);
    if ($inv) { insert('household_members', ['owner_id' => (int)$inv['owner_id'], 'user_id' => $id, 'role' => $inv['role'], 'created_at' => now()]); q('UPDATE household_invites SET used_by=? WHERE id=?', [$id, $inv['id']]); }
    else Finance::seedCategories($id);
    session_regenerate_id(true); startLogin($id);
    return ['ok' => true, 'csrf' => $_SESSION['csrf']];
});
/** Dirección pública del sitio para los enlaces de los correos (configúrala con base_url / FP_BASE_URL). */
function baseUrl(): string {
    $c = getenv('FP_BASE_URL') ?: cfg('base_url'); if ($c) return rtrim((string)$c, '/');
    $https = !empty($_SERVER['HTTPS']) || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'; $h = preg_replace('/[^A-Za-z0-9.:\-\[\]]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
    return ($https ? 'https://' : 'http://') . $h;
}
/** Olvidé mi contraseña: manda un enlace de un solo uso (1 hora). Siempre responde igual para no revelar qué correos existen. */
$r->post('/auth/forgot', function () {
    $email = strtolower(trim((string)inp('email'))); $ip = $_SERVER['REMOTE_ADDR'] ?? ''; $out = ['ok' => true, 'message' => 'Si ese correo tiene cuenta, te enviamos un enlace para restablecer la contraseña. Revisa también el spam.'];
    if (!Mailer::valid($email)) return $out; $since = date('Y-m-d H:i:s', time() - 3600);
    if ((int)val('SELECT COUNT(*) FROM password_resets WHERE ip=? AND created_at>?', [$ip, $since]) >= 6) throw new ApiError('Demasiadas solicitudes. Espera una hora.', 429);
    $u = one('SELECT id, name FROM users WHERE email=?', [$email]); if (!$u) { insert('password_resets', ['user_id' => 0, 'token_hash' => hash('sha256', random_bytes(8)), 'ip' => $ip, 'expires_at' => $since, 'created_at' => now()]); return $out; }
    if ((int)val('SELECT COUNT(*) FROM password_resets WHERE user_id=? AND created_at>?', [$u['id'], $since]) >= 3) return $out;
    $tok = bin2hex(random_bytes(32)); insert('password_resets', ['user_id' => $u['id'], 'token_hash' => hash('sha256', $tok), 'ip' => $ip, 'expires_at' => date('Y-m-d H:i:s', time() + 3600), 'created_at' => now()]);
    Mailer::send([$email], 'Restablece tu contraseña de FinPlanner', "Hola " . ($u['name'] ?: '') . ",\n\nRecibimos una solicitud para restablecer tu contraseña. Abre este enlace (vale 1 hora y solo se usa una vez):\n\n" . baseUrl() . "/#/reset/$tok\n\nSi no fuiste tú, ignora este correo: tu contraseña no cambia.\n\n— FinPlanner");
    return $out;
});
$r->get('/auth/reset-check', function () { $t = (string)($_GET['token'] ?? ''); $ok = (bool)one('SELECT id FROM password_resets WHERE token_hash=? AND expires_at>? AND user_id>0', [hash('sha256', $t), date('Y-m-d H:i:s')]); return ['valid' => $ok]; });
$r->post('/auth/reset', function () {
    $ip = $_SERVER['REMOTE_ADDR'] ?? ''; q('DELETE FROM login_attempts WHERE at<?', [time() - 900]); if ((int)val('SELECT COUNT(*) FROM login_attempts WHERE ip=?', [$ip]) >= 8) throw new ApiError('Demasiados intentos. Espera 15 minutos.', 429);
    $row = one('SELECT * FROM password_resets WHERE token_hash=? AND expires_at>? AND user_id>0', [hash('sha256', (string)inp('token')), date('Y-m-d H:i:s')]);
    if (!$row) { q('INSERT INTO login_attempts (ip, at) VALUES (?, ?)', [$ip, time()]); throw new ApiError('El enlace no es válido o ya venció. Pide uno nuevo.', 400); }
    $pw = (string)inp('password'); if (strlen($pw) < 8) throw new ApiError('La contraseña debe tener al menos 8 caracteres');
    q('UPDATE users SET password_hash=?, session_epoch=session_epoch+1 WHERE id=?', [password_hash($pw, PASSWORD_DEFAULT), $row['user_id']]); q('DELETE FROM password_resets WHERE user_id=?', [$row['user_id']]);
    return ['ok' => true];
});
$r->post('/auth/login', function () {
    startSession();
    $ip = $_SERVER['REMOTE_ADDR'] ?? '?';
    q('DELETE FROM login_attempts WHERE at<?', [time() - 900]);
    if ((int)val('SELECT COUNT(*) FROM login_attempts WHERE ip=?', [$ip]) >= 8) throw new ApiError('Demasiados intentos. Espera 15 minutos.', 429);
    $u = one('SELECT * FROM users WHERE email=?', [strtolower(trim((string)inp('email')))]);
    if (!$u || !password_verify((string)inp('password'), $u['password_hash'])) { insert('login_attempts', ['ip' => $ip, 'at' => time()]); throw new ApiError('Correo o contraseña incorrectos', 401); }
    if ((int)$u['totp_enabled']) { session_regenerate_id(true); unset($_SESSION['uid']); $_SESSION['pending'] = ['uid' => (int)$u['id'], 'exp' => time() + 300]; return ['ok' => true, 'need_2fa' => true, 'csrf' => $_SESSION['csrf']]; }
    session_regenerate_id(true); $nd = startLogin((int)$u['id']);
    return ['ok' => true, 'csrf' => $_SESSION['csrf'], 'new_device' => $nd];
});
/** Segundo factor: código TOTP o código de recuperación de un solo uso. */
function checkSecondFactor(array $u, string $code): bool {
    $code = trim($code); $secret = decryptSecret((string)$u['totp_secret']);
    if (preg_match('/^\d{6}$/', preg_replace('/\s/', '', $code))) {
        $c = Totp::verify($secret, $code, (int)$u['totp_last']); if ($c === null) return false;
        q('UPDATE users SET totp_last=? WHERE id=?', [$c, $u['id']]); return true;
    }
    $h = hash('sha256', strtolower(preg_replace('/[^a-z0-9]/i', '', $code))); $list = json_decode((string)$u['recovery_codes'] ?: '[]', true) ?: [];
    $i = array_search($h, $list, true); if ($i === false) return false;
    unset($list[$i]); q('UPDATE users SET recovery_codes=? WHERE id=?', [json_encode(array_values($list)), $u['id']]); return true;
}
$r->post('/auth/2fa', function () {
    startSession(); $p = $_SESSION['pending'] ?? null; if (!$p || $p['exp'] < time()) { unset($_SESSION['pending']); throw new ApiError('La verificación expiró. Inicia sesión de nuevo.', 401); }
    $ip = $_SERVER['REMOTE_ADDR'] ?? '?'; q('DELETE FROM login_attempts WHERE at<?', [time() - 900]);
    if ((int)val('SELECT COUNT(*) FROM login_attempts WHERE ip=?', [$ip]) >= 8) throw new ApiError('Demasiados intentos. Espera 15 minutos.', 429);
    $u = one('SELECT * FROM users WHERE id=?', [$p['uid']]);
    if (!$u || !checkSecondFactor($u, (string)inp('code'))) { insert('login_attempts', ['ip' => $ip, 'at' => time()]); throw new ApiError('Código incorrecto', 401); }
    unset($_SESSION['pending']); session_regenerate_id(true); startLogin((int)$u['id']);
    return ['ok' => true, 'csrf' => $_SESSION['csrf']];
});
$r->post('/auth/2fa/setup', function () {
    $u = one('SELECT * FROM users WHERE id=?', [actorId()]); if ((int)$u['totp_enabled']) throw new ApiError('La verificación en dos pasos ya está activa');
    $s = Totp::newSecret(); q('UPDATE users SET totp_secret=?, totp_last=0 WHERE id=?', [encryptSecret($s), $u['id']]);
    return ['secret' => $s, 'uri' => Totp::uri($s, $u['email'])];
});
$r->post('/auth/2fa/enable', function () {
    $u = one('SELECT * FROM users WHERE id=?', [actorId()]); if (!$u['totp_secret']) throw new ApiError('Inicia la configuración primero');
    $c = Totp::verify(decryptSecret($u['totp_secret']), (string)inp('code')); if ($c === null) throw new ApiError('Código incorrecto');
    $codes = []; for ($i = 0; $i < 8; $i++) $codes[] = strtolower(bin2hex(random_bytes(2)) . '-' . bin2hex(random_bytes(2)));
    q('UPDATE users SET totp_enabled=1, totp_last=?, recovery_codes=? WHERE id=?', [$c, json_encode(array_map(fn($x) => hash('sha256', str_replace('-', '', $x)), $codes)), $u['id']]);
    return ['ok' => true, 'recovery_codes' => $codes];
});
$r->post('/auth/2fa/disable', function () {
    $u = one('SELECT * FROM users WHERE id=?', [actorId()]);
    if (!password_verify((string)inp('password'), $u['password_hash'])) throw new ApiError('Contraseña incorrecta');
    if ((int)$u['totp_enabled'] && !checkSecondFactor($u, (string)inp('code'))) throw new ApiError('Código incorrecto');
    q('UPDATE users SET totp_enabled=0, totp_secret=NULL, recovery_codes=NULL, totp_last=0 WHERE id=?', [$u['id']]); return ['ok' => true];
});
$r->get('/auth/sessions', fn() => all('SELECT id, at, ip, ua, new_device FROM login_log WHERE user_id=? ORDER BY id DESC LIMIT 15', [actorId()]));
$r->post('/auth/logout-all', function () { $u = actorId(); q('UPDATE users SET session_epoch=session_epoch+1 WHERE id=?', [$u]); $_SESSION = []; session_destroy(); return ['ok' => true]; });
$r->post('/auth/logout', function () { startSession(); session_destroy(); return ['ok' => true]; });
$r->post('/auth/password', function () {
    $u = one('SELECT * FROM users WHERE id=?', [actorId()]);
    if (!password_verify((string)inp('current'), $u['password_hash'])) throw new ApiError('Contraseña actual incorrecta');
    if (strlen((string)inp('new')) < 8) throw new ApiError('La nueva contraseña debe tener al menos 8 caracteres');
    q('UPDATE users SET password_hash=?, session_epoch=session_epoch+1 WHERE id=?', [password_hash((string)inp('new'), PASSWORD_DEFAULT), $u['id']]); $_SESSION['epoch'] = (int)val('SELECT session_epoch FROM users WHERE id=?', [$u['id']]); return ['ok' => true, 'signed_out_others' => true];
});
$r->put('/settings', function () {
    $u = actorId(); $cur = json_decode(val('SELECT settings FROM users WHERE id=?', [$u]) ?: '{}', true) ?: [];
    $new = array_merge($cur, array_intersect_key(body(), array_flip(['currency', 'date_format', 'week_start', 'theme', 'name_display', 'dashboard', 'credit_score', 'credit_score_date', 'show_accounts_panel', 'tour_done', 'alloc_targets'])));
    q('UPDATE users SET settings=? WHERE id=?', [json_encode($new), $u]);
    if (isset(body()['name'])) q('UPDATE users SET name=? WHERE id=?', [trim(body()['name']), $u]);
    return ['ok' => true, 'settings' => $new];
});

// ---------- Generic CRUD ----------
function crud(Router $r, string $path, string $table, array $fields, string $order = 'id', array $extra = []): void {
    $cast = function (array $b) use ($fields) {
        $o = [];
        foreach ($fields as $f => $t) { if (!array_key_exists($f, $b)) continue; $v = $b[$f];
            $o[$f] = $v === '' || $v === null ? ($t === 's!' ? '' : null) : match ($t) { 'i', 'm' => (int)$v, 'f' => (float)$v, 'b' => $v ? 1 : 0, default => (string)$v }; }
        return $o;
    };
    $r->get($path, fn() => all("SELECT * FROM $table WHERE user_id=? ORDER BY $order", [uid()]));
    $r->post($path, function () use ($table, $cast, $extra) { $d = $cast(body()); $d['user_id'] = uid(); if ($extra['created'] ?? false) $d['created_at'] = now(); $id = insert($table, $d); return one("SELECT * FROM $table WHERE id=?", [$id]); });
    $r->put("$path/{id}", function ($p) use ($table, $cast) {
        $u = uid(); if (!one("SELECT id FROM $table WHERE id=? AND user_id=?", [$p['id'], $u])) throw new ApiError('No encontrado', 404);
        $d = $cast(body()); if ($d) q("UPDATE $table SET " . implode(',', array_map(fn($k) => "$k=?", array_keys($d))) . ' WHERE id=?', [...array_values($d), $p['id']]);
        return one("SELECT * FROM $table WHERE id=?", [$p['id']]);
    });
    $r->delete("$path/{id}", function ($p) use ($table) { $u = uid(); q("DELETE FROM $table WHERE id=? AND user_id=?", [$p['id'], $u]); return ['ok' => true]; });
}
crud($r, '/rules', 'rules', ['match_type' => 's', 'pattern' => 's', 'rename_to' => 's', 'category_id' => 'i', 'tags' => 's']);
$r->get('/goals/{id}/contributions', function ($p) { $u = uid(); return all('SELECT id, date, amount, note FROM goal_contrib WHERE user_id=? AND goal_id=? ORDER BY date DESC, id DESC', [$u, (int)$p['id']]); });
$r->post('/goals/{id}/contributions', function ($p) {
    $u = uid(); $b = body(); $g = one('SELECT * FROM goals WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$g) throw new ApiError('No encontrada', 404);
    $amt = (int)($b['amount'] ?? 0); if ($amt === 0) throw new ApiError('Monto requerido'); $date = preg_match('/^\d{4}-\d{2}-\d{2}$/', $b['date'] ?? '') ? $b['date'] : date('Y-m-d');
    $id = insert('goal_contrib', ['user_id' => $u, 'goal_id' => (int)$g['id'], 'date' => $date, 'amount' => $amt, 'note' => mb_substr((string)($b['note'] ?? ''), 0, 200), 'created_at' => now()]);
    q('UPDATE goals SET current=current+? WHERE id=?', [$amt, $g['id']]); return ['id' => $id];
});
$r->delete('/goal-contributions/{id}', function ($p) { $u = uid(); $c = one('SELECT * FROM goal_contrib WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$c) throw new ApiError('No encontrada', 404); q('UPDATE goals SET current=current-? WHERE id=? AND user_id=?', [$c['amount'], $c['goal_id'], $u]); q('DELETE FROM goal_contrib WHERE id=?', [$c['id']]); return ['ok' => true]; });
crud($r, '/goals', 'goals', ['name' => 's', 'kind' => 's', 'target' => 'm', 'current' => 'm', 'account_id' => 'i', 'target_date' => 's', 'monthly' => 'm', 'color' => 's'], 'id', ['created' => true]);
crud($r, '/recurring', 'recurring', ['kind' => 's', 'name' => 's', 'amount' => 'm', 'frequency' => 's', 'next_date' => 's', 'account_id' => 'i', 'category_id' => 'i', 'autopay' => 'b', 'active' => 'b'], 'next_date');
crud($r, '/refunds', 'refunds', ['name' => 's', 'amount' => 'm', 'expected_date' => 's', 'account_id' => 'i', 'status' => 's', 'note' => 's'], 'expected_date');
crud($r, '/credit-scores', 'credit_scores', ['date' => 's', 'score' => 'i', 'source' => 's'], 'date');
crud($r, '/watchlist', 'watchlist', ['symbol' => 's', 'name' => 's', 'price' => 'm', 'prev_close' => 'm', 'target_price' => 'm', 'note' => 's'], 'symbol');
crud($r, '/securities', 'securities', ['symbol' => 's', 'name' => 's', 'type' => 's', 'price' => 'm', 'price_date' => 's'], 'symbol');
crud($r, '/categories', 'categories', ['name' => 's', 'parent_id' => 'i', 'kind' => 's', 'color' => 's', 'budget_type' => 's', 'rollover' => 'i'], 'name');
$r->delete('/categories/{id}', function ($p) { $u = uid(); q('UPDATE transactions SET category_id=NULL WHERE user_id=? AND category_id=?', [$u, $p['id']]); q('UPDATE categories SET parent_id=NULL WHERE user_id=? AND parent_id=?', [$u, $p['id']]); q('DELETE FROM budgets WHERE user_id=? AND category_id=?', [$u, $p['id']]); q('DELETE FROM categories WHERE id=? AND user_id=?', [$p['id'], $u]); return ['ok' => true]; });

// ---------- Bootstrap ----------
$r->get('/bootstrap', function () {
    $u = uid();
    return ['accounts' => Finance::balances($u), 'categories' => all('SELECT * FROM categories WHERE user_id=? ORDER BY name', [$u]), 'networth' => Finance::networth($u)];
});

// ---------- Accounts ----------
$acctFields = ['name', 'type', 'institution', 'currency', 'closed', 'hidden', 'notes', 'credit_limit', 'apr', 'due_day'];
$r->get('/accounts/insights', function () {
    $u = uid(); $accts = Finance::balances($u); $today = date('Y-m-d'); $out = [];
    $months = []; for ($i = 11; $i >= 0; $i--) $months[] = date('Y-m-t', strtotime(date('Y-m-01') . " -$i months"));
    foreach ($accts as $a) {
        $id = (int)$a['id']; $bal = (int)$a['balance'];
        $tx = all('SELECT date, amount FROM transactions WHERE user_id=? AND account_id=? AND date>? ORDER BY date DESC', [$u, $id, $months[0]]);
        $series = []; foreach ($months as $m) { $after = 0; foreach ($tx as $t) if ($t['date'] > $m) $after += (int)$t['amount']; $series[] = $bal - $after; }
        $series[11] = $bal; $d30 = date('Y-m-d', strtotime('-30 days')); $in = 0; $outv = 0; $n30 = 0;
        foreach ($tx as $t) if ($t['date'] >= $d30) { $n30++; if ($t['amount'] > 0) $in += $t['amount']; else $outv += -$t['amount']; }
        $last = val('SELECT MAX(date) FROM transactions WHERE account_id=?', [$id]);
        $limit = (int)($a['credit_limit'] ?? 0); $apr = (int)($a['apr'] ?? 0); $util = ($a['type'] === 'credit' && $limit > 0 && $bal < 0) ? round(-$bal / $limit * 100, 1) : null;
        $out[] = ['id' => $id, 'series' => $series, 'in30' => $in, 'out30' => $outv, 'n30' => $n30, 'last' => $last, 'stale' => !$a['closed'] && $bal !== 0 && in_array($a['type'], ['checking', 'savings', 'credit', 'cash'], true) && $a['tx_count'] > 0 && $last && $last < date('Y-m-d', strtotime('-45 days')), 'utilization' => $util, 'next_due' => (function () use ($a) { $dd = (int)($a['due_day'] ?? 0); if (!$dd || $a['type'] !== 'credit') return null; $y = (int)date('Y'); $m = (int)date('n'); $mk = fn($y, $m) => sprintf('%04d-%02d-%02d', $y, $m, min($dd, (int)date('t', mktime(0, 0, 0, $m, 1, $y)))); $d = $mk($y, $m); if ($d < date('Y-m-d')) { $m++; if ($m > 12) { $m = 1; $y++; } $d = $mk($y, $m); } return $d; })(), 'monthly_interest' => ($bal < 0 && $apr > 0) ? (int)round(-$bal * $apr / 10000 / 12) : 0, 'change_12m' => $bal - $series[0]];
    }
    return ['accounts' => $out];
});
$r->post('/accounts', function () {
    $u = uid(); $b = body(); if (trim((string)($b['name'] ?? '')) === '') throw new ApiError('Nombre requerido');
    $id = insert('accounts', ['user_id' => $u, 'name' => trim($b['name']), 'type' => $b['type'] ?? 'checking', 'institution' => $b['institution'] ?? null, 'currency' => $b['currency'] ?? 'USD', 'opening_balance' => (int)($b['opening_balance'] ?? 0), 'credit_limit' => (int)($b['credit_limit'] ?? 0), 'apr' => (int)($b['apr'] ?? 0), 'due_day' => (int)($b['due_day'] ?? 0), 'notes' => $b['notes'] ?? null, 'created_at' => now(), 'private_for' => !empty($b['private']) ? actorId() : null]);
    Finance::snapshot($u); return ['id' => $id];
});
$r->put('/accounts/{id}', function ($p) use ($acctFields) {
    $u = uid(); $b = body(); if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$p['id'], $u])) throw new ApiError('No encontrada', 404);
    $d = array_intersect_key($b, array_flip(array_merge($acctFields, ['opening_balance', 'sort'])));
    if (array_key_exists('private', $b)) { $a = actorId(); $cur = one('SELECT private_for FROM accounts WHERE id=?', [$p['id']]); $mine = $cur && (int)$cur['private_for'] === $a;
        if ($b['private'] && !$cur['private_for'] && household($a)['role'] === 'admin') $d['private_for'] = $a; elseif (!$b['private'] && $mine) $d['private_for'] = null; elseif ($b['private'] != (bool)$cur['private_for']) throw new ApiError('Solo quien creó una cuenta privada puede cambiar su visibilidad'); }
    if ($d) q('UPDATE accounts SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($d))) . ' WHERE id=?', [...array_values($d), $p['id']]);
    // Set current balance directly (adjusts opening balance)
    if (isset($b['set_balance'])) { $sum = (int)val('SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=?', [$p['id']]); $hold = Finance::holdingsValueByAccount($u)[(int)$p['id']] ?? 0; q('UPDATE accounts SET opening_balance=? WHERE id=?', [(int)$b['set_balance'] - $sum - $hold, $p['id']]); }
    Finance::snapshot($u); return ['ok' => true];
});
$r->delete('/accounts/{id}', function ($p) {
    $u = uid(); $id = (int)$p['id']; if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$id, $u])) throw new ApiError('No encontrada', 404);
    q('UPDATE transactions SET transfer_id=NULL WHERE user_id=? AND transfer_id IN (SELECT id FROM transactions WHERE account_id=?)', [$u, $id]);
    q('DELETE FROM splits WHERE transaction_id IN (SELECT id FROM transactions WHERE account_id=?)', [$id]);
    q('DELETE FROM tx_files WHERE transaction_id IN (SELECT id FROM transactions WHERE account_id=?)', [$id]); q('DELETE FROM transactions WHERE account_id=?', [$id]); q('DELETE FROM investment_tx WHERE account_id=?', [$id]); q('DELETE FROM accounts WHERE id=?', [$id]);
    Finance::snapshot($u); return ['ok' => true];
});

// ---------- Transactions ----------
function txRows(int $u, array $f, bool $withCount = true): array {
    $w = ['t.user_id=?']; $p = [$u];
    $add = function ($c, $v) use (&$w, &$p) { $w[] = $c; if ($v !== null) $p[] = $v; };
    if (!empty($f['q'])) { $w[] = '(LOWER(t.payee) LIKE ? OR LOWER(t.memo) LIKE ? OR LOWER(t.tags) LIKE ?)'; $l = '%' . strtolower($f['q']) . '%'; array_push($p, $l, $l, $l); }
    if (!empty($f['account_id'])) $add('t.account_id=?', (int)$f['account_id']);
    if (!empty($f['category_id'])) { $cid = (int)$f['category_id']; $ids = array_merge([$cid], array_column(all('SELECT id FROM categories WHERE user_id=? AND parent_id=?', [$u, $cid]), 'id')); $w[] = '(t.category_id IN (' . implode(',', array_map('intval', $ids)) . ') OR t.id IN (SELECT transaction_id FROM splits WHERE category_id IN (' . implode(',', array_map('intval', $ids)) . ')))'; }
    if (($f['unreviewed'] ?? '') === '1') $w[] = 't.reviewed=0';
    if (($f['excluded'] ?? '') === '1') $w[] = 't.excluded=1'; if (($f['excluded'] ?? '') === '0') $w[] = 't.excluded=0';
    if (($f['large'] ?? '') === '1') $w[] = 'ABS(t.amount)>=50000 AND t.transfer_id IS NULL';
    if (($f['uncategorized'] ?? '') === '1') $w[] = 't.category_id IS NULL AND t.is_split=0 AND t.transfer_id IS NULL';
    if (!empty($f['from'])) $add('t.date>=?', $f['from']);
    if (!empty($f['to'])) $add('t.date<=?', $f['to']);
    if (isset($f['min']) && $f['min'] !== '') $add('ABS(t.amount)>=?', (int)$f['min']);
    if (isset($f['max']) && $f['max'] !== '') $add('ABS(t.amount)<=?', (int)$f['max']);
    if (!empty($f['status'])) $add('t.status=?', $f['status']);
    if (!empty($f['tag'])) { $w[] = "(',' || t.tags || ',') LIKE ?"; $p[] = '%,' . $f['tag'] . ',%'; }
    if (($f['type'] ?? '') === 'income') $w[] = 't.amount>0 AND t.transfer_id IS NULL';
    if (($f['type'] ?? '') === 'expense') $w[] = 't.amount<0 AND t.transfer_id IS NULL';
    if (($f['type'] ?? '') === 'transfer') $w[] = 't.transfer_id IS NOT NULL';
    $where = implode(' AND ', $w);
    $order = ['date' => 't.date', 'amount' => 't.amount', 'payee' => 't.payee'][$f['sort'] ?? 'date'] ?? 't.date';
    $dir = ($f['dir'] ?? 'desc') === 'asc' ? 'ASC' : 'DESC';
    $limit = min(500, max(1, (int)($f['limit'] ?? 100))); $off = max(0, (int)($f['offset'] ?? 0));
    $rows = all("SELECT t.*, a.name account_name, c.name category_name, c.color category_color, ta.name transfer_account FROM transactions t JOIN accounts a ON a.id=t.account_id LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN transactions tt ON tt.id=t.transfer_id LEFT JOIN accounts ta ON ta.id=tt.account_id WHERE $where ORDER BY $order $dir, t.id DESC LIMIT $limit OFFSET $off", $p);
    foreach ($rows as &$x) { foreach (['id', 'account_id', 'amount', 'is_split', 'reviewed', 'excluded'] as $k) $x[$k] = (int)$x[$k]; $x['category_id'] = $x['category_id'] ? (int)$x['category_id'] : null; $x['transfer_id'] = $x['transfer_id'] ? (int)$x['transfer_id'] : null; }
    $res = ['rows' => $rows];
    if ($withCount) { $s = one("SELECT COUNT(*) c, COALESCE(SUM(t.amount),0) s, COALESCE(SUM(CASE WHEN t.amount>0 AND t.transfer_id IS NULL THEN t.amount ELSE 0 END),0) inc, COALESCE(SUM(CASE WHEN t.amount<0 AND t.transfer_id IS NULL THEN t.amount ELSE 0 END),0) exp FROM transactions t WHERE $where", $p); $res += ['count' => (int)$s['c'], 'sum' => (int)$s['s'], 'income' => (int)$s['inc'], 'expense' => (int)$s['exp']]; }
    return $res;
}
$r->get('/transactions', fn() => txRows(uid(), $_GET));
function dupGroups(int $u): array {
    $dis = array_column(all('SELECT dkey FROM dup_dismissed WHERE user_id=?', [$u]), 'dkey', 'dkey');
    $rows = all('SELECT t.id, t.account_id, t.date, t.amount, t.payee, t.memo, t.category_id, t.reviewed, t.tags, t.status, t.external_id, a.name account_name, c.name category_name FROM transactions t JOIN accounts a ON a.id=t.account_id LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.transfer_id IS NULL ORDER BY t.account_id, t.amount, t.date, t.id', [$u]);
    $norm = fn($x) => preg_replace('/[^a-z0-9]+/', '', strtr(mb_strtolower((string)$x), ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n'])); $by = []; foreach ($rows as $x) $by[$x['account_id'] . '|' . $x['amount']][] = $x; $groups = [];
    foreach ($by as $list) {
        $n = count($list); if ($n < 2) continue; $seen = [];
        for ($i = 0; $i < $n; $i++) { if (isset($seen[$i])) continue; $g = [$list[$i]];
            for ($j = $i + 1; $j < $n; $j++) { if (isset($seen[$j])) continue; $a = $list[$i]; $b2 = $list[$j]; if (abs(strtotime($a['date']) - strtotime($b2['date'])) > 86400) continue;
                $pa = $norm($a['payee']); $pb = $norm($b2['payee']); if ($pa === '' || $pb === '' || $pa === $pb || str_contains($pa, $pb) || str_contains($pb, $pa)) { $g[] = $b2; $seen[$j] = 1; } }
            if (count($g) > 1) { $key = implode('-', array_column($g, 'id')); if (!isset($dis[$key])) { foreach ($g as &$x) foreach (['id', 'account_id', 'amount', 'reviewed'] as $k) $x[$k] = (int)$x[$k]; unset($x); $groups[] = ['key' => $key, 'same_day' => count(array_unique(array_column($g, 'date'))) === 1, 'rows' => $g]; } } }
    }
    usort($groups, fn($a, $b) => strcmp($b['rows'][0]['date'], $a['rows'][0]['date'])); return $groups;
}
// ---------- Comercios: fusionar nombres distintos del mismo lugar ----------
$r->get('/merchants/suggest', fn() => Merchants::suggest(uid()));
$r->get('/merchants', fn() => Merchants::list(uid(), trim((string)($_GET['q'] ?? ''))));
$r->post('/merchants/merge', fn() => Merchants::merge(uid(), (string)inp('name'), (array)(body()['payees'] ?? []), (string)inp('pattern')));
$r->post('/merchants/undo', fn() => Merchants::undo(uid(), (array)(body()['items'] ?? []), inp('rule_id') ? (int)inp('rule_id') : null));
$r->get('/duplicates', function () { $g = dupGroups(uid()); return ['count' => count($g), 'groups' => array_slice($g, 0, 200)]; });
$r->post('/duplicates/merge', function () {
    $u = uid(); $b = body(); $keep = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [(int)($b['keep'] ?? 0), $u]); if (!$keep) throw new ApiError('Transacción a conservar inválida'); $n = 0;
    foreach ((array)($b['remove'] ?? []) as $rid) { $x = one('SELECT * FROM transactions WHERE id=? AND user_id=? AND id<>?', [(int)$rid, $u, $keep['id']]); if (!$x || $x['account_id'] != $keep['account_id'] || $x['amount'] != $keep['amount']) continue;
        $fill = []; foreach (['category_id', 'memo', 'tags'] as $k) if (empty($keep[$k]) && !empty($x[$k])) $fill[$k] = $x[$k]; if ($fill) { q('UPDATE transactions SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($fill))) . ' WHERE id=?', [...array_values($fill), $keep['id']]); $keep = array_merge($keep, $fill); }
        q('UPDATE tx_files SET transaction_id=? WHERE transaction_id=? AND user_id=?', [$keep['id'], $x['id'], $u]); q('DELETE FROM splits WHERE transaction_id=?', [$x['id']]); q('DELETE FROM transactions WHERE id=?', [$x['id']]); $n++; }
    Finance::snapshot($u); return ['removed' => $n];
});
$r->post('/duplicates/dismiss', function () { $u = uid(); $k = substr(preg_replace('/[^0-9\-]/', '', (string)(body()['key'] ?? '')), 0, 120); if ($k !== '') insert('dup_dismissed', ['user_id' => $u, 'dkey' => $k]); return ['ok' => true]; });
if (!defined('TAX_TAGS')) define('TAX_TAGS', ['taxable_income' => 'Ingreso gravable', 'business' => 'Gasto de negocio', 'medical' => 'Salud y médicos', 'charity' => 'Donaciones', 'education' => 'Educación', 'mortgage' => 'Hipoteca y propiedad', 'childcare' => 'Cuidado de hijos', 'other' => 'Otra deducción']);
$r->get('/tax/summary', function () {
    $u = uid(); $y = (int)($_GET['year'] ?? date('Y') - 1); $from = "$y-01-01"; $to = "$y-12-31";
    $rows = all('SELECT t.id, t.date, t.payee, t.amount, t.tax_tag, t.memo, a.name account_name, c.name category_name FROM transactions t JOIN accounts a ON a.id=t.account_id LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.tax_tag IS NOT NULL AND t.tax_tag<>\'\' AND t.date>=? AND t.date<=? ORDER BY t.tax_tag, t.date', [$u, $from, $to]);
    $tot = []; foreach ($rows as &$x) { $x['id'] = (int)$x['id']; $x['amount'] = (int)$x['amount']; $k = $x['tax_tag']; $tot[$k] ??= ['tag' => $k, 'label' => TAX_TAGS[$k] ?? $k, 'total' => 0, 'count' => 0]; $tot[$k]['total'] += $x['amount']; $tot[$k]['count']++; } unset($x);
    $ded = 0; $inc = 0; foreach ($tot as $k => $t2) { if ($k === 'taxable_income') $inc += $t2['total']; else $ded += abs($t2['total']); }
    return ['year' => $y, 'tags' => array_map(fn($k, $v) => ['key' => $k, 'label' => $v], array_keys(TAX_TAGS), TAX_TAGS), 'totals' => array_values($tot), 'rows' => $rows, 'income' => $inc, 'deductions' => $ded];
});
$r->get('/reports-annual', function () {
    $u = uid(); $y = (int)($_GET['year'] ?? date('Y')); $cats = Reports::categoryTree($u); $flat = Reports::flatSql();
    $yr = function (int $yy) use ($u, $flat, $cats) {
        $f = "$yy-01-01"; $t = "$yy-12-31"; $m = array_fill(1, 12, ['income' => 0, 'expense' => 0]);
        foreach (all("SELECT substr(date,6,2) mm, SUM(CASE WHEN amount>0 THEN amount ELSE 0 END) i, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) e FROM ($flat) f WHERE date>=? AND date<=? GROUP BY substr(date,6,2)", [$u, $f, $t]) as $x) $m[(int)$x['mm']] = ['income' => (int)$x['i'], 'expense' => (int)$x['e']];
        $roots = []; foreach (all("SELECT cat, SUM(-amount) a FROM ($flat) f WHERE date>=? AND date<=? AND amount<0 GROUP BY cat", [$u, $f, $t]) as $x) { $rt = Reports::rootOf($cats, $x['cat'] ? (int)$x['cat'] : null) ?? 0; $roots[$rt] = ($roots[$rt] ?? 0) + (int)$x['a']; }
        return ['months' => array_values($m), 'roots' => $roots, 'income' => array_sum(array_column($m, 'income')), 'expense' => array_sum(array_column($m, 'expense'))];
    };
    $cur = $yr($y); $prev = $yr($y - 1); $catRows = []; arsort($cur['roots']);
    foreach (array_slice($cur['roots'], 0, 12, true) as $id => $v) $catRows[] = ['category_id' => $id, 'name' => $id ? ($cats[$id]['name'] ?? 'Otros') : 'Sin categoría', 'amount' => $v, 'prev' => $prev['roots'][$id] ?? 0];
    $payees = array_map(fn($x) => ['payee' => $x['payee'], 'amount' => (int)$x['a'], 'count' => (int)$x['n']], all("SELECT payee, SUM(-amount) a, COUNT(*) n FROM ($flat) f WHERE date>=? AND date<=? AND amount<0 AND payee IS NOT NULL AND payee<>'' GROUP BY payee ORDER BY a DESC LIMIT 10", [$u, "$y-01-01", "$y-12-31"]));
    $big = array_map(fn($x) => ['date' => $x['date'], 'payee' => $x['payee'], 'amount' => (int)$x['a']], all("SELECT date, payee, -amount a FROM ($flat) f WHERE date>=? AND date<=? AND amount<0 ORDER BY amount LIMIT 6", [$u, "$y-01-01", "$y-12-31"]));
    $ser = Finance::networthSeries($u); $nwAt = function (string $d) use ($ser) { $v = null; foreach ($ser as $p) { if ($p['date'] <= $d) $v = (int)$p['assets'] - (int)$p['liabilities']; else break; } return $v; };
    $years = array_map('intval', array_column(all("SELECT DISTINCT substr(date,1,4) y FROM transactions WHERE user_id=? ORDER BY y DESC", [$u]), 'y'));
    return ['year' => $y, 'years' => $years, 'months' => $cur['months'], 'income' => $cur['income'], 'expense' => $cur['expense'], 'prev' => ['income' => $prev['income'], 'expense' => $prev['expense']], 'categories' => $catRows, 'payees' => $payees, 'biggest' => $big, 'networth_start' => $nwAt(($y - 1) . '-12-31'), 'networth_end' => $nwAt(min("$y-12-31", date('Y-m-d')))];
});
$r->get('/subscriptions', function () {
    $u = uid(); $since = date('Y-m-d', strtotime('-16 months')); $today = date('Y-m-d');
    $rows = all('SELECT t.date, t.amount, t.payee, c.name cat FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.transfer_id IS NULL AND t.excluded=0 AND t.amount<0 AND t.date>=? AND t.payee IS NOT NULL AND t.payee<>\'\' ORDER BY t.date', [$u, $since]);
    $norm = fn($x) => substr(preg_replace('/[^a-z0-9]+/', '', strtolower((string)$x)), 0, 14); $g = []; foreach ($rows as $x) $g[$norm($x['payee'])][] = $x;
    $rec = all('SELECT name, kind FROM recurring WHERE user_id=? AND active=1', [$u]); $recKeys = []; foreach ($rec as $x) $recKeys[$norm($x['name'])] = $x['kind'];
    $med = function (array $a) { sort($a); $n = count($a); return $n ? ($n % 2 ? $a[intdiv($n, 2)] : ($a[$n / 2 - 1] + $a[$n / 2]) / 2) : 0; };
    $out = [];
    foreach ($g as $key => $list) {
        if ($key === '' || count($list) < 3) { if (!($key !== '' && count($list) === 2)) continue; }
        $am = array_map(fn($x) => abs((int)$x['amount']), $list); $mA = $med($am); if ($mA <= 0) continue;
        $stable = count(array_filter($am, fn($a) => abs($a - $mA) <= 0.15 * $mA)); if ($stable / count($am) < 0.6) continue;
        $dates = array_column($list, 'date'); $gaps = []; for ($i = 1; $i < count($dates); $i++) $gaps[] = (strtotime($dates[$i]) - strtotime($dates[$i - 1])) / 86400; $g50 = $med($gaps);
        if ($g50 >= 25 && $g50 <= 35) { $cad = 'monthly'; $per = 12; $int = 31; } elseif ($g50 >= 80 && $g50 <= 100) { $cad = 'quarterly'; $per = 4; $int = 91; } elseif ($g50 >= 350 && $g50 <= 380) { $cad = 'yearly'; $per = 1; $int = 365; } elseif ($g50 >= 6 && $g50 <= 8 && count($list) >= 6) { $cad = 'weekly'; $per = 52; $int = 7; } else continue;
        if ($cad === 'monthly' && count($list) < 3) continue; if ($cad === 'monthly' && count(array_unique(array_map(fn($d) => substr($d, 0, 7), $dates))) < 3) continue;
        $last = end($list); $lastD = $last['date']; $days = (strtotime($today) - strtotime($lastD)) / 86400; $recent = array_slice($am, -3); $first3 = $recent[0]; $lastAmt = abs((int)$last['amount']);
        $out[] = ['key' => $key, 'payee' => $last['payee'], 'cadence' => $cad, 'amount' => (int)$mA, 'last_amount' => $lastAmt, 'annual' => (int)($mA * $per), 'last_date' => $lastD, 'next_date' => date('Y-m-d', strtotime($lastD . " +$int days")), 'charges' => count($list), 'first_date' => $dates[0], 'status' => $days <= $int * 1.6 ? 'active' : 'lapsed', 'price_change' => $first3 > 0 ? round(($lastAmt - $first3) / $first3 * 100, 1) : 0, 'tracked' => isset($recKeys[$key]), 'category' => $last['cat'], 'history' => array_slice($am, -12)];
    }
    usort($out, fn($a, $b) => $b['annual'] <=> $a['annual']); $act = array_filter($out, fn($x) => $x['status'] === 'active');
    return ['items' => $out, 'monthly_total' => (int)round(array_sum(array_column($act, 'annual')) / 12), 'annual_total' => array_sum(array_column($act, 'annual')), 'count_active' => count($act)];
});
$r->get('/report-month', function () {
    $u = uid(); $m = preg_match('/^\d{4}-\d{2}$/', (string)($_GET['month'] ?? '')) ? $_GET['month'] : date('Y-m'); [$from, $to] = Reports::monthRange($m); $prev = date('Y-m', strtotime($from . ' -1 month'));
    $flat = Reports::flatSql(); $sum = fn($a, $b, $sg) => (int)val("SELECT COALESCE(SUM(ABS(amount)),0) FROM ($flat) f WHERE date>=? AND date<=? AND amount" . $sg, [$u, $a, $b]);
    [$pf, $pt] = Reports::monthRange($prev); $inc = $sum($from, $to, '>0'); $exp = $sum($from, $to, '<0'); $pinc = $sum($pf, $pt, '>0'); $pexp = $sum($pf, $pt, '<0');
    $b = Reports::budgetFor($u, $m); $cats = array_values(array_filter($b['categories'], fn($c) => $c['spent'] > 0 || $c['budget'] > 0)); usort($cats, fn($a, $c) => $c['spent'] <=> $a['spent']);
    $planned = array_sum(array_column($b['categories'], 'budget')); $plSpent = array_sum(array_map(fn($c) => $c['budget'] > 0 ? $c['spent'] : 0, $b['categories']));
    $ser = Finance::networthSeries($u); $at = function (string $d) use ($ser) { $v = null; foreach ($ser as $p) { if ($p['date'] <= $d) $v = ['assets' => (int)$p['assets'], 'liabilities' => (int)$p['liabilities']]; else break; } return $v; };
    $nwS = $at(date('Y-m-d', strtotime($from . ' -1 day'))); $nwE = $at(min($to, date('Y-m-d'))); $net = fn($x) => $x ? $x['assets'] - $x['liabilities'] : null;
    $cards = []; foreach (Finance::balances($u) as $a) if ($a['type'] === 'credit' && !$a['closed']) { $lim = (int)($a['credit_limit'] ?? 0); $bal = (int)$a['balance']; $cards[] = ['name' => $a['name'], 'balance' => -$bal, 'limit' => $lim, 'util' => $lim > 0 && $bal < 0 ? round(-$bal / $lim * 100, 1) : 0, 'apr' => (int)($a['apr'] ?? 0)]; }
    $payees = array_map(fn($x) => ['payee' => $x['payee'], 'amount' => (int)$x['a'], 'count' => (int)$x['n']], all("SELECT payee, SUM(-amount) a, COUNT(*) n FROM ($flat) f WHERE date>=? AND date<=? AND amount<0 AND payee IS NOT NULL AND payee<>'' GROUP BY payee ORDER BY a DESC LIMIT 5", [$u, $from, $to]));
    $goals = array_map(fn($g) => ['name' => $g['name'], 'current' => (int)$g['current'], 'target' => (int)$g['target']], all('SELECT name, current, target FROM goals WHERE user_id=? ORDER BY id LIMIT 6', [$u]));
    $h = Reports::health($u); $subs = (int)val("SELECT COUNT(*) FROM transactions WHERE user_id=? AND date>=? AND date<=?", [$u, $from, $to]);
    return ['month' => $m, 'user' => one('SELECT name FROM users WHERE id=?', [$u])['name'] ?? '', 'income' => $inc, 'expense' => $exp, 'prev' => ['income' => $pinc, 'expense' => $pexp], 'plan' => ['planned' => $planned, 'spent' => $plSpent], 'categories' => array_slice($cats, 0, 10), 'networth' => ['start' => $net($nwS), 'end' => $net($nwE), 'assets' => $nwE['assets'] ?? null, 'liabilities' => $nwE['liabilities'] ?? null], 'cards' => $cards, 'payees' => $payees, 'goals' => $goals, 'health' => $h['score'] ?? null, 'tx_count' => $subs];
});
$r->get('/changes', function () { $u = uid(); return array_map(fn($x) => ['id' => (int)$x['id'], 'at' => $x['at'], 'action' => $x['action'], 'label' => $x['label'], 'undone' => (int)$x['undone'], 'entity_id' => (int)$x['entity_id'], 'by' => $x['by_user'] && (int)$x['by_user'] !== $u ? (string)val('SELECT name FROM users WHERE id=?', [$x['by_user']]) : null], all('SELECT id, at, action, label, undone, entity_id, by_user FROM change_log WHERE user_id=? AND at>=? ORDER BY id DESC LIMIT 100', [$u, date('Y-m-d', strtotime('-30 days'))])); });
$r->post('/changes/{id}/undo', function ($p) {
    $u = uid(); $c = one('SELECT * FROM change_log WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$c) throw new ApiError('No encontrado', 404); if ($c['undone']) throw new ApiError('Ya se deshizo');
    $b = json_decode((string)$c['before_json'], true) ?: []; $id = (int)$c['entity_id'];
    $drop = function (int $i) use ($u) { q('DELETE FROM splits WHERE transaction_id=?', [$i]); q('DELETE FROM tx_files WHERE transaction_id=? AND user_id=?', [$i, $u]); q('DELETE FROM transactions WHERE id=? AND user_id=?', [$i, $u]); };
    if ($c['action'] === 'create') { $t = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [$id, $u]); if (!$t) throw new ApiError('La transacción ya no existe'); foreach (array_filter([$t['id'], $t['transfer_id']]) as $i) $drop((int)$i); }
    elseif ($c['action'] === 'update') {
        $t = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [$id, $u]); if (!$t) throw new ApiError('La transacción ya no existe'); $f = $b['fields'] ?? [];
        if ($f) q('UPDATE transactions SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($f))) . ' WHERE id=?', [...array_values($f), $id]);
        if (is_array($b['splits'] ?? null)) { q('DELETE FROM splits WHERE transaction_id=?', [$id]); foreach ($b['splits'] as $s) { unset($s['id']); insert('splits', $s); } q('UPDATE transactions SET is_split=? WHERE id=?', [$b['splits'] ? 1 : 0, $id]); }
    } elseif ($c['action'] === 'delete') {
        if (one('SELECT id FROM transactions WHERE id=?', [$id])) throw new ApiError('Ese id ya existe'); if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$b['row']['account_id'], $u])) throw new ApiError('La cuenta de esa transacción ya no existe');
        insert('transactions', $b['row']); foreach ($b['splits'] ?? [] as $s) { unset($s['id']); insert('splits', $s); } if (!empty($b['pair']) && !one('SELECT id FROM transactions WHERE id=?', [$b['pair']['id']]) && one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$b['pair']['account_id'], $u])) insert('transactions', $b['pair']);
    }
    q('UPDATE change_log SET undone=1 WHERE id=?', [$c['id']]); Finance::snapshot($u); return ['ok' => true];
});
$r->post('/backup/encrypted', function () {
    $u = uid(); $json = Backup::encrypt(json_encode(Backup::export($u), JSON_UNESCAPED_UNICODE), (string)inp('password'));
    return ['filename' => 'finplanner-' . date('Y-m-d') . '.fpbak', 'content' => $json];
});
$r->post('/backup/decrypt', function () { uid(); return json_decode(Backup::decrypt((string)inp('content'), (string)inp('password')), true) ?: []; });
$r->get('/backup/status', function () { $u = uid(); return ['configured' => Backup::password() !== '', 'dir' => basename(Backup::dir()), 'files' => array_slice(Backup::files($u), 0, 10)]; });
$r->get('/auth/passkeys', fn() => array_map(fn($x) => ['id' => (int)$x['id'], 'name' => $x['name'], 'created_at' => $x['created_at'], 'last_used' => $x['last_used']], all('SELECT id, name, created_at, last_used FROM passkeys WHERE user_id=? ORDER BY id', [actorId()])));
$r->delete('/auth/passkeys/{id}', function ($p) { q('DELETE FROM passkeys WHERE id=? AND user_id=?', [$p['id'], actorId()]); return ['ok' => true]; });
$r->post('/auth/passkey/register/options', function () {
    $u = actorId(); $usr = one('SELECT email, name FROM users WHERE id=?', [$u]); $ch = WebAuthn::b64u(random_bytes(32)); $_SESSION['pk_reg'] = ['c' => $ch, 'exp' => time() + 300];
    return ['challenge' => $ch, 'rp' => ['name' => 'FinPlanner', 'id' => WebAuthn::rpId()], 'user' => ['id' => WebAuthn::b64u('u' . $u), 'name' => $usr['email'], 'displayName' => $usr['name']], 'pubKeyCredParams' => [['type' => 'public-key', 'alg' => -7], ['type' => 'public-key', 'alg' => -257]],
        'authenticatorSelection' => ['residentKey' => 'required', 'requireResidentKey' => true, 'userVerification' => 'preferred'], 'attestation' => 'none', 'timeout' => 60000, 'excludeCredentials' => array_map(fn($x) => ['type' => 'public-key', 'id' => $x['cred_id']], all('SELECT cred_id FROM passkeys WHERE user_id=?', [$u]))];
});
$r->post('/auth/passkey/register/verify', function () {
    $u = actorId(); $s = $_SESSION['pk_reg'] ?? null; unset($_SESSION['pk_reg']); if (!$s || $s['exp'] < time()) throw new ApiError('El registro expiró; inténtalo de nuevo');
    [$cid, $pem, $cnt] = WebAuthn::verifyRegistration(WebAuthn::unb64u((string)inp('clientDataJSON')), WebAuthn::unb64u((string)inp('attestationObject')), $s['c']);
    if (one('SELECT id FROM passkeys WHERE cred_id=?', [$cid])) throw new ApiError('Esta passkey ya está registrada');
    $id = insert('passkeys', ['user_id' => $u, 'cred_id' => $cid, 'pubkey' => $pem, 'sign_count' => $cnt, 'name' => mb_substr(trim((string)inp('name')) ?: 'Passkey', 0, 60), 'created_at' => now()]); return ['id' => $id];
});
$r->post('/auth/passkey/login/options', function () { startSession(); $ch = WebAuthn::b64u(random_bytes(32)); $_SESSION['pk_login'] = ['c' => $ch, 'exp' => time() + 300]; return ['challenge' => $ch, 'rpId' => WebAuthn::rpId(), 'userVerification' => 'preferred', 'timeout' => 60000, 'allowCredentials' => []]; });
$r->post('/auth/passkey/login/verify', function () {
    startSession(); $ip = $_SERVER['REMOTE_ADDR'] ?? '?'; q('DELETE FROM login_attempts WHERE at<?', [time() - 900]);
    if ((int)val('SELECT COUNT(*) FROM login_attempts WHERE ip=?', [$ip]) >= 8) throw new ApiError('Demasiados intentos. Espera 15 minutos.', 429);
    $s = $_SESSION['pk_login'] ?? null; unset($_SESSION['pk_login']); if (!$s || $s['exp'] < time()) throw new ApiError('La verificación expiró; inténtalo de nuevo', 401);
    try {
        $pk = one('SELECT * FROM passkeys WHERE cred_id=?', [(string)inp('id')]); if (!$pk) throw new ApiError('Passkey no reconocida', 401);
        $cnt = WebAuthn::verifyAssertion(WebAuthn::unb64u((string)inp('clientDataJSON')), WebAuthn::unb64u((string)inp('authenticatorData')), WebAuthn::unb64u((string)inp('signature')), $pk['pubkey'], $s['c'], (int)$pk['sign_count']);
    } catch (ApiError $e) { insert('login_attempts', ['ip' => $ip, 'at' => time()]); throw $e; }
    q('UPDATE passkeys SET sign_count=?, last_used=? WHERE id=?', [$cnt, now(), $pk['id']]); session_regenerate_id(true); $nd = startLogin((int)$pk['user_id']);
    return ['ok' => true, 'csrf' => $_SESSION['csrf'], 'new_device' => $nd];
});
$r->get('/transactions/insights', function () {
    $u = uid(); $f = $_GET; $f['limit'] = 500; $mon = []; $pay = []; $cat = []; $big = []; $dup = []; $n = 0; $exp = 0; $inc = 0; $ne = 0; $dows = array_fill(0, 7, 0);
    for ($off = 0; $off < 20000; $off += 500) {
        $f['offset'] = $off; $rows = txRows($u, $f, false)['rows']; if (!$rows) break;
        foreach ($rows as $t) {
            if ($t['transfer_id'] || $t['excluded']) continue; $n++; $m = substr($t['date'], 0, 7); $a = $t['amount'];
            $mon[$m] ??= ['month' => $m, 'income' => 0, 'expense' => 0, 'n' => 0]; $mon[$m]['n']++;
            if ($a > 0) { $inc += $a; $mon[$m]['income'] += $a; continue; }
            $x = -$a; $exp += $x; $ne++; $mon[$m]['expense'] += $x; $dows[(int)date('w', strtotime($t['date']))] += $x;
            $k = trim($t['payee'] ?: '—'); $pay[$k] ??= ['name' => $k, 'total' => 0, 'n' => 0, 'last' => '']; $pay[$k]['total'] += $x; $pay[$k]['n']++; $pay[$k]['last'] = max($pay[$k]['last'], $t['date']);
            $c = $t['category_name'] ?: 'Sin categoría'; $cat[$c] ??= ['name' => $c, 'color' => $t['category_color'] ?: '#94a3b8', 'total' => 0, 'n' => 0]; $cat[$c]['total'] += $x; $cat[$c]['n']++;
            $big[] = ['id' => $t['id'], 'date' => $t['date'], 'payee' => $t['payee'], 'amount' => $x]; usort($big, fn($p1, $p2) => $p2['amount'] <=> $p1['amount']); $big = array_slice($big, 0, 8);
            $dk = $t['date'] . '|' . $k . '|' . $a . '|' . $t['account_id']; $dup[$dk] = ($dup[$dk] ?? 0) + 1;
        }
    }
    ksort($mon); $d = array_filter($dup, fn($c) => $c > 1); $dl = []; foreach ($d as $k => $c) { [$dt, $py, $am] = explode('|', $k); $dl[] = ['date' => $dt, 'payee' => $py, 'amount' => -(int)$am, 'count' => $c]; } usort($dl, fn($a, $b) => $b['date'] <=> $a['date']);
    $top = fn($a) => array_slice(array_values((function ($a) { uasort($a, fn($x, $y) => $y['total'] <=> $x['total']); return $a; })($a)), 0, 10);
    return ['count' => $n, 'income' => $inc, 'expense' => $exp, 'avg_expense' => $ne ? (int)round($exp / $ne) : 0, 'months' => array_values($mon), 'payees' => $top($pay), 'categories' => $top($cat), 'biggest' => $big, 'dow' => array_values($dows), 'duplicates' => array_slice($dl, 0, 15)];
});
$r->get('/transactions/{id}/files', function ($p) { $u = uid(); return all('SELECT id, name, mime, size, created_at FROM tx_files WHERE user_id=? AND transaction_id=? ORDER BY id', [$u, (int)$p['id']]); });
$r->post('/transactions/{id}/files', function ($p) {
    $u = uid(); $b = body(); if (!one('SELECT id FROM transactions WHERE id=? AND user_id=?', [$p['id'], $u])) throw new ApiError('No encontrada', 404);
    $raw = base64_decode((string)($b['data'] ?? ''), true); if ($raw === false || $raw === '') throw new ApiError('Archivo inválido');
    if (strlen($raw) > 3 * 1024 * 1024) throw new ApiError('El archivo supera 3 MB');
    if ((int)val('SELECT COUNT(*) FROM tx_files WHERE user_id=? AND transaction_id=?', [$u, (int)$p['id']]) >= 10) throw new ApiError('Máximo 10 archivos por transacción');
    $mime = in_array($b['mime'] ?? '', ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'], true) ? $b['mime'] : null; if (!$mime) throw new ApiError('Solo imágenes o PDF');
    $name = preg_replace('/[^\w.\- ()]+/u', '_', mb_substr((string)($b['name'] ?? 'archivo'), 0, 120));
    return ['id' => insert('tx_files', ['user_id' => $u, 'transaction_id' => (int)$p['id'], 'name' => $name, 'mime' => $mime, 'size' => strlen($raw), 'data' => base64_encode($raw), 'created_at' => now()])];
});
$r->get('/files/{id}', function ($p) {
    $u = uid(); $f = one('SELECT * FROM tx_files WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$f) throw new ApiError('No encontrado', 404);
    header('Content-Type: ' . $f['mime']); header('X-Content-Type-Options: nosniff'); header('Content-Disposition: inline; filename="' . str_replace('"', '', $f['name']) . '"'); header("Content-Security-Policy: sandbox"); echo base64_decode($f['data']); exit;
});
$r->delete('/files/{id}', function ($p) { q('DELETE FROM tx_files WHERE id=? AND user_id=?', [$p['id'], uid()]); return ['ok' => true]; });
function logChange(int $u, string $action, int $id, string $label, array $before): void {
    insert('change_log', ['user_id' => $u, 'at' => now(), 'entity' => 'transaction', 'entity_id' => $id, 'action' => $action, 'label' => mb_substr($label, 0, 190), 'before_json' => json_encode($before, JSON_UNESCAPED_UNICODE), 'by_user' => actorId()]);
    q('DELETE FROM change_log WHERE user_id=? AND id<=COALESCE((SELECT MIN(id) FROM (SELECT id FROM change_log WHERE user_id=? ORDER BY id DESC LIMIT 1 OFFSET 800) x), 0)', [$u, $u]);
}
function txLabel(array $t): string { return '«' . ($t['payee'] ?: 'Sin comercio') . '» ' . number_format($t['amount'] / 100, 2) . ' · ' . $t['date']; }
$r->get('/transactions/{id}', function ($p) { $u = uid(); $t = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$t) throw new ApiError('No encontrada', 404); $t['splits'] = all('SELECT * FROM splits WHERE transaction_id=?', [$t['id']]); if ($t['transfer_id']) $t['transfer_account_id'] = val('SELECT account_id FROM transactions WHERE id=?', [$t['transfer_id']]); return $t; });
function saveSplits(int $txId, array $splits): void { q('DELETE FROM splits WHERE transaction_id=?', [$txId]); foreach ($splits as $s) insert('splits', ['transaction_id' => $txId, 'category_id' => !empty($s['category_id']) ? (int)$s['category_id'] : null, 'amount' => (int)$s['amount'], 'memo' => $s['memo'] ?? null]); }
$r->post('/transactions', function () {
    $u = uid(); $b = body(); $acct = (int)($b['account_id'] ?? 0);
    if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$acct, $u])) throw new ApiError('Cuenta inválida');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($b['date'] ?? ''))) throw new ApiError('Fecha inválida');
    // Captura sin conexión: el mismo client_id nunca crea dos veces la transacción (reintentos seguros).
    $cid = preg_replace('/[^a-zA-Z0-9-]/', '', (string)($b['client_id'] ?? '')); $cid = $cid !== '' ? 'off:' . substr($cid, 0, 60) : null;
    if ($cid && ($ex = one('SELECT id FROM transactions WHERE user_id=? AND external_id=?', [$u, $cid]))) return ['id' => (int)$ex['id'], 'duplicate' => true];
    $amount = (int)($b['amount'] ?? 0); $splits = $b['splits'] ?? []; $cat = !empty($b['category_id']) ? (int)$b['category_id'] : null; $payee = trim((string)($b['payee'] ?? '')); $tags = trim((string)($b['tags'] ?? ''), ', ');
    if (empty($b['transfer_account_id']) && !$splits && empty($b['no_rules'])) [$payee, $cat, $tags] = Finance::applyRules($u, $payee, $cat, $tags);
    $row = ['user_id' => $u, 'account_id' => $acct, 'date' => $b['date'], 'amount' => $amount, 'payee' => $payee, 'original_payee' => $b['payee'] ?? null, 'category_id' => $splits ? null : $cat, 'memo' => $b['memo'] ?? null, 'check_no' => $b['check_no'] ?? null, 'status' => $b['status'] ?? 'cleared', 'is_split' => $splits ? 1 : 0, 'tags' => $tags ?: null, 'tax_tag' => !empty($b['tax_tag']) ? substr((string)$b['tax_tag'], 0, 30) : null, 'created_at' => now()];
    if ($cid) $row['external_id'] = $cid;
    $id = insert('transactions', $row); if ($splits) saveSplits($id, $splits);
    logChange($u, 'create', $id, 'Creó ' . txLabel($row), ['id' => $id]);
    if (!empty($b['transfer_account_id'])) {
        $ta = (int)$b['transfer_account_id']; if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$ta, $u])) throw new ApiError('Cuenta destino inválida');
        $o = insert('transactions', ['user_id' => $u, 'account_id' => $ta, 'date' => $b['date'], 'amount' => -$amount, 'payee' => $payee, 'memo' => $b['memo'] ?? null, 'status' => $row['status'], 'transfer_id' => $id, 'created_at' => now()]);
        q('UPDATE transactions SET transfer_id=?, category_id=NULL WHERE id=?', [$o, $id]);
    }
    if (!empty($b['recurring_id'])) { $rc = one('SELECT * FROM recurring WHERE id=? AND user_id=?', [$b['recurring_id'], $u]); if ($rc) q('UPDATE recurring SET next_date=? WHERE id=?', [Finance::nextDate($rc['next_date'], $rc['frequency']), $rc['id']]); }
    return ['id' => $id];
});
$r->put('/transactions/{id}', function ($p) {
    $u = uid(); $b = body(); $t = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$t) throw new ApiError('No encontrada', 404);
    $d = [];
    foreach (['account_id' => 'i', 'date' => 's', 'amount' => 'i', 'payee' => 's', 'memo' => 's', 'check_no' => 's', 'status' => 's', 'tags' => 's', 'reviewed' => 'i', 'excluded' => 'i', 'flagged' => 'i', 'tax_tag' => 's'] as $k => $ty) if (array_key_exists($k, $b)) $d[$k] = $ty === 'i' ? (int)$b[$k] : ($b[$k] === '' ? null : $b[$k]);
    if (array_key_exists('category_id', $b)) $d['category_id'] = $b['category_id'] ? (int)$b['category_id'] : null;
    if (isset($b['splits'])) { $d['is_split'] = $b['splits'] ? 1 : 0; if ($b['splits']) $d['category_id'] = null; saveSplits((int)$t['id'], $b['splits']); }
    $chg = array_filter(array_keys($d), fn($k) => !in_array($k, ['is_split']) && (string)($t[$k] ?? '') !== (string)$d[$k]); if ($chg || isset($b['splits'])) logChange($u, 'update', (int)$t['id'], 'Editó ' . txLabel($t) . ' (' . implode(', ', $chg ?: ['división']) . ')', ['fields' => array_intersect_key($t, array_flip($chg ?: [])), 'splits' => isset($b['splits']) ? all('SELECT * FROM splits WHERE transaction_id=?', [$t['id']]) : null]);
    if ($d) q('UPDATE transactions SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($d))) . ' WHERE id=?', [...array_values($d), $t['id']]);
    if ($t['transfer_id']) { $sync = []; if (isset($d['date'])) $sync['date'] = $d['date']; if (isset($d['amount'])) $sync['amount'] = -$d['amount']; if (isset($d['payee'])) $sync['payee'] = $d['payee']; if ($sync) q('UPDATE transactions SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($sync))) . ' WHERE id=?', [...array_values($sync), $t['transfer_id']]); if (!empty($b['transfer_account_id'])) q('UPDATE transactions SET account_id=? WHERE id=? AND user_id=?', [(int)$b['transfer_account_id'], $t['transfer_id'], $u]); }
    return ['ok' => true];
});
$r->delete('/transactions/{id}', function ($p) {
    $u = uid(); $t = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$t) throw new ApiError('No encontrada', 404);
    $pair = $t['transfer_id'] ? one('SELECT * FROM transactions WHERE id=? AND user_id=?', [$t['transfer_id'], $u]) : null; logChange($u, 'delete', (int)$t['id'], 'Eliminó ' . txLabel($t), ['row' => $t, 'splits' => all('SELECT * FROM splits WHERE transaction_id=?', [$t['id']]), 'pair' => $pair]);
    foreach (array_filter([$t['id'], $t['transfer_id']]) as $id) { q('DELETE FROM splits WHERE transaction_id=?', [$id]); q('DELETE FROM tx_files WHERE transaction_id=? AND user_id=?', [$id, $u]); q('DELETE FROM transactions WHERE id=? AND user_id=?', [$id, $u]); }
    return ['ok' => true];
});
$r->post('/transactions/bulk', function () {
    $u = uid(); $ids = array_map('intval', body()['ids'] ?? []); if (!$ids) return ['ok' => true]; $in = implode(',', $ids); $b = body();
    switch ($b['action'] ?? '') {
        case 'delete': foreach (array_slice(all("SELECT * FROM transactions WHERE user_id=? AND id IN ($in) AND transfer_id IS NULL", [$u]), 0, 200) as $t) logChange($u, 'delete', (int)$t['id'], 'Eliminó ' . txLabel($t), ['row' => $t, 'splits' => all('SELECT * FROM splits WHERE transaction_id=?', [$t['id']]), 'pair' => null]); q("DELETE FROM splits WHERE transaction_id IN ($in)"); q("DELETE FROM transactions WHERE user_id=? AND id IN ($in)", [$u]); break;
        case 'category': q("UPDATE transactions SET category_id=? WHERE user_id=? AND id IN ($in) AND transfer_id IS NULL", [$b['category_id'] ?: null, $u]); break;
        case 'reviewed': q("UPDATE transactions SET reviewed=? WHERE user_id=? AND id IN ($in)", [empty($b['value']) ? 0 : 1, $u]); break;
        case 'excluded': q("UPDATE transactions SET excluded=? WHERE user_id=? AND id IN ($in)", [empty($b['value']) ? 0 : 1, $u]); break;
        case 'status': q("UPDATE transactions SET status=? WHERE user_id=? AND id IN ($in)", [$b['status'], $u]); break;
        case 'tag': $tag = trim((string)$b['tag']); foreach (all("SELECT id,tags FROM transactions WHERE user_id=? AND id IN ($in)", [$u]) as $t) { $tg = array_filter(explode(',', (string)$t['tags'])); if (!in_array($tag, $tg)) $tg[] = $tag; q('UPDATE transactions SET tags=? WHERE id=?', [implode(',', $tg), $t['id']]); } break;
    }
    return ['ok' => true];
});
$r->get('/payees', fn() => array_column(all('SELECT payee, COUNT(*) c FROM transactions WHERE user_id=? AND payee IS NOT NULL AND payee<>\'\' GROUP BY payee ORDER BY c DESC LIMIT 300', [uid()]), 'payee'));
$r->get('/tags', function () { $s = []; foreach (all('SELECT tags FROM transactions WHERE user_id=? AND tags IS NOT NULL', [uid()]) as $r) foreach (explode(',', $r['tags']) as $t) if ($t !== '') $s[$t] = ($s[$t] ?? 0) + 1; arsort($s); return array_map(fn($k, $v) => ['name' => $k, 'count' => $v], array_keys($s), $s); });
/** Texto base de un beneficiario para reglas: minúsculas, sin números/referencias finales. */
function ruleKey(string $payee): string { $k = strtolower(trim($payee)); $k = preg_replace('/[\s#*\-_\/]*(\d[\d\-\/\.]*)$/', '', $k); $k = preg_replace('/\s+/', ' ', $k); return trim($k); }
function ruleMatches(array $rule, string $payee): bool { $p = strtolower($rule['pattern']); $s = strtolower($payee); return match ($rule['match_type']) { 'equals' => $s === $p, 'starts' => str_starts_with($s, $p), default => $p !== '' && str_contains($s, $p) }; }
function ruleImpact(int $u, string $pattern, string $mt, ?int $cat): array {
    $n = 0; $unc = 0; $diff = 0; $ids = [];
    foreach (all('SELECT id, payee, category_id FROM transactions WHERE user_id=? AND transfer_id IS NULL AND is_split=0', [$u]) as $t) { if (!ruleMatches(['pattern' => $pattern, 'match_type' => $mt], (string)$t['payee'])) continue; $n++; if (!$t['category_id']) { $unc++; $ids[] = (int)$t['id']; } elseif ($cat && (int)$t['category_id'] !== $cat) $diff++; }
    return ['matches' => $n, 'uncategorized' => $unc, 'different' => $diff, 'ids' => $ids];
}
function ruleSuggestions(int $u): array {
    $rules = all('SELECT * FROM rules WHERE user_id=?', [$u]); $g = [];
    foreach (all("SELECT LOWER(TRIM(payee)) p, category_id, COUNT(*) c FROM transactions WHERE user_id=? AND transfer_id IS NULL AND is_split=0 AND payee IS NOT NULL AND payee<>'' GROUP BY LOWER(TRIM(payee)), category_id", [$u]) as $x) {
        $k = ruleKey($x['p']); if (strlen($k) < 3) continue; $g[$k]['total'] = ($g[$k]['total'] ?? 0) + (int)$x['c'];
        if ($x['category_id']) { $g[$k]['cats'][(int)$x['category_id']] = ($g[$k]['cats'][(int)$x['category_id']] ?? 0) + (int)$x['c']; $g[$k]['cat_total'] = ($g[$k]['cat_total'] ?? 0) + (int)$x['c']; } else $g[$k]['unc'] = ($g[$k]['unc'] ?? 0) + (int)$x['c'];
    }
    $cn = array_column(all('SELECT id, name FROM categories WHERE user_id=?', [$u]), 'name', 'id'); $out = [];
    foreach ($g as $k => $v) {
        if (empty($v['cats'])) continue; arsort($v['cats']); $best = array_key_first($v['cats']); $bc = $v['cats'][$best];
        if ($bc < 3 || $bc / $v['cat_total'] < 0.9) continue;
        foreach ($rules as $rl) if (ruleMatches($rl, $k)) continue 2;
        $out[] = ['pattern' => $k, 'match_type' => 'contains', 'category_id' => $best, 'category_name' => $cn[$best] ?? '', 'count' => $v['total'], 'consistency' => (int)round($bc / $v['cat_total'] * 100), 'uncategorized' => (int)($v['unc'] ?? 0)];
    }
    usort($out, fn($a, $b) => [$b['uncategorized'] > 0, $b['count']] <=> [$a['uncategorized'] > 0, $a['count']]); return array_slice($out, 0, 40);
}
$r->get('/rules/suggest', fn() => ruleSuggestions(uid()));
/** Centro de revisión: cuánto hay pendiente en cada tipo de revisión. */
$r->get('/review/summary', function () {
    $u = uid(); $c = fn($w) => (int)val("SELECT COUNT(*) FROM transactions WHERE user_id=? AND $w", [$u]);
    $dup = count(dupGroups($u)); $mer = count(Merchants::suggest($u)); $rul = count(ruleSuggestions($u));
    $out = ['unreviewed' => $c('reviewed=0 AND excluded=0'), 'uncategorized' => $c('category_id IS NULL AND is_split=0 AND transfer_id IS NULL AND excluded=0'), 'large' => $c('reviewed=0 AND excluded=0 AND transfer_id IS NULL AND ABS(amount)>=50000'), 'duplicates' => $dup, 'merchants' => $mer, 'rules' => $rul];
    $out['total'] = $out['unreviewed'] + $out['duplicates'] + $out['merchants'] + $out['rules']; return $out;
});
function ruleFromTx(array $t): array { $renamed = $t['original_payee'] && trim((string)$t['original_payee']) !== '' && trim((string)$t['original_payee']) !== trim((string)$t['payee']); return [ruleKey((string)($renamed ? $t['original_payee'] : $t['payee'])), $t['category_id'] ? (int)$t['category_id'] : null, $renamed ? trim((string)$t['payee']) : null]; }
$r->get('/rules/preview', function () { $u = uid();
    if (!empty($_GET['transaction_id'])) { $t = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [(int)$_GET['transaction_id'], $u]); if (!$t) throw new ApiError('Transacción no encontrada', 404); [$pat, $cat, $ren] = ruleFromTx($t);
        if (strlen($pat) < 3 || (!$cat && !$ren) || $t['transfer_id'] || $t['is_split']) return ['offer' => false];
        foreach (all('SELECT * FROM rules WHERE user_id=? ORDER BY id', [$u]) as $rl) if (ruleMatches($rl, $pat) && ((int)$rl['category_id'] === (int)$cat || !$cat) && ($rl['rename_to'] ?? null) == $ren) return ['offer' => false];
        $i = ruleImpact($u, $pat, 'contains', $cat); unset($i['ids']); return $i + ['offer' => true, 'pattern' => $pat, 'category_id' => $cat, 'rename_to' => $ren]; } $i = ruleImpact($u, strtolower(trim((string)($_GET['pattern'] ?? ''))), in_array($_GET['match_type'] ?? '', ['equals', 'starts']) ? $_GET['match_type'] : 'contains', !empty($_GET['category_id']) ? (int)$_GET['category_id'] : null); unset($i['ids']); return $i; });
/** Crea (o actualiza) una regla a partir de una transacción que el usuario corrigió a mano. */
$r->post('/rules/from-tx', function () {
    $u = uid(); $t = one('SELECT * FROM transactions WHERE id=? AND user_id=?', [(int)inp('transaction_id'), $u]); if (!$t) throw new ApiError('Transacción no encontrada', 404);
    [$pattern, $cat, $rename] = ruleFromTx($t); if (strlen($pattern) < 3) throw new ApiError('El beneficiario es muy corto para crear una regla'); if (!$cat && !$rename) throw new ApiError('La transacción no tiene categoría ni nombre que recordar');
    $same = one('SELECT * FROM rules WHERE user_id=? AND LOWER(pattern)=? AND match_type=?', [$u, $pattern, 'contains']);
    if ($same) { q('UPDATE rules SET category_id=?, rename_to=? WHERE id=?', [$cat, $rename, $same['id']]); $rid = (int)$same['id']; $upd = true; }
    else { $rid = insert('rules', ['user_id' => $u, 'match_type' => 'contains', 'pattern' => $pattern, 'rename_to' => $rename, 'category_id' => $cat, 'tags' => null]); $upd = false; }
    $shadow = null; foreach (all('SELECT * FROM rules WHERE user_id=? AND id<? ORDER BY id', [$u, $rid]) as $rl) if (ruleMatches($rl, $pattern)) { $shadow = $rl['pattern']; break; }
    $applied = 0; $mode = (string)inp('apply'); // '' | 'uncategorized' | 'all'
    if ($cat && in_array($mode, ['uncategorized', 'all'], true)) foreach (all('SELECT id, payee, category_id FROM transactions WHERE user_id=? AND transfer_id IS NULL AND is_split=0', [$u]) as $x) {
        if (!ruleMatches(['pattern' => $pattern, 'match_type' => 'contains'], (string)$x['payee'])) continue; if ($x['category_id'] && ($mode !== 'all' || (int)$x['category_id'] === $cat)) continue;
        q('UPDATE transactions SET category_id=? WHERE id=?', [$cat, $x['id']]); $applied++;
    }
    return ['rule_id' => $rid, 'pattern' => $pattern, 'updated_rule' => $upd, 'applied' => $applied, 'shadowed_by' => $shadow];
});
$r->post('/rules/apply', function () {
    $u = uid(); $rules = all('SELECT * FROM rules WHERE user_id=?', [$u]); $n = 0;
    foreach (all('SELECT id,payee,category_id,tags FROM transactions WHERE user_id=? AND transfer_id IS NULL AND is_split=0', [$u]) as $t) {
        [$pa, $c, $tg] = Finance::applyRules($u, (string)$t['payee'], $t['category_id'] ? (int)$t['category_id'] : null, (string)$t['tags'], $rules);
        if ($pa !== $t['payee'] || $c != $t['category_id'] || $tg !== (string)$t['tags']) { q('UPDATE transactions SET payee=?, category_id=?, tags=? WHERE id=?', [$pa, $c, $tg ?: null, $t['id']]); $n++; }
    }
    return ['updated' => $n];
});
$r->get('/duplicates', function () { return all('SELECT a.id, a.date, a.amount, a.payee, a.account_id, (SELECT COUNT(*) FROM transactions x WHERE x.user_id=a.user_id AND x.account_id=a.account_id AND x.date=a.date AND x.amount=a.amount AND LOWER(COALESCE(x.payee,\'\'))=LOWER(COALESCE(a.payee,\'\'))) n FROM transactions a WHERE a.user_id=? AND a.transfer_id IS NULL GROUP BY a.account_id, a.date, a.amount, a.payee HAVING n>1 ORDER BY a.date DESC LIMIT 100', [uid()]); });

// ---------- Budget ----------
$r->get('/budget', fn() => Reports::budgetFor(uid(), preg_match('/^\d{4}-\d{2}$/', $_GET['month'] ?? '') ? $_GET['month'] : date('Y-m')));
$r->put('/budget', function () {
    $u = uid(); $b = body(); $m = $b['month'] ?? 'default'; $c = (int)$b['category_id'];
    q('DELETE FROM budgets WHERE user_id=? AND category_id=? AND month=?', [$u, $c, $m]);
    if (isset($b['amount']) && $b['amount'] !== null) insert('budgets', ['user_id' => $u, 'category_id' => $c, 'month' => $m, 'amount' => (int)$b['amount']]);
    return ['ok' => true];
});
$r->post('/budget/copy', function () { $u = uid(); $from = body()['from']; $to = body()['to']; $cur = Reports::budgetFor($u, $from); foreach ($cur['categories'] as $c) { q('DELETE FROM budgets WHERE user_id=? AND category_id=? AND month=?', [$u, $c['category_id'], $to]); if ($c['budget'] > 0) insert('budgets', ['user_id' => $u, 'category_id' => $c['category_id'], 'month' => $to, 'amount' => $c['budget']]); } return ['ok' => true]; });

// ---------- Dashboard, upcoming, net worth, reports ----------
$r->get('/dashboard', function () {
    $u = uid(); $m = date('Y-m'); [$f, $t] = Reports::monthRange($m); $cats = Reports::categoryTree($u);
    $spend = Reports::spendByRoot($u, $f, $t); $top = [];
    foreach (array_slice($spend, 0, 8, true) as $id => $v) $top[] = ['category_id' => $id, 'name' => $cats[$id]['name'] ?? 'Sin categoría', 'color' => $cats[$id]['color'] ?? '#94a3b8', 'amount' => $v];
    $monthly = Reports::monthly($u, 12); $cur = end($monthly);
    $bud = Reports::budgetFor($u, $m); $bt = 0; $bs = 0; foreach ($bud['categories'] as $c) if ($c['budget'] > 0) { $bt += $c['budget']; $bs += $c['spent']; }
    $goals = all('SELECT g.*, a.name account_name FROM goals g LEFT JOIN accounts a ON a.id=g.account_id WHERE g.user_id=? ORDER BY g.id LIMIT 6', [$u]);
    $bal = Finance::balances($u);
    foreach ($goals as &$g) { if ($g['account_id']) { foreach ($bal as $a) if ($a['id'] == $g['account_id']) $g['current'] = $g['kind'] === 'debt' ? $g['target'] - abs($a['balance']) : $a['balance']; } }
    $hist = Finance::networthSeries($u);
    return ['month' => $m, 'income' => $cur['income'], 'expense' => $cur['expense'], 'monthly' => $monthly, 'top_categories' => $top, 'budget_total' => $bt, 'budget_spent' => $bs,
        'upcoming' => array_slice(Reports::upcoming($u, 30), 0, 12), 'overdue' => all('SELECT id, kind, name, amount, next_date AS date FROM recurring WHERE user_id=? AND active=1 AND next_date<? ORDER BY next_date LIMIT 6', [$u, date('Y-m-d')]), 'goals' => $goals, 'recent' => txRows($u, ['limit' => 8], false)['rows'], 'networth' => Finance::networth($u), 'networth_history' => $hist,
        'alerts' => Reports::alerts($u), 'insights' => Reports::insights($u), 'accounts' => $bal, 'inv_history' => Finance::portfolioHistory($u, date('Y-m-d', strtotime('-35 days'))), 'health' => Reports::health($u), 'review' => Reports::review($u), 'budget_cats' => $bud['categories'], 'positions' => Finance::positions($u), 'spent_week' => Reports::spentSince($u, date('Y-m-d', strtotime('last sunday', strtotime('tomorrow')))), 'week_start' => date('Y-m-d', strtotime('last sunday', strtotime('tomorrow')))];
});
$r->get('/upcoming', fn() => Reports::upcoming(uid(), (int)($_GET['days'] ?? 60)));
$r->get('/plan', fn() => Reports::plan(uid(), preg_match('/^\d{4}-\d{2}$/', $_GET['month'] ?? '') ? $_GET['month'] : date('Y-m')));
$r->get('/networth', function () {
    $u = uid(); $bal = array_values(array_filter(Finance::balances($u), fn($a) => !$a['closed']));
    $from = preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['from'] ?? '') ? $_GET['from'] : date('Y-01-01'); $ch = array_column(all('SELECT account_id, SUM(amount) s FROM transactions WHERE user_id=? AND date>=? GROUP BY account_id', [$u, $from]), 's', 'account_id');
    foreach ($bal as &$a) $a['change'] = (int)($ch[$a['id']] ?? 0); unset($a);
    return ['current' => Finance::networth($u), 'history' => Finance::networthSeries($u), 'accounts' => $bal];
});
function forecastCompute(int $u, int $days, int $min, bool $sv): array {
    $liquid = array_values(array_filter(Finance::balances($u), fn($a) => !$a['closed'] && (in_array($a['type'], ['checking', 'cash'], true) || ($sv && $a['type'] === 'savings'))));
    $start = array_sum(array_column($liquid, 'balance')); $ids = array_column($liquid, 'id');
    $ev = array_values(array_filter(Reports::upcoming($u, $days), fn($e) => $e['kind'] !== 'transfer' && $e['date'] >= date('Y-m-d') && (empty($e['account_id']) || in_array($e['account_id'], $ids))));
    $from = date('Y-m-d', strtotime('-90 days')); $exp90 = (int)val('SELECT COALESCE(SUM(-amount),0) FROM transactions WHERE user_id=? AND amount<0 AND transfer_id IS NULL AND excluded=0 AND date>=?', [$u, $from]);
    $mult = ['weekly' => 52, 'biweekly' => 26, 'semimonthly' => 24, 'monthly' => 12, 'quarterly' => 4, 'yearly' => 1]; $rec90 = 0;
    foreach (all('SELECT kind, amount, frequency FROM recurring WHERE user_id=? AND active=1', [$u]) as $x) if (in_array($x['kind'], ['bill', 'subscription'], true)) $rec90 += (int)round($x['amount'] * ($mult[$x['frequency']] ?? 12) * 90 / 365);
    $daily = max(0, (int)round(($exp90 - $rec90) / 90)); $by = []; foreach ($ev as $e) $by[$e['date']][] = $e;
    $scen = ['expected' => 1.0, 'cautious' => 1.25, 'optimistic' => 0.8]; $series = []; $events = []; $low = null; $firstBelow = null;
    foreach ($scen as $k => $f) {
        $bal = $start; $vals = [$bal];
        for ($i = 1; $i <= $days; $i++) {
            $d = date('Y-m-d', strtotime("+$i days")); foreach ($by[$d] ?? [] as $e) { $bal += $e['kind'] === 'income' ? $e['amount'] : -$e['amount']; if ($k === 'expected') $events[] = ['date' => $d, 'name' => $e['name'], 'kind' => $e['kind'], 'amount' => $e['kind'] === 'income' ? $e['amount'] : -$e['amount']]; }
            $bal -= (int)round($daily * $f); $vals[] = $bal;
            if ($k === 'expected') { if ($low === null || $bal < $low['balance']) $low = ['date' => $d, 'balance' => $bal]; if ($firstBelow === null && $bal < $min) $firstBelow = ['date' => $d, 'balance' => $bal]; }
        }
        $series[$k] = $vals;
    }
    $run = $start; $dayBal = $series['expected']; $dates = []; for ($i = 0; $i <= $days; $i++) $dates[] = date('Y-m-d', strtotime("+$i days"));
    foreach ($events as &$e) { $e['balance'] = $dayBal[array_search($e['date'], $dates)] ?? null; } unset($e);
    $inc = array_sum(array_map(fn($e) => $e['amount'] > 0 ? $e['amount'] : 0, $events)); $out = array_sum(array_map(fn($e) => $e['amount'] < 0 ? -$e['amount'] : 0, $events));
    return ['start' => $start, 'days' => $days, 'min' => $min, 'daily_spend' => $daily, 'dates' => $dates, 'series' => $series, 'events' => $events, 'lowest' => $low, 'first_below' => $firstBelow, 'income_scheduled' => $inc, 'bills_scheduled' => $out, 'accounts' => array_map(fn($a) => ['id' => $a['id'], 'name' => $a['name'], 'balance' => $a['balance']], $liquid)];
}
$r->get('/insights/home', fn() => Insights::home(uid(), (string)($_GET['since'] ?? '')));
$r->get('/forecast', fn() => forecastCompute(uid(), max(14, min(180, (int)($_GET['days'] ?? 60))), (int)($_GET['min'] ?? 0), ($_GET['savings'] ?? '0') === '1'));
/** Calendario financiero de un mes: eventos programados, movimientos reales por día y saldo proyectado. */
$r->get('/calendar', function () {
    $u = uid(); $month = preg_match('/^\d{4}-\d{2}$/', $_GET['month'] ?? '') ? $_GET['month'] : date('Y-m'); $first = $month . '-01'; $last = date('Y-m-t', strtotime($first)); $today = date('Y-m-d'); $nd = (int)date('t', strtotime($first));
    $ev = []; $ids = [];
    $span = max(1, min(370, (int)ceil((strtotime($last) - strtotime($today)) / 86400) + 1));
    if ($last >= $today) foreach (Reports::upcoming($u, $span) as $e) if ($e['date'] >= $first && $e['date'] <= $last && $e['kind'] !== 'transfer') $ev[] = ['date' => $e['date'], 'kind' => $e['kind'] === 'income' ? 'income' : 'bill', 'name' => $e['name'], 'amount' => $e['kind'] === 'income' ? $e['amount'] : -$e['amount'], 'autopay' => (int)$e['autopay'], 'recurring_id' => $e['id'], 'overdue' => $e['date'] < $today];
    foreach (all('SELECT name, target, current, target_date FROM goals WHERE user_id=? AND target_date>=? AND target_date<=?', [$u, $first, $last]) as $g) $ev[] = ['date' => $g['target_date'], 'kind' => 'goal', 'name' => $g['name'], 'amount' => (int)$g['target'] - (int)$g['current'], 'autopay' => 0, 'recurring_id' => null, 'overdue' => false];
    foreach (Finance::balances($u) as $a) if ($a['type'] === 'credit' && !$a['closed'] && !empty($a['due_day'])) { $dd = min((int)$a['due_day'], $nd); $ev[] = ['date' => sprintf('%s-%02d', $month, $dd), 'kind' => 'card', 'name' => 'Vence ' . $a['name'], 'amount' => $a['balance'] < 0 ? $a['balance'] : 0, 'autopay' => 0, 'recurring_id' => null, 'overdue' => false]; }
    $act = []; foreach (all('SELECT date, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) spent, SUM(CASE WHEN amount>0 THEN amount ELSE 0 END) inc, COUNT(*) n FROM transactions WHERE user_id=? AND date>=? AND date<=? AND transfer_id IS NULL AND excluded=0 GROUP BY date', [$u, $first, $last]) as $x) $act[$x['date']] = ['spent' => (int)$x['spent'], 'income' => (int)$x['inc'], 'n' => (int)$x['n']];
    $min = (int)round(((float)Reports::alertPrefs($u)['low_balance']) * 100); $proj = [];
    $horizon = (int)ceil((strtotime($last) - strtotime($today)) / 86400);
    if ($horizon >= 1 && $horizon <= 180) { $f = forecastCompute($u, max(14, $horizon), $min, false); foreach ($f['dates'] as $i => $d) if ($d >= $first && $d <= $last) $proj[$d] = ['expected' => $f['series']['expected'][$i], 'cautious' => $f['series']['cautious'][$i]]; }
    usort($ev, fn($a, $b) => [$a['date'], $a['kind']] <=> [$b['date'], $b['kind']]);
    $inc = 0; $out = 0; foreach ($ev as $e) { if ($e['kind'] === 'income') $inc += $e['amount']; elseif ($e['kind'] === 'bill') $out += -$e['amount']; }
    $tight = array_keys(array_filter($proj, fn($p) => $p['expected'] < $min)); $lowest = null; foreach ($proj as $d => $p) if ($lowest === null || $p['expected'] < $lowest['balance']) $lowest = ['date' => $d, 'balance' => $p['expected']];
    $spent = array_sum(array_column($act, 'spent')); $earned = array_sum(array_column($act, 'income'));
    return ['month' => $month, 'today' => $today, 'events' => $ev, 'actual' => $act, 'projected' => $proj, 'min' => $min, 'summary' => ['income_expected' => $inc, 'bills_due' => $out, 'spent' => $spent, 'earned' => $earned, 'tight_days' => $tight, 'lowest' => $lowest, 'end_balance' => $proj ? $proj[array_key_last($proj)]['expected'] : null]];
});
/** Punto de partida del simulador «¿Puedo permitírmelo?»: efectivo hoy, flujo de 90 días y ritmo mensual. */
$r->get('/afford/base', function () {
    $u = uid(); $m = Reports::monthly($u, 7); array_pop($m); $n = max(1, count($m)); $inc = (int)round(array_sum(array_column($m, 'income')) / $n); $exp = (int)round(array_sum(array_column($m, 'expense')) / $n);
    $f = forecastCompute($u, 90, 0, false); $sav = 0; foreach (Finance::balances($u) as $a) if (!$a['closed'] && $a['type'] === 'savings') $sav += $a['balance'];
    return ['cash' => $f['start'], 'savings' => $sav, 'dates' => $f['dates'], 'expected' => $f['series']['expected'], 'cautious' => $f['series']['cautious'], 'avg_income' => $inc, 'avg_expense' => $exp, 'months' => $n,
        'goals' => array_map(fn($g) => ['name' => $g['name'], 'target' => (int)$g['target'], 'current' => (int)$g['current'], 'monthly' => (int)$g['monthly']], all('SELECT name, target, current, monthly FROM goals WHERE user_id=? AND target>current ORDER BY target_date IS NULL, target_date LIMIT 5', [$u]))];
});
$r->get('/whatif/base', function () {
    $u = uid(); $m = Reports::monthly($u, 7); array_pop($m); $n = max(1, count($m)); $inc = (int)round(array_sum(array_column($m, 'income')) / $n); $exp = (int)round(array_sum(array_column($m, 'expense')) / $n);
    $nw = Finance::networth($u); $bal = array_filter(Finance::balances($u), fn($a) => !$a['closed']); $liq = 0; $inv = 0; $debts = [];
    foreach ($bal as $a) { if (in_array($a['type'], ['checking', 'cash', 'savings'], true)) $liq += $a['balance']; if (in_array($a['type'], ['investment', 'retirement'], true)) $inv += $a['balance']; if ($a['balance'] < 0 && in_array($a['type'], ['credit', 'loan', 'mortgage'], true)) $debts[] = ['name' => $a['name'], 'balance' => -$a['balance'], 'apr' => (int)($a['apr'] ?? 0)]; }
    return ['net' => $nw['net'], 'assets' => $nw['assets'], 'liabilities' => $nw['liabilities'], 'liquid' => $liq, 'invested' => $inv, 'income' => $inc, 'expense' => $exp, 'debts' => $debts, 'goals' => all('SELECT id, name, target, current, monthly FROM goals WHERE user_id=?', [$u])];
});
$r->get('/budget/history', function () {
    $u = uid(); $n = max(3, min(24, (int)($_GET['months'] ?? 12))); $out = []; $per = []; $end = preg_match('/^\d{4}-\d{2}$/', $_GET['end'] ?? '') ? $_GET['end'] : date('Y-m');
    for ($i = $n - 1; $i >= 0; $i--) {
        $m = date('Y-m', strtotime($end . '-01' . " -$i months")); $b = Reports::budgetFor($u, $m); $bt = 0; $bs = 0;
        foreach ($b['categories'] as $c) { if ($c['budget'] > 0) { $bt += $c['budget']; $bs += $c['spent']; } $per[$c['category_id']]['name'] = $c['name']; $per[$c['category_id']]['color'] = $c['color']; $per[$c['category_id']]['budget'][] = $c['budget']; $per[$c['category_id']]['spent'][] = $c['spent']; }
        $out[] = ['month' => $m, 'budget' => $bt, 'spent' => $bs, 'income' => $b['income_actual'], 'total_spent' => array_sum(array_column($b['categories'], 'spent'))];
    }
    $cat = []; foreach ($per as $id => $x) { $sp = $x['spent']; $last6 = array_slice($sp, -6); $avg = count($last6) ? (int)round(array_sum($last6) / count($last6)) : 0; $bud = end($x['budget']) ?: 0; if (!$bud && !$avg) continue;
        $over = 0; foreach ($sp as $k => $v) if (($x['budget'][$k] ?? 0) > 0 && $v > $x['budget'][$k]) $over++;
        $cat[] = ['id' => $id, 'name' => $x['name'], 'color' => $x['color'], 'budget' => $bud, 'avg6' => $avg, 'spent' => $sp, 'months_over' => $over, 'suggested' => (int)(ceil($avg * 1.05 / 500) * 500)]; }
    usort($cat, fn($a, $b) => $b['avg6'] <=> $a['avg6']); return ['months' => $out, 'categories' => $cat];
});
$r->get('/analysis', fn() => Analysis::run(uid(), (int)($_GET['months'] ?? 6)));
$r->post('/reports/run', fn() => Reports::run(uid(), body()));
crud($r, '/spend-watch', 'spend_watch', ['name' => 's', 'config' => 's', 'color' => 's'], 'name', ['created' => true]);
crud($r, '/saved-reports', 'saved_reports', ['name' => 's', 'config' => 's'], 'id', ['created' => true]);
$r->get('/reports/{kind}', function ($p) {
    $u = uid(); $from = $_GET['from'] ?? date('Y-01-01'); $to = $_GET['to'] ?? date('Y-m-d'); $acct = !empty($_GET['account_id']) ? (int)$_GET['account_id'] : null; $cats = Reports::categoryTree($u);
    $aw = $acct ? ' AND account_id=' . $acct : '';
    switch ($p['kind']) {
        case 'category': case 'income_category':
            $inc = $p['kind'] === 'income_category'; $rows = []; $tot = 0;
            foreach (all('SELECT cat, SUM(amount) a FROM (' . Reports::flatSql() . ") f WHERE date>=? AND date<=? AND amount" . ($inc ? '>0' : '<0') . "$aw GROUP BY cat", [$u, $from, $to]) as $x) {
                $root = Reports::rootOf($cats, $x['cat'] ? (int)$x['cat'] : null) ?? 0; $v = abs((int)$x['a']); $rows[$root] ??= ['category_id' => $root, 'name' => $cats[$root]['name'] ?? 'Sin categoría', 'color' => $cats[$root]['color'] ?? '#94a3b8', 'amount' => 0, 'children' => []]; $rows[$root]['amount'] += $v; $tot += $v;
                $cn = $x['cat'] ? ($cats[(int)$x['cat']]['name'] ?? '') : 'Sin categoría'; $rows[$root]['children'][] = ['name' => $cn, 'amount' => $v];
            }
            usort($rows, fn($a, $b) => $b['amount'] <=> $a['amount']); return ['rows' => array_values($rows), 'total' => $tot];
        case 'monthly': $n = max(2, min(36, (int)($_GET['months'] ?? 12))); return ['rows' => Reports::monthly($u, $n)];
        case 'payee':
            $rows = all('SELECT payee, COUNT(*) n, SUM(amount) a FROM (' . Reports::flatSql() . ") f WHERE date>=? AND date<=? AND amount<0 AND payee<>''$aw GROUP BY payee ORDER BY a LIMIT 40", [$u, $from, $to]);
            return ['rows' => array_map(fn($x) => ['payee' => $x['payee'], 'count' => (int)$x['n'], 'amount' => -(int)$x['a']], $rows)];
        case 'tag': $s = []; foreach (all('SELECT tags, amount FROM transactions WHERE user_id=? AND tags IS NOT NULL AND date>=? AND date<=? AND transfer_id IS NULL', [$u, $from, $to]) as $x) foreach (explode(',', $x['tags']) as $t) if ($t !== '') $s[$t] = ($s[$t] ?? 0) + (int)$x['amount']; return ['rows' => array_map(fn($k, $v) => ['tag' => $k, 'amount' => $v], array_keys($s), $s)];
        case 'cashflow_accounts': return ['rows' => all('SELECT a.name, SUM(CASE WHEN t.amount>0 THEN t.amount ELSE 0 END) inc, SUM(CASE WHEN t.amount<0 THEN -t.amount ELSE 0 END) exp FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.user_id=? AND t.date>=? AND t.date<=? AND t.transfer_id IS NULL GROUP BY a.name', [$u, $from, $to])];
    }
    throw new ApiError('Informe desconocido', 404);
});

// ---------- Investments ----------
$r->get('/investments/history', function () {
    $d = ['1W' => 7, '1M' => 30, '3M' => 90, '6M' => 180, '1Y' => 365, '5Y' => 1825]; $r = $_GET['range'] ?? '3M';
    $from = isset($d[$r]) ? date('Y-m-d', strtotime('-' . $d[$r] . ' days')) : ($r === 'YTD' ? date('Y-01-01') : '0000-00-00');
    $a = !empty($_GET['account_id']) ? (int)$_GET['account_id'] : null;
    return ['range' => $r, 'series' => Finance::portfolioHistory(uid(), $from, $a)];
});
$r->get('/investments/benchmark', function () {
    $u = uid(); $sym = strtoupper(preg_replace('/[^A-Za-z0-9.^]/', '', (string)($_GET['symbol'] ?? 'SPY'))) ?: 'SPY'; $rg = $_GET['range'] ?? '1Y';
    $d = ['1W' => 7, '1M' => 30, '3M' => 90, '6M' => 180, '1Y' => 365, '5Y' => 1825]; $from = isset($d[$rg]) ? date('Y-m-d', strtotime('-' . $d[$rg] . ' days')) : ($rg === 'YTD' ? date('Y-01-01') : '0000-00-00');
    $a = !empty($_GET['account_id']) ? (int)$_GET['account_id'] : null; $port = Finance::portfolioHistory($u, $from, $a); $note = null;
    $last = val('SELECT MAX(date) FROM index_prices WHERE symbol=?', [$sym]);
    if (!$last || $last < date('Y-m-d', strtotime('-5 days'))) {
        try { $h = Quotes::history($sym); if (!$h) throw new ApiError('Sin datos para ' . $sym, 404); q('DELETE FROM index_prices WHERE symbol=?', [$sym]); db()->beginTransaction(); foreach ($h as [$dt, $c]) insert('index_prices', ['symbol' => $sym, 'date' => $dt, 'close' => $c]); db()->commit(); $last = $h[count($h) - 1][0]; }
        catch (Throwable $e) { if (db()->inTransaction()) db()->rollBack(); if (!$last) throw new ApiError('No se pudo obtener el historial de ' . $sym . ': ' . $e->getMessage(), 502); $note = 'Usando datos guardados hasta ' . $last . ' (' . $e->getMessage() . ')'; }
    }
    $prices = array_map(fn($x) => [$x['date'], (int)$x['close']], all('SELECT date, close FROM index_prices WHERE symbol=? ORDER BY date', [$sym]));
    return ['symbol' => $sym, 'range' => $rg, 'cached_until' => $last, 'note' => $note] + Quotes::compare($port, $prices);
});
$r->get('/investments/irr', function () {
    $d = ['1W' => 7, '1M' => 30, '3M' => 90, '6M' => 180, '1Y' => 365, '5Y' => 1825]; $rg = $_GET['range'] ?? '3M'; $u = uid();
    $from = isset($d[$rg]) ? date('Y-m-d', strtotime('-' . $d[$rg] . ' days')) : ($rg === 'YTD' ? date('Y-01-01') : '0000-00-00');
    $out = ['total' => Finance::irr($u, $from, !empty($_GET['account_id']) ? (int)$_GET['account_id'] : null), 'accounts' => []];
    foreach (all("SELECT id FROM accounts WHERE user_id=? AND type IN ('investment','retirement')", [$u]) as $a) $out['accounts'][$a['id']] = Finance::irr($u, $from, (int)$a['id']);
    return $out;
});
/** Análisis profundo: lotes, ganancias realizadas, dividendos, asignación y rebalanceo. */
$r->get('/investments/analysis', function () {
    $u = uid(); $method = ($_GET['method'] ?? 'fifo') === 'avg' ? 'avg' : 'fifo'; $pos = Finance::positions($u); $accts = array_values(array_filter(Finance::balances($u), fn($a) => !$a['closed'] && in_array($a['type'], ['investment', 'retirement'])));
    $lr = Portfolio::lots($u, $method); $set = json_decode(val('SELECT settings FROM users WHERE id=?', [actorId()]) ?: '{}', true) ?: []; $targets = is_array($set['alloc_targets'] ?? null) ? $set['alloc_targets'] : [];
    $harvest = array_values(array_filter($lr['lots'], fn($l) => $l['gain'] < 0 && $l['basis'] > 0)); usort($harvest, fn($a, $b) => $a['gain'] <=> $b['gain']);
    return ['method' => $method, 'lots' => $lr['lots'], 'realized' => array_slice($lr['realized'], 0, 300), 'realized_summary' => Portfolio::realizedSummary($lr['realized']), 'harvest' => array_slice($harvest, 0, 10),
        'unrealized' => ['short' => array_sum(array_map(fn($l) => $l['term'] === 'short' ? $l['gain'] : 0, $lr['lots'])), 'long' => array_sum(array_map(fn($l) => $l['term'] === 'long' ? $l['gain'] : 0, $lr['lots']))],
        'income' => Portfolio::income($u, $pos), 'allocation' => Portfolio::allocation($u, $pos, $accts, $targets), 'targets' => $targets];
});
$r->get('/investments', function () {
    $u = uid(); $pos = Finance::positions($u); $accts = array_values(array_filter(Finance::balances($u), fn($a) => in_array($a['type'], ['investment', 'retirement'])));
    $alloc = []; foreach ($pos as $p) $alloc[$p['type']] = ($alloc[$p['type']] ?? 0) + $p['value'];
    $cash = 0; foreach ($accts as $a) $cash += $a['balance'] - array_sum(array_map(fn($p) => $p['account_id'] == $a['id'] ? $p['value'] : 0, $pos)); if ($cash > 0) $alloc['cash'] = $cash;
    $inc = (int)val("SELECT COALESCE(SUM(amount),0) FROM investment_tx WHERE user_id=? AND action='div'", [$u]);
    return ['positions' => $pos, 'accounts' => $accts, 'allocation' => $alloc, 'income' => $inc, 'transactions' => all('SELECT i.*, s.symbol FROM investment_tx i LEFT JOIN securities s ON s.id=i.security_id WHERE i.user_id=? ORDER BY i.date DESC, i.id DESC LIMIT 500', [$u]), 'securities' => all('SELECT * FROM securities WHERE user_id=? ORDER BY symbol', [$u])];
});
$r->post('/investments/tx', function () {
    $u = uid(); $b = body(); $acct = (int)$b['account_id']; if (!one('SELECT id FROM accounts WHERE id=? AND user_id=?', [$acct, $u])) throw new ApiError('Cuenta inválida');
    $sid = !empty($b['security_id']) ? (int)$b['security_id'] : null;
    if (!$sid && !empty($b['symbol'])) { $sym = strtoupper(trim($b['symbol'])); $sid = one('SELECT id FROM securities WHERE user_id=? AND symbol=?', [$u, $sym])['id'] ?? insert('securities', ['user_id' => $u, 'symbol' => $sym, 'name' => $b['name'] ?? $sym, 'type' => $b['type'] ?? 'stock', 'price' => (int)($b['price'] ?? 0), 'price_date' => $b['date']]); }
    $qty = (float)($b['quantity'] ?? 0); $price = (int)($b['price'] ?? 0); $fees = (int)($b['fees'] ?? 0); $amount = isset($b['amount']) ? (int)$b['amount'] : (int)round($qty * $price);
    $id = insert('investment_tx', ['user_id' => $u, 'account_id' => $acct, 'security_id' => $sid, 'date' => $b['date'], 'action' => $b['action'], 'quantity' => $qty, 'price' => $price, 'fees' => $fees, 'amount' => $amount, 'memo' => $b['memo'] ?? null]);
    if ($sid && $price > 0) { q('UPDATE securities SET price=?, price_date=? WHERE id=?', [$price, $b['date'], $sid]); Finance::recordPrice((int)$sid, (string)$b['date'], (int)$price); }
    Finance::snapshot($u); return ['id' => $id];
});
$r->delete('/investments/tx/{id}', function ($p) { q('DELETE FROM investment_tx WHERE id=? AND user_id=?', [$p['id'], uid()]); return ['ok' => true]; });

// ---------- Import / Export ----------
$parseInput = function (): array {
    $fmt = strtolower((string)inp('format')); $text = (string)inp('text'); $o = inp('options', []) ?: [];
    if ($text === '') throw new ApiError('Archivo vacío');
    if ($fmt === '') $fmt = str_contains($text, '<OFX') || str_contains($text, '<ofx') ? 'ofx' : (str_starts_with(ltrim($text), '!') ? 'qif' : 'csv');
    $order = $o['date_order'] ?? ($fmt === 'qif' ? QifParser::detectOrder($text) : 'mdy');
    $parsed = match ($fmt) { 'qif' => QifParser::parse($text, $order), 'ofx', 'qfx' => OfxParser::parse($text), default => CsvParser::parse($text, $o['mapping'] ?? null, $order, $o['default_account'] ?? 'Importada') };
    return [$fmt, $parsed, $o];
};
$r->post('/import/preview', function () use ($parseInput) {
    $u = uid(); [$fmt, $parsed, $o] = $parseInput(); $o['format'] = $fmt;
    $res = Importer::run($u, $parsed, $o, false); $res['format'] = $fmt; $res['categories_in_file'] = count($parsed['categories']);
    if ($fmt === 'csv') { $res['header'] = $parsed['header']; $res['mapping'] = $parsed['mapping']; }
    return $res;
});
$r->post('/import/commit', function () use ($parseInput) {
    $u = uid(); [$fmt, $parsed, $o] = $parseInput(); $o['format'] = $fmt; $o['filename'] = inp('filename', '');
    if (!empty($parsed['categories'])) { $cache = []; foreach ($parsed['categories'] as $c) Finance::categoryByPath($u, $c['name'], $cache, $c['kind'] === 'income' ? 1 : -1); }
    $res = Importer::run($u, $parsed, $o, true); $res['format'] = $fmt; return $res;
});
$r->get('/import/batches', fn() => all('SELECT * FROM import_batches WHERE user_id=? ORDER BY id DESC LIMIT 30', [uid()]));
$r->delete('/import/batches/{id}', function ($p) { $u = uid(); q('DELETE FROM splits WHERE transaction_id IN (SELECT id FROM transactions WHERE user_id=? AND batch_id=?)', [$u, $p['id']]); q('DELETE FROM transactions WHERE user_id=? AND batch_id=?', [$u, $p['id']]); q('DELETE FROM import_batches WHERE id=? AND user_id=?', [$p['id'], $u]); Finance::snapshot($u); return ['ok' => true]; });
$r->get('/export/{fmt}', function ($p) {
    $u = uid(); $fmt = $p['fmt'];
    if ($fmt === 'json') {
        $d = ['version' => 2, 'app' => 'FinPlanner', 'exported' => now()]; foreach (['accounts', 'categories', 'transactions', 'splits' => 'SELECT s.* FROM splits s JOIN transactions t ON t.id=s.transaction_id WHERE t.user_id=?', 'rules', 'budgets', 'goals', 'recurring', 'securities', 'investment_tx', 'watchlist', 'refunds', 'credit_scores', 'saved_reports', 'spend_watch', 'security_prices' => 'SELECT p.* FROM security_prices p JOIN securities s ON s.id=p.security_id WHERE s.user_id=?'] as $k => $t) $d[is_int($k) ? $t : $k] = all(is_int($k) ? "SELECT * FROM $t WHERE user_id=?" : $t, [$u]);
        header('Content-Type: application/json'); header('Content-Disposition: attachment; filename="finplanner-backup-' . date('Y-m-d') . '.json"'); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); exit;
    }
    $rows = all('SELECT t.*, a.name an, c.name cn, pc.name pn, ta.name tn FROM transactions t JOIN accounts a ON a.id=t.account_id LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN categories pc ON pc.id=c.parent_id LEFT JOIN transactions tt ON tt.id=t.transfer_id LEFT JOIN accounts ta ON ta.id=tt.account_id WHERE t.user_id=?' . (!empty($_GET['account_id']) ? ' AND t.account_id=' . (int)$_GET['account_id'] : '') . ' ORDER BY a.name, t.date, t.id', [$u]);
    $catName = fn($x) => $x['pn'] ? $x['pn'] . ':' . $x['cn'] : ($x['cn'] ?? '');
    if ($fmt === 'csv') {
        header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="finplanner-transactions-' . date('Y-m-d') . '.csv"');
        $o = fopen('php://output', 'w'); fwrite($o, "\xEF\xBB\xBF"); fputcsv($o, ['Date', 'Account', 'Payee', 'Amount', 'Category', 'Tags', 'Memo', 'Check Number', 'Status'], ',', '"', '');
        foreach ($rows as $x) fputcsv($o, [$x['date'], $x['an'], $x['payee'], number_format($x['amount'] / 100, 2, '.', ''), $x['tn'] ? '[' . $x['tn'] . ']' : $catName($x), $x['tags'], $x['memo'], $x['check_no'], $x['status']], ',', '"', ''); exit;
    }
    if ($fmt === 'qif') {
        header('Content-Type: application/qif'); header('Content-Disposition: attachment; filename="finplanner-' . date('Y-m-d') . '.qif"');
        $typeMap = ['credit' => 'CCard', 'cash' => 'Cash', 'asset' => 'Oth A', 'liability' => 'Oth L', 'loan' => 'Oth L', 'mortgage' => 'Oth L', 'investment' => 'Bank', 'retirement' => 'Bank'];
        $by = []; foreach ($rows as $x) $by[$x['an']][] = $x; $accts = array_column(all('SELECT name,type FROM accounts WHERE user_id=?', [$u]), 'type', 'name');
        echo "!Option:AutoSwitch\n!Account\n"; foreach (array_keys($accts) as $n) echo "N$n\nT" . ($typeMap[$accts[$n]] ?? 'Bank') . "\n^\n"; echo "!Clear:AutoSwitch\n";
        foreach ($by as $n => $list) { echo "!Account\nN$n\nT" . ($typeMap[$accts[$n]] ?? 'Bank') . "\n^\n!Type:" . ($typeMap[$accts[$n]] ?? 'Bank') . "\n";
            foreach ($list as $x) { echo 'D' . date('m/d/Y', strtotime($x['date'])) . "\nT" . number_format($x['amount'] / 100, 2, '.', '') . "\n"; if ($x['payee']) echo 'P' . $x['payee'] . "\n"; if ($x['memo']) echo 'M' . $x['memo'] . "\n"; if ($x['check_no']) echo 'N' . $x['check_no'] . "\n"; echo 'C' . ($x['status'] === 'reconciled' ? 'X' : '*') . "\n";
                if ($x['tn']) echo "L[{$x['tn']}]\n"; elseif ($catName($x)) echo 'L' . $catName($x) . ($x['tags'] ? '/' . str_replace(',', ':', $x['tags']) : '') . "\n";
                foreach (all('SELECT s.*, c.name FROM splits s LEFT JOIN categories c ON c.id=s.category_id WHERE transaction_id=?', [$x['id']]) as $s) echo 'S' . $s['name'] . "\n$" . number_format($s['amount'] / 100, 2, '.', '') . "\n"; echo "^\n"; } }
        exit;
    }
    throw new ApiError('Formato no soportado', 404);
});

// ---------- Bank connections ----------
$r->get('/sync/status', function () { $u = uid(); $c = all('SELECT id, status, last_sync, error FROM bank_connections WHERE user_id=?', [$u]); $ls = null; foreach ($c as $x) if ($x['last_sync'] && (!$ls || $x['last_sync'] > $ls)) $ls = $x['last_sync']; return ['connections' => count($c), 'last_sync' => $ls, 'errors' => count(array_filter($c, fn($x) => $x['status'] === 'error'))]; });
/** Actualiza todas las cuentas conectadas (y las cotizaciones). Con auto=1 omite las sincronizadas hace menos de 15 min. */
$r->post('/sync/all', function () {
    $u = uid(); $auto = !empty(inp('auto')); $res = ['connections' => 0, 'synced' => 0, 'skipped' => 0, 'transactions_new' => 0, 'accounts_new' => 0, 'errors' => [], 'quotes_updated' => 0];
    foreach (all("SELECT id, last_sync FROM bank_connections WHERE user_id=? AND status<>'pending'", [$u]) as $c) {
        $res['connections']++; if ($auto && $c['last_sync'] && strtotime($c['last_sync']) > time() - 900) { $res['skipped']++; continue; }
        try { $x = Banks::sync($u, (int)$c['id']); $res['synced']++; $res['transactions_new'] += (int)($x['transactions_new'] ?? 0); $res['accounts_new'] += (int)($x['accounts_new'] ?? 0); } catch (Throwable $e) { $res['errors'][] = $e->getMessage(); }
    }
    if (!$auto || $res['synced'] || !$res['connections']) { try { if (all('SELECT 1 FROM securities WHERE user_id=? LIMIT 1', [$u]) || all('SELECT 1 FROM watchlist WHERE user_id=? LIMIT 1', [$u])) $res['quotes_updated'] = (int)(Quotes::refresh($u)['updated'] ?? 0); } catch (Throwable $e) { $res['errors'][] = 'Cotizaciones: ' . $e->getMessage(); } }
    if ($res['synced']) Finance::snapshot($u); return $res + ['last_sync' => now()];
});
$r->get('/connections', fn() => array_map(function ($c) { $c['accounts'] = (int)val('SELECT COUNT(*) FROM accounts WHERE connection_id=?', [$c['id']]); return $c; }, all('SELECT id, provider, status, last_sync, error, label, created_at FROM bank_connections WHERE user_id=?', [uid()])));
$r->post('/connections/simplefin', function () {
    $u = uid(); $url = SimpleFin::claim((string)inp('token'));
    $id = insert('bank_connections', ['user_id' => $u, 'provider' => 'simplefin', 'access_enc' => encryptSecret($url), 'status' => 'pending', 'created_at' => now()]);
    try { return SimpleFin::preview($u, $id); } catch (Throwable $e) { q('DELETE FROM bank_connections WHERE id=?', [$id]); throw $e; }
});
/** Proveedores disponibles y su estado. */
$r->get('/connections/providers', fn() => Banks::catalog(uid()));
/** Claves de Plaid (cada quien usa las suyas; el secret se guarda cifrado y nunca se devuelve). */
$r->get('/plaid/settings', fn() => Plaid::status(uid()));
$r->put('/plaid/settings', function () { Plaid::save(uid(), (string)inp('client_id'), inp('secret') !== null ? (string)inp('secret') : null, (string)inp('env', 'sandbox')); return Plaid::status(uid()); });
$r->delete('/plaid/settings', function () { Plaid::clear(uid()); return ['ok' => true]; });
/** Plaid: 1) start devuelve la URL de Plaid para elegir el banco; 2) finish se consulta hasta que el usuario termina. */
$r->post('/connections/plaid/start', fn() => Plaid::start(uid(), null));
$r->post('/connections/{id}/plaid/start', fn($p) => Plaid::start(uid(), (int)$p['id']));
$r->post('/connections/{id}/plaid/finish', function ($p) {
    $u = uid(); $id = (int)$p['id']; $first = (string)val('SELECT status FROM bank_connections WHERE id=? AND user_id=?', [$id, $u]) === 'pending'; $f = Plaid::finish($u, $id);
    if ($f['status'] !== 'done') return $f;
    return $first ? ['status' => 'done', 'preview' => Banks::preview($u, $id)] : ['status' => 'done', 'sync' => Banks::sync($u, $id)];
});
$r->get('/connections/{id}/accounts', fn($p) => SimpleFin::preview(uid(), (int)$p['id']));
$r->post('/connections/{id}/links', function ($p) { $u = uid(); $first = (string)val('SELECT status FROM bank_connections WHERE id=? AND user_id=?', [(int)$p['id'], $u]) === 'pending'; SimpleFin::applyLinks($u, (int)$p['id'], (array)inp('links', [])); return SimpleFin::sync($u, (int)$p['id'], $first); });
$r->post('/connections/{id}/reconnect', function ($p) { $u = uid(); if (val('SELECT provider FROM bank_connections WHERE id=? AND user_id=?', [(int)$p['id'], $u]) !== 'simplefin') throw new ApiError('Esta conexión se reconecta desde su propio botón', 400); if (!one('SELECT id FROM bank_connections WHERE id=? AND user_id=?', [(int)$p['id'], $u])) throw new ApiError('Conexión no encontrada', 404); $url = SimpleFin::claim((string)inp('token')); q('UPDATE bank_connections SET access_enc=?, status=?, error=NULL WHERE id=?', [encryptSecret($url), 'active', (int)$p['id']]); return SimpleFin::sync($u, (int)$p['id']); });
$r->post('/connections/{id}/sync', fn($p) => Banks::sync(uid(), (int)$p['id']));
$r->delete('/connections/{id}', function ($p) { $u = uid(); if (($cx = one('SELECT * FROM bank_connections WHERE id=? AND user_id=?', [$p['id'], $u])) && $cx['provider'] === 'plaid') Plaid::revoke($cx); q('UPDATE accounts SET connection_id=NULL WHERE user_id=? AND connection_id=?', [$u, $p['id']]); q('DELETE FROM bank_connections WHERE id=? AND user_id=?', [$p['id'], $u]); return ['ok' => true]; });

// ---------- Quotes ----------
$r->get('/quotes/settings', function () { $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [uid()]) ?: '{}', true) ?: []; return ['provider' => $s['quote_provider'] ?? 'stooq', 'has_key' => !empty($s['quote_key']), 'providers' => Quotes::PROVIDERS]; });
$r->put('/quotes/settings', function () {
    $u = uid(); $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$u]) ?: '{}', true) ?: []; $p = (string)inp('provider', 'stooq');
    if (!isset(Quotes::PROVIDERS[$p])) throw new ApiError('Proveedor inválido');
    $s['quote_provider'] = $p; if (inp('key')) $s['quote_key'] = encryptSecret(trim((string)inp('key'))); if (inp('clear_key')) unset($s['quote_key']);
    q('UPDATE users SET settings=? WHERE id=?', [json_encode($s), $u]); return ['ok' => true];
});
$r->post('/quotes/refresh', fn() => Quotes::refresh(uid()));

// ---------- Reconciliation ----------
$r->get('/reconcile/{id}', function ($p) {
    $u = uid(); $a = one('SELECT * FROM accounts WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$a) throw new ApiError('No encontrada', 404);
    $rec = (int)$a['opening_balance'] + (int)val("SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=? AND status='reconciled'", [$a['id']]);
    $rows = all("SELECT id, date, amount, payee, status, check_no FROM transactions WHERE account_id=? AND status<>'reconciled' ORDER BY date, id", [$a['id']]);
    foreach ($rows as &$x) { $x['id'] = (int)$x['id']; $x['amount'] = (int)$x['amount']; }
    return ['account' => ['id' => (int)$a['id'], 'name' => $a['name'], 'type' => $a['type']], 'reconciled_balance' => $rec, 'transactions' => $rows, 'history' => all('SELECT * FROM reconciliations WHERE account_id=? ORDER BY id DESC LIMIT 10', [$a['id']])];
});
$r->post('/reconcile/{id}', function ($p) {
    $u = uid(); $a = one('SELECT * FROM accounts WHERE id=? AND user_id=?', [$p['id'], $u]); if (!$a) throw new ApiError('No encontrada', 404);
    $ids = array_map('intval', inp('ids', [])); $end = (int)inp('ending_balance'); $date = (string)inp('statement_date');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) throw new ApiError('Fecha de estado de cuenta inválida');
    $in = $ids ? implode(',', $ids) : '0';
    $rec = (int)$a['opening_balance'] + (int)val("SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=? AND status='reconciled'", [$a['id']]);
    $sel = (int)val("SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=? AND status<>'reconciled' AND id IN ($in)", [$a['id']]);
    $diff = $end - ($rec + $sel); $adjust = !empty(inp('adjust'));
    if ($diff !== 0 && !$adjust) throw new ApiError('La diferencia no es cero: ' . $diff, 422);
    db()->beginTransaction();
    try {
        q("UPDATE transactions SET status='reconciled' WHERE account_id=? AND user_id=? AND status<>'reconciled' AND id IN ($in)", [$a['id'], $u]);
        if ($diff !== 0) { $id = insert('transactions', ['user_id' => $u, 'account_id' => $a['id'], 'date' => $date, 'amount' => $diff, 'payee' => 'Ajuste de reconciliación', 'status' => 'reconciled', 'created_at' => now()]); }
        insert('reconciliations', ['user_id' => $u, 'account_id' => $a['id'], 'statement_date' => $date, 'ending_balance' => $end, 'tx_count' => count($ids), 'adjustment' => $diff, 'created_at' => now()]);
        db()->commit();
    } catch (Throwable $e) { db()->rollBack(); throw $e; }
    Finance::snapshot($u); return ['ok' => true, 'adjustment' => $diff];
});

// ---------- Health score, spending analysis, alerts, review ----------
// ---------- Gastos compartidos y liquidación entre personas del hogar ----------
function splitPeople(int $owner): array {
    $o = one('SELECT id, name FROM users WHERE id=?', [$owner]); $out = [['id' => (int)$o['id'], 'name' => $o['name']]];
    foreach (all('SELECT u.id, u.name FROM household_members m JOIN users u ON u.id=m.user_id WHERE m.owner_id=? ORDER BY m.id', [$owner]) as $m) $out[] = ['id' => (int)$m['id'], 'name' => $m['name']]; return $out;
}
/** Reparte `amount` según el modo: equal (partes iguales), amounts (centavos exactos) o percent (porcentajes que suman 100). Devuelve [id => centavos] sumando exactamente `amount`. */
function splitShares(int $amount, string $mode, array $in, array $people): array {
    $ids = array_column($people, 'id'); $in = array_filter($in, fn($v, $k) => in_array((int)$k, $ids, true), ARRAY_FILTER_USE_BOTH); if (!$in) throw new ApiError('Elige con quién se reparte');
    $out = [];
    if ($mode === 'equal') { $keys = array_map('intval', array_keys($in)); $n = count($keys); $base = intdiv($amount, $n); $rem = $amount - $base * $n; foreach ($keys as $i => $k) $out[$k] = $base + ($i < $rem ? 1 : 0); }
    elseif ($mode === 'percent') { $sum = array_sum(array_map('floatval', $in)); if (abs($sum - 100) > 0.01) throw new ApiError('Los porcentajes deben sumar 100%'); $acc = 0; $last = array_key_last($in); foreach ($in as $k => $pc) { $v = $k === $last ? $amount - $acc : (int)round($amount * (float)$pc / 100); $out[(int)$k] = $v; $acc += $v; } }
    elseif ($mode === 'amounts') { foreach ($in as $k => $v) $out[(int)$k] = (int)$v; if (array_sum($out) !== $amount) throw new ApiError('Los montos deben sumar exactamente el total del gasto'); }
    else throw new ApiError('Modo de reparto inválido');
    foreach ($out as $v) if ($v < 0) throw new ApiError('Montos inválidos'); return $out;
}
function splitState(int $owner): array {
    $people = splitPeople($owner); $names = array_column($people, 'name', 'id'); $nm = fn($id) => $names[$id] ?? 'Ex-miembro';
    $ex = all('SELECT * FROM split_expenses WHERE owner_id=? ORDER BY date DESC, id DESC', [$owner]); $st = all('SELECT * FROM split_settlements WHERE owner_id=? ORDER BY date DESC, id DESC', [$owner]);
    $net = []; $paid = []; $owes = [];
    foreach ($ex as &$e) { $e['shares'] = json_decode($e['shares'], true) ?: []; $amt = (int)$e['amount']; $pb = (int)$e['paid_by'];
        $net[$pb] = ($net[$pb] ?? 0) + $amt; $paid[$pb] = ($paid[$pb] ?? 0) + $amt;
        foreach ($e['shares'] as $uid2 => $sh) { $net[(int)$uid2] = ($net[(int)$uid2] ?? 0) - (int)$sh; $owes[(int)$uid2] = ($owes[(int)$uid2] ?? 0) + (int)$sh; } } unset($e);
    foreach ($st as $s) { $net[(int)$s['from_user']] = ($net[(int)$s['from_user']] ?? 0) + (int)$s['amount']; $net[(int)$s['to_user']] = ($net[(int)$s['to_user']] ?? 0) - (int)$s['amount']; }
    $bal = array_map(fn($p) => ['id' => $p['id'], 'name' => $p['name'], 'net' => (int)($net[$p['id']] ?? 0), 'paid' => (int)($paid[$p['id']] ?? 0), 'share' => (int)($owes[$p['id']] ?? 0)], $people);
    foreach ($net as $id => $v) if (!isset($names[$id]) && $v) $bal[] = ['id' => $id, 'name' => 'Ex-miembro', 'net' => $v, 'paid' => (int)($paid[$id] ?? 0), 'share' => (int)($owes[$id] ?? 0)];
    // Quién le paga a quién con el menor número de pagos
    $cr = []; $de = []; foreach ($bal as $b) { if ($b['net'] > 0) $cr[$b['id']] = $b['net']; elseif ($b['net'] < 0) $de[$b['id']] = -$b['net']; } arsort($cr); arsort($de); $sug = [];
    while ($cr && $de) { $c = array_key_first($cr); $d = array_key_first($de); $a = min($cr[$c], $de[$d]); $sug[] = ['from' => $d, 'from_name' => $nm($d), 'to' => $c, 'to_name' => $nm($c), 'amount' => $a]; $cr[$c] -= $a; $de[$d] -= $a; if (!$cr[$c]) unset($cr[$c]); if (!$de[$d]) unset($de[$d]); arsort($cr); arsort($de); }
    $months = []; foreach ($ex as $e) { $mo = substr($e['date'], 0, 7); $months[$mo] = ($months[$mo] ?? 0) + (int)$e['amount']; } ksort($months);
    return ['people' => $people, 'balances' => $bal, 'suggestions' => $sug, 'expenses' => array_map(fn($e) => ['id' => (int)$e['id'], 'date' => $e['date'], 'description' => $e['description'], 'amount' => (int)$e['amount'], 'paid_by' => (int)$e['paid_by'], 'paid_name' => $nm((int)$e['paid_by']), 'shares' => $e['shares'], 'category' => $e['category'], 'note' => $e['note'], 'created_by' => (int)$e['created_by']], array_slice($ex, 0, 300)),
        'settlements' => array_map(fn($s) => ['id' => (int)$s['id'], 'date' => $s['date'], 'from' => (int)$s['from_user'], 'from_name' => $nm((int)$s['from_user']), 'to' => (int)$s['to_user'], 'to_name' => $nm((int)$s['to_user']), 'amount' => (int)$s['amount'], 'note' => $s['note']], array_slice($st, 0, 100)),
        'monthly' => array_map(fn($m, $v) => ['month' => $m, 'total' => $v], array_keys($months), $months), 'me' => actorId(), 'total' => array_sum(array_column($ex, 'amount'))];
}
$r->get('/splits', fn() => splitState(uid()));
function splitInput(int $owner, array $people): array {
    $amount = (int)inp('amount'); if ($amount <= 0) throw new ApiError('El monto debe ser mayor que 0'); $desc = trim((string)inp('description')); if ($desc === '') throw new ApiError('Escribe una descripción');
    $date = (string)inp('date') ?: date('Y-m-d'); if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) throw new ApiError('Fecha inválida');
    $pb = (int)inp('paid_by'); if (!in_array($pb, array_column($people, 'id'), true)) throw new ApiError('Elige quién pagó');
    return ['date' => $date, 'description' => mb_substr($desc, 0, 200), 'amount' => $amount, 'paid_by' => $pb, 'shares' => json_encode(splitShares($amount, (string)inp('mode', 'equal'), (array)inp('split', []), $people)), 'category' => mb_substr(trim((string)inp('category')), 0, 80) ?: null, 'note' => trim((string)inp('note')) ?: null];
}
$r->post('/splits', function () { $o = uid(); $d = splitInput($o, splitPeople($o)); $id = insert('split_expenses', $d + ['owner_id' => $o, 'created_by' => actorId(), 'created_at' => now()]); return ['id' => $id]; });
$r->put('/splits/{id}', function ($p) { $o = uid(); if (!one('SELECT id FROM split_expenses WHERE id=? AND owner_id=?', [(int)$p['id'], $o])) throw new ApiError('Gasto no encontrado', 404); $d = splitInput($o, splitPeople($o));
    q('UPDATE split_expenses SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($d))) . ' WHERE id=?', [...array_values($d), (int)$p['id']]); return ['ok' => true]; });
$r->delete('/splits/{id}', function ($p) { q('DELETE FROM split_expenses WHERE id=? AND owner_id=?', [(int)$p['id'], uid()]); return ['ok' => true]; });
$r->post('/splits/settle', function () { $o = uid(); $people = array_column(splitPeople($o), 'id'); $f = (int)inp('from'); $t = (int)inp('to'); $a = (int)inp('amount'); $date = (string)inp('date') ?: date('Y-m-d');
    if (!in_array($f, $people, true) || !in_array($t, $people, true) || $f === $t) throw new ApiError('Elige quién paga y quién recibe'); if ($a <= 0) throw new ApiError('El monto debe ser mayor que 0'); if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) throw new ApiError('Fecha inválida');
    return ['id' => insert('split_settlements', ['owner_id' => $o, 'date' => $date, 'from_user' => $f, 'to_user' => $t, 'amount' => $a, 'note' => mb_substr(trim((string)inp('note')), 0, 200) ?: null, 'created_by' => actorId(), 'created_at' => now()])]; });
$r->delete('/splits/settlements/{id}', function ($p) { q('DELETE FROM split_settlements WHERE id=? AND owner_id=?', [(int)$p['id'], uid()]); return ['ok' => true]; });

// ---------- Informes programados (PDF por correo) ----------
function schedRow(array $s): array {
    return ['id' => (int)$s['id'], 'name' => $s['name'], 'source' => $s['source'], 'saved_id' => $s['saved_id'] ? (int)$s['saved_id'] : null, 'frequency' => $s['frequency'], 'dow' => (int)$s['dow'], 'dom' => (int)$s['dom'], 'recipients' => (string)$s['recipients'], 'attach_pdf' => (int)$s['attach_pdf'], 'active' => (int)$s['active'], 'last_sent' => $s['last_sent'], 'last_status' => $s['last_status'], 'next' => (int)$s['active'] ? (Schedules::isDue($s) ? date('Y-m-d') : Schedules::nextOccurrence($s)) : null];
}
function schedInput(int $u, ?array $cur = null): array {
    $src = (string)inp('source', $cur['source'] ?? 'summary'); $src = $src === 'saved' ? 'saved' : 'summary'; $sid = $src === 'saved' ? (int)inp('saved_id', $cur['saved_id'] ?? 0) : null;
    $name = trim((string)inp('name', $cur['name'] ?? ''));
    if ($src === 'saved') { $sr = one('SELECT name FROM saved_reports WHERE id=? AND user_id=?', [$sid, $u]); if (!$sr) throw new ApiError('Elige un informe guardado'); $name = $name ?: $sr['name']; } else $name = $name ?: 'Resumen mensual';
    $freq = (string)inp('frequency', $cur['frequency'] ?? 'monthly'); if (!in_array($freq, ['weekly', 'monthly'], true)) throw new ApiError('Frecuencia inválida');
    $rec = array_values(array_unique(array_filter(array_map('trim', explode(',', (string)inp('recipients', $cur['recipients'] ?? ''))))));
    foreach ($rec as $e) if (!Mailer::valid($e)) throw new ApiError('Correo inválido: ' . $e); if (count($rec) > 5) throw new ApiError('Máximo 5 destinatarios');
    return ['name' => mb_substr($name, 0, 160), 'source' => $src, 'saved_id' => $sid, 'frequency' => $freq, 'dow' => max(1, min(7, (int)inp('dow', $cur['dow'] ?? 1))), 'dom' => max(1, min(28, (int)inp('dom', $cur['dom'] ?? 1))), 'recipients' => implode(',', $rec), 'attach_pdf' => inp('attach_pdf', $cur['attach_pdf'] ?? 1) ? 1 : 0];
}
function pdfOut(string $name, string $data): never { while (ob_get_level()) ob_end_clean(); header('Content-Type: application/pdf'); header('Content-Disposition: attachment; filename="' . $name . '"'); header('Content-Length: ' . strlen($data)); echo $data; exit; }
$r->get('/report-schedules', fn() => ['schedules' => array_map('schedRow', all('SELECT * FROM report_schedules WHERE user_id=? ORDER BY id DESC', [uid()])), 'email' => (string)val('SELECT email FROM users WHERE id=?', [uid()]), 'saved' => array_map(fn($x) => ['id' => (int)$x['id'], 'name' => $x['name']], all('SELECT id, name FROM saved_reports WHERE user_id=? ORDER BY name', [uid()]))]);
$r->post('/report-schedules', function () { $u = uid(); if ((int)val('SELECT COUNT(*) FROM report_schedules WHERE user_id=?', [$u]) >= 20) throw new ApiError('Máximo 20 informes programados'); $d = schedInput($u); $id = insert('report_schedules', $d + ['user_id' => $u, 'active' => 1, 'created_at' => now()]); return schedRow(one('SELECT * FROM report_schedules WHERE id=?', [$id])); });
$r->put('/report-schedules/{id}', function ($p) { $u = uid(); $s = one('SELECT * FROM report_schedules WHERE id=? AND user_id=?', [(int)$p['id'], $u]); if (!$s) throw new ApiError('No encontrado', 404); $d = schedInput($u, $s); if (array_key_exists('active', body())) $d['active'] = inp('active') ? 1 : 0;
    q('UPDATE report_schedules SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($d))) . ' WHERE id=?', [...array_values($d), $s['id']]); return schedRow(one('SELECT * FROM report_schedules WHERE id=?', [$s['id']])); });
$r->delete('/report-schedules/{id}', function ($p) { q('DELETE FROM report_schedules WHERE id=? AND user_id=?', [(int)$p['id'], uid()]); return ['ok' => true]; });
$r->post('/report-schedules/run-due', fn() => ['sent' => Schedules::runDue(uid())]);
$r->post('/report-schedules/{id}/send', function ($p) { $s = one('SELECT * FROM report_schedules WHERE id=? AND user_id=?', [(int)$p['id'], uid()]); if (!$s) throw new ApiError('No encontrado', 404); [$ok, $msg] = Schedules::send($s); return ['ok' => $ok, 'message' => $msg]; });
$r->get('/report-schedules/{id}/pdf', function ($p) { $s = one('SELECT * FROM report_schedules WHERE id=? AND user_id=?', [(int)$p['id'], uid()]); if (!$s) throw new ApiError('No encontrado', 404); [$f, $pdf] = Schedules::build($s); pdfOut($f, $pdf); });
/** Descarga directa de un PDF (resumen mensual o un informe del constructor, sin programar nada). */
$r->post('/reports/pdf', function () { $u = uid(); $date = date('Y-m-d');
    if ((string)inp('kind') === 'builder') pdfOut("finplanner-informe-$date.pdf", ReportPdf::builder($u, (array)inp('cfg', []), mb_substr(trim((string)inp('title')), 0, 120)));
    $m = preg_match('/^\d{4}-\d{2}$/', (string)inp('month')) ? (string)inp('month') : date('Y-m'); pdfOut("finplanner-resumen-$m.pdf", ReportPdf::summary($u, $m)); });
// ---------- Hogar: miembros con acceso propio (administrador / editor / visor) ----------
const HH_ROLES = ['editor', 'viewer'];
$r->get('/household', function () {
    $u = uid(); $actor = actorId(); $h = household($actor);
    $members = array_map(fn($m) => ['id' => (int)$m['id'], 'user_id' => (int)$m['user_id'], 'name' => $m['name'], 'email' => $m['email'], 'role' => $m['role'], 'created_at' => $m['created_at']], all('SELECT m.id, m.user_id, m.role, m.created_at, u.name, u.email FROM household_members m JOIN users u ON u.id=m.user_id WHERE m.owner_id=? ORDER BY m.id', [$u]));
    $inv = array_map(fn($i) => ['id' => (int)$i['id'], 'role' => $i['role'], 'label' => $i['label'], 'expires_at' => $i['expires_at'], 'token' => decryptSecret($i['token_enc']), 'expired' => $i['expires_at'] < gmdate('Y-m-d\TH:i:s')], all('SELECT * FROM household_invites WHERE owner_id=? AND used_by IS NULL ORDER BY id DESC', [$u]));
    $o = one('SELECT name, email FROM users WHERE id=?', [$u]); return ['owner' => ['name' => $o['name'], 'email' => $o['email']], 'members' => $members, 'invites' => $inv, 'role' => $h['role']];
});
$r->post('/household/invites', function () {
    $u = uid(); $role = (string)inp('role'); if (!in_array($role, HH_ROLES, true)) throw new ApiError('Rol inválido');
    if ((int)val('SELECT COUNT(*) FROM household_members WHERE owner_id=?', [$u]) + (int)val('SELECT COUNT(*) FROM household_invites WHERE owner_id=? AND used_by IS NULL AND expires_at>=?', [$u, gmdate('Y-m-d\TH:i:s')]) >= 8) throw new ApiError('Llegaste al máximo de personas e invitaciones pendientes');
    $tok = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '='); $days = max(1, min(30, (int)(inp('expires_days') ?: 7)));
    $id = insert('household_invites', ['owner_id' => $u, 'role' => $role, 'label' => mb_substr(trim((string)inp('label')), 0, 120) ?: null, 'token_hash' => hash('sha256', $tok), 'token_enc' => encryptSecret($tok), 'expires_at' => gmdate('Y-m-d\TH:i:s', time() + $days * 86400), 'created_at' => now()]);
    return ['id' => $id, 'token' => $tok, 'role' => $role, 'expires_at' => gmdate('Y-m-d\TH:i:s', time() + $days * 86400)];
});
$r->delete('/household/invites/{id}', function ($p) { q('DELETE FROM household_invites WHERE id=? AND owner_id=?', [(int)$p['id'], uid()]); return ['ok' => true]; });
$r->put('/household/members/{id}', function ($p) { $u = uid(); $role = (string)inp('role'); if (!in_array($role, HH_ROLES, true)) throw new ApiError('Rol inválido'); $m = one('SELECT * FROM household_members WHERE id=? AND owner_id=?', [(int)$p['id'], $u]); if (!$m) throw new ApiError('Miembro no encontrado', 404); q('UPDATE household_members SET role=? WHERE id=?', [$role, $m['id']]); return ['ok' => true]; });
/** Quita el acceso de un miembro: se cierran sus sesiones y se elimina su usuario (los datos del hogar no se tocan). */
$r->delete('/household/members/{id}', function ($p) { $u = uid(); $m = one('SELECT * FROM household_members WHERE id=? AND owner_id=?', [(int)$p['id'], $u]); if (!$m) throw new ApiError('Miembro no encontrado', 404);
    q('DELETE FROM household_members WHERE id=?', [$m['id']]); { $hs = hiddenAccounts(); hiddenAccounts([]); q('UPDATE accounts SET private_for=? WHERE user_id=? AND private_for=?', [actorId(), $u, $m['user_id']]); hiddenAccounts($hs); } q('DELETE FROM passkeys WHERE user_id=?', [$m['user_id']]); q('DELETE FROM users WHERE id=?', [$m['user_id']]); return ['ok' => true]; });
$r->post('/household/leave', function () { $a = actorId(); $h = household($a); if ($h['owner'] === $a) throw new ApiError('Eres el administrador: no puedes salir de tu propio hogar'); hiddenAccounts([]); q('UPDATE accounts SET private_for=? WHERE user_id=? AND private_for=?', [$h['owner'], $h['owner'], $a]); q('DELETE FROM household_members WHERE user_id=?', [$a]); q('DELETE FROM passkeys WHERE user_id=?', [$a]); q('DELETE FROM users WHERE id=?', [$a]); $_SESSION = []; session_destroy(); return ['ok' => true]; });
/** Público: datos básicos de una invitación (para la pantalla de unirse). */
$r->get('/household/invite/{token}', function ($p) {
    $tok = (string)$p['token']; $i = preg_match('/^[A-Za-z0-9_-]{40,50}$/', $tok) ? one('SELECT * FROM household_invites WHERE token_hash=?', [hash('sha256', $tok)]) : null;
    if (!$i || $i['used_by'] || $i['expires_at'] < gmdate('Y-m-d\TH:i:s')) throw new ApiError('Esta invitación no es válida o ya venció.', 410);
    return ['role' => $i['role'], 'label' => $i['label'], 'owner_name' => (string)val('SELECT name FROM users WHERE id=?', [$i['owner_id']])];
});
// ---------- Enlace compartido de solo lectura (resúmenes del hogar) ----------
const SHARE_SECTIONS = ['networth', 'groups', 'accounts', 'budget', 'goals', 'cashflow', 'bills'];
function shareClean($s): array { $out = []; foreach (SHARE_SECTIONS as $k) $out[$k] = !empty($s[$k]) ? 1 : 0; return $out; }
function shareRow(array $l, bool $withToken = true): array {
    $o = ['id' => (int)$l['id'], 'label' => $l['label'], 'sections' => shareClean(json_decode((string)$l['sections'], true) ?: []), 'has_pin' => !empty($l['pin_hash']), 'expires_at' => $l['expires_at'], 'revoked' => (int)$l['revoked'], 'views' => (int)$l['views'], 'last_seen' => $l['last_seen'], 'created_at' => $l['created_at'], 'expired' => $l['expires_at'] && $l['expires_at'] < gmdate('Y-m-d\TH:i:s')];
    if ($withToken) $o['token'] = decryptSecret($l['token_enc']); return $o;
}
function shareExpiry($days): ?string { $d = (int)$days; return $d > 0 ? gmdate('Y-m-d\TH:i:s', time() + $d * 86400) : null; }
$r->get('/share', fn() => array_map('shareRow', all('SELECT * FROM share_links WHERE user_id=? ORDER BY id DESC', [uid()])));
$r->post('/share', function () {
    $u = uid(); $label = trim((string)inp('label')) ?: 'Finanzas de la familia'; $sec = shareClean((array)inp('sections', [])); if (!array_sum($sec)) throw new ApiError('Elige al menos una sección para compartir');
    $pin = trim((string)inp('pin')); if ($pin !== '' && !preg_match('/^\d{4,8}$/', $pin)) throw new ApiError('El PIN debe tener de 4 a 8 dígitos');
    if ((int)val('SELECT COUNT(*) FROM share_links WHERE user_id=? AND revoked=0', [$u]) >= 10) throw new ApiError('Tienes demasiados enlaces activos. Revoca alguno primero.');
    $tok = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    $id = insert('share_links', ['user_id' => $u, 'label' => mb_substr($label, 0, 120), 'token_hash' => hash('sha256', $tok), 'token_enc' => encryptSecret($tok), 'sections' => json_encode($sec), 'pin_hash' => $pin !== '' ? password_hash($pin, PASSWORD_DEFAULT) : null, 'expires_at' => shareExpiry(inp('expires_days')), 'created_at' => now()]);
    return shareRow(one('SELECT * FROM share_links WHERE id=?', [$id]));
});
$r->put('/share/{id}', function ($p) {
    $u = uid(); $l = one('SELECT * FROM share_links WHERE id=? AND user_id=?', [(int)$p['id'], $u]); if (!$l) throw new ApiError('Enlace no encontrado', 404); $b = body(); $d = [];
    if (isset($b['label'])) $d['label'] = mb_substr(trim((string)$b['label']) ?: $l['label'], 0, 120);
    if (isset($b['sections'])) { $sec = shareClean((array)$b['sections']); if (!array_sum($sec)) throw new ApiError('Elige al menos una sección'); $d['sections'] = json_encode($sec); }
    if (array_key_exists('pin', $b)) { $pin = trim((string)$b['pin']); if ($pin === '') { $d['pin_hash'] = null; } elseif (!preg_match('/^\d{4,8}$/', $pin)) throw new ApiError('El PIN debe tener de 4 a 8 dígitos'); else { $d['pin_hash'] = password_hash($pin, PASSWORD_DEFAULT); $d['fails'] = 0; $d['locked_until'] = 0; } }
    if (array_key_exists('expires_days', $b)) $d['expires_at'] = shareExpiry($b['expires_days']);
    if (isset($b['revoked'])) $d['revoked'] = $b['revoked'] ? 1 : 0;
    if ($d) q('UPDATE share_links SET ' . implode(',', array_map(fn($k) => "$k=?", array_keys($d))) . ' WHERE id=?', [...array_values($d), $l['id']]);
    return shareRow(one('SELECT * FROM share_links WHERE id=?', [$l['id']]));
});
$r->delete('/share/{id}', function ($p) { q('DELETE FROM share_links WHERE id=? AND user_id=?', [(int)$p['id'], uid()]); return ['ok' => true]; });

/** Lo que ve quien abre el enlace: solo las secciones activadas, sin transacciones ni comercios. */
function sharePayload(int $u, array $sec, string $label): array {
    hiddenAccounts(array_column(all('SELECT id FROM accounts WHERE user_id=? AND private_for IS NOT NULL', [$u]), 'id'));
    $out = ['label' => $label, 'owner' => explode(' ', trim((string)val('SELECT name FROM users WHERE id=?', [$u])))[0], 'updated' => gmdate('Y-m-d\TH:i:s\Z'), 'today' => date('Y-m-d'), 'sections' => []];
    $S = &$out['sections']; $bal = array_values(array_filter(Finance::balances($u), fn($a) => !$a['closed'] && empty($a['hidden'])));
    if (!empty($sec['networth'])) { $nw = Finance::networth($u); $h = []; foreach (Finance::networthSeries($u) as $p) $h[substr($p['date'], 0, 7)] = ['date' => $p['date'], 'net' => (int)$p['assets'] - (int)$p['liabilities']]; ksort($h); $S['networth'] = ['net' => $nw['net'], 'assets' => $nw['assets'], 'liabilities' => $nw['liabilities'], 'history' => array_slice(array_values($h), -13)]; }
    if (!empty($sec['groups'])) { $map = ['checking' => 'Efectivo y cuentas corrientes', 'cash' => 'Efectivo y cuentas corrientes', 'savings' => 'Ahorros', 'investment' => 'Inversiones y retiro', 'retirement' => 'Inversiones y retiro', 'credit' => 'Tarjetas de crédito', 'loan' => 'Préstamos e hipoteca', 'mortgage' => 'Préstamos e hipoteca', 'liability' => 'Otras deudas']; $g = [];
        foreach ($bal as $a) { $n = $map[$a['type']] ?? 'Propiedades y otros'; $g[$n] = ($g[$n] ?? 0) + (int)$a['balance']; } $S['groups'] = array_values(array_filter(array_map(fn($n, $v) => ['name' => $n, 'total' => $v], array_keys($g), $g), fn($x) => $x['total'] !== 0)); }
    if (!empty($sec['accounts'])) { $S['accounts'] = array_map(fn($a) => ['name' => $a['name'], 'type' => $a['type'], 'balance' => (int)$a['balance']], $bal); usort($S['accounts'], fn($a, $b) => $b['balance'] <=> $a['balance']); }
    if (!empty($sec['budget'])) { $b = Reports::budgetFor($u, date('Y-m')); $cats = array_values(array_filter($b['categories'], fn($c) => $c['budget'] > 0)); usort($cats, fn($a, $c) => $c['spent'] <=> $a['spent']);
        $S['budget'] = ['month' => $b['month'], 'budget' => array_sum(array_column($cats, 'budget')), 'spent' => array_sum(array_column($cats, 'spent')), 'day' => (int)date('j'), 'days' => (int)date('t'), 'categories' => array_map(fn($c) => ['name' => $c['name'], 'color' => $c['color'], 'budget' => (int)$c['budget'], 'spent' => (int)$c['spent']], array_slice($cats, 0, 10))]; }
    if (!empty($sec['goals'])) $S['goals'] = array_map(fn($g) => ['name' => $g['name'], 'target' => (int)$g['target'], 'current' => (int)$g['current'], 'target_date' => $g['target_date'], 'color' => $g['color']], all('SELECT name, target, current, target_date, color FROM goals WHERE user_id=? ORDER BY target_date IS NULL, target_date', [$u]));
    if (!empty($sec['cashflow'])) $S['cashflow'] = array_map(fn($m) => ['month' => $m['month'], 'income' => (int)$m['income'], 'expense' => (int)$m['expense']], array_slice(Reports::monthly($u, 6), -6));
    if (!empty($sec['bills'])) $S['bills'] = array_map(fn($e) => ['date' => $e['date'], 'name' => $e['name'], 'amount' => (int)$e['amount'], 'kind' => $e['kind'] === 'income' ? 'income' : 'bill'], array_slice(array_values(array_filter(Reports::upcoming($u, 21), fn($e) => $e['kind'] !== 'transfer' && $e['date'] >= date('Y-m-d'))), 0, 10));
    return $out;
}
/** Público (sin sesión): GET /api/shared/{token}. El PIN, si lo hay, va en la cabecera X-Share-Pin. */
$r->get('/shared/{token}', function ($p) {
    header('Cache-Control: no-store'); header('X-Robots-Tag: noindex, nofollow'); header('Referrer-Policy: no-referrer');
    $ip = 'sh:' . ($_SERVER['REMOTE_ADDR'] ?? '?'); q('DELETE FROM login_attempts WHERE at<?', [time() - 900]);
    if ((int)val('SELECT COUNT(*) FROM login_attempts WHERE ip=?', [$ip]) >= 30) throw new ApiError('Demasiados intentos. Espera unos minutos.', 429);
    $tok = (string)$p['token']; $l = preg_match('/^[A-Za-z0-9_-]{40,50}$/', $tok) ? one('SELECT * FROM share_links WHERE token_hash=?', [hash('sha256', $tok)]) : null;
    if (!$l || $l['revoked']) { insert('login_attempts', ['ip' => $ip, 'at' => time()]); throw new ApiError('Este enlace no está disponible.', 404); }
    if ($l['expires_at'] && $l['expires_at'] < gmdate('Y-m-d\TH:i:s')) throw new ApiError('Este enlace venció. Pide uno nuevo.', 410);
    if (!empty($l['pin_hash'])) {
        if ((int)$l['locked_until'] > time()) throw new ApiError('Demasiados intentos con el PIN. Espera 15 minutos.', 429);
        $pin = (string)($_SERVER['HTTP_X_SHARE_PIN'] ?? ''); if ($pin === '') jsonOut(['pin_required' => true, 'label' => $l['label']], 401);
        if (!password_verify($pin, $l['pin_hash'])) { $f = (int)$l['fails'] + 1; q('UPDATE share_links SET fails=?, locked_until=? WHERE id=?', [$f >= 5 ? 0 : $f, $f >= 5 ? time() + 900 : 0, $l['id']]); insert('login_attempts', ['ip' => $ip, 'at' => time()]); jsonOut(['pin_required' => true, 'error' => 'PIN incorrecto', 'label' => $l['label']], 401); }
        if ((int)$l['fails']) q('UPDATE share_links SET fails=0 WHERE id=?', [$l['id']]);
    }
    q('UPDATE share_links SET views=views+1, last_seen=? WHERE id=?', [now(), $l['id']]);
    return sharePayload((int)$l['user_id'], json_decode((string)$l['sections'], true) ?: [], $l['label']);
});
$r->get('/alerts', fn() => Reports::alerts(uid()));
$r->post('/alerts/dismiss', function () { $u = uid(); $k = trim((string)inp('key')); if ($k === '') throw new ApiError('Falta la alerta'); $days = max(1, min(90, (int)(inp('days') ?: 45)));
    if (!one('SELECT id FROM alert_state WHERE user_id=? AND akey=?', [$u, $k])) insert('alert_state', ['user_id' => $u, 'akey' => $k, 'until' => date('Y-m-d', strtotime("+$days days"))]); else q('UPDATE alert_state SET until=? WHERE user_id=? AND akey=?', [date('Y-m-d', strtotime("+$days days")), $u, $k]);
    q('DELETE FROM alert_state WHERE user_id=? AND until<?', [$u, date('Y-m-d', strtotime('-1 day'))]); return ['ok' => true]; });
$r->post('/alerts/restore', function () { q('DELETE FROM alert_state WHERE user_id=?', [uid()]); return ['ok' => true]; });
$r->get('/alerts/prefs', fn() => Reports::alertPrefs(uid()));
$r->put('/alerts/prefs', function () { $u = uid(); $b = body(); $cur = Reports::alertPrefs($u); $th = array_values(array_unique(array_filter(array_map('intval', (array)($b['thresholds'] ?? $cur['thresholds'])), fn($x) => $x >= 10 && $x <= 300))); sort($th);
    $new = ['thresholds' => $th ?: [100], 'pace' => !empty($b['pace']), 'low_balance' => max(0, (float)($b['low_balance'] ?? 0)), 'big_charge' => max(0, (float)($b['big_charge'] ?? 0)), 'bills_days' => max(0, min(30, (int)($b['bills_days'] ?? 0))), 'uncategorized' => !empty($b['uncategorized']), 'email' => !empty($b['email'])];
    $s = json_decode((string)val('SELECT settings FROM users WHERE id=?', [$u]) ?: '{}', true) ?: []; $s['alert_prefs'] = $new; q('UPDATE users SET settings=? WHERE id=?', [json_encode($s), $u]); return $new; });
$r->get('/health', fn() => Reports::health(uid()));
$r->get('/review', fn() => Reports::review(uid()));
$r->get('/spending', function () {
    $u = uid(); $period = in_array($_GET['period'] ?? '', ['month', 'quarter', 'year']) ? $_GET['period'] : 'month'; $off = (int)($_GET['offset'] ?? 0);
    $acct = !empty($_GET['account_id']) ? (int)$_GET['account_id'] : null; $group = in_array($_GET['group'] ?? '', ['category', 'payee', 'tag']) ? $_GET['group'] : 'category';
    return Reports::spending($u, $period, $off, $acct, $group);
});
// ---------- Data management ----------
$r->post('/demo/load', function () { $u = uid(); if ((int)val('SELECT COUNT(*) FROM accounts WHERE user_id=?', [$u]) > 0) throw new ApiError('Ya tienes datos. Borra los datos antes de cargar el ejemplo.'); Seeder::run($u); return ['ok' => true]; });
/** Restaura un respaldo JSON de FinPlanner: reemplaza los datos del usuario remapeando ids. Todo o nada (transacción). */
// ---------- Centro de migración: reconstruye lo que Simplifi/Quicken no exportan a partir de las transacciones ----------
$r->get('/migration/summary', function () {
    $u = uid(); $tx = one('SELECT COUNT(*) n, MIN(date) a, MAX(date) b FROM transactions WHERE user_id=?', [$u]);
    $accts = Finance::balances($u); $cnt = array_column(all('SELECT account_id, COUNT(*) n, MIN(date) d FROM transactions WHERE user_id=? GROUP BY account_id', [$u]), null, 'account_id');
    $list = []; foreach ($accts as $a) $list[] = ['id' => (int)$a['id'], 'name' => $a['name'], 'type' => $a['type'], 'balance' => (int)$a['balance'], 'count' => (int)($cnt[$a['id']]['n'] ?? 0), 'first' => $cnt[$a['id']]['d'] ?? null, 'closed' => (int)$a['closed']];
    $unc = (int)val('SELECT COUNT(*) FROM transactions WHERE user_id=? AND category_id IS NULL AND is_split=0 AND transfer_id IS NULL', [$u]);
    return ['tx_count' => (int)$tx['n'], 'first' => $tx['a'], 'last' => $tx['b'], 'months' => $tx['a'] ? max(1, (int)round((strtotime($tx['b']) - strtotime($tx['a'])) / 2629800)) : 0, 'accounts' => $list, 'uncategorized' => $unc,
        'rules' => (int)val('SELECT COUNT(*) FROM rules WHERE user_id=?', [$u]), 'budgets' => (int)val("SELECT COUNT(*) FROM budgets WHERE user_id=? AND month='default'", [$u]), 'recurring' => (int)val('SELECT COUNT(*) FROM recurring WHERE user_id=?', [$u]),
        'transfer_pairs' => count(migrationTransferPairs($u))];
});
function migrationTransferPairs(int $u): array {
    $rows = all('SELECT t.id, t.account_id, t.date, t.amount, t.payee, t.category_id, c.name cn FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.transfer_id IS NULL AND t.is_split=0', [$u]);
    $by = []; foreach ($rows as $x) $by[abs((int)$x['amount'])][] = $x;
    $hint = fn($x) => !$x['category_id'] || preg_match('/transfer|transferencia|payment|pago|trf|xfer/i', (string)$x['cn'] . ' ' . (string)$x['payee']);
    $cand = []; $rev = [];
    foreach ($by as $amt => $list) { if ($amt === 0) continue;
        foreach ($list as $a) { if ($a['amount'] >= 0) continue;
            foreach ($list as $b) { if ($b['amount'] <= 0 || $b['account_id'] === $a['account_id']) continue; if (abs(strtotime($a['date']) - strtotime($b['date'])) > 3 * 86400) continue; if (!$hint($a) && !$hint($b)) continue; $cand[$a['id']][] = $b['id']; $rev[$b['id']][] = $a['id']; } } }
    $pairs = []; foreach ($cand as $aid => $bs) if (count($bs) === 1 && count($rev[$bs[0]]) === 1) $pairs[] = [$aid, $bs[0]];
    return $pairs;
}
$r->post('/migration/transfers', function () {
    $u = uid(); $pairs = migrationTransferPairs($u); $n = 0;
    foreach ($pairs as [$a, $b]) { q('UPDATE transactions SET transfer_id=?, category_id=NULL WHERE id=? AND user_id=?', [$b, $a, $u]); q('UPDATE transactions SET transfer_id=?, category_id=NULL WHERE id=? AND user_id=?', [$a, $b, $u]); $n++; }
    return ['ok' => true, 'linked' => $n];
});
$r->post('/migration/balances', function () {
    $u = uid(); $n = 0; $accts = array_column(Finance::balances($u), null, 'id');
    foreach ((array)(body()['balances'] ?? []) as $id => $target) { if (!isset($accts[$id]) || $target === '' || $target === null) continue; $a = $accts[$id]; $new = (int)$a['opening_balance'] + ((int)$target - (int)$a['balance']);
        if ($new !== (int)$a['opening_balance']) { q('UPDATE accounts SET opening_balance=? WHERE id=? AND user_id=?', [$new, $id, $u]); $n++; } }
    Finance::snapshot($u); return ['ok' => true, 'adjusted' => $n];
});
$r->post('/migration/accounts', function () {
    $u = uid(); $items = (array)(body()['items'] ?? []); $types = ['checking', 'savings', 'credit', 'cash', 'investment', 'retirement', 'asset', 'loan', 'mortgage', 'liability'];
    $norm = fn($x) => trim(preg_replace('/\s+/u', ' ', str_replace(["\xC2\xA0", '®', '™'], [' ', '', ''], mb_strtolower((string)$x))));
    $accts = Finance::balances($u); $created = 0; $adjusted = 0; $same = 0; $matched = [];
    foreach ($items as $it) {
        $name = trim((string)($it['name'] ?? '')); if ($name === '' || !isset($it['balance'])) continue; $target = (int)$it['balance']; $type = in_array($it['type'] ?? '', $types, true) ? $it['type'] : 'checking';
        $n = $norm($name); $trunc = preg_match('/(…|\.\.\.)$/u', $n); $n = $trunc ? $norm(preg_replace('/(…|\.\.\.)$/u', '', $n)) : $n; $hit = null;
        foreach ($accts as $a) { $an = $norm($a['name']); if ($an === $n || ($trunc && str_starts_with($an, $n))) { $hit = $a; break; } }
        if ($hit) { $matched[$hit['id']] = 1; $new = (int)$hit['opening_balance'] + ($target - (int)$hit['balance']); if ($new !== (int)$hit['opening_balance']) { q('UPDATE accounts SET opening_balance=? WHERE id=? AND user_id=?', [$new, $hit['id'], $u]); $adjusted++; } else $same++; }
        else { $name = trim(preg_replace('/(…|\.\.\.)$/u', '', $name)); insert('accounts', ['user_id' => $u, 'name' => $name, 'type' => $type, 'currency' => 'USD', 'opening_balance' => $target, 'created_at' => now()]); $created++; }
    }
    $closed = 0; if (!empty(body()['close_missing'])) foreach ($accts as $a) if (!isset($matched[$a['id']]) && !$a['closed']) { q('UPDATE accounts SET closed=1 WHERE id=? AND user_id=?', [$a['id'], $u]); $closed++; }
    Finance::snapshot($u); $nw = Finance::networth($u); return ['ok' => true, 'closed' => $closed, 'created' => $created, 'adjusted' => $adjusted, 'unchanged' => $same, 'net' => $nw['net']];
});
$r->post('/migration/budget', function () {
    $u = uid(); $months = max(1, min(12, (int)(body()['months'] ?? 6))); $to = date('Y-m-t', strtotime('first day of last month')); $from = date('Y-m-01', strtotime("$to -" . ($months - 1) . ' months'));
    $have = array_column(all("SELECT category_id FROM budgets WHERE user_id=? AND month='default'", [$u]), 'category_id', 'category_id'); $cats = Reports::categoryTree($u); $made = 0; $total = 0;
    foreach (Reports::spendByRoot($u, $from, $to) as $cid => $sum) {
        if (!$cid || isset($have[$cid]) || ($cats[$cid]['kind'] ?? 'expense') !== 'expense') continue; $avg = (int)(ceil(($sum / $months) / 500) * 500); if ($avg < 1000) continue;
        insert('budgets', ['user_id' => $u, 'category_id' => $cid, 'month' => 'default', 'amount' => $avg]); $made++; $total += $avg; }
    return ['ok' => true, 'created' => $made, 'total' => $total, 'from' => $from, 'to' => $to];
});
$r->post('/migration/rules', function () {
    $u = uid(); $apply = !empty(body()['apply']); $have = array_column(all('SELECT LOWER(pattern) p FROM rules WHERE user_id=?', [$u]), 'p', 'p'); $g = [];
    foreach (all('SELECT LOWER(TRIM(payee)) p, category_id c, COUNT(*) n FROM transactions WHERE user_id=? AND payee IS NOT NULL AND payee<>\'\' AND category_id IS NOT NULL AND transfer_id IS NULL AND is_split=0 GROUP BY LOWER(TRIM(payee)), category_id', [$u]) as $x) $g[$x['p']][(int)$x['c']] = (int)$x['n'];
    $created = 0; $cat = 0;
    foreach ($g as $p => $by) { $tot = array_sum($by); arsort($by); $c = array_key_first($by); if ($tot < 3 || $by[$c] / $tot < 0.9 || isset($have[$p]) || mb_strlen($p) < 3) continue;
        insert('rules', ['user_id' => $u, 'match_type' => 'contains', 'pattern' => $p, 'rename_to' => null, 'category_id' => $c, 'tags' => null]); $created++;
        if ($apply) $cat += q('UPDATE transactions SET category_id=? WHERE user_id=? AND category_id IS NULL AND is_split=0 AND transfer_id IS NULL AND LOWER(TRIM(payee))=?', [$c, $u, $p])->rowCount(); }
    return ['ok' => true, 'created' => $created, 'categorized' => $cat];
});
$r->post('/data/restore', function () {
    $u = uid(); $b = body(); if (($b['app'] ?? '') !== 'FinPlanner' && !isset($b['accounts'])) throw new ApiError('El archivo no es un respaldo de FinPlanner');
    $spec = [ // tabla => [columna FK => tabla padre]
        'categories' => ['parent_id' => 'categories'], 'accounts' => [], 'securities' => [],
        'transactions' => ['account_id' => 'accounts', 'category_id' => 'categories', 'transfer_id' => 'transactions'],
        'splits' => ['transaction_id' => 'transactions', 'category_id' => 'categories'],
        'rules' => ['category_id' => 'categories'], 'budgets' => ['category_id' => 'categories'], 'goals' => ['account_id' => 'accounts'],
        'recurring' => ['account_id' => 'accounts', 'category_id' => 'categories'], 'watchlist' => [],
        'investment_tx' => ['account_id' => 'accounts', 'security_id' => 'securities'], 'security_prices' => ['security_id' => 'securities'],
        'refunds' => ['account_id' => 'accounts'], 'credit_scores' => [], 'saved_reports' => [], 'spend_watch' => [],
    ];
    $pdo = db(); $pdo->beginTransaction();
    try {
        foreach (['splits' => 'transaction_id IN (SELECT id FROM transactions WHERE user_id=' . $u . ')', 'security_prices' => 'security_id IN (SELECT id FROM securities WHERE user_id=' . $u . ')'] as $t => $w) q("DELETE FROM $t WHERE $w");
        foreach (['transactions', 'accounts', 'categories', 'rules', 'budgets', 'goals', 'recurring', 'securities', 'investment_tx', 'watchlist', 'networth_snapshots', 'bank_connections', 'import_batches', 'reconciliations', 'refunds', 'credit_scores', 'saved_reports', 'spend_watch'] as $t) q("DELETE FROM $t WHERE user_id=?", [$u]);
        $map = []; $counts = []; $deferred = [];
        foreach ($spec as $t => $fks) {
            foreach ((array)($b[$t] ?? []) as $row) {
                $old = $row['id'] ?? null; unset($row['id']); if ($t !== 'splits' && $t !== 'security_prices') $row['user_id'] = $u;
                foreach ($fks as $col => $parent) {
                    if (!array_key_exists($col, $row) || $row[$col] === null) continue;
                    if ($parent === $t) { $deferred[] = [$t, $old, $col, $row[$col]]; $row[$col] = null; continue; } // auto-referencias en una segunda pasada
                    $row[$col] = $map[$parent][$row[$col]] ?? null;
                }
                if (isset($row['batch_id'])) $row['batch_id'] = null;
                if ($t === 'saved_reports' || $t === 'spend_watch') { /* config conserva ids de categoría: se remapean abajo */ }
                $new = insert($t, $row); if ($old !== null) $map[$t][$old] = $new; $counts[$t] = ($counts[$t] ?? 0) + 1;
            }
        }
        foreach ($deferred as [$t, $old, $col, $ref]) if (isset($map[$t][$old], $map[$t][$ref])) q("UPDATE $t SET $col=? WHERE id=?", [$map[$t][$ref], $map[$t][$old]]);
        $cm = $map['categories'] ?? [];
        foreach (['spend_watch', 'saved_reports'] as $t) foreach (all("SELECT id, config FROM $t WHERE user_id=?", [$u]) as $x) {
            $c = json_decode($x['config'], true); if (!is_array($c)) continue; $c['category_ids'] = array_values(array_filter(array_map(fn($i) => $cm[$i] ?? null, (array)($c['category_ids'] ?? [])))); if (isset($c['cfg']['category_ids'])) $c['cfg']['category_ids'] = array_values(array_filter(array_map(fn($i) => $cm[$i] ?? null, $c['cfg']['category_ids'])));
            q("UPDATE $t SET config=? WHERE id=?", [json_encode($c), $x['id']]);
        }
        if (empty($b['categories'])) Finance::seedCategories($u);
        $pdo->commit();
    } catch (Throwable $e) { $pdo->rollBack(); throw new ApiError('No se pudo restaurar: ' . $e->getMessage()); }
    Finance::snapshot($u); return ['ok' => true, 'counts' => $counts];
});
$r->post('/data/reset', function () {
    $u = uid(); foreach (['splits' => 'transaction_id IN (SELECT id FROM transactions WHERE user_id=' . $u . ')'] as $t => $w) q("DELETE FROM $t WHERE $w");
    foreach (['transactions', 'accounts', 'rules', 'budgets', 'goals', 'recurring', 'securities', 'investment_tx', 'watchlist', 'networth_snapshots', 'bank_connections', 'import_batches', 'reconciliations', 'refunds', 'credit_scores', 'saved_reports', 'spend_watch'] as $t) q("DELETE FROM $t WHERE user_id=?", [$u]);
    if (!empty(body()['categories'])) { q('DELETE FROM categories WHERE user_id=?', [$u]); Finance::seedCategories($u); }
    return ['ok' => true];
});


// ---------- AI (optional; needs the user's own API key) ----------
$r->get('/ai/settings', fn() => AI::publicSettings(uid()));
$r->put('/ai/settings', function () { AI::save(uid(), body()); return AI::publicSettings(uid()); });
$r->post('/ai/test', fn() => ['reply' => AI::complete(uid(), 'Responde en español, en una frase corta.', [['role' => 'user', 'content' => 'Di "Conexión exitosa con FinPlanner".']], 100)]);
$r->post('/ai/chat', function () { $m = inp('messages', []); if (!is_array($m) || !$m) throw new ApiError('Mensaje vacío'); return ['reply' => AI::chat(uid(), $m)]; });
$r->post('/ai/task/{kind}', fn($p) => ['reply' => AI::task(uid(), $p['kind'])]);
$r->post('/ai/categorize', fn() => AI::categorize(uid()));
$r->post('/ai/receipt', function () {
    $u = uid(); $mime = (string)inp('mime'); $b64 = preg_replace('/\s+/', '', (string)inp('image'));
    if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) throw new ApiError('Usa una imagen JPG, PNG o WebP');
    $raw = base64_decode($b64, true); if ($raw === false || strlen($raw) < 100 || strlen($raw) > 3 * 1024 * 1024) throw new ApiError('Imagen inválida o mayor de 3 MB');
    return AI::receipt($u, $mime, $b64);
});
$r->post('/ai/categorize/apply', function () {
    $u = uid(); $n = 0; foreach ((array)inp('items', []) as $i) { $n += q('UPDATE transactions SET category_id=? WHERE id=? AND user_id=? AND category_id IS NULL', [(int)$i['category_id'], (int)$i['id'], $u])->rowCount(); } return ['applied' => $n];
});
$r->post('/ai/reconcile', fn() => AI::reconcile(uid(), (int)inp('account_id'), (int)inp('statement_balance')));

return $r;
