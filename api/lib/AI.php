<?php
/** Optional AI layer. Inactive until the user saves an API key. Works with Anthropic, OpenAI, Google Gemini and any OpenAI-compatible endpoint. */
class AI {
    const PROVIDERS = [
        'anthropic' => ['name' => 'Anthropic (Claude)', 'model' => 'claude-sonnet-5-6', 'url' => 'https://api.anthropic.com'],
        'openai'    => ['name' => 'OpenAI (ChatGPT)', 'model' => 'gpt-4o-mini', 'url' => 'https://api.openai.com/v1'],
        'gemini'    => ['name' => 'Google Gemini', 'model' => 'gemini-2.0-flash', 'url' => 'https://generativelanguage.googleapis.com/v1beta'],
        'custom'    => ['name' => 'Compatible con OpenAI (OpenRouter, Groq, Mistral, DeepSeek, Ollama…)', 'model' => '', 'url' => ''],
    ];
    public static function settings(int $uid): array { return json_decode((string)val('SELECT settings FROM users WHERE id=?', [$uid]) ?: '{}', true) ?: []; }
    public static function config(int $uid): ?array {
        $s = self::settings($uid); if (empty($s['ai_key']) || empty($s['ai_provider'])) return null;
        $p = $s['ai_provider']; $d = self::PROVIDERS[$p] ?? null; if (!$d) return null;
        return ['provider' => $p, 'key' => decryptSecret($s['ai_key']), 'model' => $s['ai_model'] ?: $d['model'], 'url' => rtrim($s['ai_url'] ?? '' ?: $d['url'], '/'), 'detail' => !empty($s['ai_detail'])];
    }
    public static function publicSettings(int $uid): array {
        $s = self::settings($uid); $p = $s['ai_provider'] ?? 'anthropic';
        return ['provider' => $p, 'model' => $s['ai_model'] ?? '', 'url' => $s['ai_url'] ?? '', 'has_key' => !empty($s['ai_key']), 'detail' => !empty($s['ai_detail']), 'enabled' => !empty($s['ai_key']), 'providers' => self::PROVIDERS];
    }
    public static function save(int $uid, array $b): void {
        $s = self::settings($uid); $p = (string)($b['provider'] ?? 'anthropic'); if (!isset(self::PROVIDERS[$p])) throw new ApiError('Proveedor inválido');
        $s['ai_provider'] = $p; $s['ai_model'] = trim((string)($b['model'] ?? '')); $s['ai_detail'] = !empty($b['detail']) ? 1 : 0;
        $url = trim((string)($b['url'] ?? '')); if ($url !== '' && !preg_match('#^https?://#i', $url)) throw new ApiError('La URL debe empezar con http:// o https://'); $s['ai_url'] = $url;
        if (!empty($b['key'])) $s['ai_key'] = encryptSecret(trim((string)$b['key']));
        if (!empty($b['clear_key'])) unset($s['ai_key']);
        q('UPDATE users SET settings=? WHERE id=?', [json_encode($s), $uid]);
    }
    private static function post(string $url, array $headers, array $body): array {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 90, CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers), CURLOPT_POSTFIELDS => json_encode($body)]);
        $raw = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
        if ($raw === false) throw new ApiError('No se pudo conectar con el proveedor de IA: ' . $err, 502);
        $j = json_decode($raw, true);
        if ($code >= 400) { $m = $j['error']['message'] ?? ($j['error'] ?? ($j['message'] ?? 'HTTP ' . $code)); if (is_array($m)) $m = json_encode($m); throw new ApiError('Error del proveedor de IA: ' . $m, 502); }
        return is_array($j) ? $j : [];
    }
    /** @param array $messages [['role'=>'user'|'assistant','content'=>string], …] */
    public static function complete(int $uid, string $system, array $messages, int $maxTokens = 1500): string {
        $c = self::config($uid); if (!$c) throw new ApiError('La IA no está activada. Agrega una clave API en Ajustes → Inteligencia artificial.', 400);
        $messages = array_map(fn($m) => ['role' => $m['role'] === 'assistant' ? 'assistant' : 'user', 'content' => mb_substr((string)$m['content'], 0, 12000)], array_slice($messages, -12));
        switch ($c['provider']) {
            case 'anthropic':
                $j = self::post($c['url'] . '/v1/messages', ['x-api-key: ' . $c['key'], 'anthropic-version: 2023-06-01'], ['model' => $c['model'], 'max_tokens' => $maxTokens, 'system' => $system, 'messages' => $messages]);
                return trim(implode('', array_map(fn($b) => $b['text'] ?? '', $j['content'] ?? [])));
            case 'gemini':
                $contents = array_map(fn($m) => ['role' => $m['role'] === 'assistant' ? 'model' : 'user', 'parts' => [['text' => $m['content']]]], $messages);
                $j = self::post($c['url'] . '/models/' . rawurlencode($c['model']) . ':generateContent', ['x-goog-api-key: ' . $c['key']], ['systemInstruction' => ['parts' => [['text' => $system]]], 'contents' => $contents, 'generationConfig' => ['maxOutputTokens' => $maxTokens]]);
                return trim(implode('', array_map(fn($p) => $p['text'] ?? '', $j['candidates'][0]['content']['parts'] ?? [])));
            default: // openai + custom
                if (!$c['url']) throw new ApiError('Indica la URL base del proveedor compatible.');
                if (!$c['model']) throw new ApiError('Indica el nombre del modelo.');
                $j = self::post($c['url'] . '/chat/completions', ['Authorization: Bearer ' . $c['key']], ['model' => $c['model'], 'messages' => array_merge([['role' => 'system', 'content' => $system]], $messages), 'max_tokens' => $maxTokens]);
                return trim((string)($j['choices'][0]['message']['content'] ?? ''));
        }
    }
    /** Como complete(), pero con una imagen adjunta (recibos). */
    public static function vision(int $uid, string $system, string $prompt, string $mime, string $b64, int $maxTokens = 1200): string {
        $c = self::config($uid); if (!$c) throw new ApiError('La IA no está activada. Agrega una clave API en Ajustes → Inteligencia artificial.', 400);
        switch ($c['provider']) {
            case 'anthropic':
                $j = self::post($c['url'] . '/v1/messages', ['x-api-key: ' . $c['key'], 'anthropic-version: 2023-06-01'], ['model' => $c['model'], 'max_tokens' => $maxTokens, 'system' => $system, 'messages' => [['role' => 'user', 'content' => [['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $mime, 'data' => $b64]], ['type' => 'text', 'text' => $prompt]]]]]);
                return trim(implode('', array_map(fn($b) => $b['text'] ?? '', $j['content'] ?? [])));
            case 'gemini':
                $j = self::post($c['url'] . '/models/' . rawurlencode($c['model']) . ':generateContent', ['x-goog-api-key: ' . $c['key']], ['systemInstruction' => ['parts' => [['text' => $system]]], 'contents' => [['role' => 'user', 'parts' => [['inline_data' => ['mime_type' => $mime, 'data' => $b64]], ['text' => $prompt]]]], 'generationConfig' => ['maxOutputTokens' => $maxTokens]]);
                return trim(implode('', array_map(fn($p) => $p['text'] ?? '', $j['candidates'][0]['content']['parts'] ?? [])));
            default:
                if (!$c['url']) throw new ApiError('Indica la URL base del proveedor compatible.'); if (!$c['model']) throw new ApiError('Indica el nombre del modelo.');
                $j = self::post($c['url'] . '/chat/completions', ['Authorization: Bearer ' . $c['key']], ['model' => $c['model'], 'max_tokens' => $maxTokens, 'messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => [['type' => 'text', 'text' => $prompt], ['type' => 'image_url', 'image_url' => ['url' => "data:$mime;base64,$b64"]]]]]]);
                return trim((string)($j['choices'][0]['message']['content'] ?? ''));
        }
    }
    /** Lee un recibo y propone la transacción. No guarda nada. */
    public static function receipt(int $uid, string $mime, string $b64): array {
        $cats = all('SELECT c.id, c.name, p.name parent FROM categories c LEFT JOIN categories p ON p.id=c.parent_id WHERE c.user_id=? AND c.kind=? ORDER BY c.name', [$uid, 'expense']);
        $list = array_map(fn($c) => [(int)$c['id'], ($c['parent'] ? $c['parent'] . ':' : '') . $c['name']], $cats);
        $t = self::vision($uid, 'Eres un lector de recibos. Extraes datos con precisión y no inventas: si un dato no se ve, usa null.', "Lee este recibo y devuelve ÚNICAMENTE un JSON válido, sin texto adicional: {\"payee\":\"comercio\",\"date\":\"YYYY-MM-DD\",\"total\":0.00,\"tax\":0.00,\"category_id\":id o null,\"confianza\":0.0-1.0,\"resumen\":\"qué se compró, máx. 12 palabras\"}. El total es lo que se pagó, en dólares. CATEGORÍAS [id, nombre]: " . json_encode($list, JSON_UNESCAPED_UNICODE), $mime, $b64);
        if (!preg_match('/\{.*\}/s', $t, $m) || !is_array($j = json_decode($m[0], true))) throw new ApiError('No se pudo leer el recibo. Prueba con una foto más nítida.', 502);
        $cid = (int)($j['category_id'] ?? 0); $ok = in_array($cid, array_map('intval', array_column($cats, 'id')), true);
        $date = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($j['date'] ?? '')) && strtotime($j['date']) && $j['date'] <= date('Y-m-d', strtotime('+1 day')) ? $j['date'] : null;
        $tot = is_numeric($j['total'] ?? null) ? (int)round(abs((float)$j['total']) * 100) : null;
        return ['payee' => mb_substr(trim((string)($j['payee'] ?? '')), 0, 120), 'date' => $date, 'amount' => $tot, 'tax' => is_numeric($j['tax'] ?? null) ? (int)round(abs((float)$j['tax']) * 100) : null, 'category_id' => $ok ? $cid : null, 'confidence' => (float)($j['confianza'] ?? 0), 'summary' => mb_substr((string)($j['resumen'] ?? ''), 0, 160)];
    }
    public static function json(int $uid, string $system, string $prompt, int $maxTokens = 3000): array {
        $t = self::complete($uid, $system . "\nResponde ÚNICAMENTE con JSON válido, sin texto adicional ni bloques de código.", [['role' => 'user', 'content' => $prompt]], $maxTokens);
        if (preg_match('/\{.*\}/s', $t, $m)) { $j = json_decode($m[0], true); if (is_array($j)) return $j; }
        throw new ApiError('La IA no devolvió una respuesta válida. Intenta de nuevo.', 502);
    }
    const SYS = 'Eres el asistente financiero integrado en FinPlanner, una app de finanzas personales. Responde siempre en español, de forma clara, concreta y amable. Usa SOLO los datos proporcionados; si falta información, dilo. No inventes cifras. Los importes están en dólares (USD). No des asesoría legal ni fiscal definitiva; sugiere consultar a un profesional cuando corresponda. Formato: Markdown breve (listas y negritas), sin encabezados enormes.';
    private static function d(int $c): float { return round($c / 100, 2); }
    /** Compact financial snapshot sent as context. Payee names only when the user allowed detail. */
    public static function context(int $uid, bool $detail): string {
        $m = date('Y-m'); [$f, $t] = Reports::monthRange($m); $cats = Reports::categoryTree($uid);
        $acc = array_map(fn($a) => ['cuenta' => $a['name'], 'tipo' => $a['type'], 'saldo' => self::d($a['balance'])], array_values(array_filter(Finance::balances($uid), fn($a) => !$a['closed'])));
        $n = Finance::networth($uid); $b = Reports::budgetFor($uid, $m);
        $plan = array_values(array_map(fn($c) => ['categoria' => $c['name'], 'plan' => self::d($c['budget']), 'gastado' => self::d($c['spent']), 'mes_anterior' => self::d($c['prev_spent'])], array_filter($b['categories'], fn($c) => $c['budget'] > 0 || $c['spent'] > 0)));
        $mon = array_map(fn($x) => ['mes' => $x['month'], 'ingresos' => self::d($x['income']), 'gastos' => self::d($x['expense'])], Reports::monthly($uid, 6));
        $up = array_map(fn($u) => ['fecha' => $u['date'], 'nombre' => $u['name'], 'importe' => self::d($u['amount'])], array_slice(Reports::upcoming($uid, 30), 0, 10));
        $goals = []; try { $goals = array_map(fn($g) => ['meta' => $g['name'], 'objetivo' => self::d((int)$g['target']), 'ahorrado' => self::d((int)$g['current'])], all('SELECT * FROM goals WHERE user_id=?', [$uid])); } catch (Throwable $e) {}
        $ctx = ['fecha_hoy' => date('Y-m-d'), 'patrimonio' => ['activos' => self::d($n['assets']), 'pasivos' => self::d($n['liabilities']), 'neto' => self::d($n['net'])], 'cuentas' => $acc, 'plan_mes_actual' => $plan, 'ultimos_6_meses' => $mon, 'proximas_facturas' => $up, 'metas' => $goals, 'salud_financiera' => Reports::health($uid)];
        if ($detail) $ctx['ultimas_transacciones'] = array_map(fn($r) => [(int)$r['id'], $r['date'], $r['payee'], self::d((int)$r['amount']), $r['cat']], all('SELECT t.id, t.date, t.payee, t.amount, c.name cat FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.transfer_id IS NULL ORDER BY t.date DESC, t.id DESC LIMIT 40', [$uid]));
        return json_encode($ctx, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    public static function chat(int $uid, array $messages): string {
        $c = self::config($uid); if (!$c) throw new ApiError('La IA no está activada.', 400);
        return self::complete($uid, self::SYS . "\n\nDATOS FINANCIEROS DEL USUARIO (JSON; las transacciones son [id, fecha, beneficiario, importe, categoría]):\n" . self::context($uid, $c['detail']), $messages);
    }
    public static function task(int $uid, string $kind): string {
        $prompts = [
            'summary' => 'Escribe un resumen del mes en curso: ingresos vs. gastos, en qué se fue el dinero, cómo va el plan de gastos, cambios notables frente al mes anterior y 2-3 puntos de atención. Máximo 220 palabras.',
            'advice' => 'Da de 4 a 6 recomendaciones personalizadas y priorizadas para mejorar mis finanzas (ahorro, deudas, fondo de emergencia, plan de gastos, inversiones). Cada una con el porqué, basado en mis cifras, y una acción concreta.',
            'forecast' => 'Proyecta cómo cerraré el mes actual (gasto total y por las categorías con más riesgo de exceder el plan) y cuánto podría ahorrar. Explica brevemente tus supuestos.',
            'subscriptions' => 'Identifica posibles suscripciones, gastos recurrentes o cargos que podrían reducirse o cancelar, según mis transacciones y facturas. Si no hay datos de transacciones suficientes, indícalo.',
        ];
        if (!isset($prompts[$kind])) throw new ApiError('Tarea desconocida');
        return self::chat($uid, [['role' => 'user', 'content' => $prompts[$kind]]]);
    }
    /** Suggest categories for uncategorised transactions. Does not modify data. */
    public static function categorize(int $uid): array {
        $cats = all('SELECT c.id, c.name, p.name parent FROM categories c LEFT JOIN categories p ON p.id=c.parent_id WHERE c.user_id=? ORDER BY c.name', [$uid]);
        $tx = all('SELECT id, date, payee, memo, amount FROM transactions WHERE user_id=? AND category_id IS NULL AND is_split=0 AND transfer_id IS NULL ORDER BY date DESC LIMIT 40', [$uid]);
        if (!$tx) return ['items' => []];
        $list = array_map(fn($c) => [(int)$c['id'], ($c['parent'] ? $c['parent'] . ':' : '') . $c['name']], $cats);
        $hist = array_map(fn($h) => [$h['payee'], $h['cat']], all('SELECT t.payee, c.name cat, COUNT(*) n FROM transactions t JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.payee IS NOT NULL AND t.payee<>\'\' GROUP BY t.payee, c.name ORDER BY n DESC LIMIT 60', [$uid]));
        $j = self::json($uid, self::SYS, "Asigna a cada transacción la categoría más probable de la lista. Si no estás razonablemente seguro, usa null.\nCATEGORÍAS [id, nombre]: " . json_encode($list, JSON_UNESCAPED_UNICODE) . "\nTRANSACCIONES [id, fecha, beneficiario, nota, importe]: " . json_encode(array_map(fn($t) => [(int)$t['id'], $t['date'], $t['payee'], $t['memo'], self::d((int)$t['amount'])], $tx), JSON_UNESCAPED_UNICODE) . "\nHISTORIAL (beneficiario → categoría que ya usó el usuario; dale prioridad): " . json_encode($hist, JSON_UNESCAPED_UNICODE) . "\nExplica brevemente (máx. 12 palabras) por qué elegiste cada categoría.\nFormato: {\"items\":[{\"id\":123,\"category_id\":45,\"confianza\":0.9,\"motivo\":\"...\"}]}");
        $ok = array_column($cats, 'id'); $names = array_column($cats, 'name', 'id'); $byId = array_column($tx, null, 'id'); $out = [];
        foreach ($j['items'] ?? [] as $i) { $id = (int)($i['id'] ?? 0); $cid = (int)($i['category_id'] ?? 0); if (!isset($byId[$id]) || !in_array($cid, array_map('intval', $ok), true)) continue; $out[] = ['id' => $id, 'date' => $byId[$id]['date'], 'payee' => $byId[$id]['payee'], 'amount' => (int)$byId[$id]['amount'], 'category_id' => $cid, 'category' => $names[$cid], 'confidence' => (float)($i['confianza'] ?? 0), 'reason' => mb_substr((string)($i['motivo'] ?? ''), 0, 160)]; }
        return ['items' => $out, 'total' => count($tx)];
    }
    /** Help explain a reconciliation difference. */
    public static function reconcile(int $uid, int $accountId, int $statementBalance): array {
        $a = one('SELECT * FROM accounts WHERE id=? AND user_id=?', [$accountId, $uid]); if (!$a) throw new ApiError('Cuenta no encontrada', 404);
        $rec = (int)$a['opening_balance'] + (int)val("SELECT COALESCE(SUM(amount),0) FROM transactions WHERE account_id=? AND status='reconciled'", [$accountId]);
        $rows = all("SELECT id, date, amount, payee FROM transactions WHERE account_id=? AND status<>'reconciled' ORDER BY date DESC LIMIT 150", [$accountId]);
        $diff = $statementBalance - $rec - array_sum(array_column($rows, 'amount'));
        $j = self::json($uid, self::SYS, "Concilia una cuenta bancaria. Saldo conciliado previo: " . self::d($rec) . ". Saldo del estado de cuenta: " . self::d($statementBalance) . ". Diferencia si se marcaran TODAS las pendientes: " . self::d($diff) . ". Si la diferencia no es 0, busca la causa probable: transacciones duplicadas, importes con error de dígitos (transposición), transacciones que probablemente aún no aparecen en el banco (recientes), o transacciones que faltan. Pendientes [id, fecha, importe, beneficiario]: " . json_encode(array_map(fn($r) => [(int)$r['id'], $r['date'], self::d((int)$r['amount']), $r['payee']], $rows), JSON_UNESCAPED_UNICODE) . "\nFormato: {\"resumen\":\"...\",\"hallazgos\":[{\"ids\":[1,2],\"motivo\":\"...\",\"acciones\":\"...\"}]}");
        return ['difference' => $diff, 'summary' => $j['resumen'] ?? '', 'findings' => array_values(array_map(fn($f) => ['ids' => array_map('intval', $f['ids'] ?? []), 'reason' => $f['motivo'] ?? '', 'action' => $f['acciones'] ?? ''], $j['hallazgos'] ?? []))];
    }
}
