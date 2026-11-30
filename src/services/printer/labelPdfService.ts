import JsBarcode from 'jsbarcode';
import { jsPDF } from 'jspdf';

/** The ingress date must be supplied by the API with that exact business meaning. */
export interface PrintableBarcodeLabel {
  barcodeValue: string;
  title: string;
  reference?: string;
  serialNumber?: string;
  ingressDate?: string | null;
  specsSummary?: string;
  locationName?: string;
}
interface BarcodeEncoding { data: string }
export function encodeLabelBarcode(value: string): string {
  if (!value || !/^[\x20-\x7e]+$/.test(value)) throw new Error('El código de la etiqueta está vacío o contiene caracteres no compatibles con Code 128.');
  const target: { encodings?: BarcodeEncoding[] } = {};
  JsBarcode(target, value, { format: 'CODE128', displayValue: false, margin: 0 });
  const bits = target.encodings?.map(encoding => encoding.data).join('');
  if (!bits || !/^[01]+$/.test(bits)) throw new Error('No se pudo generar el código de barras.');
  return bits;
}
// Three 300 dpi dots per module; ten modules of quiet space on both sides.
const MODULE_MM = 25.4 / 300 * 3;
const QUIET_MODULES = 10;
const MARGIN_MM = 2;
const PT_MM = 25.4 / 72;
const PRINTER_MAX_PRINT_WIDTH_MM = 58;
const MIN_PHYSICAL_EDGE_MARGIN_MM = 1;
const MIN_BARCODE_HEIGHT_MM = 6;
export interface LabelPdfOptions { widthMm?: number; heightMm?: number }
interface LabelText { text: string; x: number; y: number; size: number; bold: boolean; align: 'left' | 'center' | 'right' }
interface LabelDrawing { width: number; height: number; dividerY: number; texts: LabelText[]; barcodeY: number; barcodeHeight: number; bars: { x: number; width: number }[] }

function formatIngressDate(value: string | null | undefined): string {
  if (!value) throw new Error('No se puede generar la etiqueta: el servicio no proporcionó la fecha original de ingreso de la mercancía.');
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  if (!match) throw new Error('No se puede generar la etiqueta: la fecha original de ingreso tiene un formato no válido.');
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month) || date.getUTCDate() !== Number(day)) {
    throw new Error('No se puede generar la etiqueta: la fecha original de ingreso tiene un formato no válido.');
  }
  return `${day}/${month}/${year}`;
}

function fitTextLines(
  measure: jsPDF,
  value: string,
  options: { bold: boolean; maxFont: number; minFont: number; maxLines: number; maxWidth: number; message: string },
): { lines: string[]; fontSize: number; lineStep: number } {
  let fontSize = options.maxFont;
  while (fontSize >= options.minFont) {
    measure.setFont('helvetica', options.bold ? 'bold' : 'normal');
    measure.setFontSize(fontSize);
    const lines = measure.splitTextToSize(value, options.maxWidth) as string[];
    if (lines.length <= options.maxLines) return { lines, fontSize, lineStep: Math.max(1.75, fontSize * PT_MM * 1.08) };
    fontSize = Math.round((fontSize - 0.25) * 100) / 100;
  }
  throw new Error(options.message);
}

/** One drawing per physical label, shared by SVG preview, PDF and printing. */
function planLabelSheets(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions): LabelDrawing[] {
  if (!labels.length) throw new Error('Selecciona al menos una etiqueta.');
  const { widthMm: width, heightMm: height } = options;
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height) || width !== 62 || (height !== 29 && (height < 30 || height > 1000))) throw new Error('Selecciona DK-11209 (62 × 29 mm) o DK-22205 con un largo de 30 a 1000 mm.');
  const measure = new jsPDF({ unit: 'mm' });
  return labels.map(label => {
    const ingressDate = formatIngressDate(label.ingressDate);
    const bits = encodeLabelBarcode(label.barcodeValue);
    const barsWidth = bits.length * MODULE_MM;
    const quietWidth = QUIET_MODULES * MODULE_MM;
    const barcodeWidth = barsWidth + quietWidth * 2;
    // The 58 mm limit applies to inked bars. Mandatory blank quiet zones may
    // extend into the unprinted edge of the 62 mm media.
    if (barsWidth > PRINTER_MAX_PRINT_WIDTH_MM || barcodeWidth > width - MIN_PHYSICAL_EDGE_MARGIN_MM * 2) {
      throw new Error('Este código necesita más ancho imprimible para conservar barras de 3 puntos y zonas silenciosas de 10 módulos. No se redujo su tamaño porque podría perder legibilidad.');
    }
    const compact = height === 29;
    const dividerY = compact ? 5.2 : 5.8;
    const headerY = dividerY - 1.55;
    const headerSize = 5.3;
    const texts: LabelText[] = [
      { text: 'MUNDO PORTÁTIL', x: MARGIN_MM, y: headerY, size: headerSize, bold: true, align: 'left' },
      { text: ingressDate, x: width - MARGIN_MM, y: headerY, size: headerSize, bold: false, align: 'right' },
    ];
    const usableWidth = width - MARGIN_MM * 2;
    const brand = fitTextLines(measure, label.title.trim() || 'Producto', {
      bold: true, maxFont: compact ? 8 : 8.6, minFont: 5.2, maxLines: 2, maxWidth: usableWidth,
      message: 'El nombre de marca es demasiado largo para los formatos disponibles sin omitir texto.',
    });
    const referenceText = label.reference?.trim();
    const reference = referenceText ? fitTextLines(measure, referenceText, {
      bold: false, maxFont: compact ? 6.2 : 6.6, minFont: 5.1, maxLines: 2, maxWidth: usableWidth,
      message: 'El modelo es demasiado largo para los formatos disponibles sin omitir texto.',
    }) : { lines: [], fontSize: 5.1, lineStep: 0 };
    const brandY = brand.lineStep * (brand.lines.length - 1);
    brand.lines.forEach((text, index) => texts.push({ text, x: width / 2, y: index * brand.lineStep, size: brand.fontSize, bold: true, align: 'center' }));
    const modelStart = brandY + brand.lineStep + (reference.lines.length ? (compact ? 0.35 : 0.65) : 0);
    reference.lines.forEach((text, index) => texts.push({ text, x: width / 2, y: modelStart + index * reference.lineStep, size: reference.fontSize, bold: false, align: 'center' }));
    const textBottom = reference.lines.length ? modelStart + reference.lineStep * (reference.lines.length - 1) : brandY;
    const footerText = `${label.serialNumber ? 'S/N: ' : 'SKU: '}${label.serialNumber ?? label.barcodeValue}`;
    const footer = fitTextLines(measure, footerText, {
      bold: false, maxFont: compact ? 6 : 6.4, minFont: 5, maxLines: 2, maxWidth: usableWidth,
      message: 'El número de serie o código es demasiado largo para los formatos disponibles sin omitir texto.',
    });
    const barcodeY = textBottom + (compact ? 1.1 : 1.7);
    const footerGap = Math.max(compact ? 2 : 2.2, footer.fontSize * PT_MM * 0.8 + 0.5);
    const footerBottomOffset = footer.lineStep * (footer.lines.length - 1);
    const blockTop = dividerY + (compact ? 1.4 : 1.8);
    const barcodeHeight = Math.min(compact ? 7.2 : 10.5, height - 2.6 - blockTop - (barcodeY + footerGap + footerBottomOffset));
    if (barcodeHeight < MIN_BARCODE_HEIGHT_MM) throw new Error('El nombre, modelo y número de serie no dejan altura suficiente para un código de barras legible. Usa DK-22205 con mayor largo.');
    const blockBottom = barcodeY + barcodeHeight + footerGap + footerBottomOffset;
    const verticalOffset = Math.max(0, (height - 2.6 - blockTop - blockBottom) / 2);
    const bodyOffset = blockTop + verticalOffset;
    for (const text of texts.slice(2)) text.y += bodyOffset;
    const placedBarcodeY = barcodeY + bodyOffset;
    footer.lines.forEach((text, index) => texts.push({ text, x: width / 2, y: placedBarcodeY + barcodeHeight + footerGap + index * footer.lineStep, size: footer.fontSize, bold: false, align: 'center' }));
    const startX = (width - barsWidth) / 2;
    const bars: LabelDrawing['bars'] = [];
    for (let offset = 0; offset < bits.length;) {
      if (bits[offset] === '0') { offset += 1; continue; }
      let end = offset + 1; while (bits[end] === '1') end += 1;
      bars.push({ x: startX + offset * MODULE_MM, width: (end - offset) * MODULE_MM }); offset = end;
    }
    return { width, height, dividerY, texts, barcodeY: placedBarcodeY, barcodeHeight, bars };
  });
}

export function buildLabelsPdf(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions = {}): jsPDF {
  const drawings = planLabelSheets(labels, options);
  const { width, height } = drawings[0];
  const orientation = width > height ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: [width, height], compress: true });
  doc.setProperties({ title: 'Etiquetas de inventario', subject: 'Códigos de barras Code 128' });
  drawings.forEach((label, index) => {
    if (index) doc.addPage([width, height], orientation);
    doc.setTextColor(0); doc.setDrawColor(0); doc.setLineWidth(0.15);
    doc.line(MARGIN_MM, label.dividerY, width - MARGIN_MM, label.dividerY);
    for (const text of label.texts) { doc.setFont('helvetica', text.bold ? 'bold' : 'normal'); doc.setFontSize(text.size); doc.text(text.text, text.x, text.y, { align: text.align }); }
    doc.setFillColor(0, 0, 0);
    for (const bar of label.bars) doc.rect(bar.x, label.barcodeY, bar.width, label.barcodeHeight, 'F');
  });
  return doc;
}
function escapeXml(value: string): string { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!); }
export function createLabelsPreviewPages(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions = {}): string[] {
  return planLabelSheets(labels, options).map(label => {
    const anchor = (align: LabelText['align']) => align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
    const texts = label.texts.map(text => `<text x="${text.x}" y="${text.y}" text-anchor="${anchor(text.align)}" font-family="Helvetica,Arial,sans-serif" font-weight="${text.bold ? 'bold' : 'normal'}" font-size="${text.size * PT_MM}" fill="#000">${escapeXml(text.text)}</text>`).join('');
    const bars = label.bars.map(bar => `<rect x="${bar.x}" y="${label.barcodeY}" width="${bar.width}" height="${label.barcodeHeight}" fill="#000"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${label.width}mm" height="${label.height}mm" viewBox="0 0 ${label.width} ${label.height}"><rect width="${label.width}" height="${label.height}" fill="#fff"/><path d="M 2 ${label.dividerY} H ${label.width - 2}" stroke="#000" stroke-width="0.15"/>${texts}${bars}</svg>`;
  });
}
export function printLabelSheets(sheets: readonly string[]): void {
  if (!sheets.length) throw new Error('Selecciona al menos una etiqueta.');
  const dimensions = sheets[0].match(/width="([\d.]+)mm" height="([\d.]+)mm"/);
  if (!dimensions) throw new Error('No se pudieron verificar las medidas de las etiquetas.');
  const [, width, height] = dimensions;
  const opened = window.open('', '_blank');
  if (!opened) throw new Error('El navegador bloqueó la impresión. Permite abrir ventanas o descarga el PDF.');
  opened.opener = null;
  const images = sheets.map(sheet => `<section><img alt="Etiqueta de inventario" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet)}"/></section>`).join('');
  opened.document.open();
  opened.addEventListener('load', () => {
    const printButton = opened.document.getElementById('print-labels') as HTMLButtonElement | null;
    const images = Array.from(opened.document.images);
    const ready = images.map(image => new Promise<void>((resolve, reject) => {
      if (image.complete) { if (image.naturalWidth > 0) resolve(); else reject(new Error('No se pudieron cargar las etiquetas.')); }
      else { image.onload = () => resolve(); image.onerror = () => reject(new Error('No se pudieron cargar las etiquetas.')); }
    }));
    void Promise.all(ready).then(() => {
      if (opened.closed) return;
      const print = () => { if (!opened.closed) { opened.focus(); opened.print(); } };
      // Keep a user-initiated print action available when automatic printing is
      // ignored or cancelled. The control is never part of the printed label.
      if (printButton) { printButton.disabled = false; printButton.addEventListener('click', print); }
      try { print(); } catch { /* The loaded labels and manual print action remain available. */ }
    }).catch(() => { if (!opened.closed) opened.document.body.textContent = 'No se pudieron cargar las etiquetas. Cierra esta ventana y vuelve a intentar o descarga el PDF.'; });
  }, { once: true });
  opened.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Imprimir etiquetas</title><style>@page{size:${width}mm ${height}mm;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}section{width:${width}mm;height:${height}mm;break-after:page;overflow:hidden}section:last-child{break-after:auto}img{display:block;width:${width}mm;height:${height}mm}@media print{#print-labels{display:none}}@media screen{#print-labels{display:block;margin:12px auto;padding:8px 16px}body{background:#e2e8f0}section{margin:12px auto;background:#fff}}</style></head><body><button id="print-labels" type="button" disabled>Imprimir etiquetas</button>${images}</body></html>`);
  opened.document.close();
}
export function createLabelsPdfBlob(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions = {}): Blob { return buildLabelsPdf(labels, options).output('blob'); }
export function downloadLabelsPdf(labels: readonly PrintableBarcodeLabel[], fileName = 'etiquetas-inventario.pdf', options: LabelPdfOptions = {}): void { buildLabelsPdf(labels, options).save(fileName); }
export function openLabelsPdf(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions = {}): void {
  const blob = buildLabelsPdf(labels, options).output('blob'); const url = URL.createObjectURL(blob); const opened = window.open(url, '_blank');
  if (!opened) { URL.revokeObjectURL(url); throw new Error('El navegador bloqueó el PDF. Permite abrir ventanas o utiliza Descargar PDF.'); }
  opened.opener = null; window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
