# Migración desde Quicken / Quicken Simplifi

## Qué encontré

- **Quicken Classic y Simplifi no pueden importarse entre sí** (archivos distintos). Quicken no ofrece un "exportar a otra plataforma" oficial; el archivo nativo (`.qdf` / `.quicken`) es propietario.
- Los formatos de intercambio reales son:

| Formato | Origen | Contiene | Limitaciones |
|---|---|---|---|
| **QIF** | Quicken Classic para Windows (exportación en versiones que aún la incluyen) | Fecha, importe, beneficiario, memo, **categoría, subcategoría, clase/tags, transferencias, splits, inversiones** | Sin ID único → hay que deduplicar por fecha+importe+beneficiario; fechas ambiguas (`D/M'YY`) |
| **CSV** | Informes de Quicken ("Transaction report" → exportar a CSV), exportación de Simplifi | Lo que muestre el informe | Simplifi solo exporta columnas básicas; Classic exporta según el informe |
| **QFX / OFX** | Descargas de bancos | Fecha, importe, `FITID` (ID único), beneficiario, saldo | **No** incluye categorías |
| **QXF** | Quicken ↔ Quicken | Todo | Solo lo lee Quicken |

## Estrategia de FinPlanner (compatibilidad total)

1. **Importador QIF completo** (`api/lib/QifParser.php`): cuentas (`!Account`), tipos `Bank, CCard, Cash, Oth A, Oth L, Invst`, categorías (`!Type:Cat`), splits (`S`/`$`/`E`), transferencias (`[Cuenta]`), clases/tags (`/Tag`), cheques (`N`), estado reconciliado (`C`), inversiones (`Buy, Sell, Div, IntInc, ReinvDiv`, valores).
2. **Importador OFX/QFX** (`OfxParser.php`): SGML 1.x y XML 2.x, deduplicación por `FITID`.
3. **Importador CSV con asistente de mapeo**: detecta cabeceras de Quicken Classic, Simplifi y Mint/Monarch; el usuario puede mapear columnas manualmente y guardar el perfil.
4. **Exportadores**: CSV (con las columnas de la plantilla de Simplifi: Date, Payee, Amount, Tags/Category) y QIF — para que nunca haya *lock-in* en ninguna dirección.
5. **Deduplicación** configurable al importar (por FITID, o por fecha+importe+beneficiario ±2 días) y **vista previa antes de confirmar**.
6. **Reglas de renombrado y categorización** aplicadas durante la importación (equivalente a las "Renaming rules" de Quicken).

## Pasos para el usuario

1. En Quicken Classic: *File → Export → QIF File* (Windows) o genera un *Transaction report* con todas las fechas y todas las cuentas → exportar a CSV.
2. En FinPlanner: *Ajustes → Importar datos* → subir el archivo → revisar la vista previa → confirmar.
3. Reconciliar saldos de apertura contra los saldos actuales de Quicken (la app muestra la diferencia).
