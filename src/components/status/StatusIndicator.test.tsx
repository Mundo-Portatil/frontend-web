import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { StatusIndicator } from './StatusIndicator';

it('keeps meaningful status text and a decorative dot without a colored pill', () => {
  const view = render(<StatusIndicator tone="success">Activo</StatusIndicator>);
  const status = screen.getByText('Activo');
  expect(status).toHaveClass('text-slate-700');
  expect(status.className).not.toMatch(/bg-|ring-|border-/);
  expect(status.querySelector('[aria-hidden="true"]')).toHaveClass('bg-emerald-600');
  view.rerender(<StatusIndicator tone="neutral">Inactivo</StatusIndicator>);
  expect(screen.getByText('Inactivo')).toBeInTheDocument();
});
