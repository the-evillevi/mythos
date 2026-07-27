import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { DataLayerContext } from '@/lib/data/data-layer-context';
import type { DataModuleContext } from '@/lib/data/data-layer-context';
import { saveSubscriber } from '@/lib/data/subscribers.commands';
import { saveSubscription } from '@/lib/data/subscriptions.commands';
import { listSubscriptions } from '@/lib/data/subscriptions.queries';
import { cleanupTestDatabase, createTestDataContext } from '@/test/test-data-layer';

import { EditSubscriptionDialog } from './edit-subscription-dialog';

async function setup(overrides: Partial<Parameters<typeof saveSubscription>[1]> = {}) {
  const context = await createTestDataContext();
  await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });

  if (overrides.plan_id) {
    const now = new Date().toISOString();
    await context.db.plans.insert({
      _deleted: false,
      _modified: now,
      active: true,
      created_at: now,
      facility_access: ['dragonz'],
      id: overrides.plan_id,
      name: 'Gimnasio',
      organization_id: context.activeOrganizationId,
      price: 300,
      updated_at: now,
      weekly_visit_limit: null,
    });
  }

  const subscription = await saveSubscription(context, {
    billing_period: 'weekly',
    id: 'subscription-1',
    kind: 'crossfit',
    paid_until_date: '2026-07-11',
    start_date: '2026-07-04',
    subscriber_id: 'subscriber-1',
    ...overrides,
  });

  render(
    <DataLayerContext.Provider value={context as DataModuleContext}>
      <EditSubscriptionDialog subscriberId="subscriber-1" subscription={subscription} />
    </DataLayerContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

  return context;
}

describe('EditSubscriptionDialog', () => {
  afterEach(async () => {
    await cleanupTestDatabase();
  });

  it('prefills the form with the stored subscription', async () => {
    await setup();

    expect(await screen.findByLabelText('Tipo')).toHaveValue('crossfit');
    expect(screen.getByLabelText('Periodo')).toHaveValue('weekly');
    expect(screen.queryByText('Selecciona una fecha')).not.toBeInTheDocument();
  });

  it('persists type and billing period changes and closes', async () => {
    const context = await setup();

    fireEvent.change(await screen.findByLabelText('Tipo'), { target: { value: 'gym' } });
    fireEvent.change(screen.getByLabelText('Periodo'), { target: { value: 'monthly' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        {
          billing_period: 'monthly',
          id: 'subscription-1',
          kind: 'gym',
          // Dates stay untouched unless the user changes them explicitly.
          paid_until_date: '2026-07-11',
          start_date: '2026-07-04',
        },
      ]);
    });
  });

  it('stores the day count when switching to a custom period', async () => {
    const context = await setup();

    fireEvent.change(await screen.findByLabelText('Periodo'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('Días del periodo'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        { billing_period: 'custom', custom_days: 20 },
      ]);
    });
  });

  it('hides the kind field for plan-based subscriptions', async () => {
    await setup({ plan_id: 'plan-gimnasio' });

    expect(await screen.findByLabelText('Periodo')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tipo')).not.toBeInTheDocument();
  });

  it('archives the subscription after an explicit confirmation', async () => {
    const context = await setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Archivar suscripción' }));
    expect(screen.getByText('¿Archivar esta suscripción?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toEqual([]);
    });
  });

  it('keeps the subscription when the archive confirmation is cancelled', async () => {
    const context = await setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Archivar suscripción' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.getByRole('button', { name: 'Archivar suscripción' })).toBeInTheDocument();
    await expect(listSubscriptions(context)).resolves.toMatchObject([{ id: 'subscription-1' }]);
  });
});
