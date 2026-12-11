# Lista de Tareas: Fase 3 — Módulo de Ventas, Comprobantes y Garantías (POS)

> **Estado del documento:** backlog de ejecución para `frontend-web` contrastado con `origin/feature/ventas` (`specs/fase_3_ventas_garantias_pos/FRONTEND_HANDOFF.md`).

---

## Bloque 0 — Alineación de Empresas y Catálogo

- [ ] **T3-001**: Agregar `phone?: string | null` y `receiptTerms?: string | null` a `Company`, `CreateCompanyInput` y `UpdateCompanyInput` en `src/modules/foundation/companies/models.ts` y su formulario/tabla en `CompaniesPage.tsx`.
- [ ] **T3-002**: Actualizar pruebas de `CompaniesPage.test.tsx` y `companyService.test.ts` cubriendo `phone` y `receiptTerms`.
- [ ] **T3-003**: Retirar el bloqueo del checkbox `Activo` cuando `hasPhysicalStock` es true en `src/modules/inventory/components/CatalogForm.tsx` (manteniendo bloqueado `isSerialized` con stock) y actualizar `CatalogForm.test.tsx`.

## Bloque 1 — Contratos, Dominio Puro y Servicios de Ventas

- [ ] **T3-004**: Crear `src/modules/sales/models.ts` con todos los tipos del handoff (`ReceiptType`, `SaleStatus`, `CustomerDocType`, `SunatStatus`, `PaymentMethod`, `WarrantyType`, `CreateSaleInput`, `SaleDetail`, `ReceiptResponse`, `ThirdPartyPassItem`, `CreateWarrantyInput`, `ResolveWarrantyItemInput`, etc.).
- [ ] **T3-005**: Crear `src/modules/sales/permissions.ts` (`canRegisterSale` restringido a `ENCARGADO_ALMACEN`; `canManageWarranties` y `canManagePasses` para `ADMIN` y `ENCARGADO_ALMACEN`), `src/modules/sales/draftModels.ts` (`saleDraftReducer`) y `src/modules/sales/validation.ts` (regla de empresa única, RUC 11 dígitos en `FACTURA`, DNI 8 dígitos, regalo `unitPrice === 0`, suma `paymentBreakdown` en `MIXTO`, validación de pases).
- [ ] **T3-006**: Crear servicios HTTP en `src/modules/sales/services/`: `salesService.ts`, `thirdPartyPassService.ts` y `warrantyService.ts` usando `apiClient`.
- [ ] **T3-007**: Crear pruebas unitarias para `validation.ts`, `draftModels.ts` y los tres servicios (`*.test.ts`).

## Bloque 2 — POS de Ventas (`POST /sales`)

- [ ] **T3-008**: Implementar hooks `useSaleResources.ts` (sedes, empresas, vendedores activos, búsqueda de serie y stock por sede/empresa) y `useCreateSale.ts` (protección contra doble envío y estado `unknown`).
- [ ] **T3-009**: Implementar `SaleOwnItemPicker.tsx` (escaneo de serie o búsqueda de catálogo, selector de `sourceLocationId`, empresa para cantidad y checkbox de regalo `isGift`).
- [ ] **T3-010**: Implementar `SalePassItemForm.tsx` (campos `passOriginStore`, `passBrand`, `passModel`, `serialNumber?`, `quantity`, `unitPrice`, `passAgreedCost?`).
- [ ] **T3-011**: Implementar `SaleLinesList.tsx`, `SalePaymentPanel.tsx` (simple y `MIXTO`) y `SaleSummaryDialog.tsx`.
- [ ] **T3-012**: Implementar `SaleCreatePage.tsx` integrando todo el flujo POS, validación de empresa única (y `companyId` en cabecera cuando solo hay pases) y navegación post-venta al comprobante.
- [ ] **T3-013**: Escribir pruebas de integración en `SaleCreatePage.test.tsx` (boleta con serie + regalo, factura con RUC inválido/válido, error por mezcla de empresas, pago mixto, venta solo por pase, bloqueo RBAC a `ADMIN`, `VENDEDOR` y `TECNICO`).

## Bloque 3 — Historial, Detalle y Comprobante Térmico SUNAT-Ready

- [ ] **T3-014**: Implementar `SalesHistoryPage.tsx` (`GET /sales`) con filtros por texto, empresa, sede, vendedor, tipo, estado y fechas, respetando visibilidad acotada para `VENDEDOR`/`TECNICO`.
- [ ] **T3-015**: Implementar `SaleReceiptView.tsx` (`GET /sales/:id/receipt`) con diseño imprimible SUNAT-ready (emisor con `phone`, cliente, tabla de ítems con serie y regalos, OP. Gravadas, IGV 18%, total, `amountInWords`, QR de `qrPayload`, `consultationUrl`, `termsAndConditions` y cero menciones a «pase»).
- [ ] **T3-016**: Implementar `SaleDetailPage.tsx` (`GET /sales/:id` + carga de comprobante térmico y botón de impresión).
- [ ] **T3-017**: Escribir pruebas en `SalesHistoryPage.test.tsx` y `SaleDetailPage.test.tsx`.

## Bloque 4 — Bandeja de Pases de Terceros y Garantías Atómicas

- [ ] **T3-018**: Implementar `ThirdPartyPassesPage.tsx` (`GET /sales/third-party-passes` y `PATCH /sales/third-party-passes/:saleItemId/pay`) con filtros y registro de pago (`passAgreedCost?`, `passPaidNotes?`).
- [ ] **T3-019**: Implementar `WarrantyCreatePanel.tsx` y `useCreateWarranty.ts` (`POST /sales/warranties`) soportando búsqueda de venta original, `DEVOLUCION_DINERO`, `CAMBIO_EQUIPO` (`replacementSale`) y `restockSaleItemIds`.
- [ ] **T3-020**: Implementar `WarrantyPendingUnitsPanel.tsx` (`GET /hardware-items?status=EN_GARANTIA` + `PATCH /sales/warranties/items/:hardwareItemId/resolve` a `REINGRESO_STOCK` o `DE_BAJA`) y `WarrantiesPage.tsx` (`GET /sales/warranties`).
- [ ] **T3-021**: Escribir pruebas en `ThirdPartyPassesPage.test.tsx` y `WarrantiesPage.test.tsx`.

## Bloque 5 — Integración en Router, Navegación y Verificación Integral

- [ ] **T3-022**: Implementar `SalesLayout.tsx`, registrar rutas en `src/router/routes.ts` y `src/router/index.tsx`, y añadir la sección **Ventas** en `src/components/layout/navigation.ts`.
- [ ] **T3-023**: Actualizar `router.test.tsx` y `SidebarNav.test.tsx` verificando permisos por rol en todas las rutas de `/sales`.
- [ ] **T3-024**: Ejecutar `npm run build`, `npm run lint` y `npm test` verificando 0 errores y 100% de pruebas pasando.
