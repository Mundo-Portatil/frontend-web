import { lazy } from 'react';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DeferredRoute } from './DeferredRoute';

it('offers recovery if a route chunk cannot be downloaded and preserves surrounding navigation', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  const FailedPage = lazy(() => Promise.reject(new Error('download failed')));
  try {
    render(<><nav>Menú principal</nav><DeferredRoute><FailedPage /></DeferredRoute></>);
    expect(await screen.findByRole('button', { name: 'Recargar página' })).toBeInTheDocument();
    expect(screen.getByText('Menú principal')).toBeInTheDocument();
    expect(screen.queryByText('download failed')).not.toBeInTheDocument();
  } finally { consoleError.mockRestore(); }
});
