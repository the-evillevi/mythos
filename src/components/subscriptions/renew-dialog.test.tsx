import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { DataLayerContext } from '@/lib/data/data-layer-context';
import type { DataModuleContext } from '@/lib/data/data-layer-context';
import { saveSubscriber } from '@/lib/data/subscribers.commands';
import { saveSubscription } from '@/lib/data/subscriptions.commands';
import { listRenewals, listSubscriptions } from '@/lib/data/subscriptions.queries';
import { addBillingPeriod } from '@/lib/domain/billing-period';
import { formatDateOnly, todayDateOnly } from '@/lib/domain/date-only';
import type { SubscriptionDocument } from '@/lib/local-db/monsterly-db';
import { cleanupTestDatabase, createTestDataContext } from '@/test/test-data-layer';

import { RenewDialog } from './renew-dialog';

// The real DatePicker is deliberately not mocked here: the picker was inert
// inside this dialog while a mocked <input type="date"> kept the suite green.
//
// `date` is the ISO day to click; day numbers alone are ambiguous once the grid
// shows adjacent months.
async function pickDay(label: string, date: string) {
  fireEvent.click(screen.getByLabelText(label));
  const calendar = await screen.findByRole('grid');
  const day = calendar.querySelector(`[data-day="${date}"] button`);

  if (!day) {
    throw new Error(`No day cell for ${date} in the open calendar.`);
  }

  fireEvent.click(day);
}

// The expiry warning is relative to the real clock, so these fixtures move with
// it rather than pinning a date that rots.
function daysFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);

  return formatDateOnly(date);
}

async function seedSubscription(
  context: DataModuleContext,
  overrides: Partial<Parameters<typeof saveSubscription>[1]> = {},
) {
  return saveSubscription(context, {
    billing_period: 'monthly',
    id: 'subscription-1',
    kind: 'gym',
    paid_until_date: '2026-07-20',
    start_date: '2026-07-01',
    subscriber_id: 'subscriber-1',
    ...overrides,
  });
}

function renderDialog(context: DataModuleContext, subscriptions: SubscriptionDocument[]) {
  render(
    <DataLayerContext.Provider value={context}>
      <RenewDialog subscriptions={subscriptions} />
    </DataLayerContext.Provider>,
  );
}

async function setupSingle() {
  const context = await createTestDataContext();
  await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });
  const subscription = await seedSubscription(context);
  renderDialog(context, [subscription]);
  return context;
}

describe('RenewDialog', () => {
  afterEach(async () => {
    await cleanupTestDatabase();
  });

  it('renews with the stored period and default cash method', async () => {
    const context = await setupSingle();

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar renovación' }));

    const expected = addBillingPeriod('2026-07-20', 'monthly');
    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        { id: 'subscription-1', paid_until_date: expected },
      ]);
      await expect(listRenewals(context)).resolves.toMatchObject([
        {
          new_paid_until_date: expected,
          payment_method: 'cash',
          previous_paid_until_date: '2026-07-20',
        },
      ]);
    });
  });

  it('backdates coverage, recalculates shortcuts, and saves a manual end override', async () => {
    const context = await setupSingle();

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));

    expect(screen.getByLabelText('Vigencia desde')).toHaveTextContent('20 de julio de 2026');
    expect(screen.getByLabelText('Pagado hasta')).toHaveTextContent('20 de agosto de 2026');

    // Backdate coverage; the end date follows the shortcut from the new start.
    await pickDay('Vigencia desde', '2026-07-18');
    expect(screen.getByLabelText('Pagado hasta')).toHaveTextContent('18 de agosto de 2026');

    fireEvent.change(screen.getByLabelText('Renovar por'), {
      target: { value: 'bimonthly' },
    });
    expect(screen.getByLabelText('Pagado hasta')).toHaveTextContent('18 de septiembre de 2026');

    // A manual end date wins over the recalculated one.
    await pickDay('Pagado hasta', '2026-09-25');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar renovación' }));

    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        { id: 'subscription-1', paid_until_date: '2026-09-25' },
      ]);
      await expect(listRenewals(context)).resolves.toMatchObject([
        {
          new_paid_until_date: '2026-09-25',
          previous_paid_until_date: '2026-07-20',
        },
      ]);
    });
  });

  it('rejects an end date before the selected coverage start', async () => {
    await setupSingle();

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    // Weekly keeps both dates inside July, so the end date can be dragged
    // behind the 20th coverage start without leaving the visible month.
    fireEvent.change(screen.getByLabelText('Renovar por'), { target: { value: 'weekly' } });
    await pickDay('Pagado hasta', '2026-07-19');

    expect(
      screen.getByText('La fecha de pagado hasta debe ser igual o posterior al inicio.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar renovación' })).toBeDisabled();
  });

  it('blocks a renewal that would shorten the current coverage', async () => {
    const context = await createTestDataContext();
    await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });
    const subscription = await seedSubscription(context, { paid_until_date: '2026-12-31' });
    renderDialog(context, [subscription]);

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    // A weekly period backdated to the 1st ends on the 8th, months short of
    // the coverage this member already paid for.
    fireEvent.change(screen.getByLabelText('Renovar por'), { target: { value: 'weekly' } });
    await pickDay('Vigencia desde', '2026-12-01');

    expect(
      screen.getByText(/Una renovación no puede acortar la vigencia actual/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar renovación' })).toBeDisabled();
    await expect(listSubscriptions(context)).resolves.toMatchObject([
      { paid_until_date: '2026-12-31' },
    ]);
  });

  it('warns without blocking when the renewal still ends in the past', async () => {
    const context = await createTestDataContext();
    await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });
    // Lapsed by more than a billing period, so continuing from the old end date
    // lands before today.
    const subscription = await seedSubscription(context, {
      paid_until_date: daysFromToday(-120),
    });
    renderDialog(context, [subscription]);

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));

    expect(await screen.findByText(/el miembro seguirá vencido/)).toBeInTheDocument();
    // A warning, not a block.
    expect(screen.getByRole('button', { name: 'Confirmar renovación' })).toBeEnabled();
  });

  it('moves coverage to today from the warning and clears it', async () => {
    const context = await createTestDataContext();
    await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });
    const subscription = await seedSubscription(context, {
      paid_until_date: daysFromToday(-120),
    });
    renderDialog(context, [subscription]);

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Empezar hoy' }));

    expect(screen.queryByText(/el miembro seguirá vencido/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar renovación' }));

    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        { paid_until_date: addBillingPeriod(todayDateOnly(), 'monthly') },
      ]);
    });
  });

  it('does not warn when the renewal already lands in the future', async () => {
    const context = await createTestDataContext();
    await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });
    const subscription = await seedSubscription(context, { paid_until_date: daysFromToday(30) });
    renderDialog(context, [subscription]);

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));

    expect(await screen.findByLabelText('Renovar por')).toBeInTheDocument();
    expect(screen.queryByText(/el miembro seguirá vencido/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Empezar hoy' })).not.toBeInTheDocument();
  });

  it('records the chosen payment method', async () => {
    const context = await setupSingle();

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Transferencia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar renovación' }));

    await waitFor(async () => {
      await expect(listRenewals(context)).resolves.toMatchObject([{ payment_method: 'transfer' }]);
    });
  });

  it('renews with a one-off custom period', async () => {
    const context = await setupSingle();

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    fireEvent.change(screen.getByLabelText('Renovar por'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('Días del periodo'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar renovación' }));

    const expected = addBillingPeriod('2026-07-20', 'custom', 15);
    await waitFor(async () => {
      await expect(listSubscriptions(context)).resolves.toMatchObject([
        // A custom one-off keeps the stored monthly period.
        { billing_period: 'monthly', paid_until_date: expected },
      ]);
    });
  });

  it('disables confirmation until custom days are valid', async () => {
    await setupSingle();

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    fireEvent.change(screen.getByLabelText('Renovar por'), { target: { value: 'custom' } });

    expect(screen.getByRole('button', { name: 'Confirmar renovación' })).toBeDisabled();
    expect(screen.getByText('Ingresa un número de días de al menos 1.')).toBeInTheDocument();
  });

  it('asks which subscription to renew when the member has more than one', async () => {
    const context = await createTestDataContext();
    await saveSubscriber(context, { id: 'subscriber-1', name: 'Ana Torres' });
    const gym = await seedSubscription(context, {
      id: 'subscription-1',
      paid_until_date: '2026-07-20',
    });
    const crossfit = await seedSubscription(context, {
      id: 'subscription-2',
      kind: 'crossfit',
      paid_until_date: '2026-08-15',
    });
    renderDialog(context, [gym, crossfit]);

    fireEvent.click(screen.getByRole('button', { name: 'Renovar' }));
    // Picker step: one radio per subscription, no billing form yet.
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByLabelText('Renovar por')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Pagado hasta 15 ago 2026'));

    expect(await screen.findByLabelText('Renovar por')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar renovación' }));

    const expected = addBillingPeriod('2026-08-15', 'monthly');
    await waitFor(async () => {
      const subscriptions = await listSubscriptions(context);
      expect(
        subscriptions.find((subscription) => subscription.id === 'subscription-2'),
      ).toMatchObject({ paid_until_date: expected });
      // The other subscription is untouched.
      expect(
        subscriptions.find((subscription) => subscription.id === 'subscription-1'),
      ).toMatchObject({ paid_until_date: '2026-07-20' });
    });
  });
});
