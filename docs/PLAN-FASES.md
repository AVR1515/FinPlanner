# Plan por fases — 15 funciones nuevas

Se descartó el aviso por correo/notificación. Las 15 restantes se agrupan por dependencias: primero lo que reutiliza datos que ya existen, al final lo que depende de servicios externos. Cada fase termina con pruebas automáticas, revisión visual con datos reales, commit en `main` y capturas.

| Fase | Funciones | Depende de |
|---|---|---|
| 1. Decisiones de dinero | Pronóstico de flujo día a día · Estrategia de pago de deudas · Simulador «qué pasa si» | Facturas recurrentes, APR/límite de tarjetas, metas |
| 2. Limpieza y automatización local | Fusión de duplicados · Entrada rápida en texto libre · Presupuesto por quincena | Detector de duplicados, reglas, plan de gastos |
| 3. Análisis y reportes | Resumen anual · Seguimiento de suscripciones · Etiquetas fiscales y exportación | Análisis existente, etiquetas, informes |
| 4. Reporte mensual en PDF | Reporte de una página imprimible | Datos de las fases 1 y 3 |
| 5. Seguridad y continuidad | Respaldo cifrado automático · Passkeys · Registro de cambios | Cron del servidor, WebAuthn del navegador |
| 6. Con IA y servicios externos | Lectura de recibos · Categorización con IA · Rendimiento vs. índice | Tu clave de IA y cotizaciones en vivo (solo verificables en tu servidor) |

## Detalle

### Fase 1
1. **Pronóstico de flujo.** Saldo proyectado de las cuentas corrientes a 30/60/90 días con facturas e ingresos recurrentes y gasto diario promedio; marca el día en que baja de un mínimo que elijas.
2. **Pago de deudas.** Avalancha vs. bola de nieve con los APR guardados, aporte extra opcional, fecha de libertad de deudas e interés total ahorrado.
3. **Simulador.** Escenarios (ahorrar más, pago extra, compra grande, cambio de ingreso) con efecto en patrimonio, metas y fondo de emergencia.

### Fase 2
4. **Fusión de duplicados.** Lista de sospechosos con vista lado a lado, fusionar o descartar.
5. **Entrada rápida.** Campo de texto libre («gasolina 35 ayer con Discover») que propone la transacción.
6. **Presupuesto por quincena.** Reparte cada ingreso entre facturas, metas y gasto.

### Fase 3
7. **Resumen anual.** Mayor gasto, mes más caro, ahorro total y comparación con el año anterior.
8. **Suscripciones.** Estado (activa, cancelada), alertas de subida de precio y ahorro por cancelar.
9. **Etiquetas fiscales.** Marca deducibles y exporta para tu contador.

### Fase 4
10. **Reporte mensual PDF.** Una página con patrimonio, gasto vs. plan, ahorro y tarjetas, para guardar o imprimir.

### Fase 5
11. **Respaldo cifrado automático.** Programado por cron, cifrado con tu contraseña, a una carpeta o destino que definas.
12. **Passkeys.** Inicio de sesión con huella o llave de seguridad.
13. **Registro de cambios.** Quién cambió qué y cuándo, con posibilidad de deshacer ediciones recientes.

### Fase 6
14. **Lectura de recibos con IA.** Extrae comercio, fecha y monto de las imágenes adjuntas y propone la transacción.
15. **Categorización con IA.** Sugiere categoría para las transacciones sin categoría, con explicación.
16. **Rendimiento vs. índice.** Compara tu portafolio con un índice de referencia (el número 16 de la lista original queda aquí; el aviso por correo se eliminó).

## Reglas de trabajo
- Cada función con pruebas de API y una verificación visual con tus datos reales.
- Si algo no se puede comprobar aquí (IA, cotizaciones, cron real), queda implementado, desactivado por defecto y con instrucciones para probarlo en tu servidor.
- Sin dependencias nuevas, sin servicios de terceros salvo tu clave de IA opcional.
