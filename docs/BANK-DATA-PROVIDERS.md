# Comparativa de proveedores de datos bancarios

> Los precios provienen de páginas públicas y blogs de terceros (consultados en 2026). **Verifica siempre en la página oficial** antes de contratar. Donde no hay precio público lo indico como "cotización".

| Proveedor | Precio (aprox.) | Cobertura | Modelo | Ideal para | Veredicto |
|---|---|---|---|---|---|
| **SimpleFIN Bridge** | ~**$15/año** (o $1.50/mes) por usuario final, hasta 25 instituciones | EE. UU. (miles de bancos) | Read-only, token de acceso personal, ≤24 requests/día | Apps personales / self-hosted | **Recomendado para la Fase 1** |
| **Teller** | Precio público por cuenta verificada (~$1.50) y capa gratuita para desarrollo | EE. UU. | API directa, mTLS, sin agregadores intermedios | Apps pequeñas con pocos usuarios | **Plan B / complemento** |
| **Plaid** | Por conexión/producto; planes con compromiso; cotización | EE. UU., Canadá, EU, UK | Estándar de la industria, Link UI, webhooks | Fintech con volumen | La mejor cobertura y calidad, pero la más cara |
| **MX** | Cotización | EE. UU. | Agregación + enriquecimiento | Bancos / cooperativas | No apto para uso personal |
| **Finicity (Mastercard Open Banking)** | Cotización, sin plan gratis permanente | EE. UU. | Datos permisionados | Préstamos / verificación | No apto para uso personal |
| **Importación manual (QFX/OFX/QIF/CSV)** | $0 | Cualquier banco que exporte | Archivo | Respaldo universal | **Siempre soportado** (ya incluido en el roadmap) |

## Decisión

1. **Fase 1: SimpleFIN Bridge.** Barato, sin contratos, sin claves de desarrollador (cada usuario trae su propio *setup token*). Lectura únicamente, que es exactamente lo que necesita un planificador financiero.
2. **Capa de abstracción `BankProvider`.** La app define una interfaz (`listAccounts`, `fetchTransactions`) para poder añadir **Teller** o **Plaid** después sin tocar el resto del sistema.
3. **Respaldo: importación de archivos.** Si un banco falla en SimpleFIN, el usuario siempre puede subir QFX/OFX/CSV.
4. **Plaid solo si** la app se abre al público con muchos usuarios y se justifica el costo (o cuando se necesite cobertura fuera de EE. UU.).

## Cómo funciona SimpleFIN (implementado en `api/lib/SimpleFin.php`)

1. El usuario crea una cuenta en bridge.simplefin.org, conecta sus bancos y genera un **Setup Token**.
2. Token (Base64) → decodifica a una URL de *claim*. La app hace `POST` a esa URL y recibe una **Access URL** (con credenciales Basic incluidas). Se guarda cifrada.
3. Cada sincronización: `GET {access_url}/accounts?start-date=…` → JSON con cuentas, saldos y transacciones.
4. La app deduplica por `external_id` y aplica reglas de categorización.

Fuentes: bridge.simplefin.org, simplefin.org/protocol.html, openbankingtracker.com, startupik.com.

## Estado actual (actualización)
Implementados: **SimpleFIN** y **Plaid** (Hosted Link, claves propias; probado solo con simulador) sobre el motor común `api/lib/Banks.php`. La «capa de abstracción» descrita arriba existe: ver `docs/ARCHITECTURE.md` §5 para añadir Teller u otros.
