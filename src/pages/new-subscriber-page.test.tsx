import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DataLayerContext, type DataLayerContextValue } from '@/lib/data/data-layer-context';
import { listSubscribers } from '@/lib/data/subscribers.queries';
import { listSubscriptions } from '@/lib/data/subscriptions.queries';
import { addBillingPeriod } from '@/lib/domain/billing-period';
import { todayDateOnly } from '@/lib/domain/date-only';
import { cleanupTestDatabase, createTestDataContext } from '@/test/test-data-layer';

import { NewSubscriberPage } from './new-subscriber-page';

function renderPage(value: DataLayerContextValue) {
  render(
    <DataLayerContext.Provider value={value}>
      <MemoryRouter initialEntries={['/subscribers/new']}>
        <Routes>
          <Route path="/subscribers" element={<p>subscribers-list</p>} />
          <Route path="/subscribers/new" element={<NewSubscriberPage />} />
          <Route path="/subscribers/:slug/edit" element={<p>subscriber-detail</p>} />
        </Routes>
      </MemoryRouter>
    </DataLayerContext.Provider>,
  );
}

async function renderNewSubscriberPage() {
  const context = await createTestDataContext();
  renderPage(context);

  return context;
}

async function seedPlans(context: Awaited<ReturnType<typeof createTestDataContext>>) {
  const now = new Date().toISOString();
  const base = {
    _deleted: false,
    _modified: now,
    created_at: now,
    facility_access: ['dragonz'] as const,
    organization_id: context.activeOrganizationId,
    updated_at: now,
    weekly_visit_limit: null,
  };

  await Promise.all([
    context.db.plans.insert({
      ...base,
      active: true,
      id: 'plan-gimnasio',
      name: 'Gimnasio',
      price: 300,
    }),
    context.db.plans.insert({
      ...base,
      active: false,
      id: 'plan-inactivo',
      name: 'Plan inactivo',
      price: 200,
    }),
  ]);
}

describe('NewSubscriberPage', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanupTestDatabase();
  });

  it('requires a name and saves nothing without one', async () => {
    const context = await renderNewSubscriberPage();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('El nombre es obligatorio.')).toBeInTheDocument();
    await expect(listSubscribers(context)).resolves.toEqual([]);
  });

  it('saves a subscriber and navigates directly to its detail view', async () => {
    const context = await renderNewSubscriberPage();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana Torres' } });
    fireEvent.change(screen.getByLabelText('Género'), { target: { value: 'female' } });
    fireEvent.change(screen.getByLabelText('Teléfono (opcional)'), {
      target: { value: '+52 55 0000 0001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('subscriber-detail')).toBeInTheDocument();
    await expect(listSubscribers(context)).resolves.toMatchObject([
      { gender: 'female', name: 'Ana Torres', phone_number: '+52 55 0000 0001' },
    ]);
    await expect(listSubscriptions(context)).resolves.toEqual([]);
  });

  it('rejects incomplete phone numbers and saves nothing', async () => {
    const context = await renderNewSubscriberPage();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Levi Carbellido' } });
    fireEvent.change(screen.getByLabelText('Teléfono (opcional)'), {
      target: { value: '55 7207' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('Ingresa un teléfono válido de al menos 10 dígitos.'),
    ).toBeInTheDocument();
    await expect(listSubscribers(context)).resolves.toEqual([]);
  });

  it('offers only active plans and creates the initial subscription in the same save', async () => {
    const context = await createTestDataContext();
    await seedPlans(context);
    renderPage(context);

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Luis Vega' } });
    const checkbox = await screen.findByLabelText(/Agregar suscripción inicial/);
    await waitFor(() => expect(checkbox).toBeEnabled());
    fireEvent.click(checkbox);

    expect(screen.getByRole('option', { name: 'Gimnasio — $300' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Plan inactivo/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Plan'), { target: { value: 'plan-gimnasio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('subscriber-detail')).toBeInTheDocument();
    const [subscriber] = await listSubscribers(context);
    const today = todayDateOnly();
    await expect(listSubscriptions(context)).resolves.toMatchObject([
      {
        billing_period: 'monthly',
        paid_until_date: addBillingPeriod(today, 'monthly'),
        plan_id: 'plan-gimnasio',
        start_date: today,
        subscriber_id: subscriber.id,
      },
    ]);
  });

  it('preserves the subscriber and retries only the failed initial subscription', async () => {
    const context = await createTestDataContext();
    await seedPlans(context);
    const insert = context.db.subscriptions.insert.bind(context.db.subscriptions);
    vi.spyOn(context.db.subscriptions, 'insert')
      .mockRejectedValueOnce(new Error('simulated subscription failure'))
      .mockImplementation((document) => insert(document));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderPage(context);

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'María Soto' } });
    const checkbox = await screen.findByLabelText(/Agregar suscripción inicial/);
    await waitFor(() => expect(checkbox).toBeEnabled());
    fireEvent.click(checkbox);
    fireEvent.change(screen.getByLabelText('Plan'), { target: { value: 'plan-gimnasio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('Suscriptor guardado; suscripción pendiente'),
    ).toBeInTheDocument();
    await expect(listSubscribers(context)).resolves.toHaveLength(1);
    await expect(listSubscriptions(context)).resolves.toEqual([]);
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar suscripción' }));

    expect(await screen.findByText('subscriber-detail')).toBeInTheDocument();
    await waitFor(async () => {
      await expect(listSubscribers(context)).resolves.toHaveLength(1);
      await expect(listSubscriptions(context)).resolves.toHaveLength(1);
    });
  });

  it('explains when no active plans exist and keeps subscriber-only creation available', async () => {
    await renderNewSubscriberPage();

    expect(
      await screen.findByText(
        'No hay planes activos. Puedes guardar al suscriptor sin una suscripción.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Agregar suscripción inicial/)).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Sin Plan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('subscriber-detail')).toBeInTheDocument();
  });

  it('shows a save error when the database is not ready', async () => {
    renderPage({ activeOrganizationId: 'organization-1', db: null });

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana Torres' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(
      await screen.findByText('No se pudo guardar el suscriptor. Intenta de nuevo.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled();
  });
});
