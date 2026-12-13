import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LabelPreviewDialog } from './LabelPreviewDialog';

const callbacks = { onClose: vi.fn(), onPrint: vi.fn() };

it.each([
  ['62', '29', '248', '116'],
  ['90', '29', '360', '116'],
])('shows the whole %s × %s mm sheet at responsive screen dimensions', (width, height, displayWidth, displayHeight) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"></svg>`;
  render(<LabelPreviewDialog sheets={[svg]} labels={[{ title: 'Lenovo', barcodeValue: 'LEN-01' }]} {...callbacks} />);

  const preview = screen.getByRole('img', { name: 'Etiqueta 1: Lenovo, LEN-01' });
  expect(preview).toHaveAttribute('width', displayWidth);
  expect(preview).toHaveAttribute('height', displayHeight);
  expect(preview).toHaveClass('h-auto', 'w-auto', 'max-w-full', 'max-h-[60dvh]');
  expect(screen.getByText(`1 etiqueta · 1 página (${width} × ${height} mm en un solo lote)`)).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Vista previa de etiquetas' })).toBeInTheDocument();
});
