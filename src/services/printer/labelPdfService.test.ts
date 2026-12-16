import { afterEach, expect, it, vi } from 'vitest';
import {
  buildLabelsPdf,
  createLabelsPdfBlob,
  createLabelsPreviewPages,
  downloadLabelsPdf,
  encodeLabelBarcode,
  formatCompanyInitials,
  openLabelsPdf,
  printLabelSheets,
} from './labelPdfService';

const label = {
  barcodeValue: 'SN-1234',
  serialNumber: 'SN-1234',
  title: 'Acer Aspire',
  reference: 'A515',
  ingressDate: '2026-11-20T12:00:00.000Z',
  locationName: 'Central',
  purchasePrice: 9876,
};
const size = { widthMm: 62, heightMm: 29 };
const wideSize = { widthMm: 90, heightMm: 29 };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('extracts billing company initials ignoring legal suffixes and connectors', () => {
  expect(formatCompanyInitials('Importadora Tacna Tech S.A.C.')).toBe('ITT');
  expect(formatCompanyInitials('New Technology')).toBe('NT');
  expect(formatCompanyInitials('Mundo Portátil S.A.C.')).toBe('MP');
  expect(formatCompanyInitials('Comercializadora de la Vega E.I.R.L.')).toBe('CV');
  expect(formatCompanyInitials('Tecno')).toBe('TEC');
  expect(formatCompanyInitials('HP S.R.L.')).toBe('HP');
  expect(formatCompanyInitials('  ')).toBeNull();
  expect(formatCompanyInitials(null)).toBeNull();
  expect(formatCompanyInitials(undefined)).toBeNull();
});

it('encodes real Code 128 data and rejects unsupported identifiers or unconfirmed dimensions', () => {
  expect(encodeLabelBarcode('SN-1234')).toMatch(/^[01]+$/);
  expect(encodeLabelBarcode('SN-1234')).not.toBe(encodeLabelBarcode('SN-1235'));
  expect(() => encodeLabelBarcode('')).toThrow(/vacío/);
  expect(() => encodeLabelBarcode('SERIE-💻')).toThrow(/compatibles/);
  expect(() => buildLabelsPdf([])).toThrow(/Selecciona/);
  expect(() => buildLabelsPdf([label], { widthMm: 93, heightMm: 30 })).toThrow(/62 × 29 mm/);
});

it('generates exactly one physical page per label, with clean codes and no A4 grid or prices', () => {
  const doc = buildLabelsPdf(
    Array.from({ length: 17 }, (_, i) => ({
      ...label,
      barcodeValue: `SN-${i}`,
      serialNumber: `SN-${i}`,
      companyName: 'Importadora Tacna Tech S.A.C.',
    })),
    size,
  );
  expect(doc.getNumberOfPages()).toBe(17);
  expect(doc.internal.pageSize.getWidth()).toBeCloseTo(62);
  expect(doc.internal.pageSize.getHeight()).toBeCloseTo(29);
  expect(new TextDecoder().decode(doc.output('arraybuffer'))).toMatch(/^%PDF-/);
  const content = (doc.internal as unknown as { pages: string[][] }).pages.flat().join('\n');
  expect(content).toContain('(SN-0) Tj');
  expect(content).toContain('(SN-16) Tj');
  expect(content).not.toContain('S/N:');
  expect(content).not.toContain('SKU:');
  expect(content).toContain('MUNDO PORT');
  expect(content).toContain('| ITT');
  expect(content).toContain(' re');
  expect(content).not.toContain('9876');
  expect(content).not.toContain('Central');
  expect(() => downloadLabelsPdf([], undefined, size)).toThrow(/Selecciona/);
});

it('keeps barcode module width and quiet zones instead of shrinking long identifiers', () => {
  expect(() => buildLabelsPdf([{ ...label, barcodeValue: 'A'.repeat(90) }], size)).toThrow(/más ancho imprimible/);
  expect(() => buildLabelsPdf([label], { widthMm: 20, heightMm: 40 })).toThrow(/62 × 29 mm/);
  expect(() => buildLabelsPdf([{ ...label, title: 'Nombre '.repeat(40) }], size)).toThrow(/nombre/);
});

it('renders MUNDO PORTÁTILES with company initials or alone without trailing separator and clean code', () => {
  const withCompany = createLabelsPreviewPages(
    [{ ...label, title: '<Laptop> & portátil', companyName: 'Importadora Tacna Tech S.A.C.' }, label],
    size,
  );
  expect(withCompany).toHaveLength(2);
  expect(withCompany[0]).toContain('width="62mm" height="29mm" viewBox="0 0 62 29"');
  expect(withCompany[0]).toContain('MUNDO PORTÁTILES | ITT');
  expect(withCompany[0]).toContain('20/11/2026');
  expect(withCompany[0]).toContain('>SN-1234</text>');
  expect(withCompany[0]).not.toContain('S/N');
  expect(withCompany[0]).not.toContain('SKU:');
  expect(withCompany[0]).toMatch(/<text[^>]*text-anchor="end"[^>]*>20\/11\/2026<\/text>/);
  expect(withCompany[0]).toContain('&lt;Laptop&gt;');
  expect(withCompany[0]).not.toContain('<Laptop>');
  expect(withCompany[0]).not.toContain('9876');

  // When companyName is missing/empty, render only MUNDO PORTÁTILES without dangling separator
  expect(withCompany[1]).toContain('>MUNDO PORTÁTILES</text>');
  expect(withCompany[1]).not.toContain('MUNDO PORTÁTILES |');

  const quantity = createLabelsPreviewPages(
    [{ barcodeValue: 'MO-1', title: 'Mouse', ingressDate: '2026-11-19', companyName: 'Tecno' }],
    size,
  )[0];
  expect(quantity).toContain('MUNDO PORTÁTILES | TEC');
  expect(quantity).toContain('>MO-1</text>');
  expect(quantity).not.toContain('SKU:');
  expect(quantity).not.toContain('S/N:');

  const blob = createLabelsPdfBlob([label], size);
  expect(blob.type).toBe('application/pdf');

  // Even a super long multi-word company name never collides with the date on the right
  const longInitialsPreview = createLabelsPreviewPages(
    [
      {
        ...label,
        companyName:
          'Alfa Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau Upsilon',
      },
    ],
    size,
  )[0];
  expect(longInitialsPreview).toContain('MUNDO PORTÁTILES |');
  expect(longInitialsPreview).toContain('20/11/2026');
});

it('keeps header date and barcode footer inside the fixed 29 mm height', () => {
  const svg = createLabelsPreviewPages([{ ...label, title: 'Lenovo', reference: 'LOQ 15ARP10' }], size)[0];
  const dividerY = Number(svg.match(/M 3 ([\d.]+) H/)?.[1]);
  const brandY = Number(svg.match(/<text[^>]*text-anchor="middle"[^>]*>Lenovo<\/text>/)?.[0].match(/y="([\d.]+)"/)?.[1]);
  const barcode = svg.match(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" fill="#000"\/>/);
  const footerY = Number(svg.match(/<text[^>]*y="([\d.]+)"[^>]*>SN-1234<\/text>/)?.[1]);
  expect(brandY).toBeGreaterThan(dividerY);
  expect(barcode).not.toBeNull();
  expect(footerY - (Number(barcode?.[1]) + Number(barcode?.[2]))).toBeGreaterThan(1.7);
  expect(footerY).toBeLessThan(29 - 2.5);
});

it('requires a real ingress date and formats ISO timestamps in Peru time (UTC-5) as DD/MM/YYYY', () => {
  expect(() => createLabelsPreviewPages([{ ...label, ingressDate: undefined }], size)).toThrow(/no proporcionó la fecha original de ingreso/);
  expect(() => createLabelsPreviewPages([{ ...label, ingressDate: '25/11/2026' }], size)).toThrow(/formato no válido/);
  expect(() => createLabelsPreviewPages([{ ...label, ingressDate: '2026-02-30' }], size)).toThrow(/formato no válido/);
  expect(() => createLabelsPreviewPages([{ ...label, ingressDate: '2026-12-13T99:00:00Z' }], size)).toThrow(/formato no válido/);

  // 2026-12-13T00:20:00Z is 2026-12-12 19:20 in America/Lima (UTC-5)
  const lateEveningLima = createLabelsPreviewPages(
    [{ ...label, title: 'lenovo', reference: 'LOQ 15AHP10', barcodeValue: 'MP2TG90N', serialNumber: 'MP2TG90N', companyName: 'Dante Huaman', ingressDate: '2026-12-13T00:20:00.000Z' }],
    size,
  )[0];
  expect(lateEveningLima).toContain('MUNDO PORTÁTILES | DH');
  expect(lateEveningLima).toContain('>12/12/2026</text>');
  expect(lateEveningLima).not.toContain('13/12/2026');

  // Pure calendar dates (YYYY-MM-DD) stay untouched
  const dateOnly = createLabelsPreviewPages(
    [{ ...label, ingressDate: '2026-12-12' }],
    size,
  )[0];
  expect(dateOnly).toContain('>12/12/2026</text>');
});

it('fits the three reported MP codes on both 62 × 29 mm (DK-1209) and 90 × 29 mm (DK-11201) labels', () => {
  const values = ['MP-20261120-AD04D9', 'MP-20261120-FC8BE3', 'MP-20261120-7D47FF'];
  for (const currentSize of [size, wideSize]) {
    for (const value of values) {
      const realLabel = { ...label, barcodeValue: value, serialNumber: value };
      const pdf = buildLabelsPdf([realLabel], currentSize);
      expect(pdf.getNumberOfPages()).toBe(1);
      expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(currentSize.widthMm);
      expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(currentSize.heightMm);
      const preview = createLabelsPreviewPages([realLabel], currentSize)[0];
      expect(preview).toContain('20/11/2026');
      expect(preview).toContain(`>${value}</text>`);
      expect(preview).not.toContain('S/N');
    }
  }
});

it('keeps long product text and reports genuinely oversized barcode values', () => {
  const value = 'MP-20261120-AD04D9';
  const longLabel = {
    barcodeValue: value,
    serialNumber: value,
    title: 'Lenovo ThinkPad X1 Carbon Gen 12 Business Edition',
    reference: '21KC0044US-CTO-6G',
    ingressDate: '2026-11-20',
  };
  const preview = createLabelsPreviewPages([longLabel], size)[0];
  expect(preview).toContain('Lenovo ThinkPad');
  expect(preview).toContain('Business Edition');
  expect(preview).toContain('21KC0044US-CTO-6G');
  expect(preview).toContain(`>${value}</text>`);
  expect(() =>
    buildLabelsPdf([{ ...longLabel, barcodeValue: 'MP-' + 'A'.repeat(90), serialNumber: 'MP-' + 'A'.repeat(90) }], wideSize),
  ).toThrow(/más ancho imprimible/);
});

it('fits 22-character manufacturer serials like Acer NXJPEAL001543080F33400 on DK-1209 using crisp 2-dot modules', () => {
  const oemSerial = 'NXJPEAL001543080F33400';
  const acerLabel = {
    barcodeValue: oemSerial,
    serialNumber: oemSerial,
    title: 'ACER',
    reference: 'AG15-72P-98WN',
    ingressDate: '2026-12-13T18:00:00.000Z',
    companyName: 'Dante Huaman',
  };
  const svg = createLabelsPreviewPages([acerLabel], size)[0];
  expect(svg).toContain('width="62mm" height="29mm"');
  expect(svg).toContain('MUNDO PORTÁTILES | DH');
  expect(svg).toContain('13/12/2026');
  expect(svg).toContain(`>${oemSerial}</text>`);
  expect(svg).toContain('shape-rendering="crispEdges"');
  const pdf = buildLabelsPdf([acerLabel], size);
  expect(pdf.getNumberOfPages()).toBe(1);
});

it('encodes serial numbers containing Ñ/ñ into Code 128 while preserving the original text on the label', () => {
  const serialWithEnye = 'S-NÑ24789800032834';
  expect(encodeLabelBarcode(serialWithEnye)).toBe(encodeLabelBarcode('S-NN24789800032834'));
  const gamemaxLabel = {
    barcodeValue: serialWithEnye,
    serialNumber: serialWithEnye,
    title: 'GAMEMAX',
    reference: 'VP-800',
    ingressDate: '2026-12-13T18:00:00.000Z',
    companyName: 'Dante Huaman',
  };
  const svg = createLabelsPreviewPages([gamemaxLabel], size)[0];
  expect(svg).toContain(`>${serialWithEnye}</text>`);
  const pdf = buildLabelsPdf([gamemaxLabel], size);
  expect(pdf.getNumberOfPages()).toBe(1);
});

it('preserves landscape media dimensions across multiple pages', () => {
  const doc = buildLabelsPdf([label, label], size);
  expect(doc.getNumberOfPages()).toBe(2);
  expect(doc.internal.pageSize.getWidth()).toBeCloseTo(62);
  expect(doc.internal.pageSize.getHeight()).toBeCloseTo(29);
});

it('opens a generated PDF and reports popup blocking', () => {
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:labels'), revokeObjectURL: vi.fn() });
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  expect(() => openLabelsPdf([label], size)).toThrow(/bloqueó/);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:labels');
  open.mockReturnValue({ opener: window } as Window);
  vi.spyOn(window, 'setTimeout').mockReturnValue(1);
  openLabelsPdf([label], size);
  expect(open).toHaveBeenCalledWith('blob:labels', '_blank');
});

it('prints preview pages at exact label dimensions after images load', async () => {
  let onLoad!: () => void;
  const opened = {
    opener: window,
    closed: false,
    focus: vi.fn(),
    print: vi.fn(),
    addEventListener: vi.fn((_type: string, callback: () => void) => {
      onLoad = callback;
    }),
    document: {
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
      getElementById: vi.fn(() => null),
      images: [{ complete: true, naturalWidth: 200 }],
      body: { textContent: '' },
    },
  };
  vi.spyOn(window, 'open').mockReturnValue(opened as unknown as Window);
  const sheets = createLabelsPreviewPages([label, label], size);
  printLabelSheets(sheets);
  expect(opened.document.write).toHaveBeenCalledWith(expect.stringContaining('@page{size:62mm 29mm;margin:0}'));
  expect(opened.document.write).toHaveBeenCalledWith(expect.stringContaining(encodeURIComponent(sheets[0])));
  expect(opened.print).not.toHaveBeenCalled();
  onLoad();
  await vi.waitFor(() => expect(opened.print).toHaveBeenCalledOnce());
  expect(opened.opener).toBeNull();
});

it('reports blocked printing and prevents printing failed images', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  expect(() => printLabelSheets(createLabelsPreviewPages([label], size))).toThrow(/bloqueó/);
  expect(() => printLabelSheets([])).toThrow(/Selecciona/);
  let onLoad!: () => void;
  const opened = {
    opener: window,
    closed: false,
    focus: vi.fn(),
    print: vi.fn(),
    addEventListener: vi.fn((_type: string, callback: () => void) => {
      onLoad = callback;
    }),
    document: {
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
      getElementById: vi.fn(() => null),
      images: [{ complete: true, naturalWidth: 0 }],
      body: { textContent: '' },
    },
  };
  open.mockReturnValue(opened as unknown as Window);
  printLabelSheets(createLabelsPreviewPages([label], size));
  onLoad();
  await vi.waitFor(() => expect(opened.document.body.textContent).toContain('No se pudieron cargar'));
  expect(opened.print).not.toHaveBeenCalled();
});

it.each([false, true])('keeps manual printing available when automatic printing throws=%s', async (throws) => {
  let onLoad!: () => void;
  const button = document.createElement('button');
  button.disabled = true;
  const opened = {
    opener: window,
    closed: false,
    focus: vi.fn(),
    print: vi.fn(),
    addEventListener: vi.fn((_event: string, callback: () => void) => {
      onLoad = callback;
    }),
    document: {
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
      getElementById: vi.fn(() => button),
      images: [{ complete: true, naturalWidth: 200 }],
      body: { textContent: '' },
    },
  };
  vi.spyOn(window, 'open').mockReturnValue(opened as unknown as Window);
  if (throws) opened.print.mockImplementationOnce(() => {
    throw new Error('Automatic print denied');
  });
  printLabelSheets(createLabelsPreviewPages([label], size));
  expect(button.disabled).toBe(true);
  onLoad();
  await vi.waitFor(() => expect(button.disabled).toBe(false));
  expect(opened.print).toHaveBeenCalledTimes(1);
  button.click();
  expect(opened.print).toHaveBeenCalledTimes(2);
  expect(opened.document.body.textContent).toBe('');
  expect(opened.document.write).toHaveBeenCalledWith(expect.stringContaining('@media print{#print-labels{display:none}'));
});

it('renders model and technical specs (excluding N/A) cleanly within 29 mm on both DK-1209 and DK-11201', () => {
  const richLabel = {
    barcodeValue: 'SN-LOQ-001',
    serialNumber: 'SN-LOQ-001',
    title: 'LENOVO',
    reference: 'LOQ 15IAX9',
    specsSummary: 'i5 12450HX | 8GB DDR5 | 512GB NVMe | RTX 3050 6GB | 15.6" FHD',
    ingressDate: '2026-12-14',
    companyName: 'Mundo Portátil S.A.C.',
  };

  for (const currentSize of [size, wideSize]) {
    const svg = createLabelsPreviewPages([richLabel], currentSize)[0];
    expect(svg).toContain('LENOVO');
    expect(svg).toContain('LOQ 15IAX9');
    expect(svg).toContain('i5 12450HX');
    expect(svg).toContain('RTX 3050 6GB');
    expect(svg).toContain('15.6&quot; FHD');
    const barcode = svg.match(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" fill="#000"\/>/);
    const footerY = Number(svg.match(/<text[^>]*y="([\d.]+)"[^>]*>SN-LOQ-001<\/text>/)?.[1]);
    expect(barcode).not.toBeNull();
    expect(Number(barcode?.[2])).toBeGreaterThanOrEqual(5.4);
    expect(footerY).toBeLessThan(29 - 2.5);
    const pdf = buildLabelsPdf([richLabel], currentSize);
    expect(pdf.getNumberOfPages()).toBe(1);
  }

  const withoutSpecs = createLabelsPreviewPages([{ ...richLabel, specsSummary: 'N/A' }], size)[0];
  expect(withoutSpecs).not.toContain('N/A');
});

it('includes product description cleanly without clipping or overlapping on 62 × 29 mm and 90 × 29 mm labels', () => {
  const verifySvgGeometry = (svg: string, expectedHeightMm: number) => {
    const dividerY = Number(svg.match(/M 3 ([\d.]+) H/)?.[1]);
    const barcode = svg.match(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" fill="#000"\/>/);
    expect(barcode).not.toBeNull();
    const barcodeY = Number(barcode?.[1]);
    const barcodeHeight = Number(barcode?.[2]);
    expect(barcodeHeight).toBeGreaterThanOrEqual(5.4);

    // Extract all centered body & footer <text> elements
    const centeredTexts = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)" text-anchor="middle"[^>]*font-size="([\d.]+)"[^>]*>([^<]+)<\/text>/g)]
      .map((match) => ({ y: Number(match[1]), fontSizeMm: Number(match[2]), text: match[3] }));
    expect(centeredTexts.length).toBeGreaterThanOrEqual(3);

    const bodyTexts = centeredTexts.filter((t) => t.y < barcodeY);
    const footerTexts = centeredTexts.filter((t) => t.y > barcodeY);
    expect(bodyTexts.length).toBeGreaterThanOrEqual(2);
    expect(footerTexts.length).toBeGreaterThanOrEqual(1);

    // Top of first body line must stay below header divider
    expect(bodyTexts[0].y - bodyTexts[0].fontSizeMm * 0.75).toBeGreaterThan(dividerY);
    // Every consecutive body line must move down without overlapping previous line
    for (let i = 1; i < bodyTexts.length; i += 1) {
      expect(bodyTexts[i].y).toBeGreaterThan(bodyTexts[i - 1].y + bodyTexts[i].fontSizeMm * 0.85);
    }
    // Bottom descender of last body line must stay above barcode top
    const lastBody = bodyTexts[bodyTexts.length - 1];
    expect(lastBody.y + lastBody.fontSizeMm * 0.24).toBeLessThan(barcodeY);

    // Footer must have clear gap below barcode and safe margin above bottom edge (no cutoff)
    expect(footerTexts[0].y - (barcodeY + barcodeHeight)).toBeGreaterThan(1.7);
    const lastFooter = footerTexts[footerTexts.length - 1];
    expect(lastFooter.y).toBeLessThan(expectedHeightMm - 2.5);
  };

  // 1) Laptop with full technical specs + description
  const laptopWithDesc = {
    barcodeValue: 'SN-LOQ-DESC-01',
    serialNumber: 'SN-LOQ-DESC-01',
    title: 'LENOVO',
    reference: 'LOQ 15IAX9',
    specsSummary: 'i5 12450HX | 8GB DDR5 | 512GB NVMe | RTX 3050 6GB | 15.6" FHD',
    description: 'Teclado español retroiluminado\nIncluye cargador original',
    ingressDate: '2026-12-15',
    companyName: 'Mundo Portátil S.A.C.',
  };

  for (const currentSize of [size, wideSize]) {
    const svg = createLabelsPreviewPages([laptopWithDesc], currentSize)[0];
    expect(svg).toContain('Teclado español retroiluminado');
    expect(svg).toContain('Incluye cargador original');
    verifySvgGeometry(svg, currentSize.heightMm);

    const pdf = buildLabelsPdf([laptopWithDesc], currentSize);
    expect(pdf.getNumberOfPages()).toBe(1);
    const pdfText = (pdf.internal as unknown as { pages: string[][] }).pages.flat().join('\n');
    expect(pdfText).toContain('Teclado');
  }

  // 2) Accessory without specsSummary + description with XML special chars
  const accessoryWithDesc = {
    barcodeValue: 'ACC-MOUSE-01',
    title: 'LOGITECH',
    reference: 'M170 Wireless',
    specsSummary: 'N/A',
    description: 'Receptor USB 2.4GHz <Nano> & pila AA incluida',
    ingressDate: '2026-12-15',
  };
  const accessorySvg = createLabelsPreviewPages([accessoryWithDesc], size)[0];
  expect(accessorySvg).not.toContain('N/A');
  expect(accessorySvg).toContain('&lt;Nano&gt; &amp; pila AA incluida');
  verifySvgGeometry(accessorySvg, size.heightMm);

  // 3) Extreme dense label: 2-line brand + 2-line model + 5 specs + very long paragraph description + 22-char OEM serial
  const denseLabel = {
    barcodeValue: 'NXJPEAL001543080F33400',
    serialNumber: 'NXJPEAL001543080F33400',
    title: 'Lenovo ThinkPad X1 Carbon Gen 12 Business Edition',
    reference: '21KC0044US-CTO-6G-ENTERPRISE-SERIES-2026',
    specsSummary: 'Core Ultra 7 165U | 32GB LPDDR5X | 1TB NVMe Gen4 | Intel Graphics | 14" WUXGA',
    description:
      'Equipo corporativo sellado en caja con teclado retroiluminado en español, lector de huella, cargador USB-C de 65W y garantía oficial en tienda por 12 meses.',
    ingressDate: '2026-12-15T15:00:00.000Z',
    companyName: 'Importadora Tacna Tech S.A.C.',
  };

  for (const currentSize of [size, wideSize]) {
    const denseSvg = createLabelsPreviewPages([denseLabel], currentSize)[0];
    expect(denseSvg).toContain('Equipo corporativo');
    verifySvgGeometry(denseSvg, currentSize.heightMm);
    const densePdf = buildLabelsPdf([denseLabel], currentSize);
    expect(densePdf.getNumberOfPages()).toBe(1);
  }
});
