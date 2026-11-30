# Compatibilidad entre navegadores — 25/11/2026

Rama `feature/mejoras-generales-frontend`. Intervención independiente de mantenimiento; conserva los cambios anteriores sin commit.

## Alcance y evidencia

- Objetivo de compilación explícito: Chrome/Edge 111+, Firefox 114+, Safari/iOS 16.4+, la base moderna ya utilizada por Vite 8. TypeScript conserva ES2023/noEmit; Vite transpila la sintaxis del bundle. No se introducen polyfills ni dependencias. Referencia: https://vite.dev/config/build-options . Esta configuración no certifica por sí misma el funcionamiento de todas las APIs.
- HID: ignorar composición de texto (`isComposing` y código 229), reiniciar captura incompleta y respetar controles editables. Referencia: https://developer.mozilla.org/en-US/docs/Web/API/Element/keydown_event . Mantener teclado emulado HID, sin exigir WebHID/WebUSB.
- Sesión: tratar la indisponibilidad de `sessionStorage` sin bloquear el inicio o cierre de sesión. Si no se puede guardar el token, no simular una sesión persistida ni trasladarlo a cookies/localStorage. Referencia: https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage .
- Impresión: conservar apertura síncrona desde el gesto del usuario y espera de imágenes; ofrecer impresión manual desde la ventana preparada, oculta en papel, si la llamada automática no abre el diálogo o se necesita repetirla. PDF, geometría, valores de código y disponibilidad no cambian.
- Fechas usan valores ISO de los controles `date`; traslado convierte límites locales con zona a ISO. Cancelación HTTP existente usa AbortController/Axios; navegación usa enlaces/router estándar, sin APIs exclusivas de Chromium. No se han encontrado defectos concretos que justifiquen sustituir esos mecanismos.
- Diálogos usan foco explícito, Escape/Tab y `inert`; CSS utiliza Flex/Grid y alturas dinámicas compatibles con el mínimo indicado. No se cambia la presentación por diferencias no reproducidas.

## Límites de validación

Pruebas automatizadas con Vitest/jsdom y compilación no equivalen a pruebas en motores reales. El host del navegador conectado no está disponible. No se ejecutaron Safari (macOS/iPhone/iPad), WebKit, Firefox, Chromium ni Edge. No se certifican login/inventario/ingreso/traslados completos contra servidor ni impresión física a partir de estas pruebas.

Pendiente reproducir el reporte original con versión, dispositivo, pantalla, acción concreta y error. En Safari comprobar descarga PDF después de la consulta asíncrona, bloqueo de ventanas, impresión y vista previa; lector HID físico; restauración/logout con almacenamiento habilitado/bloqueado; navegación, formularios, tablas y diálogos en escritorio/móvil. La apertura automática y el tamaño del papel dependen también del navegador y controlador; no asumir éxito porque no se lanzó una excepción.

## Resultado de comprobaciones

33 pruebas dirigidas aprobadas (sesión, almacenamiento, HID e impresión); tras añadir el escenario de impresión automática denegada, 10 pruebas de impresión aprobadas. ESLint global, TypeScript y build correctos; sin nuevas dependencias. No se repitió la suite completa anterior por cambios acotados.

Archivos: `vite.config.ts`, `src/config/authToken.ts`, `src/config/authToken.test.ts`, `src/services/scanner/hidScanner.ts`, `src/services/scanner/hidScanner.test.ts`, `src/services/printer/labelPdfService.ts`, `src/services/printer/labelPdfService.test.ts` y este documento. Los dos archivos de impresión ya tenían cambios pendientes de la intervención anterior: separarlos mediante revisión de hunks o guardar primero esa intervención, para evitar un commit que mezcle alcances.
