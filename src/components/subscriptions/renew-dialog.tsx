import { useState } from 'react';
import type { ReactNode } from 'react';

import { BillingPeriodSelect } from '@/components/subscriptions/billing-period-select';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import type { SaveRenewalInput } from '@/lib/data/subscriptions.commands';
import { useRecordRenewal, useRenewSubscription } from '@/lib/data/use-subscription-commands';
import { addBillingPeriod, isValidCustomDays } from '@/lib/domain/billing-period';
import { formatDateOnlyLabel, todayDateOnly } from '@/lib/domain/date-only';
import { paymentMethodLabels } from '@/lib/domain/payment-method';
import { subscriptionKindLabels } from '@/lib/domain/subscription-kind';
import {
  type BillingPeriod,
  type PaymentMethod,
  paymentMethods,
  type SubscriptionDocument,
} from '@/lib/local-db/monsterly-db';

type RenewDialogProps = {
  // Preselects a subscription and skips the picker (edit-page per-card trigger).
  defaultSubscriptionId?: string;
  // The member's non-archived subscriptions; at least one.
  subscriptions: SubscriptionDocument[];
  trigger?: ReactNode;
};

function planLabel(subscription: SubscriptionDocument) {
  return subscription.plan_name ?? subscriptionKindLabels[subscription.kind];
}

export function RenewDialog({ defaultSubscriptionId, subscriptions, trigger }: RenewDialogProps) {
  const renew = useRenewSubscription();
  const recordRenewal = useRecordRenewal();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>('monthly');
  const [customDays, setCustomDays] = useState('');
  const [coverageStartDate, setCoverageStartDate] = useState('');
  const [paidUntilDate, setPaidUntilDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [isRenewing, setIsRenewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingAudit, setPendingAudit] = useState<SaveRenewalInput | null>(null);

  const canPick = subscriptions.length > 1 && !defaultSubscriptionId;
  const selected = subscriptions.find((subscription) => subscription.id === selectedId) ?? null;

  function loadSubscription(subscription: SubscriptionDocument) {
    const nextCustomDays = subscription.custom_days?.toString() ?? '';
    const nextCoverageStartDate = subscription.paid_until_date;

    setSelectedId(subscription.id);
    setBillingPeriod(subscription.billing_period);
    setCustomDays(nextCustomDays);
    setCoverageStartDate(nextCoverageStartDate);
    setPaidUntilDate(
      calculatePaidUntilDate(nextCoverageStartDate, subscription.billing_period, nextCustomDays),
    );
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);

    if (next && !pendingAudit) {
      setError(null);
      setPaymentMethod('cash');
      const initial =
        subscriptions.find((subscription) => subscription.id === defaultSubscriptionId) ??
        (subscriptions.length === 1 ? subscriptions[0] : null);

      if (initial) {
        loadSubscription(initial);
      } else {
        setSelectedId(null);
      }
    }
  }

  const customDayCount = billingPeriod === 'custom' ? Number(customDays) : undefined;
  const needsCustomDays = billingPeriod === 'custom' && !isValidCustomDays(customDayCount);
  const hasInvalidDateRange =
    !coverageStartDate || !paidUntilDate || paidUntilDate < coverageStartDate;
  // Renewals only extend coverage; an earlier end date would drop days the
  // member already paid for. Editing the subscription is the way to shorten.
  const shortensCoverage = Boolean(
    selected && paidUntilDate && paidUntilDate < selected.paid_until_date,
  );
  // Seeding coverage from the old end date is right for a recently lapsed
  // member — that is the whole point of backdating. But once the gap exceeds a
  // billing period the renewal lands in the past and leaves them Vencido.
  const endsInThePast = Boolean(paidUntilDate) && paidUntilDate < todayDateOnly();

  function handleBillingPeriodChange(nextBillingPeriod: BillingPeriod) {
    setBillingPeriod(nextBillingPeriod);
    setPaidUntilDate(calculatePaidUntilDate(coverageStartDate, nextBillingPeriod, customDays));
  }

  function handleCustomDaysChange(nextCustomDays: string) {
    setCustomDays(nextCustomDays);
    setPaidUntilDate(calculatePaidUntilDate(coverageStartDate, billingPeriod, nextCustomDays));
  }

  function handleCoverageStartChange(nextCoverageStartDate: string) {
    setCoverageStartDate(nextCoverageStartDate);
    setPaidUntilDate(calculatePaidUntilDate(nextCoverageStartDate, billingPeriod, customDays));
  }

  async function handleConfirm() {
    if (!selected || needsCustomDays || hasInvalidDateRange || shortensCoverage) {
      return;
    }

    setError(null);
    setIsRenewing(true);

    try {
      const result = await renew({
        coverage_start_date: coverageStartDate,
        new_paid_until_date: paidUntilDate,
        payment_method: paymentMethod,
        subscription_id: selected.id,
      });

      if (result.status === 'audit-pending') {
        setPendingAudit(result.pendingRenewal);
        setError(
          'La membresía se renovó, pero falta registrar el método de pago. Reintenta el registro sin volver a renovar.',
        );
        return;
      }

      handleOpenChange(false);
    } catch (renewError) {
      console.error('Failed to renew the subscription.', renewError);
      setError('No se pudo renovar. Intenta de nuevo.');
    } finally {
      setIsRenewing(false);
    }
  }

  async function handleAuditRetry() {
    if (!pendingAudit) {
      return;
    }

    setError(null);
    setIsRenewing(true);

    try {
      await recordRenewal(pendingAudit);
      setPendingAudit(null);
      handleOpenChange(false);
    } catch (auditError) {
      console.error('Failed to retry the renewal audit entry.', auditError);
      setError('La membresía ya está renovada, pero el registro del pago sigue pendiente.');
    } finally {
      setIsRenewing(false);
    }
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" type="button">
            Renovar
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Renovar membresía</DialogTitle>
          <DialogDescription>Extiende la vigencia y registra cómo se pagó.</DialogDescription>
        </DialogHeader>

        {!selected ? (
          <div className="grid gap-2" role="radiogroup" aria-label="Elige la suscripción">
            <p className="text-sm text-muted-foreground">Elige la suscripción a renovar.</p>
            {subscriptions.map((subscription) => (
              <button
                aria-checked={false}
                className="flex items-center justify-between rounded-md border p-3 text-left text-sm hover:bg-secondary"
                key={subscription.id}
                onClick={() => loadSubscription(subscription)}
                role="radio"
                type="button"
              >
                <span className="font-medium text-foreground">{planLabel(subscription)}</span>
                <span className="text-muted-foreground">
                  Pagado hasta {formatDateOnlyLabel(subscription.paid_until_date)}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid gap-4">
            {canPick ? (
              <button
                className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline"
                onClick={() => setSelectedId(null)}
                type="button"
              >
                ← Cambiar suscripción
              </button>
            ) : null}

            <p className="text-sm text-muted-foreground">
              {planLabel(selected)} · Pagado hasta{' '}
              <time className="text-foreground" dateTime={selected.paid_until_date}>
                {formatDateOnlyLabel(selected.paid_until_date)}
              </time>
            </p>

            <Field>
              <FieldLabel htmlFor="renew-period">Renovar por</FieldLabel>
              <BillingPeriodSelect
                id="renew-period"
                onChange={(event) => handleBillingPeriodChange(event.target.value as BillingPeriod)}
                value={billingPeriod}
              />
            </Field>

            {billingPeriod === 'custom' ? (
              <Field>
                <FieldLabel htmlFor="renew-custom-days">Días del periodo</FieldLabel>
                <Input
                  id="renew-custom-days"
                  inputMode="numeric"
                  min={1}
                  onChange={(event) => handleCustomDaysChange(event.target.value)}
                  type="number"
                  value={customDays}
                />
              </Field>
            ) : null}

            <Field>
              <FieldLabel htmlFor="renew-coverage-start">Vigencia desde</FieldLabel>
              <DatePicker
                aria-invalid={hasInvalidDateRange}
                id="renew-coverage-start"
                onChange={handleCoverageStartChange}
                value={coverageStartDate}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="renew-paid-until">Pagado hasta</FieldLabel>
              <DatePicker
                aria-invalid={hasInvalidDateRange}
                id="renew-paid-until"
                onChange={setPaidUntilDate}
                value={paidUntilDate}
              />
              {paidUntilDate && coverageStartDate && paidUntilDate < coverageStartDate ? (
                <FieldError>
                  La fecha de pagado hasta debe ser igual o posterior al inicio.
                </FieldError>
              ) : null}
              {!hasInvalidDateRange && shortensCoverage && selected ? (
                <FieldError>
                  Una renovación no puede acortar la vigencia actual (
                  {formatDateOnlyLabel(selected.paid_until_date)}).
                </FieldError>
              ) : null}
              {!hasInvalidDateRange && !shortensCoverage && endsInThePast ? (
                // A warning, not a block: backdating this far is a legitimate
                // correction, so the operator decides.
                <div className="grid justify-items-start gap-2" role="status">
                  <p className="text-sm text-muted-foreground">
                    Esta renovación termina el {formatDateOnlyLabel(paidUntilDate)}, así que el
                    miembro seguirá vencido.
                  </p>
                  <Button
                    onClick={() => handleCoverageStartChange(todayDateOnly())}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Empezar hoy
                  </Button>
                </div>
              ) : null}
            </Field>

            <Field>
              <FieldLabel>Método de pago</FieldLabel>
              <div aria-label="Método de pago" className="grid grid-cols-3 gap-2" role="radiogroup">
                {paymentMethods.map((method) => (
                  <Button
                    aria-checked={paymentMethod === method}
                    key={method}
                    onClick={() => setPaymentMethod(method)}
                    role="radio"
                    size="sm"
                    type="button"
                    variant={paymentMethod === method ? 'default' : 'outline'}
                  >
                    {paymentMethodLabels[method]}
                  </Button>
                ))}
              </div>
            </Field>

            {needsCustomDays ? (
              <p className="text-sm text-muted-foreground">
                Ingresa un número de días de al menos 1.
              </p>
            ) : null}

            <FieldError>{error}</FieldError>
          </div>
        )}

        <DialogFooter>
          {pendingAudit ? (
            <Button disabled={isRenewing} onClick={handleAuditRetry} type="button">
              Reintentar registro
            </Button>
          ) : (
            <Button
              disabled={
                !selected ||
                isRenewing ||
                needsCustomDays ||
                hasInvalidDateRange ||
                shortensCoverage
              }
              onClick={handleConfirm}
              type="button"
            >
              Confirmar renovación
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function calculatePaidUntilDate(
  coverageStartDate: string,
  billingPeriod: BillingPeriod,
  customDays: string,
) {
  if (!coverageStartDate) {
    return '';
  }

  try {
    return addBillingPeriod(
      coverageStartDate,
      billingPeriod,
      billingPeriod === 'custom' ? Number(customDays) : undefined,
    );
  } catch {
    return '';
  }
}
