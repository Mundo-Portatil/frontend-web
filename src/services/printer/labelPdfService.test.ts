import { afterEach, expect, it, vi } from 'vitest';
import { buildLabelsPdf, createLabelsPreviewPages, printLabelSheets, createLabelsPdfBlob, downloadLabelsPdf, encodeLabelBarcode, openLabelsPdf } from './labelPdfService';
const label = { barcodeValue: 'SN-1234', serialNumber: 'SN-1234', title: 'Acer Aspire', reference: 'A515', ingressDate: '2026-11-20T12:00:00.000Z', locationName: 'Central', price: 9876 };
const size = { widthMm: 62, heightMm: 40 };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('encodes real Code 128 data and rejects unsupported identifiers or unconfirmed dimensions', () => {
  expect(encodeLabelBarcode('SN-1234')).toMatch(/^[01]+$/);
  expect(encodeLabelBarcode('SN-1234')).not.toBe(encodeLabelBarcode('SN-1235'));
  expect(() => encodeLabelBarcode('')).toThrow(/vacío/);
  expect(() => encodeLabelBarcode('SERIE-💻')).toThrow(/compatibles/);
  expect(() => buildLabelsPdf([])).toThrow(/Selecciona/);
  expect(() => buildLabelsPdf([label])).toThrow(/Selecciona DK-11209/);
  expect(() => buildLabelsPdf([label], { widthMm: 93, heightMm: 30 })).toThrow(/Selecciona DK-11209/);
});
it('generates exactly one physical page per label, with no A4 grid or prices', () => {
  const doc = buildLabelsPdf(Array.from({ length: 17 }, (_, i) => ({ ...label, barcodeValue: `SN-${i}`, serialNumber: `SN-${i}` })), size);
  expect(doc.getNumberOfPages()).toBe(17);
  expect(doc.internal.pageSize.getWidth()).toBeCloseTo(62);
  expect(doc.internal.pageSize.getHeight()).toBeCloseTo(40);
  expect(new TextDecoder().decode(doc.output('arraybuffer'))).toMatch(/^%PDF-/);
  const content = (doc.internal as unknown as { pages: string[][] }).pages.flat().join('\n');
  expect(content).toContain('(S/N: SN-0) Tj'); expect(content).toContain('(S/N: SN-16) Tj');
  expect(content).toContain(' re'); expect(content).not.toContain('9876'); expect(content).not.toContain('Central');
  expect(() => downloadLabelsPdf([], undefined, size)).toThrow(/Selecciona/);
});
it('keeps barcode module width and quiet zones instead of shrinking long identifiers', () => {
  expect(() => buildLabelsPdf([{ ...label, barcodeValue: 'A'.repeat(90) }], size)).toThrow(/más ancho imprimible/);
  expect(() => buildLabelsPdf([label], { widthMm: 20, heightMm: 40 })).toThrow(/Selecciona DK-11209/);
  expect(() => buildLabelsPdf([{ ...label, title: 'Nombre '.repeat(40) }], size)).toThrow(/nombre/);
});
it('uses the same physical drawing in preview and PDF and escapes text', () => {
  const sheets = createLabelsPreviewPages([{ ...label, title: '<Laptop> & portátil' }, label], size);
  expect(sheets).toHaveLength(2);
  expect(sheets[0]).toContain('width="62mm" height="40mm" viewBox="0 0 62 40"');
  expect(sheets[0]).toContain('MUNDO PORTÁTIL'); expect(sheets[0]).toContain('20/11/2026'); expect(sheets[0]).toContain('S/N: SN-1234');
  expect(sheets[0]).toMatch(/<text[^>]*text-anchor="end"[^>]*>20\/11\/2026<\/text>/);
  expect(sheets[0]).toContain('&lt;Laptop&gt;'); expect(sheets[0]).not.toContain('<Laptop>');
  expect(sheets[0]).not.toContain('9876');
  expect(createLabelsPreviewPages([{ ...label, title: 'Acer Aspire A515' }], size)[0].match(/>A515</g)).not.toBeNull();
  const blob = createLabelsPdfBlob([label], size); expect(blob.type).toBe('application/pdf');
  const quantity = createLabelsPreviewPages([{ barcodeValue: 'MO-1', title: 'Mouse', ingressDate: '2026-11-19' }], size)[0];
  expect(quantity).toContain('SKU: MO-1'); expect(quantity).not.toContain('S/N:');
});

it.each([29, 50])('keeps header date and barcode footer inside the full %s mm label', (heightMm) => {
  const svg = createLabelsPreviewPages([{ ...label, title: 'Lenovo', reference: 'LOQ 15ARP10' }], { widthMm: 62, heightMm })[0];
  const dividerY = Number(svg.match(/M 2 ([\d.]+) H/)?.[1]);
  const brandY = Number(svg.match(/<text[^>]*text-anchor="middle"[^>]*>Lenovo<\/text>/)?.[0].match(/y="([\d.]+)"/)?.[1]);
  const barcode = svg.match(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" fill="#000"\/>/);
  const footerY = Number(svg.match(/<text[^>]*y="([\d.]+)"[^>]*>S\/N: SN-1234<\/text>/)?.[1]);
  expect(brandY).toBeGreaterThan(dividerY);
  expect(barcode).not.toBeNull();
  expect(footerY - (Number(barcode?.[1]) + Number(barcode?.[2]))).toBeGreaterThan(1.7);
  expect(footerY).toBeLessThan(heightMm - 2);
});

it('requires a real ingress date and formats it as DD/MM/YYYY', () => {
  expect(() => createLabelsPreviewPages([{ ...label, ingressDate: undefined }], size)).toThrow(/no proporcionó la fecha original de ingreso/);
  expect(() => createLabelsPreviewPages([{ ...label, ingressDate: '25/11/2026' }], size)).toThrow(/formato no válido/);
  expect(() => createLabelsPreviewPages([{ ...label, ingressDate: '2026-02-30' }], size)).toThrow(/formato no válido/);
});

it('fits the three reported MP codes on both physical Brother DK formats', () => {
  const values = ['MP-20261120-AD04D9', 'MP-20261120-FC8BE3', 'MP-20261120-7D47FF'];
  for (const value of values) {
    const realLabel = { ...label, barcodeValue: value, serialNumber: value };
    const continuous = buildLabelsPdf([realLabel], { widthMm: 62, heightMm: 50 });
    const dieCut = buildLabelsPdf([realLabel], { widthMm: 62, heightMm: 29 });
    expect(continuous.getNumberOfPages()).toBe(1);
    expect(continuous.internal.pageSize.getWidth()).toBeCloseTo(62);
    expect(continuous.internal.pageSize.getHeight()).toBeCloseTo(50);
    expect(dieCut.getNumberOfPages()).toBe(1);
    expect(dieCut.internal.pageSize.getWidth()).toBeCloseTo(62);
    expect(dieCut.internal.pageSize.getHeight()).toBeCloseTo(29);
    const preview = createLabelsPreviewPages([realLabel], { widthMm: 62, heightMm: 50 })[0];
    expect(preview).toContain('20/11/2026'); expect(preview).toContain(`S/N: ${value}`);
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
  const preview = createLabelsPreviewPages([longLabel], { widthMm: 62, heightMm: 29 })[0];
  expect(preview).toContain('Lenovo ThinkPad'); expect(preview).toContain('Business Edition');
  expect(preview).toContain('21KC0044US-CTO-6G'); expect(preview).toContain(`S/N: ${value}`);
  expect(() => buildLabelsPdf([{ ...longLabel, barcodeValue: 'MP-20261120-ABCDEFGHIJKLMN', serialNumber: 'MP-20261120-ABCDEFGHIJKLMN' }], { widthMm: 62, heightMm: 50 })).toThrow(/más ancho imprimible/);
});
it('preserves portrait media dimensions when the roll is narrower than label length', () => {
  const doc = buildLabelsPdf([label, label], { widthMm: 62, heightMm: 90 });
  expect(doc.getNumberOfPages()).toBe(2); expect(doc.internal.pageSize.getWidth()).toBeCloseTo(62); expect(doc.internal.pageSize.getHeight()).toBeCloseTo(90);
});
it('opens a generated PDF and reports popup blocking', () => {
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:labels'), revokeObjectURL: vi.fn() });
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  expect(() => openLabelsPdf([label], size)).toThrow(/bloqueó/); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:labels');
  open.mockReturnValue({ opener: window } as Window); vi.spyOn(window, 'setTimeout').mockReturnValue(1);
  openLabelsPdf([label], size); expect(open).toHaveBeenCalledWith('blob:labels', '_blank');
});
it('prints preview pages at exact label dimensions after images load', async () => {
  let onLoad!: () => void;
  const opened = { opener: window, closed: false, focus: vi.fn(), print: vi.fn(), addEventListener: vi.fn((_type: string, callback: () => void) => { onLoad = callback; }), document: { open: vi.fn(), write: vi.fn(), close: vi.fn(), getElementById: vi.fn(() => null), images: [{ complete: true, naturalWidth: 200 }], body: { textContent: '' } } };
  vi.spyOn(window, 'open').mockReturnValue(opened as unknown as Window);
  const sheets = createLabelsPreviewPages([label, label], size); printLabelSheets(sheets);
  expect(opened.document.write).toHaveBeenCalledWith(expect.stringContaining('@page{size:62mm 40mm;margin:0}'));
  expect(opened.document.write).toHaveBeenCalledWith(expect.stringContaining(encodeURIComponent(sheets[0])));
  expect(opened.print).not.toHaveBeenCalled(); onLoad(); await vi.waitFor(() => expect(opened.print).toHaveBeenCalledOnce()); expect(opened.opener).toBeNull();
});
it('reports blocked printing and prevents printing failed images', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  expect(() => printLabelSheets(createLabelsPreviewPages([label], size))).toThrow(/bloqueó/); expect(() => printLabelSheets([])).toThrow(/Selecciona/);
  let onLoad!: () => void;
  const opened = { opener: window, closed: false, focus: vi.fn(), print: vi.fn(), addEventListener: vi.fn((_type: string, callback: () => void) => { onLoad = callback; }), document: { open: vi.fn(), write: vi.fn(), close: vi.fn(), getElementById: vi.fn(() => null), images: [{ complete: true, naturalWidth: 0 }], body: { textContent: '' } } };
  open.mockReturnValue(opened as unknown as Window); printLabelSheets(createLabelsPreviewPages([label], size)); onLoad();
  await vi.waitFor(() => expect(opened.document.body.textContent).toContain('No se pudieron cargar')); expect(opened.print).not.toHaveBeenCalled();
});

it.each([false, true])('keeps manual printing available when automatic printing throws=%s', async (throws) => {
  let onLoad!: () => void;
  const button = document.createElement('button'); button.disabled = true;
  const opened = { opener: window, closed: false, focus: vi.fn(), print: vi.fn(), addEventListener: vi.fn((_event: string, callback: () => void) => { onLoad = callback; }), document: { open: vi.fn(), write: vi.fn(), close: vi.fn(), getElementById: vi.fn(() => button), images: [{ complete: true, naturalWidth: 200 }], body: { textContent: '' } } };
  vi.spyOn(window, 'open').mockReturnValue(opened as unknown as Window);
  if (throws) opened.print.mockImplementationOnce(() => { throw new Error('Automatic print denied'); });
  printLabelSheets(createLabelsPreviewPages([label], size));
  expect(button.disabled).toBe(true); onLoad();
  await vi.waitFor(() => expect(button.disabled).toBe(false));
  expect(opened.print).toHaveBeenCalledTimes(1); button.click();
  expect(opened.print).toHaveBeenCalledTimes(2);
  expect(opened.document.body.textContent).toBe('');
  expect(opened.document.write).toHaveBeenCalledWith(expect.stringContaining('@media print{#print-labels{display:none}}'));
});
