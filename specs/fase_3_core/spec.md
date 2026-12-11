# Spec: Fase 3 — Módulo de Ventas, Comprobantes SUNAT-Ready, Pases de Terceros y Garantías (POS)

> **Estado del documento:** contrastado con `backend-api` en `origin/feature/ventas` (`c752693` / `e6c1691`, `specs/fase_3_ventas_garantias_pos/spec.md` y `FRONTEND_HANDOFF.md`) el 09/12/2026. Documentación inicial de SDD en `frontend-web` previa a la implementación.

**Repositorio:** `frontend-web`
**Rama backend de referencia:** `origin/feature/ventas` (`backend-api`)
**Fase:** 3 — M2 Módulo de Ventas, Comprobantes y Garantías (POS) + Ajustes de Empresas/Catálogo
**Estado:** especificado; pendiente de implementación por bloques en `frontend-web`.
**Plan técnico:** `specs/fase_3_core/plan.md`
**Lista de tareas:** `specs/fase_3_core/task.md`

---

## 1. Propósito

Definir el alcance funcional del módulo de Ventas, Comprobantes y Garantías (M2) en `frontend-web`, además de las adaptaciones retrocompatibles en Empresas y Catálogo Maestro requeridas por la Fase 3 del backend.

El backend es la fuente de verdad. La generación de correlativos (`B001-...`, `F001-...`, `NV01-...`, `GAR-...`), el cálculo tributario oficial (IGV 18% incluido), la validación de empresa única, el descuento atómico de stock, las anulaciones por garantía y el alcance por ubicación para roles lectores son responsabilidad del backend; el frontend los valida preventivamente para guiar al usuario y presenta exactamente lo confirmado por la API.

### 1.1. Objetivos

- Permitir únicamente a `ENCARGADO_ALMACEN` registrar ventas presenciales / emitir boletas (`POST /sales`, `/sales/new`) con soporte scanner-first para series y selección por empresa/sede para productos por cantidad. *(Nota de contrato: el backend en `origin/feature/ventas` acepta `ADMIN` y `ENCARGADO_ALMACEN`, pero por regla funcional explícita el frontend restringe la emisión de ventas exclusivamente a `ENCARGADO_ALMACEN`.)*
- Permitir que cada línea propia indique su ubicación de origen (`sourceLocationId`) para combinar en un mismo comprobante ítems del Almacén Central y de Puestos, manteniendo la regla de **empresa emisora única** por comprobante.
- Soportar líneas de **regalo** (`isGift: true`, `unitPrice: 0`), **upgrades** (componentes adicionales como líneas independientes) y **productos por «pase» de terceros** (`isThirdPartyPass: true`).
- Emitir y renderizar comprobantes **SUNAT-ready** (`BOLETA`, `FACTURA`, `NOTA_VENTA`) con desglose de IGV, importe en letras (`amountInWords`), código QR (`qrPayload`), datos completos de empresa (`phone`, `receiptTerms`) y formato limpio sin revelar texto de «pase».
- Consultar historial y detalle de ventas (`GET /sales`, `GET /sales/:id`) respetando el alcance por ubicación cuando el usuario sea `VENDEDOR` o `TECNICO`.
- Gestionar cuentas por pagar de pases de terceros (`GET /sales/third-party-passes`, `PATCH /sales/third-party-passes/:saleItemId/pay`).
- Ejecutar garantías atómicas (`POST /sales/warranties`) por `DEVOLUCION_DINERO` o `CAMBIO_EQUIPO`, consultar su historial (`GET /sales/warranties`) y resolver equipos en estado `EN_GARANTIA` (`PATCH /sales/warranties/items/:hardwareItemId/resolve`).
- Actualizar `CompaniesPage` (`phone`, `receiptTerms`) y `CatalogForm` (permitir desactivar productos con stock conforme a la regla confirmada en `FRONTEND_HANDOFF.md` §1.2).

### 1.2. Fuera de alcance

- Módulo de Servicio Técnico (M7), Cierre de Caja (M8) y Auditoría Express (M4).
- Colas heredadas descartadas (`SecondHandApprovalQueue`, `PassThroughApprovalQueue`, auto-ingreso de RAM/SSD retiradas en upgrades o borradores de venta creados por vendedores).
- Envío real de XML/CDR a producción de SUNAT (se consumen `sunatStatus`, `sunatHash`, `qrPayload` y `consultationUrl` generados por el backend).
- Persistencia offline, caché local o colas en IndexedDB; todas las operaciones son online-required.
- Cambios en `backend-api`.

---

## 2. Actores y Control de Acceso (RBAC)

| Capacidad | `ADMIN` | `ENCARGADO_ALMACEN` | `VENDEDOR` | `TECNICO` |
|---|---|---|---|---|
| Registrar venta / emitir boleta (`POST /sales`, `/sales/new`) | No (solo consulta; backend permite `ADMIN`, frontend restringe a almacén) | Sí | No (oculto / `403`) | No (oculto / `403`) |
| Listar y ver detalle de ventas (`GET /sales`, `GET /sales/:id`) | Todas las sedes | Todas las sedes | Solo su `locationId` | Solo su `locationId` |
| Ver e imprimir comprobante (`GET /sales/:id/receipt`) | Sí | Sí | Solo su `locationId` | Solo su `locationId` |
| Bandeja y pago de pases (`GET/PATCH /sales/third-party-passes`) | Sí | Sí | No | No |
| Registrar garantía (`POST /sales/warranties`) | Sí | Sí | No | No |
| Listar garantías (`GET /sales/warranties`) | Todas las sedes | Todas las sedes | Solo su `locationId` | Solo su `locationId` |
| Resolver equipo `EN_GARANTIA` (`PATCH .../resolve`) | Sí | Sí | No | No |

---

## 3. Requisitos Funcionales

### 3.1. Ajustes en Empresas y Catálogo (Retrocompatibles)

- **FR-301 (Empresas):** El formulario de crear/editar empresa (`CompaniesPage` / `CompanyForm`) y su modelo (`Company`) deben incluir los campos opcionales `phone` (teléfono/WhatsApp) y `receiptTerms` (términos y condiciones de garantía al pie del comprobante).
- **FR-302 (Catálogo — Activos e inactivos):**
  - El usuario autorizado (`ADMIN` / `ENCARGADO_ALMACEN`) **debe poder** marcar como inactivo un producto del catálogo aunque tenga stock físico (retirar el bloqueo en `CatalogForm.tsx` sobre el checkbox `Activo`).
  - El listado `GET /catalog` sin filtro `?active=` respeta el orden del backend (activos primero, inactivos al final) manteniendo visible su stock real (`totalStock`, `centralStock`, `puestosStock`).

### 3.2. Registro de Ventas Presenciales — POS (`POST /sales`)

- **FR-303 (Cabecera de operación):**
  - Permitir seleccionar `receiptType` (`BOLETA`, `FACTURA`, `NOTA_VENTA`), `locationId` (sede/puesto donde se concretó la venta) y `sellerUserId` (colaborador activo con rol `VENDEDOR`, `ENCARGADO_ALMACEN` o `ADMIN`).
  - Permitir seleccionar `customerDocType` (`SIN_DOC`, `DNI`, `RUC`), `customerDocNumber`, `customerName` y `customerAddress?`.
  - Si `receiptType === 'FACTURA'`, exigir en UI `customerDocType === 'RUC'` y `customerDocNumber` exactamente de 11 dígitos (`^\d{11}$`).
  - Si `customerDocType === 'DNI'`, exigir 8 dígitos (`^\d{8}$`).
- **FR-304 (Líneas propias con ubicación individual y scanner-first):**
  - Permitir agregar unidades serializadas por escaneo/búsqueda (`hardwareItemId`) o selección desde catálogo, y productos por cantidad (`catalogId`, `companyId`, `quantity`), indicando en cada línea su `sourceLocationId` (`Almacén Central` o cualquier `PUESTO` activo).
  - Impedir mezclar líneas propias pertenecientes a distintas empresas (`companyId`) en el mismo comprobante, informando claramente al usuario antes de enviar y manejando el error `400` del backend si ocurriera.
- **FR-305 (Regalos y Upgrades):**
  - Permitir marcar una línea propia como regalo (`isGift: true`), fijando automáticamente `unitPrice = 0` e impidiendo editarlo a otro valor mientras esté marcado como regalo.
  - Soportar agregar componentes adicionales (upgrades como RAM/SSD) como líneas independientes con su `sourceLocationId` y `unitPrice`.
- **FR-306 (Productos por «pase» de terceros):**
  - Permitir agregar líneas marcadas con `isThirdPartyPass: true` capturando `passOriginStore`, `passBrand`, `passModel`, `serialNumber?`, `quantity` (por defecto `1`), `unitPrice` y `passAgreedCost?`.
  - Si la venta contiene **únicamente** líneas por pase (sin ítems propios), exigir seleccionar la empresa emisora (`companyId`) en la cabecera de la venta.
- **FR-307 (Pagos y confirmación segura):**
  - Soportar `paymentMethod`: `EFECTIVO`, `TARJETA`, `TRANSFERENCIA`, `YAPE`, `PLIN` y `MIXTO`.
  - Si `paymentMethod === 'MIXTO'`, permitir construir `paymentBreakdown` (`[{ method, amount }]`) validando que la suma iguale el total de la venta (tolerancia `0.01`).
  - Mostrar paso de revisión antes de confirmar, prevenir doble envío durante `submitting` y manejar respuestas desconocidas (`5xx`/red) sin reintentar automáticamente.

### 3.3. Historial, Detalle y Comprobante Térmico

- **FR-308 (Historial `GET /sales`):**
  - Mostrar listado paginado con filtros por búsqueda (`search`: comprobante, serie, documento o nombre de cliente), `companyId`, `locationId` (para `ADMIN`/`ENCARGADO_ALMACEN`), `sellerUserId`, `receiptType`, `status` (`EMITIDA` | `ANULADA`) y rango de fechas (`startDate`, `endDate`).
  - Mostrar estado visual (`EMITIDA` / `ANULADA`) y acceso al detalle y comprobante.
- **FR-309 (Detalle `GET /sales/:id` y Comprobante `GET /sales/:id/receipt`):**
  - Mostrar cabecera fiscal de la empresa (`name`, `ruc`, `address`, `phone`), tipo y número de comprobante, cliente, vendedor, ítems, op. gravada, IGV 18%, total, desglose de pago, importe en letras (`amountInWords`), QR (`qrPayload`), URL de consulta (`consultationUrl`) y `termsAndConditions`.
  - Permitir impresión limpia del comprobante desde navegador sin mostrar ninguna referencia interna a «pase».

### 3.4. Bandeja de Pases de Terceros por Pagar

- **FR-310 (Consulta y liquidación):**
  - Listar ítems por pase (`GET /sales/third-party-passes`) filtrables por estado (`paid`: pendientes / pagados / todos), `passOriginStore`, `companyId` y fechas, mostrando pendientes primero.
  - Permitir a `ADMIN` y `ENCARGADO_ALMACEN` registrar el pago (`PATCH /sales/third-party-passes/:saleItemId/pay`) con `passAgreedCost?` y `passPaidNotes?`.

### 3.5. Garantías Atómicas y Resolución de Equipos

- **FR-311 (Registro de garantía `POST /sales/warranties`):**
  - Permitir buscar la venta original emitida (por número de comprobante o serie), elegir el equipo serializado devuelto (`returnedHardwareItemId`), indicar motivo (`reason`) y sede de recepción (`locationId`), y seleccionar si otros ítems propios de la boleta regresan a stock (`restockSaleItemIds`).
  - Soportar modalidad `DEVOLUCION_DINERO` (anula venta original, equipo pasa a `EN_GARANTIA`, muestra reembolso total) y `CAMBIO_EQUIPO` (incluye formulario/resumen de `replacementSale` y muestra diferencia a cobrar o devolver).
- **FR-312 (Historial de garantías y resolución `EN_GARANTIA`):**
  - Consultar historial (`GET /sales/warranties`) con filtros (`type`, `locationId`, `search`, fechas).
  - Listar equipos serializados con `status = 'EN_GARANTIA'` (`GET /hardware-items?status=EN_GARANTIA`) y permitir a `ADMIN`/`ENCARGADO_ALMACEN` resolver cada unidad (`PATCH /sales/warranties/items/:hardwareItemId/resolve`) hacia `REINGRESO_STOCK` (seleccionando `locationId`) o `DE_BAJA`, con `notes` obligatorio.
