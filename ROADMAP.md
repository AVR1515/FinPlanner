# FinPlanner — Roadmap

Aplicación web de finanzas personales compatible con Quicken / Simplifi. Stack: **PHP 8.3 + SQL (SQLite en desarrollo, MySQL/MariaDB en producción vía PDO)**, frontend SPA en JavaScript vanilla, **CSS propio sin frameworks**, fuentes e iconos **locales** (sin CDN), PWA instalable. App móvil nativa más adelante, reutilizando la misma API REST.

Leyenda: ✅ hecho · 🚧 en progreso · ⬜ pendiente

---

## Fase 0 — Descubrimiento y decisiones ✅
- 0.1 ✅ Análisis de Quicken Classic y Simplifi (funciones, formatos de exportación) → `docs/QUICKEN-MIGRATION.md`
- 0.2 ✅ Comparativa de proveedores bancarios y precios → `docs/BANK-DATA-PROVIDERS.md` (decisión: **SimpleFIN Bridge** ≈ $15/año, con capa de abstracción para Teller/Plaid)
- 0.3 ✅ Stack, convenciones y estructura del repo

## Fase 1 — Fundación técnica ✅
- 1.1 Estructura: `public/` (SPA, assets), `api/` (PHP), `database/` (esquema + migraciones), `docs/`
- 1.2 Capa de datos PDO portable SQLite/MySQL, migrador versionado
- 1.3 Autenticación: registro/login, `password_hash` (Argon2id/bcrypt), sesiones seguras, CSRF, límite de intentos
- 1.4 Router REST JSON, validación, manejo de errores, multi-usuario con aislamiento por `user_id`
- 1.5 Sistema de diseño: tokens CSS, modo claro/oscuro, tipografía local (Inter), iconos SVG planos locales, componentes (botones, tablas, modales, formularios, tarjetas, chips, toasts)
- 1.6 Shell de la app: barra lateral, router por hash, cabecera, selector de tema, responsive
- 1.7 PWA: `manifest.webmanifest`, service worker (cache offline del shell), iconos

## Fase 2 — Cuentas y transacciones (núcleo) ✅ (reconciliación guiada incluida)
- 2.1 Cuentas: cheques, ahorros, tarjeta de crédito, efectivo, inversión, jubilación, préstamo, hipoteca, activo (casa/auto), pasivo; moneda; ocultar/cerrar; saldo inicial
- 2.2 Transacciones: crear/editar/borrar, beneficiario, categoría, subcategorías, **splits**, **transferencias entre cuentas**, tags, notas, número de cheque, estado (pendiente/cleared/reconciliado)
- 2.3 Búsqueda y filtros (texto, fecha, cuenta, categoría, importe, tag), orden, paginación, edición masiva
- 2.4 Categorías jerárquicas (set por defecto estilo Quicken), tipo ingreso/gasto/transferencia
- 2.5 **Reglas** de renombrado de beneficiario y autocategorización
- 2.6 Reconciliación de cuentas
- 2.7 Detección de duplicados

## Fase 3 — Importación y exportación (compatibilidad Quicken) ✅ (pendiente: 3.5 restaurar respaldo JSON, perfiles CSV guardados)
- 3.1 Importador **QIF** completo (cuentas, categorías, splits, transferencias, tags, inversiones)
- 3.2 Importador **OFX/QFX** (SGML y XML) con dedupe por FITID
- 3.3 Importador **CSV** con asistente de mapeo y perfiles (Quicken, Simplifi, Mint, genérico)
- 3.4 Vista previa, dedupe configurable, informe de importación
- 3.5 Exportadores **CSV** (plantilla Simplifi) y **QIF**; respaldo/restauración JSON completo
- 3.6 Reconciliación de saldos tras migrar

## Fase 4 — Conexión bancaria 🚧 (SimpleFIN implementado; falta probar con un token real)
- 4.1 Interfaz `BankProvider` + implementación **SimpleFIN Bridge** (claim token → access URL cifrada → sincronización diaria)
- 4.2 Mapeo cuenta bancaria ↔ cuenta local, dedupe por `external_id`, saldos
- 4.3 Sincronización manual y programada (cron CLI `php api/cron/sync.php`)
- 4.4 Adaptadores Teller / Plaid (opcional)
- 4.5 Estado de conexión, errores y reautenticación

## Fase 5 — Dashboard ✅ (pendiente: 5.4 widgets configurables)
- 5.1 Resumen: saldo total, gasto del mes, ingresos, ahorro, patrimonio
- 5.2 Gráficos propios en SVG (barras, dona, líneas/área) sin librerías externas
- 5.3 Próximas facturas, progreso de presupuesto, metas, últimas transacciones, alertas
- 5.4 Widgets configurables

## Fase 6 — Net Worth (Patrimonio) ✅ (pendiente: valuación manual con historial)
- 6.1 Activos vs pasivos, historial mensual, desglose por tipo de cuenta
- 6.2 Snapshots automáticos y gráfica de evolución
- 6.3 Activos manuales (propiedades, vehículos) con valuación manual

## Fase 7 — Spending Plan (Presupuesto) ✅ (pendiente: rollover de sobrantes)
- 7.1 Presupuesto por categoría y mes (fijo / variable / flexible)
- 7.2 Plan estilo Simplifi: Ingreso − Gastos fijos − Ahorro = **Disponible para gastar**
- 7.3 Arrastre de sobrante (rollover), copiar mes anterior, alertas de sobregasto
- 7.4 Vista real vs. presupuesto con barras de progreso

## Fase 8 — Goals (Metas) ✅
- 8.1 Metas de ahorro con monto, fecha, cuenta vinculada o contribuciones manuales
- 8.2 Progreso, proyección y aporte mensual requerido
- 8.3 Metas de pago de deuda

## Fase 9 — Bills & Income (Facturas e ingresos) ✅
- 9.1 Facturas y suscripciones recurrentes (frecuencia, día, monto, categoría, cuenta)
- 9.2 Ingresos recurrentes (nómina)
- 9.3 Calendario, estados (pagada/vencida/próxima), marcar como pagada → crea transacción
- 9.4 Detección automática de recurrentes desde el historial
- 9.5 Proyección de flujo de caja

## Fase 10 — Planning Tools (Herramientas de planificación) ✅ (pendiente: 10.5 estimador de impuestos)
- 10.1 Jubilación: proyección con aportes, rendimiento, inflación, Seguro Social estimado
- 10.2 Pago de deudas: **avalancha vs. bola de nieve** con calendario
- 10.3 Calculadoras de préstamo/hipoteca (amortización), ahorro, interés compuesto, FIRE
- 10.4 Escenarios "qué pasaría si"
- 10.5 Estimador de ganancias de capital / impuestos (informativo)

## Fase 11 — Investments & Watchlist 🚧 (cotizaciones automáticas listas; falta TWR/IRR)
- 11.1 Cuentas de inversión, valores, lotes, compras/ventas/dividendos/splits
- 11.2 Posiciones, costo base, ganancia/pérdida, asignación de activos
- 11.3 Precios manuales y proveedor de cotizaciones opcional (interfaz `QuoteProvider`)
- 11.4 **Watchlist** con precios objetivo
- 11.5 Rendimiento histórico (TWR/IRR)

## Fase 12 — Reports (Informes) ✅ (pendiente: filtros guardables)
- 12.1 Gastos por categoría, ingresos vs. gastos, flujo de caja, por beneficiario, por tag, patrimonio, inversiones
- 12.2 Comparación de períodos, filtros guardables
- 12.3 Exportar a CSV / imprimir / PDF

## Fase 13 — Settings ✅
- 13.1 Perfil, contraseña, moneda, formato de fecha, primer día de semana
- 13.2 Tema claro/oscuro/sistema
- 13.3 Categorías, tags, reglas, conexiones, importar/exportar, respaldos
- 13.4 Eliminar cuenta y datos

## Fase 14 — Funciones que superan a Quicken ⬜
- 14.1 Autenticación en dos pasos (TOTP)
- 14.2 Multi-moneda con tasas de cambio
- 14.3 Hogares compartidos (varios usuarios, una misma data)
- 14.4 Adjuntar recibos a transacciones
- 14.5 Alertas inteligentes (saldo bajo, cargo inusual, suscripción nueva)
- 14.6 Insights automáticos ("gastaste 23 % más en restaurantes")
- 14.7 Atajos de teclado y paleta de comandos
- 14.8 API pública y webhooks

## Fase 15 — Calidad, seguridad y rendimiento ⬜
- 15.1 Pruebas automatizadas (PHPUnit para parsers y lógica; Playwright E2E)
- 15.2 Auditoría de seguridad (OWASP Top 10, CSP, cookies, rate limiting, cifrado de tokens bancarios)
- 15.3 Accesibilidad (WCAG AA), i18n (ES/EN)
- 15.4 Rendimiento: índices SQL, paginación, caché

## Fase 16 — Publicación ⬜
- 16.1 Guía de despliegue (Apache/Nginx + PHP-FPM + MySQL), HTTPS, cron
- 16.2 Backups automáticos, logs, monitoreo
- 16.3 Política de privacidad y términos
- 16.4 Landing page, onboarding guiado
- 16.5 Beta cerrada → lanzamiento

## Fase 17 — App móvil ⬜
- 17.1 Pulir PWA (push, instalación guiada, modo offline)
- 17.2 App nativa (Capacitor/React Native/Flutter) consumiendo la misma API

---

### Registro de avance
- **Hito 0** — Roadmap, comparativa de proveedores bancarios y notas de migración Quicken.
- **Hito 1** — Backend PHP + SQL (SQLite/MySQL), parsers QIF/OFX/CSV, exportadores, cliente SimpleFIN.
- **Hito 2** — Sistema de diseño, modo claro/oscuro, Dashboard, Cuentas, Transacciones, PWA.
- **Hito 3** — Patrimonio, Plan de gastos, Metas, Facturas, Planificación, Inversiones, Lista de seguimiento, Informes, Ajustes (importador con vista previa).
- **Hito 4** — Cotizaciones automáticas (Stooq / Finnhub, cron diario) y reconciliación guiada con ajuste e historial.
- **Siguiente** — Fase 14 (2FA, multi-moneda, recibos), pruebas automatizadas (Fase 15), cotizaciones automáticas, reconciliación.


## Hito 5 — Paridad con Simplifi (completado)
- Panel jerárquico de cuentas (Bancos / Inversiones / Activos / Pasivos) con subtotales, colapsable, filtra Transacciones.
- Dashboard en widgets con **Personalizar** (mostrar/ocultar/ordenar): Salud financiera, Patrimonio (rango), Plan de gastos, Revisar transacciones, ingresos/gastos 6 meses, Inversiones, Movimientos del día, Puntaje de crédito, Alertas.
- Transacciones: pestañas Todas/Gastos/Ingresos/Transferencias, recordatorios, filtros rápidos, grupos Pendientes/mes, revisada, excluir de informes, acciones masivas.
- Nueva página **Gastos** con comparación contra el período anterior (mes/trimestre/año; categorías/beneficiarios/etiquetas).
- Campana de notificaciones. Pendiente: "Preguntar a la IA" (requiere API key).

## Hito 6 — Inteligencia artificial opcional (completado)
- Desactivada por defecto; se activa al guardar una clave API propia (cifrada) en Ajustes → Inteligencia artificial.
- Proveedores: Anthropic (Claude), OpenAI (ChatGPT), Google Gemini y cualquier endpoint compatible con OpenAI (OpenRouter, Groq, Mistral, DeepSeek, Ollama).
- Asistente de chat con el contexto financiero, resumen del mes, recomendaciones, proyección, detección de suscripciones, categorización con IA (con vista previa) y análisis de conciliación.
- Privacidad: por defecto solo se envían cifras agregadas; los nombres de comercios solo si el usuario lo permite.
- Nueva página Salud financiera en el sidebar.

## Hito 7 — Vistas de Simplifi: Salud, Patrimonio y Plan de gastos (completado)
- **Salud financiera:** puntaje con 6 sub-métricas (Tasa de gasto, Flujo de efectivo, Patrimonio, Deuda, Colchón, Liquidez), etapa de vida y formas de mejorar.
- **Patrimonio:** rangos 1M–Todo, cambio por cuenta/grupo, relación deuda/activos, desglose $/%, preguntas rápidas a la IA.
- **Plan de gastos:** panel Ingresos / Facturas / Gasto planificado / Otros gastos / Metas con 'Disponible este mes'; estados Pagada/Vencida/Recibido; burbujas de otros gastos; plantillas de metas.

## Hito 8 — Historial de inversiones y toolbar de Transacciones (completado)
- Historial diario de precios (`security_prices`), alimentado por cotizaciones y operaciones; valor del portafolio por fecha con rangos 1S–Todo en Inversiones y en el Dashboard.
- Transacciones: ventanas de Fecha y Filtro (cuenta, categoría, estado, importe, sin categoría/sin revisar/grandes/excluidas), columnas configurables y menú ⋮ (revisar visibles, exportar, importar, restablecer).

## Hito 9 — Barra superior y riel lateral (completado)
- Iconos de Ayuda (guía + atajos de teclado), Ajustes y avatar con menú de cuenta (ajustes, IA, datos, ayuda, cerrar sesión).
- Menú lateral contraíble a riel de iconos (persistente, con tooltips). Atajos: `/`, `n`, `g`+letra, `[`, `?`.

## Hito 10 — Facturas, Planificación, Inversiones y Metas (completado)
- Facturas e ingresos: Resumen (lista/calendario, rango, resumen, recordatorios, vencidas), Flujo de efectivo (proyección por cuenta), Todas las series (filtros, sugeridas, ⋮), Reembolsos.
- Planificación: Jubilación Básico/Avanzado (alto/esperado/bajo, ajuste por inflación) y Puntaje de crédito (registro manual, historial).
- Inversiones: Portafolio, Saldos, Rendimiento (TWR) y Transacciones; historial por cuenta; rangos 1S–5A/YTD.
- Metas: estado vacío con ilustración.

## Hito 11 — Seguridad: 2FA y CSP (completado)
- 2FA TOTP (RFC 6238) con app autenticadora, 8 códigos de recuperación de un solo uso (guardados hasheados), secreto cifrado AES-256-GCM, protección contra reutilización de código y límite de intentos.
- Content-Security-Policy estricta (script-src 'self', sin CDN), más HSTS (bajo HTTPS), Permissions-Policy, COOP y `Cache-Control: no-store` en la API. Script de tema movido a archivo externo.
- Código QR local para configurar la app autenticadora (generador propio, verificado con un decodificador).

## Hito 12 — Informes fijos + informes personalizados (completado)
- Motor `Reports::run` (POST /reports/run): flujo (gastos/ingresos/ambos), agrupar por categoría/subcategoría/beneficiario/etiqueta/cuenta/mes/trimestre/año, filtros (cuentas, categorías, texto, etiquetas, monto mín/máx, transferencias, excluidas), comparación con el periodo anterior, matriz mensual y detalle de transacciones.
- Informes estándar siempre disponibles: Gastos, Resumen de gastos, Ingresos, Resumen de ingresos, Ingresos y gastos, Patrimonio, Impuestos, Ahorros y Resumen mensual (instantánea).
- Informes propios: constructor con todos los filtros, guardado (`saved_reports`), reapertura y eliminación.

## Hito 13 — Seguimiento de gastos (watchlists) (completado)
- Seguimientos por categorías, beneficiarios (`A|B`) y etiquetas: promedio mensual, año a la fecha, gastado este mes y proyectado; detalle con barras por mes, desglose y actividad. Los valores bursátiles pasan a la pestaña «Valores».

## Hito 14 — IRR, QR de 2FA y exportación de seguimientos (completado)
- Rendimiento: interruptor TWR/IRR (IRR por periodo con flujos reales de compras, ventas y dividendos).
- Generador de QR local (`assets/js/qr.js`) en la activación de 2FA; CSV en el detalle de cada seguimiento de gastos.

## Hito 15 — Restauración de respaldos y pruebas automáticas (completado)
- Respaldo JSON v2 (incluye informes guardados, seguimientos, reembolsos, puntajes y precios históricos) y `POST /data/restore` (todo o nada, remapea ids). Botón en Ajustes → Datos y respaldo.
- `php tests/run.php`: 38 pruebas (TOTP, informes, IRR, respaldo/restauración, CSRF, CSP, 2FA) contra un servidor temporal.

## Hito 16 — Revisión general, uso personal y Análisis (completado)
- App de uso personal: USD fijo, registro cerrado tras crear la cuenta única.
- Diseño: Ajustes y Asistente IA usan todo el ancho; pestañas de Lista de seguimiento unificadas; columnas de Facturas alineadas; gráficos de patrimonio con eje ajustado; restaurada la tabla de posiciones de Inversiones (columnas numéricas perdidas en una reescritura anterior) y nueva tarjeta de concentración y dividendos.
- Nueva vista **Análisis**: flujo de dinero (Sankey), ritmo del mes, tasa de ahorro, calendario de calor, gasto por día de semana, año contra año, gastos inusuales, tendencias por categoría, pagos recurrentes con alza de precio y comercios principales.
- **Centro de migración** (Ajustes): guía de exportación desde Simplifi/Quicken, ajuste de saldos reales, enlace de transferencias, reglas aprendidas, plan de gastos generado del historial.

## Hito 17 — Presupuesto con acumulación (rollover)
- Cada categoría del Plan de gastos puede acumular su sobrante (o déficit) de los 12 meses previos; el disponible suma lo arrastrado.
- El gráfico «Ritmo del mes» del Análisis ya no extiende la línea más allá de hoy.

## Hito 18 — Importación real de Simplifi y sesiones
- Importador probado con un CSV real de Simplifi (4.586 filas): fechas «Mon d, yyyy», columnas Exclusion/Reviewed/Split, transferencias por nombre de cuenta, tipo de cuenta deducido, sin pérdida de filas idénticas.
- Historial de inicios de sesión, aviso de dispositivo nuevo y «Cerrar sesión en todos los dispositivos».

## Hito 19 — Patrimonio histórico reconstruido
- `Finance::networthHistory`: patrimonio semana a semana desde las transacciones (saldo inicial + movimientos + valor de inversiones), usado por Patrimonio, Dashboard y Salud financiera. Las capturas guardadas solo complementan.
- Los pasivos restan el saldo real (una tarjeta a favor ya no cuenta como deuda). Panel de cuentas: nombres largos con elipsis.

## Hito 20 — Pegar cuentas desde Simplifi
- Centro de migración, paso 2: se pega la lista de cuentas del panel de Simplifi (con secciones y saldos); FinPlanner deduce el tipo, crea las cuentas que faltan (inversiones, préstamos…), ajusta los saldos al centavo y ofrece cerrar las que ya no aparecen. Probado con la lista real: patrimonio $13,072.69.

## Hito 21 — Analítica avanzada en Patrimonio y Plan de gastos
- Patrimonio: cambio 1/3/12 meses, composición apilada de activos y deuda, activos vs. deuda, proyección a 12 meses con rango, mejores/peores meses e hitos.
- Plan de gastos: cumplimiento del plan (12 meses), plan vs. real, ingresos vs. gasto, tabla por categoría con tendencia, estado y sugerencia aplicable (`GET /budget/history`).

## Hito 22 — Transacciones, Cuentas y Plan de gastos a fondo
- Transacciones: panel «Análisis» sobre los filtros activos (flujo mensual, categorías, comercios, compras grandes, día de la semana, posibles duplicados).
- Editor de transacción (modal centrado con fondo difuminado): marcar, excluir, revisada, nº de cheque, nota, recurrente, crear regla, seguir reembolso, adjuntos (imagen/PDF, 3 MB) y navegación anterior/siguiente.
- Cuentas: tendencia a 12 meses, avisos de inactividad, límite/APR/día de pago, resumen de tarjetas (límite, disponible, uso con etiqueta, pagos próximos), gráficos de distribución y deuda.
- Plan de gastos: detalle por categoría (progreso, últimos 6 meses con promedio y plan, transacciones del mes).

## Hito 23 — Metas y Salud financiera
- Metas: estado (en camino/atrasada/lograda), KPIs, historial de aportes (tabla `goal_contrib`), proyección vs. ritmo necesario, hitos 25/50/75/100 %.
- Salud financiera: indicadores clave con objetivo y faltante (fondo de emergencia, tasa de ahorro, deuda/activos, uso de crédito, cumplimiento del plan), historial diario del puntaje (`health_log`), tendencia de patrimonio a 12 meses.

## Plan por fases (15 funciones nuevas)
Ver `docs/PLAN-FASES.md`. Fase 1: pronóstico de flujo, pago de deudas, simulador.

## Hito 24 — Fase 1: decisiones de dinero
- Pronóstico (Facturas e ingresos → Pronóstico): saldo diario a 30–180 días en 3 escenarios, saldo mínimo con alerta de fecha de riesgo, movimientos programados con saldo posterior (`GET /forecast`).
- Simulador «¿Qué pasa si…?» (Planificación): cambios de ingreso, ahorro, gasto, pago extra a deudas y compra grande (efectivo o financiada) sobre la trayectoria de patrimonio y el fondo de emergencia (`GET /whatif/base`).
- Pago de deudas: APR precargado desde la cuenta y fecha estimada de liquidación por estrategia.

## Hito 25 — Fase 2: limpieza y automatización local
- Fusión de duplicados (Transacciones → Duplicados): detecta misma cuenta/monto con fechas a ±1 día y comercio parecido; conserva una, copia categoría/nota/etiquetas y mueve adjuntos; opción «No son duplicados» (`GET /duplicates`, `POST /duplicates/merge|dismiss`).
- Entrada rápida en texto libre (botón «Rápida» o tecla Q): interpreta monto, fecha, cuenta, tipo y sugiere categoría por historial.
- Presupuesto por cheque (Plan de gastos): reparte facturas, metas y gasto planificado entre tus ingresos recurrentes del mes.

## Hito 26 — Pantallas en pestañas + Fase 3: análisis y reportes
- Pantallas largas divididas en pestañas (`splitTabs`): Plan de gastos, Patrimonio, Cuentas, Salud financiera y Análisis; recuerdan la pestaña elegida.
- Resumen anual (Informes → Resumen anual): meses, comparación con el año anterior, categorías, comercios, mayores gastos, cambio de patrimonio (`GET /reports-annual`).
- Suscripciones (Facturas e ingresos → Suscripciones): detección automática de cargos repetidos, aumentos de precio, canceladas y pagos fijos (`GET /subscriptions`).
- Etiquetas fiscales por transacción + informe «Impuestos por etiquetas» con exportación CSV (`GET /tax/summary`).

## Hito 27 — Fase 4: reporte mensual PDF
- Informes → Reporte mensual (PDF): una página A4 con ingresos, gastos, ahorro, patrimonio, gasto vs. plan, categorías con tope, comercios, tarjetas, metas y salud financiera; navegación por mes y «Guardar PDF» (impresión del navegador) (`GET /report-month`).

## Hito 28 — Fase 5: seguridad
- Respaldo cifrado (Ajustes → Datos y respaldo): archivo `.fpbak` con AES-256-GCM y PBKDF2 (200 000 iteraciones), descarga y restauración con contraseña; respaldo automático por cron (`php api/cron/backup.php`, `FP_BACKUP_PASSWORD`, `FP_BACKUP_DIR`, `FP_BACKUP_KEEP`).
- Registro de cambios de transacciones (30 días, hasta 800 entradas) con «Deshacer» para ediciones, altas y eliminaciones.
- Passkeys WebAuthn (ES256/RS256, sin dependencias): alta en Ajustes → General y «Entrar con passkey» en el inicio de sesión. Requieren dominio (no IP) y HTTPS fuera de localhost.

## Hito 29 — Fase 6: IA y externos (opcionales, usan tu propia clave)
- Lectura de recibos con IA (Transacciones → Recibo): foto → comercio, fecha, total y categoría propuestos; tú revisas y guardas con el recibo adjunto (`POST /ai/receipt`, visión para Anthropic, OpenAI/compatibles y Gemini).
- Categorización con IA (Transacciones → Categorizar): sugerencias con motivo y confianza, apoyadas en tu historial; nada cambia hasta aplicar.
- Rendimiento vs. índice (Inversiones → Rendimiento): tu TWR contra SPY/QQQ/VTI/VT/AGG con historial de Stooq en caché (`GET /investments/benchmark`).

## Hito 30 — Repaso final
- Botón «Actualizar» en la barra superior: sincroniza todas las cuentas conectadas (SimpleFIN) y las cotizaciones (`POST /sync/all`); al abrir o recargar la app sincroniza sola si la última vez fue hace más de 15 min (`GET /sync/status`).
- Móvil: barra superior compacta y sin desbordes horizontales en las 41 rutas revisadas; rejillas con `minmax(0, …)` y listas con truncado de texto.

## Hito 31 — Flujo de conexión SimpleFIN
- Conectar ya no crea cuentas a ciegas: paso «Vincular cuentas» (vincular con una cuenta existente, crear nueva o ignorar), con sugerencias por nombre.
- Al vincular con historial importado (CSV/Quicken) los movimientos repetidos se enlazan y no se duplican; el saldo se ajusta al del banco.
- Validación del token (solo https a simplefin.org), «Reconectar» con token nuevo, etiqueta del banco y nº de cuentas, servidor SimpleFIN simulado en las pruebas.

## Hito 32 — Movimiento y gráficos avanzados
- Capa de movimiento global (fx.js + CSS): entrada escalonada de páginas y tarjetas, barras que crecen, líneas que se dibujan, donas que se expanden, números que cuentan, cruz de lectura al pasar el cursor en gráficos de línea. Respeta «reducir movimiento».
- Gráficos nuevos: treemap, cascada y Pareto (Análisis → Visual).

## Hito 33 — Alertas de presupuesto y paleta de comandos
- Alertas configurables (umbrales 50–120%, ritmo de gasto, saldo bajo, cargo grande, facturas por vencer, sin categoría), con descarte, aviso al entrar, notificaciones del navegador y resumen por correo (`api/cron/alerts.php`).
- Paleta de comandos (Ctrl/Cmd+K): pantallas, acciones, cuentas, categorías y búsqueda de transacciones, con búsqueda aproximada y teclado.

## Hito 34 — Modo sin conexión
- Service worker guarda las lecturas de la API: sin red se consultan los últimos datos vistos; se borran al cerrar sesión.
- Captura de transacciones sin red (formulario y entrada rápida): se guardan en el dispositivo y se envían solas al volver la conexión (y cada 30 s), con `client_id` para que un reintento nunca duplique.
- Barra de estado, lista de pendientes (descartar/reintentar) y tarjeta de pendientes en Transacciones.

## Hito 35 — Reglas inteligentes y exportar a Excel
- Al corregir la categoría de una transacción se ofrece recordarla como regla (con vista previa de a cuántas aplica; solo nuevas / sin categoría / recategorizar todas) y aviso si una regla anterior tiene prioridad.
- Ajustes → Reglas: «Reglas sugeridas» detectadas en el historial (≥3 transacciones, ≥90% coherentes), una a una o todas a la vez.
- Exportar a Excel (.xlsx real, sin librerías): Transacciones con los filtros actuales (todas, no solo las visibles) con hojas «Por categoría» y «Por mes», totales con fórmula, filtros y encabezado fijo; y botón «Excel» automático en cualquier tabla de la app.

## Hito 36 — Calendario financiero
- Facturas e ingresos → Calendario: cuadrícula mensual con facturas, ingresos, vencimientos de tarjetas y fechas de metas; gasto real por día (mapa de calor) y saldo proyectado diario con alerta en días por debajo del mínimo.
- Resumen del mes, filtros por tipo, panel del día (programado + movimientos reales editables + nueva transacción con esa fecha) y descarga .ics de 12 meses para Google/Apple/Outlook.
- API `GET /calendar?month=`; el pronóstico se extrajo a `forecastCompute()` y se reutiliza.

## Hito 37 — Compartir con la familia (enlace de solo lectura + usuarios del hogar)
- **Panel por enlace** (Informes → Compartir con la familia): URL `/s/<código>` sin cuenta, solo resúmenes (patrimonio y tendencia, cuentas por tipo, plan de gastos del mes, metas, ingresos/gastos, próximos pagos; saldos por cuenta opcional). Nunca transacciones ni comercios. PIN opcional (5 fallos → bloqueo 15 min), vencimiento, revocar/reactivar, visitas y última apertura, `noindex` y sin referer.
- **Usuarios del hogar**: invitación de un solo uso con rol Editor (ver y editar, sin conexiones/respaldos/accesos) o Solo ver. Cada persona tiene su propio usuario, contraseña, 2FA y passkeys, y trabaja sobre los datos del administrador. Banner de rol, cambio de rol inmediato, quitar acceso, y el historial de cambios indica quién hizo cada cambio.

## Hito 38 — Cuentas privadas y gastos compartidos
- **Cuentas privadas**: cada persona puede marcar una cuenta como privada; solo ella la ve (con sus transacciones, saldos, patrimonio, informes y búsquedas). El filtrado es central en la capa de consultas, no cuenta por cuenta. Los enlaces públicos nunca las incluyen. Al quitar a un miembro, sus cuentas privadas pasan al administrador.
- **Gastos compartidos** (nueva sección): registra quién pagó y cómo se reparte (partes iguales, porcentajes o montos exactos, con centavos que cuadran), saldo por persona, «para quedar a mano» con el mínimo de pagos, pagos de liquidación y gráfico mensual.

## Hito 39 — Dashboard inteligente e informes con hallazgos
- Dashboard: «Resumen del día» (cuánto puedes gastar hoy según el plan, ritmo del mes vs. tu promedio, agenda de la semana, facturas vencidas, cambios desde tu última visita), «Cifras del mes» con minigráficos y comparación contra el mes pasado y el mismo período del año anterior, «Flujo de efectivo proyectado» a 60 días (esperado/prudente/optimista, alerta de saldo negativo) y «Qué cambió» (categorías que suben/bajan, comercios nuevos, compras grandes). Todos reordenables desde Personalizar. API `GET /insights/home`.
- Informes: tarjeta «Hallazgos» escrita a partir de los datos de cada informe (concentración, mayor cambio, picos, tendencia, meses en negativo, tasa de ahorro, deuda/activos), sin IA.
- Corregida una regla CSS que había dejado el Dashboard sin su cuadrícula.

## Hito 40 — Constructor visual de informes
- Informes → Crear informe: panel de configuración con vista previa en vivo. Qué medir (gastos/ingresos/neto; total, nº de transacciones o promedio por transacción), agrupar por (categoría, subcategoría, comercio, cuenta, etiqueta, mes, trimestre, año), período, filtros y «Top N» con «Otros».
- Comparación: período anterior, mismo período del año pasado o un rango propio, con barras dobles, diferencia en dólares y variación %.
- Gráficos: barras, columnas, línea, área apilada, dona, mapa (treemap) y tabla; 8 plantillas rápidas; guardar/reabrir como plantilla, CSV, imprimir y Excel; tarjeta de Hallazgos.
- API: `/reports/run` acepta `metric`, `compare_mode` (prev/year/custom), `compare_from/to` y devuelve el detalle de la comparación.

## Hito 41 — Informes programados con PDF
- Generador de PDF propio (sin librerías) y dos documentos: el **resumen mensual** (KPIs, hallazgos, a dónde se fue el dinero vs. mes anterior, plan de gastos, últimos 6 meses, metas, próximos pagos) y cualquier **informe del constructor** (KPIs, hallazgos, barras con comparación, evolución mensual, tabla de detalle).
- Informes → Informes programados: envíos semanales o mensuales por correo (hasta 5 destinatarios, PDF adjunto opcional) de lo que elijas; «Enviar ahora», descargar el PDF, pausar y ver el último resultado. Botón PDF también en el constructor.
- Envío con `php api/cron/reports.php` (cron diario) o, si no hay cron, al abrir la app (una vez al día). Si faltó un envío se manda una sola vez al volver.

## Hito 42 — ¿Puedo permitírmelo?, fondo de emergencia y modo enfoque
- Planificación → «¿Puedo permitírmelo?»: compra al contado o a cuotas (inicial, interés, meses, cuándo). Veredicto (sí / ajustado / no) con los motivos, efectivo de los próximos 90 días con y sin la compra, colchón en meses, ahorro mensual, costo real con intereses y efecto en tus metas. API `GET /afford/base`.
- Dashboard: tarjeta «Fondo de emergencia» (meses de gastos cubiertos con efectivo y ahorros, cuánto falta para 3 y 6 meses).
- Dashboard: diseños listos (Completo, Esencial, Ahorro y deudas, Inversión) y «Modo enfoque» con solo resumen, cifras, plan y facturas.

## Hito 43 — Dashboard como panorama + panel de decisiones
- Dashboard reducido a lo esencial y ordenado por prioridad: Patrimonio, Transacciones recientes, Cifras del mes, Plan de gastos, Principales categorías, Facturas e ingresos, Inversiones, Salud financiera. Sigue siendo personalizable (orden, ocultar, diseños listos, modo enfoque).
- Lo que sirve para decidir salió a Planificación → Panorama (nueva pestaña inicial): resumen del día, flujo de efectivo proyectado, fondo de emergencia, qué cambió y accesos a simulador de compras, deudas, crédito y análisis.

## Hito 44 — Auditoría de publicación
- Recorrido automático de 60 rutas (escritorio y móvil, con datos y con cuenta vacía), 177 clics en botones: sin errores de consola, sin textos «undefined/NaN», sin desbordes.
- Pruebas completas también contra MariaDB (148/148 en SQLite y en MySQL). Corregido un error que impedía cargar los datos de ejemplo en MySQL.
- Pruebas de integración entre áreas (gasto → saldo, patrimonio, plan y dashboard; traspasos; borrado que revierte).
- Corregidos: enlace roto del flujo proyectado, ícono faltante, error al registrar excepciones en modo depuración.
- Cambiar la contraseña cierra las demás sesiones; nueva herramienta `api/tools/reset-password.php`; guía `docs/DEPLOY.md`.

## Hito 45 — Barra superior más limpia
- Barra: buscador, notificaciones, «+» (nueva transacción, entrada rápida, importar, preguntar a la IA) y menú de cuenta.
- Menú de cuenta: ajustes, modo claro/oscuro, actualizar cuentas conectadas, IA, datos y respaldo, ayuda y atajos, cerrar sesión.

## Hito 46 — Actualización automática
- Al abrir la app (y al volver a ella tras estar en segundo plano) se actualizan solas las cuentas conectadas y las cotizaciones, como máximo cada 15 minutos. Un halo pulsante en tu inicial indica que está sincronizando; solo avisa si llegan movimientos nuevos.

## Hito 47 — Recorrido guiado
- La primera vez que alguien entra, un recorrido de 11 pasos resalta Dashboard, Transacciones, Plan de gastos, Metas/Facturas, Planificación, Informes, el «+», el buscador y el menú de cuenta, y termina con atajos para empezar (importar, añadir cuenta, conectar banco o cargar el ejemplo).
- Se puede omitir, navegar con teclado y repetir desde el menú de la inicial o la paleta de comandos. Queda guardado en la cuenta (`tour_done`).

## Hito 48 — Fusionar comercios
- Ajustes → Comercios: detecta nombres distintos del mismo lugar (Wal-mart / Walmart / «Purchase Wal-mart Super…»), los agrupa con casillas por variante y un nombre final editable; «Unir» renombra los movimientos conservando el nombre original, con «Recordar» crea una regla para los próximos cargos, y se puede deshacer. «Unir a mano» con búsqueda para el resto. API `/merchants*`.

## Hito 49 — Centro de revisión
- Transacciones → pestaña «Revisión» (con contador): Por revisar, Sin categoría, Montos grandes, Duplicados, Comercios (fusión) y Reglas sugeridas en un solo lugar. Marca revisadas una por una o en bloque, asigna categoría en línea, resuelve duplicados, une comercios y crea reglas. API `/review/summary`; enlace directo `#/transactions?review=1`.
- Comercios sale de Ajustes y el botón «Duplicados» de la cabecera se integra aquí.

## Hito 50 — Inversiones profundas
- Inversiones → «Lotes y ganancias»: cada compra como lote (costo, valor, ganancia, plazo corto/largo y días para pasar a largo), método FIFO o costo promedio, ganancias realizadas por año (corto/largo plazo) con detalle de cada venta, y lista de pérdidas que podrías aprovechar (tax-loss harvesting, informativo).
- «Dividendos»: últimos 12 meses, proyección anual, promedio mensual, rendimiento (y sobre costo), gráfica de 24 meses y tabla por título.
- «Asignación»: dona por clase de activo, concentración por posición (avisa si una pasa del 25%), objetivos por clase y rebalanceo (cuánto comprar/vender), y resumen por cuenta. Objetivos en `settings.alloc_targets`.
- API `GET /investments/analysis`, clase `api/lib/Portfolio.php`.

## Hito 51 — Recuperación de contraseña por correo
- «¿Olvidaste tu contraseña?» en el inicio de sesión → enlace por correo (token de 64 caracteres, solo se guarda su hash, vale 1 hora, un solo uso). Al cambiarla se cierran todas las sesiones. Respuesta idéntica exista o no el correo, y límites por IP y por cuenta.
- La URL de los enlaces sale de `FP_BASE_URL` / ajuste `base_url` (o del host de la petición). Pruebas: `FP_MAIL_FILE` escribe los correos a un archivo en lugar de enviarlos.

## Hito 52 — Varios proveedores bancarios (SimpleFIN + Plaid)
- Nuevo motor común `api/lib/Banks.php` (vincular cuentas, importar, deduplicar, cursor, modificados/eliminados) y proveedores intercambiables: `SimpleFin` y `Plaid`. Agregar otro (p. ej. MX, Teller) = una clase con `KEY/NAME/PREFIX/fetch()`.
- Plaid con «Hosted Link» (sin scripts externos, CSP intacta): claves propias del usuario (secret cifrado, nunca se devuelve), Sandbox/Producción, conexión en una página de Plaid, sincronización incremental con `transactions/sync`, reconexión en modo actualización, y revocación del acceso al desconectar.
- Ajustes → Conexiones bancarias muestra ambos proveedores y cada conexión con su etiqueta. Se pueden usar a la vez. Pruebas con un Plaid simulado (`tests/mock_plaid.php`).
- Nota: el código de Plaid está probado contra un simulador, no contra Plaid real (se necesitan claves). Empieza en Sandbox.

## Cierre del proyecto (por ahora)
- Documentación de traspaso: `docs/ARCHITECTURE.md` (mapa, convenciones, trampas, pendientes), `CLAUDE.md` (reglas de trabajo), README y DEPLOY actualizados. Estado: 187 pruebas automáticas pasando en SQLite (y MariaDB); instancia de prueba en Render.
- Pendiente de verificar en un servidor real: correo `mail()`, bancos reales (SimpleFIN/Plaid), passkeys/PWA (HTTPS), restauración de respaldo. Ideas futuras en `docs/ARCHITECTURE.md` §10.
