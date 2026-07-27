import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { CheckInDialogProvider } from '@/components/check-ins/check-in-dialog-provider';
import { DataLayerContext } from '@/lib/data/data-layer-context';
import { cleanupTestDatabase, createTestDataContext } from '@/test/test-data-layer';

import { DashboardPage } from './dashboard-page';

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

describe('DashboardPage', () => {
  afterEach(async () => {
    await cleanupTestDatabase();
  });

  it('offers both front-desk actions and opens check-in without navigating', async () => {
    const context = await createTestDataContext();

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <DataLayerContext.Provider value={context}>
          <CheckInDialogProvider>
            <LocationProbe />
            <DashboardPage />
          </CheckInDialogProvider>
        </DataLayerContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Registrar visita' })).toHaveAttribute(
      'href',
      '/day-visits',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Check-in' }));

    expect(await screen.findByRole('heading', { name: 'Registrar entrada' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/dashboard');
  });
});
