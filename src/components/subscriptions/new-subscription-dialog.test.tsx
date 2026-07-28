import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { DataLayerContext } from '@/lib/data/data-layer-context';
import { saveSubscriber } from '@/lib/data/subscribers.commands';
import { listSubscriptions } from '@/lib/data/subscriptions.queries';
import { addBillingPeriod } from '@/lib/domain/billing-period';
import { todayDateOnly } from '@/lib/domain/date-only';
import { cleanupTestDatabase, createTestDataContext } from '@/test/test-data-layer';

import { NewSubscriptionDialog } from './new-subscription-dialog';

type TestContext = Awaited<ReturnType<typeof createTestDataContext>>;

async function insertPlan(
  context: TestContext,
  plan: {
    active?: boolean;
    facility_access: ('dragonz' | 'monsters')[];
    id: string;
    name: string;
    price: number;
  },
) {
  const now = new Date().toISOString();

  await context.db.plans.insert({
    _deleted: false,
    _modified: now,
    active: plan.active ?? true,
    created_at: now,
    facility_access: plan.facility_access,
    id: plan.id,
    name: plan.name,
    organization_id: context.activeOrganizationId,
    price: plan.price,
    updated_at: now,
    weekly_visit_limit: null,
  });
}

async function seedPlans(context: TestContext) {
  await insertPlan(context, {
    facility_access: ['dragonz'],
    id: 'plan-gimnasio',
    name: 'Gimnasio',
    price: 300,
  });
  await insertPlan(context, {
    facility_access: ['dragonz', 'monsters'],
    id: 'plan-combo',
    name: 'Combo',
    price: 600,
  });
}

async function renderDialog(context: TestContext) {
  await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });

  render(
    <DataLayerContext.Provider value={context}>
      <NewSubscriptionDialog subscriberId="subscriber-1" />
    </DataLayerContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Agregar suscripción' }));
}

describe('NewSubscriptionDialog', () => {
  afterEach(async () => {
    await cleanupTestDatabase();
  });

  it('saves a plan subscription with the snapshot and suggested monthly dates', async () => {
    const context = await createTestDataContext();
    await seedPlans(context);
    await renderDialog(context);

    fireEvent.change(await screen.findByLabelText('Plan'), { target: { value: 'plan-combo' } });
    expect(screen.getByText('Acceso: Gym + CrossFit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    const today = todayDateOnly();
    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        {
          billing_period: 'monthly',
          kind: 'crossfit',
          paid_until_date: addBillingPeriod(today, 'monthly'),
          plan_id: 'plan-combo',
          plan_name: 'Combo',
          price: 600,
          start_date: today,
          subscriber_id: 'subscriber-1',
        },
      ]);
    });
  });

  it('derives the deprecated gym kind for Dragonz-only plans', async () => {
    const context = await createTestDataContext();
    await seedPlans(context);
    await renderDialog(context);

    fireEvent.change(await screen.findByLabelText('Plan'), { target: { value: 'plan-gimnasio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        { kind: 'gym', plan_name: 'Gimnasio', price: 300 },
      ]);
    });
  });

  it('requires choosing a plan before saving', async () => {
    const context = await createTestDataContext();
    await seedPlans(context);
    await renderDialog(context);

    fireEvent.click(await screen.findByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Selecciona un plan.')).toBeInTheDocument();
    await expect(listSubscriptions(context)).resolves.toEqual([]);
  });

  it('offers only active catalog plans', async () => {
    const context = await createTestDataContext();
    await seedPlans(context);
    await insertPlan(context, {
      active: false,
      facility_access: ['monsters'],
      id: 'plan-programacion',
      name: 'Programación',
      price: 500,
    });
    await renderDialog(context);

    await screen.findByLabelText('Plan');
    expect(screen.getByRole('option', { name: 'Combo — $600' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Programación/ })).not.toBeInTheDocument();
  });

  it('explains when the organization has no plans configured', async () => {
    const context = await createTestDataContext();
    await renderDialog(context);

    expect(
      await screen.findByText('No hay planes configurados para esta organización.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
  });
});
