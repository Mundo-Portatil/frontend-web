import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSaleDetail, getSaleReceipt } from '../services/salesService';
import { SaleDetailPage } from './SaleDetailPage';

vi.mock('../services/salesService', () => ({ getSaleDetail: vi.fn(), getSaleReceipt: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('SaleDetailPage', () => {
  it('renders sale detail and SUNAT-ready thermal receipt without leaking pass labels', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue({
      id: 'sale-1',
      receiptType: 'BOLETA',
      series: 'B001',
      correlative: 1,
      receiptNumber: 'B001-00000001',
      companyId: 'comp-1',
      companyName: 'Mundo Portátil S.A.C.',
      companyRuc: '20601234567',
      locationId: 'loc-1',
      locationName: 'Almacén Central',
      sellerUserId: 'u1',
      sellerName: 'Luis',
      registeredByUserId: 'enc-1',
      registeredByName: 'Carlos',
      customerDocType: 'SIN_DOC',
      customerDocNumber: null,
      customerName: 'Cliente Demo',
      customerAddress: null,
      paymentCondition: 'CONTADO',
      observation: null,
      taxableAmount: 847.46,
      igvAmount: 152.54,
      totalAmount: 1000,
      paymentMethod: 'EFECTIVO',
      paymentBreakdown: null,
      status: 'EMITIDA',
      sunatStatus: 'PENDIENTE_ENVIO',
      sunatHash: 'hash-1',
      originalSaleId: null,
      voidReason: null,
      voidedAt: null,
      voidedByUserId: null,
      itemsCount: 1,
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:00:00Z',
      items: [],
    });

    vi.mocked(getSaleReceipt).mockResolvedValue({
      saleId: 'sale-1',
      company: {
        id: 'comp-1',
        name: 'Mundo Portátil S.A.C.',
        ruc: '20601234567',
        address: 'Av. Bolognesi 100',
        phone: '952000111',
        receiptTerms: 'Garantía de 12 meses.',
      },
      receiptType: 'BOLETA',
      receiptTitle: 'BOLETA DE VENTA ELECTRÓNICA',
      receiptNumber: 'B001-00000001',
      status: 'EMITIDA',
      issuedAt: '2026-12-09T10:00:00Z',
      customer: { docType: 'SIN_DOC', docNumber: null, name: 'Cliente Demo', address: null },
      paymentCondition: 'CONTADO',
      sellerName: 'Luis',
      observation: null,
      items: [
        { description: 'HP 15s', serialNumber: 'SN-HP-1', quantity: 1, unitMeasure: 'UND', unitPrice: 1000, subtotal: 1000, isGift: false },
        { description: 'Funda Laptop', serialNumber: null, quantity: 1, unitMeasure: 'UND', unitPrice: 0, subtotal: 0, isGift: true },
      ],
      taxableAmount: 847.46,
      igvAmount: 152.54,
      totalAmount: 1000,
      paymentBreakdown: [{ method: 'EFECTIVO', amount: 1000 }],
      amountInWords: 'Mil con 00/100 Soles',
      qrPayload: '20601234567|03|B001|00000001|152.54|1000.00|2026-12-09|0|0|hash|',
      consultationUrl: 'https://cpe.mundoportatil.pe/consulta/B001-00000001',
      termsAndConditions: 'Garantía de 12 meses.',
    });

    render(
      <MemoryRouter initialEntries={['/sales/sale-1']}>
        <Routes>
          <Route path="/sales/:id" element={<SaleDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('BOLETA DE VENTA ELECTRÓNICA')).toBeInTheDocument();
    expect(screen.getByText('Tel: 952000111')).toBeInTheDocument();
    expect(screen.getByText('SON: Mil con 00/100 Soles')).toBeInTheDocument();
    expect(screen.getByText('Garantía de 12 meses.')).toBeInTheDocument();
    expect(screen.getByText(/OBSERVACIÓN:/)).toBeInTheDocument();
    expect(screen.getByText(/OBSERVACIÓN:/).parentElement).toHaveTextContent('OBSERVACIÓN: —');
  });

  it('renders recorded observation and confirmation banner after emitting receipt', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue({
      id: 'sale-2',
      receiptType: 'BOLETA',
      series: 'B001',
      correlative: 2,
      receiptNumber: 'B001-00000002',
      companyId: 'comp-1',
      companyName: 'Mundo Portátil S.A.C.',
      companyRuc: '20601234567',
      locationId: 'loc-1',
      locationName: 'Almacén Central',
      sellerUserId: 'u1',
      sellerName: 'Luis',
      registeredByUserId: 'enc-1',
      registeredByName: 'Carlos',
      customerDocType: 'DNI',
      customerDocNumber: '12345678',
      customerName: 'Ana Pérez',
      customerAddress: null,
      paymentCondition: 'CONTADO',
      observation: 'Incluye funda de regalo',
      taxableAmount: 847.46,
      igvAmount: 152.54,
      totalAmount: 1000,
      paymentMethod: 'EFECTIVO',
      paymentBreakdown: null,
      status: 'EMITIDA',
      sunatStatus: 'PENDIENTE_ENVIO',
      sunatHash: 'hash-2',
      originalSaleId: null,
      voidReason: null,
      voidedAt: null,
      voidedByUserId: null,
      itemsCount: 1,
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:00:00Z',
      items: [],
    });

    vi.mocked(getSaleReceipt).mockResolvedValue({
      saleId: 'sale-2',
      company: {
        id: 'comp-1',
        name: 'Mundo Portátil S.A.C.',
        ruc: '20601234567',
        address: 'Av. Bolognesi 100',
        phone: '952000111',
        receiptTerms: 'Garantía de 12 meses.',
      },
      receiptType: 'BOLETA',
      receiptTitle: 'BOLETA DE VENTA ELECTRÓNICA',
      receiptNumber: 'B001-00000002',
      status: 'EMITIDA',
      issuedAt: '2026-12-09T10:00:00Z',
      customer: { docType: 'DNI', docNumber: '12345678', name: 'Ana Pérez', address: null },
      paymentCondition: 'CONTADO',
      sellerName: 'Luis',
      observation: 'Incluye funda de regalo',
      items: [
        { description: 'HP 15s', serialNumber: 'SN-HP-1', quantity: 1, unitMeasure: 'UND', unitPrice: 1000, subtotal: 1000, isGift: false },
        { description: 'Funda Laptop', serialNumber: null, quantity: 1, unitMeasure: 'UND', unitPrice: 0, subtotal: 0, isGift: true },
      ],
      taxableAmount: 847.46,
      igvAmount: 152.54,
      totalAmount: 1000,
      paymentBreakdown: [{ method: 'EFECTIVO', amount: 1000 }],
      amountInWords: 'Mil con 00/100 Soles',
      qrPayload: '20601234567|03|B001|00000002|152.54|1000.00|2026-12-09|1|12345678|hash|',
      consultationUrl: 'https://cpe.mundoportatil.pe/consulta/B001-00000002',
      termsAndConditions: 'Garantía de 12 meses.',
    });

    render(
      <MemoryRouter initialEntries={[{ pathname: '/sales/sale-2', state: { justCreated: true } }]}>
        <Routes>
          <Route path="/sales/:id" element={<SaleDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const bannerText = await screen.findByText(/emitido correctamente/i);
    expect(bannerText).toHaveTextContent('Comprobante B001-00000002 emitido correctamente.');
    expect(screen.getByText(/OBSERVACIÓN:/).parentElement).toHaveTextContent('OBSERVACIÓN: Incluye funda de regalo');
    const giftBadge = screen.getByText('BONIFICACIÓN / REGALO');
    expect(giftBadge).not.toHaveClass('text-emerald-700');
    expect(giftBadge).toHaveClass('text-slate-700');
  });
});
