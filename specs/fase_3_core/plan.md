# Plan de Implementación: Fase 3 — Ventas, Comprobantes y Garantías (POS)

> **Estado del documento:** plan técnico alineado con `specs/constitution.md`, `specs/fase_3_core/spec.md` y `origin/feature/ventas` (`specs/fase_3_ventas_garantias_pos/FRONTEND_HANDOFF.md`).

**Repositorio:** `frontend-web`
**Fase:** 3 — M2 Ventas, Comprobantes y Garantías (POS)
**Principios rectores:** Feature-First (`src/modules/sales/`), `Online-required`, RBAC estricto en rutas/UI, cero duplicación de lógica y verificación completa (`tsc -b && vite build`, `eslint .`, `vitest run`).

---

## 1. Decisiones de Arquitectura

1. **Módulo dedicado `src/modules/sales/`:**
   - Se separa del módulo `inventory` y `logistics`, reutilizando de ellos únicamente sus exports públicos (`CatalogProductPicker`, `lookupHardware`, `scanHardware`, `getAvailableSerials`, `listQuantityStock`, `listHardwareUnits`) y de `foundation` (`listActiveLocations`, `listCompanies`, `listUsers` / colaboradores activos, `useAuthStore`, `useLocationStore`).
2. **Estado local con reducer tipado para el carrito/borrador POS:**
   - Al igual que `src/modules/logistics/draftModels.ts`, el POS manejará un `SaleDraft` inmutable con reducer puro (`saleDraftReducer`) que distingue líneas propias serializadas, líneas propias por cantidad y líneas por pase de terceros (`isThirdPartyPass: true`).
   - La validación de empresa única para líneas propias, regalos (`unitPrice === 0`), DNI/RUC para factura y suma de `paymentBreakdown` vivirá en funciones puras (`src/modules/sales/validation.ts`) 100% cubiertas por pruebas unitarias.
3. **Impresión térmica SUNAT-ready:**
   - Renderizado declarativo en `SaleReceiptView.tsx` con estilos `@media print` limpios y generación de QR en SVG/Canvas a partir de `receipt.qrPayload` (evaluando librería ligera o reutilizando capacidades ya presentes en `package.json`, verificando compatibilidad con Vitest/Vite).
4. **Actualizaciones transversales mínimas:**
   - `src/modules/foundation/companies/`: añadir `phone` y `receiptTerms` a `models.ts`, `companyService.ts` (si usa whitelist), `CompanyForm` / `CompaniesPage.tsx` y sus tests.
   - `src/modules/inventory/components/CatalogForm.tsx`: retirar el bloqueo del checkbox `Activo` cuando `hasPhysicalStock` es true (manteniendo bloqueado `isSerialized` cuando hay stock).

---

## 2. Estructura de Archivos Propuesta

```text
src/modules/sales/
├── models.ts                          # Tipos de contrato (Sale, SaleDetail, ReceiptResponse, Warranty, ThirdPartyPass)
├── draftModels.ts                     # SaleDraft, SaleDraftLine, saleDraftReducer
├── validation.ts                      # Reglas puras (empresa única, DNI/RUC, regalos, pagos mixtos, pases)
├── permissions.ts                     # Helpers de RBAC (canRegisterSale, canManageWarranties, canManagePasses)
├── services/
│   ├── salesService.ts                # POST /sales, GET /sales, GET /sales/:id, GET /sales/:id/receipt
│   ├── thirdPartyPassService.ts       # GET /sales/third-party-passes, PATCH .../pay
│   └── warrantyService.ts             # POST /sales/warranties, GET /sales/warranties, PATCH .../resolve
├── hooks/
│   ├── useSaleResources.ts            # Carga de sedes, empresas, vendedores y lookup de series/stock
│   ├── useCreateSale.ts               # Envío seguro anti-doble-clic con manejo de fase 'unknown'
│   └── useCreateWarranty.ts           # Envío atómico de garantías
├── components/
│   ├── SalesLayout.tsx                # Subnavegación del módulo (Nueva venta, Historial, Pases, Garantías)
│   ├── SaleOwnItemPicker.tsx          # Scanner-first + búsqueda por catálogo con selector de sede origen y regalo
│   ├── SalePassItemForm.tsx           # Formulario para agregar línea por pase de terceros
│   ├── SaleLinesList.tsx              # Lista editable de líneas (precio, regalo, cantidad, sede, empresa)
│   ├── SalePaymentPanel.tsx           # Método de pago y desglose MIXTO
│   ├── SaleSummaryDialog.tsx          # Modal accesible de confirmación previa a emitir comprobante
│   ├── SaleReceiptView.tsx            # Vista SUNAT-ready imprimible + QR + amountInWords + términos
│   ├── WarrantyCreatePanel.tsx        # Flujo DEVOLUCION_DINERO / CAMBIO_EQUIPO
│   └── WarrantyPendingUnitsPanel.tsx  # Bandeja de equipos EN_GARANTIA para resolver a stock o baja
└── pages/
    ├── SaleCreatePage.tsx             # POS (/sales/new) — ADMIN, ENCARGADO_ALMACEN
    ├── SalesHistoryPage.tsx           # Listado (/sales) — todos los roles (VENDEDOR/TECNICO acotados)
    ├── SaleDetailPage.tsx             # Detalle e impresión (/sales/:id)
    ├── ThirdPartyPassesPage.tsx       # Pases por pagar (/sales/passes) — ADMIN, ENCARGADO_ALMACEN
    └── WarrantiesPage.tsx             # Garantías y resolución (/sales/warranties)
```

---

## 3. Rutas y Navegación

- **Constantes en `src/router/routes.ts`:**
  - `sales: '/sales'`
  - `salesNew: '/sales/new'`
  - `salesPasses: '/sales/passes'`
  - `salesWarranties: '/sales/warranties'`
- **Rutas protegidas en `src/router/index.tsx`:**
  - `/sales` (`SalesHistoryPage`): `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`.
  - `/sales/new` (`SaleCreatePage`): exclusivamente `ENCARGADO_ALMACEN` (el backend acepta `ADMIN` y `ENCARGADO_ALMACEN`, pero el frontend restringe la emisión de comprobantes solo a `ENCARGADO_ALMACEN`).
  - `/sales/passes` (`ThirdPartyPassesPage`): `ADMIN`, `ENCARGADO_ALMACEN`.
  - `/sales/warranties` (`WarrantiesPage`): `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO` (acciones de registro/resolución ocultas con `<Can>` para `VENDEDOR` y `TECNICO`).
  - `/sales/:id` (`SaleDetailPage`): `ADMIN`, `ENCARGADO_ALMACEN`, `VENDEDOR`, `TECNICO`.
- **Navegación lateral (`src/components/layout/navigation.ts`):**
  - Grupo `operations`: entrada **Ventas** con subelementos según rol (**Registrar venta**, **Historial de ventas**, **Pases por pagar**, **Garantías**).

---

## 4. Orden de Implementación por Bloques

1. **Bloque 0 (Alineación previa):**
   - Actualizar `Company` (`phone`, `receiptTerms`) en `foundation/companies`.
   - Retirar el bloqueo de inactivación con stock en `CatalogForm.tsx` y ajustar sus tests.
2. **Bloque 1 (Contratos, servicios y dominio puro de `sales`):**
   - `models.ts`, `draftModels.ts`, `validation.ts`, `permissions.ts`, `salesService.ts`, `thirdPartyPassService.ts`, `warrantyService.ts` + pruebas unitarias completas.
3. **Bloque 2 (POS — Registrar Venta):**
   - `useSaleResources.ts`, `useCreateSale.ts`, `SaleOwnItemPicker.tsx`, `SalePassItemForm.tsx`, `SaleLinesList.tsx`, `SalePaymentPanel.tsx`, `SaleSummaryDialog.tsx`, `SaleCreatePage.tsx` + pruebas de flujo completo (boleta, factura con RUC, regalo, upgrade, pase de terceros, pago mixto, rechazo multi-empresa y restricción exclusiva a `ENCARGADO_ALMACEN`).
4. **Bloque 3 (Historial, Detalle y Comprobante Térmico):**
   - `SalesHistoryPage.tsx`, `SaleDetailPage.tsx`, `SaleReceiptView.tsx` + pruebas de filtros, alcance por rol y renderizado del comprobante SUNAT-ready.
5. **Bloque 4 (Pases de Terceros y Garantías):**
   - `ThirdPartyPassesPage.tsx`, `WarrantiesPage.tsx`, `WarrantyCreatePanel.tsx`, `WarrantyPendingUnitsPanel.tsx`, `useCreateWarranty.ts` + pruebas de pago de pase, devolución de dinero, cambio de equipo y resolución de `EN_GARANTIA`.
6. **Bloque 5 (Router, Sidebar y Verificación Final):**
   - Conectar `SalesLayout`, `routes.ts`, `router/index.tsx`, `navigation.ts` y tests de router/navegación.
   - Ejecutar `npm run build && npm run lint && npm test` y validar ausencia total de regresiones.
