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
  companyName?: string | null;
}

const LEGAL_COMPANY_SUFFIXES = new Set(['SAC', 'SA', 'SAA', 'SRL', 'EIRL']);
const COMPANY_CONNECTORS = new Set(['DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'Y']);

/** Extracts clean uppercase initials from a billing company name. */
export function formatCompanyInitials(companyName?: string | null): string | null {
  const trimmed = companyName?.trim();
  if (!trimmed) return null;

  const normalized = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/[^A-Z0-9\s]/g, ' ');

  const words = normalized
    .split(/\s+/)
    .filter((word) => word.length > 0 && !LEGAL_COMPANY_SUFFIXES.has(word) && !COMPANY_CONNECTORS.has(word));

  if (!words.length) return null;
  if (words.length === 1) return words[0].slice(0, 3);
  return words.map((word) => word[0]).join('');
}

function fitSingleLineText(
  measure: jsPDF,
  text: string,
  options: { bold: boolean; maxFont: number; minFont: number; maxWidth: number },
): { text: string; fontSize: number } {
  let fontSize = options.maxFont;
  measure.setFont('helvetica', options.bold ? 'bold' : 'normal');
  while (fontSize >= options.minFont) {
    measure.setFontSize(fontSize);
    if (measure.getTextWidth(text) <= options.maxWidth) {
      return { text, fontSize };
    }
    fontSize = Math.round((fontSize - 0.2) * 100) / 100;
  }

  measure.setFontSize(options.minFont);
  let truncated = text;
  while (truncated.length > 1 && measure.getTextWidth(`${truncated}…`) > options.maxWidth) {
    truncated = truncated.slice(0, -1).trimEnd();
  }
  return {
    text: truncated.length < text.length ? `${truncated}…` : truncated,
    fontSize: options.minFont,
  };
}
/** Transliterates Spanish/Latin diacritics (e.g. Ñ -> N) into ASCII compatible with Code 128 bars. */
function toCode128CompatibleValue(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

interface BarcodeEncoding { data: string }
export function encodeLabelBarcode(value: string): string {
  const compatible = toCode128CompatibleValue(value);
  if (!compatible || !/^[\x20-\x7e]+$/.test(compatible)) {
    throw new Error('El código de la etiqueta está vacío o contiene caracteres no compatibles con Code 128.');
  }
  const target: { encodings?: BarcodeEncoding[] } = {};
  JsBarcode(target, compatible, { format: 'CODE128', displayValue: false, margin: 0 });
  const bits = target.encodings?.map(encoding => encoding.data).join('');
  if (!bits || !/^[01]+$/.test(bits)) throw new Error('No se pudo generar el código de barras.');
  return bits;
}
// Integer 300 dpi dot widths (prefer 3 dots = 10 mil; allow 2 dots = 6.67 mil for long OEM serials) with 10-module quiet zones.
const DOT_300_DPI_MM = 25.4 / 300;
const MODULE_DOTS_CANDIDATES = [3, 2] as const;
const QUIET_MODULES = 10;
const MARGIN_MM = 3;
const PT_MM = 25.4 / 72;
const MIN_BARCODE_HEIGHT_MM = 5.4;

export interface LabelFormatSpec {
  id: 'dk-1209' | 'dk-11201';
  name: string;
  widthMm: number;
  heightMm: number;
  maxPrintWidthMm: number;
  minPhysicalEdgeMarginMm: number;
}

export const LABEL_FORMATS: readonly LabelFormatSpec[] = [
  {
    id: 'dk-1209',
    name: 'DK-1209 · 62 × 29 mm',
    widthMm: 62,
    heightMm: 29,
    maxPrintWidthMm: 58,
    minPhysicalEdgeMarginMm: 1,
  },
  {
    id: 'dk-11201',
    name: 'DK-11201 · 90 × 29 mm',
    widthMm: 90,
    heightMm: 29,
    maxPrintWidthMm: 84,
    minPhysicalEdgeMarginMm: 1.5,
  },
];

const DEFAULT_LABEL_WIDTH_MM = LABEL_FORMATS[0].widthMm;
const DEFAULT_LABEL_HEIGHT_MM = LABEL_FORMATS[0].heightMm;
export interface LabelPdfOptions { widthMm?: number; heightMm?: number }
interface LabelText { text: string; x: number; y: number; size: number; bold: boolean; align: 'left' | 'center' | 'right' }
interface LabelDrawing { width: number; height: number; dividerY: number; texts: LabelText[]; barcodeY: number; barcodeHeight: number; bars: { x: number; width: number }[] }

const LABEL_TIME_ZONE = 'America/Lima';
const limaDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: LABEL_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year
    && date.getUTCMonth() + 1 === month
    && date.getUTCDate() === day
  );
}

function formatIngressDate(value: string | null | undefined): string {
  if (!value) throw new Error('No se puede generar la etiqueta: el servicio no proporcionó la fecha original de ingreso de la mercancía.');
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  if (!match) throw new Error('No se puede generar la etiqueta: la fecha original de ingreso tiene un formato no válido.');
  const [, year, month, day] = match;
  if (!isValidCalendarDate(Number(year), Number(month), Number(day))) {
    throw new Error('No se puede generar la etiqueta: la fecha original de ingreso tiene un formato no válido.');
  }
  // Pure YYYY-MM-DD strings represent a calendar day without time; ISO timestamps convert to Peru time (UTC-5).
  if (value.length === 10) return `${day}/${month}/${year}`;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('No se puede generar la etiqueta: la fecha original de ingreso tiene un formato no válido.');
  }
  const parts = limaDateFormatter.formatToParts(parsed);
  const limaDay = parts.find((p) => p.type === 'day')?.value;
  const limaMonth = parts.find((p) => p.type === 'month')?.value;
  const limaYear = parts.find((p) => p.type === 'year')?.value;
  if (!limaDay || !limaMonth || !limaYear) {
    throw new Error('No se puede generar la etiqueta: la fecha original de ingreso tiene un formato no válido.');
  }
  return `${limaDay}/${limaMonth}/${limaYear}`;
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

function fitSpecsLines(
  measure: jsPDF,
  value: string,
  options: { maxFont: number; minFont: number; maxLines: number; maxWidth: number },
): { lines: string[]; fontSize: number; lineStep: number } {
  let fontSize = options.maxFont;
  measure.setFont('helvetica', 'normal');
  while (fontSize >= options.minFont) {
    measure.setFontSize(fontSize);
    const lines = measure.splitTextToSize(value, options.maxWidth) as string[];
    if (lines.length <= options.maxLines) {
      return { lines, fontSize, lineStep: Math.max(1.5, fontSize * PT_MM * 1.06) };
    }
    fontSize = Math.round((fontSize - 0.2) * 100) / 100;
  }

  measure.setFontSize(options.minFont);
  const wrapped = measure.splitTextToSize(value, options.maxWidth) as string[];
  const lines = wrapped.slice(0, options.maxLines);
  if (wrapped.length > options.maxLines && lines.length > 0) {
    let last = lines[lines.length - 1].trimEnd();
    while (last.length > 1 && measure.getTextWidth(`${last}…`) > options.maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return { lines, fontSize: options.minFont, lineStep: Math.max(1.5, options.minFont * PT_MM * 1.06) };
}

function resolveModuleMm(bitCount: number, labelWidth: number, format: LabelFormatSpec): number {
  for (const dots of MODULE_DOTS_CANDIDATES) {
    const moduleMm = DOT_300_DPI_MM * dots;
    const barsWidth = bitCount * moduleMm;
    const quietWidth = QUIET_MODULES * moduleMm;
    const totalWidth = barsWidth + quietWidth * 2;
    if (barsWidth <= format.maxPrintWidthMm && totalWidth <= labelWidth - format.minPhysicalEdgeMarginMm * 2) {
      return moduleMm;
    }
  }
  throw new Error('Este código necesita más ancho imprimible para conservar barras legibles de al menos 2 puntos y zonas silenciosas de 10 módulos. No se redujo por debajo de ese límite porque podría perder legibilidad.');
}

/** One drawing per physical label, shared by SVG preview, PDF and printing. */
function planLabelSheets(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions = {}): LabelDrawing[] {
  if (!labels.length) throw new Error('Selecciona al menos una etiqueta.');
  const width = options.widthMm ?? DEFAULT_LABEL_WIDTH_MM;
  const height = options.heightMm ?? DEFAULT_LABEL_HEIGHT_MM;
  const format = LABEL_FORMATS.find((item) => item.widthMm === width && item.heightMm === height);
  if (!format) {
    throw new Error('Selecciona un formato compatible: 62 × 29 mm (DK-1209) o 90 × 29 mm (DK-11201).');
  }
  const measure = new jsPDF({ unit: 'mm' });
  return labels.map(label => {
    const ingressDate = formatIngressDate(label.ingressDate);
    const bits = encodeLabelBarcode(label.barcodeValue);
    const moduleMm = resolveModuleMm(bits.length, width, format);
    const barsWidth = bits.length * moduleMm;
    const dividerY = 5.4;
    const headerY = 4.2;
    const headerSize = 5.2;
    const usableWidth = width - MARGIN_MM * 2;
    measure.setFont('helvetica', 'normal');
    measure.setFontSize(headerSize);
    const dateWidth = measure.getTextWidth(ingressDate);
    const maxHeaderLeftWidth = Math.max(20, usableWidth - dateWidth - 2.5);
    const companyInitials = formatCompanyInitials(label.companyName);
    const rawHeaderLeft = companyInitials
      ? `MUNDO PORTÁTILES | ${companyInitials}`
      : 'MUNDO PORTÁTILES';
    const headerLeft = fitSingleLineText(measure, rawHeaderLeft, {
      bold: true,
      maxFont: headerSize,
      minFont: 3.6,
      maxWidth: maxHeaderLeftWidth,
    });
    const texts: LabelText[] = [
      { text: headerLeft.text, x: MARGIN_MM, y: headerY, size: headerLeft.fontSize, bold: true, align: 'left' },
      { text: ingressDate, x: width - MARGIN_MM, y: headerY, size: headerSize, bold: false, align: 'right' },
    ];
    const brand = fitTextLines(measure, label.title.trim() || 'Producto', {
      bold: true, maxFont: 7.6, minFont: 4.8, maxLines: 2, maxWidth: usableWidth,
      message: 'El nombre de marca es demasiado largo para los formatos disponibles sin omitir texto.',
    });
    const referenceText = label.reference?.trim();
    const reference = referenceText ? fitTextLines(measure, referenceText, {
      bold: false, maxFont: 5.8, minFont: 4.6, maxLines: 2, maxWidth: usableWidth,
      message: 'El modelo es demasiado largo para los formatos disponibles sin omitir texto.',
    }) : { lines: [], fontSize: 5, lineStep: 0 };
    const rawSpecsText = label.specsSummary?.trim();
    const specsText = rawSpecsText && rawSpecsText.toUpperCase() !== 'N/A' ? rawSpecsText : '';
    let specs = specsText
      ? fitSpecsLines(measure, specsText, { maxFont: 4.9, minFont: 3.9, maxLines: 2, maxWidth: usableWidth })
      : { lines: [], fontSize: 4.2, lineStep: 0 };
    const rawCode = (label.serialNumber ?? label.barcodeValue).trim();
    const footerText = rawCode.replace(/^(?:S\/N|SKU)\s*:\s*/i, '').trim() || rawCode;
    const footer = fitTextLines(measure, footerText, {
      bold: false, maxFont: 5.8, minFont: 5, maxLines: 2, maxWidth: usableWidth,
      message: 'El número de serie o código es demasiado largo para los formatos disponibles sin omitir texto.',
    });
    const blockTop = dividerY + 1.1;
    const bottomSafePadding = 2.6;
    const footerGap = Math.max(1.85, footer.fontSize * PT_MM * 0.8 + 0.42);
    const footerBottomOffset = footer.lineStep * (footer.lines.length - 1);

    const computeBodyLayout = (currentSpecs: typeof specs) => {
      const brandY = brand.lineStep * (brand.lines.length - 1);
      const modelStart = brandY + brand.lineStep + (reference.lines.length ? 0.25 : 0);
      const modelBottom = reference.lines.length
        ? modelStart + reference.lineStep * (reference.lines.length - 1)
        : brandY;
      const specsStart = modelBottom + (reference.lines.length ? reference.lineStep : brand.lineStep) + (currentSpecs.lines.length ? 0.15 : 0);
      const textBottom = currentSpecs.lines.length
        ? specsStart + currentSpecs.lineStep * (currentSpecs.lines.length - 1)
        : modelBottom;
      const barcodeY = textBottom + 0.85;
      const barcodeHeight = Math.min(6.4, height - bottomSafePadding - blockTop - (barcodeY + footerGap + footerBottomOffset));
      return { modelStart, specsStart, barcodeY, barcodeHeight };
    };

    let layout = computeBodyLayout(specs);
    if (layout.barcodeHeight < MIN_BARCODE_HEIGHT_MM && specs.lines.length > 1) {
      specs = fitSpecsLines(measure, specsText, { maxFont: 4.5, minFont: 3.8, maxLines: 1, maxWidth: usableWidth });
      layout = computeBodyLayout(specs);
    }
    if (layout.barcodeHeight < MIN_BARCODE_HEIGHT_MM) {
      throw new Error('El nombre, modelo, características y número de serie no dejan altura suficiente para un código de barras legible en esta etiqueta.');
    }

    brand.lines.forEach((text, index) => texts.push({ text, x: width / 2, y: index * brand.lineStep, size: brand.fontSize, bold: true, align: 'center' }));
    reference.lines.forEach((text, index) => texts.push({ text, x: width / 2, y: layout.modelStart + index * reference.lineStep, size: reference.fontSize, bold: false, align: 'center' }));
    specs.lines.forEach((text, index) => texts.push({ text, x: width / 2, y: layout.specsStart + index * specs.lineStep, size: specs.fontSize, bold: false, align: 'center' }));

    const blockBottom = layout.barcodeY + layout.barcodeHeight + footerGap + footerBottomOffset;
    const verticalOffset = Math.max(0, (height - bottomSafePadding - blockTop - blockBottom) / 2);
    const bodyOffset = blockTop + verticalOffset;
    for (const text of texts.slice(2)) text.y += bodyOffset;
    const placedBarcodeY = layout.barcodeY + bodyOffset;
    const barcodeHeight = layout.barcodeHeight;
    footer.lines.forEach((text, index) => texts.push({ text, x: width / 2, y: placedBarcodeY + barcodeHeight + footerGap + index * footer.lineStep, size: footer.fontSize, bold: false, align: 'center' }));
    const startX = (width - barsWidth) / 2;
    const bars: LabelDrawing['bars'] = [];
    for (let offset = 0; offset < bits.length;) {
      if (bits[offset] === '0') { offset += 1; continue; }
      let end = offset + 1; while (bits[end] === '1') end += 1;
      bars.push({ x: startX + offset * moduleMm, width: (end - offset) * moduleMm }); offset = end;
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
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${label.width}mm" height="${label.height}mm" viewBox="0 0 ${label.width} ${label.height}"><rect width="${label.width}" height="${label.height}" fill="#fff"/><path d="M ${MARGIN_MM} ${label.dividerY} H ${label.width - MARGIN_MM}" stroke="#000" stroke-width="0.15"/>${texts}<g shape-rendering="crispEdges">${bars}</g></svg>`;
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
  opened.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Imprimir etiquetas</title><style>@page{size:${width}mm ${height}mm;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}section{width:${width}mm;height:${height}mm;page-break-after:always;break-after:page;page-break-inside:avoid;break-inside:avoid;overflow:hidden}section:last-child{page-break-after:auto;break-after:auto}img{display:block;width:100%;height:100%}@media print{#print-labels{display:none}html,body{width:${width}mm}section{margin:0}}@media screen{#print-labels{display:block;margin:12px auto;padding:8px 16px}body{background:#e2e8f0}section{margin:12px auto;background:#fff}}</style></head><body><button id="print-labels" type="button" disabled>Imprimir etiquetas</button>${images}</body></html>`);
  opened.document.close();
}
export function createLabelsPdfBlob(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions = {}): Blob { return buildLabelsPdf(labels, options).output('blob'); }
export function downloadLabelsPdf(labels: readonly PrintableBarcodeLabel[], fileName = 'etiquetas-inventario.pdf', options: LabelPdfOptions = {}): void { buildLabelsPdf(labels, options).save(fileName); }
export function openLabelsPdf(labels: readonly PrintableBarcodeLabel[], options: LabelPdfOptions = {}): void {
  const blob = buildLabelsPdf(labels, options).output('blob'); const url = URL.createObjectURL(blob); const opened = window.open(url, '_blank');
  if (!opened) { URL.revokeObjectURL(url); throw new Error('El navegador bloqueó el PDF. Permite abrir ventanas o utiliza Descargar PDF.'); }
  opened.opener = null; window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
