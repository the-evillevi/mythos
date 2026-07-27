import { zodResolver } from '@hookform/resolvers/zod';
import { type ReactNode, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup } from '@/components/ui/field';
import { addBillingPeriod } from '@/lib/domain/billing-period';
import { todayDateOnly } from '@/lib/domain/date-only';
import type { PlanDocument } from '@/lib/local-db/monsterly-db';

import { PlanSubscriptionFields } from './plan-subscription-fields';

const planSubscriptionFormSchema = z
  .object({
    paid_until_date: z.string().min(1, 'Selecciona la fecha de pagado hasta.'),
    plan_id: z.string().min(1, 'Selecciona un plan.'),
    start_date: z.string().min(1, 'Selecciona la fecha de inicio.'),
  })
  .superRefine((values, context) => {
    if (values.start_date && values.paid_until_date && values.paid_until_date < values.start_date) {
      context.addIssue({
        code: 'custom',
        message: 'La fecha de pagado hasta debe ser igual o posterior al inicio.',
        path: ['paid_until_date'],
      });
    }
  });

type PlanSubscriptionFormSchema = z.infer<typeof planSubscriptionFormSchema>;

export type PlanSubscriptionFormValues = {
  paid_until_date: string;
  plan_id: string;
  start_date: string;
};

type PlanSubscriptionFormProps = {
  footer?: ReactNode;
  // Omitted inside a dialog, which supplies its own close affordance.
  onCancel?: () => void;
  onSubmit: (values: PlanSubscriptionFormValues) => Promise<void>;
  plans: PlanDocument[];
  submitLabel: string;
};

export function PlanSubscriptionForm({
  footer,
  onCancel,
  onSubmit,
  plans,
  submitLabel,
}: PlanSubscriptionFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<PlanSubscriptionFormSchema>({
    defaultValues: {
      paid_until_date: addBillingPeriod(todayDateOnly(), 'monthly'),
      plan_id: '',
      start_date: todayDateOnly(),
    },
    resolver: zodResolver(planSubscriptionFormSchema),
  });
  const { errors, isSubmitting } = form.formState;
  const startDate = form.watch('start_date');
  const values = form.watch();

  useEffect(() => {
    if (form.formState.dirtyFields.paid_until_date || !startDate) {
      return;
    }

    // Every catalog plan is a mensualidad: suggest one month from the start.
    form.setValue('paid_until_date', addBillingPeriod(startDate, 'monthly'));
  }, [form, startDate]);

  async function handleSubmit(values: PlanSubscriptionFormSchema) {
    setSubmitError(null);

    try {
      await onSubmit(values);
    } catch (error) {
      console.error('Failed to save the subscription.', error);
      setSubmitError('No se pudieron guardar los cambios. Intenta de nuevo.');
    }
  }

  return (
    <form className="w-full max-w-sm" noValidate onSubmit={form.handleSubmit(handleSubmit)}>
      <FieldGroup>
        <PlanSubscriptionFields
          errors={{
            paid_until_date: errors.paid_until_date?.message,
            plan_id: errors.plan_id?.message,
            start_date: errors.start_date?.message,
          }}
          onChange={(field, value) =>
            form.setValue(field, value, { shouldDirty: true, shouldValidate: true })
          }
          plans={plans}
          values={values}
        />
        <FieldError>{submitError}</FieldError>
        <Field orientation="horizontal">
          {onCancel ? (
            <Button onClick={onCancel} type="button" variant="destructive">
              Cancelar
            </Button>
          ) : null}
          <Button disabled={isSubmitting} type="submit">
            {submitLabel}
          </Button>
        </Field>
        {footer}
      </FieldGroup>
    </form>
  );
}
