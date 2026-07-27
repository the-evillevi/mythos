import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';

import {
  PlanSubscriptionFields,
  type PlanSubscriptionFieldValues,
} from '@/components/subscriptions/plan-subscription-fields';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { addBillingPeriod } from '@/lib/domain/billing-period';
import { todayDateOnly } from '@/lib/domain/date-only';
import { isValidPhoneNumber } from '@/lib/domain/phone-number';
import {
  type PlanDocument,
  type SubscriberGender,
  subscriberGenders,
} from '@/lib/local-db/monsterly-db';

import type { SubscriberFormValues } from './subscriber-form';

const newSubscriberFormSchema = z
  .object({
    add_initial_subscription: z.boolean(),
    gender: z.enum(subscriberGenders),
    maternal_last_name: z.string().trim(),
    name: z.string().trim().min(1, 'El nombre es obligatorio.'),
    paid_until_date: z.string(),
    paternal_last_name: z.string().trim(),
    phone_number: z.union([
      z.literal(''),
      z.string().refine(isValidPhoneNumber, 'Ingresa un teléfono válido de al menos 10 dígitos.'),
    ]),
    plan_id: z.string(),
    start_date: z.string(),
  })
  .superRefine((values, context) => {
    if (!values.add_initial_subscription) {
      return;
    }

    if (!values.plan_id) {
      context.addIssue({
        code: 'custom',
        message: 'Selecciona un plan.',
        path: ['plan_id'],
      });
    }

    if (!values.start_date) {
      context.addIssue({
        code: 'custom',
        message: 'Selecciona la fecha de inicio.',
        path: ['start_date'],
      });
    }

    if (!values.paid_until_date) {
      context.addIssue({
        code: 'custom',
        message: 'Selecciona la fecha de pagado hasta.',
        path: ['paid_until_date'],
      });
    } else if (values.start_date && values.paid_until_date < values.start_date) {
      context.addIssue({
        code: 'custom',
        message: 'La fecha de pagado hasta debe ser igual o posterior al inicio.',
        path: ['paid_until_date'],
      });
    }
  });

type NewSubscriberFormSchema = z.infer<typeof newSubscriberFormSchema>;

export type NewSubscriberFormValues = SubscriberFormValues & {
  initial_subscription?: PlanSubscriptionFieldValues;
};

type NewSubscriberFormProps = {
  isLoadingPlans: boolean;
  onSubmit: (values: NewSubscriberFormValues) => Promise<void>;
  plans: PlanDocument[];
};

const genderLabels: Record<SubscriberGender, string> = {
  female: 'Femenino',
  male: 'Masculino',
  non_binary: 'No binario',
  unspecified: 'Prefiero no decir',
};

export function NewSubscriberForm({ isLoadingPlans, onSubmit, plans }: NewSubscriberFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const today = todayDateOnly();
  const form = useForm<NewSubscriberFormSchema>({
    defaultValues: {
      add_initial_subscription: false,
      gender: 'unspecified',
      maternal_last_name: '',
      name: '',
      paid_until_date: addBillingPeriod(today, 'monthly'),
      paternal_last_name: '',
      phone_number: '',
      plan_id: '',
      start_date: today,
    },
    resolver: zodResolver(newSubscriberFormSchema),
  });
  const { errors, isSubmitting } = form.formState;
  const addInitialSubscription = form.watch('add_initial_subscription');
  const subscriptionValues: PlanSubscriptionFieldValues = {
    paid_until_date: form.watch('paid_until_date'),
    plan_id: form.watch('plan_id'),
    start_date: form.watch('start_date'),
  };

  function handleSubscriptionChange(field: keyof PlanSubscriptionFieldValues, value: string) {
    form.setValue(field, value, { shouldDirty: true, shouldValidate: true });

    if (field === 'start_date' && !form.formState.dirtyFields.paid_until_date && value) {
      form.setValue('paid_until_date', addBillingPeriod(value, 'monthly'), {
        shouldValidate: true,
      });
    }
  }

  async function handleSubmit(values: NewSubscriberFormSchema) {
    setSubmitError(null);

    if (
      values.add_initial_subscription &&
      (isLoadingPlans || !plans.some((plan) => plan.id === values.plan_id))
    ) {
      form.setError('plan_id', { message: 'Selecciona un plan activo.' });
      return;
    }

    try {
      await onSubmit({
        gender: values.gender,
        initial_subscription: values.add_initial_subscription
          ? {
              paid_until_date: values.paid_until_date,
              plan_id: values.plan_id,
              start_date: values.start_date,
            }
          : undefined,
        maternal_last_name: values.maternal_last_name || undefined,
        name: values.name,
        paternal_last_name: values.paternal_last_name || undefined,
        phone_number: values.phone_number || undefined,
      });
    } catch (error) {
      console.error('Failed to save the subscriber.', error);
      setSubmitError('No se pudo guardar el suscriptor. Intenta de nuevo.');
    }
  }

  return (
    <form className="w-full max-w-sm" noValidate onSubmit={form.handleSubmit(handleSubmit)}>
      <FieldGroup>
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="subscriber-name">Nombre</FieldLabel>
          <Input
            aria-invalid={errors.name ? true : undefined}
            id="subscriber-name"
            type="text"
            {...form.register('name')}
          />
          <FieldError>{errors.name?.message}</FieldError>
        </Field>
        <Field data-invalid={errors.paternal_last_name ? true : undefined}>
          <FieldLabel htmlFor="subscriber-paternal-last-name">
            Apellido paterno (opcional)
          </FieldLabel>
          <Input
            aria-invalid={errors.paternal_last_name ? true : undefined}
            id="subscriber-paternal-last-name"
            type="text"
            {...form.register('paternal_last_name')}
          />
          <FieldError>{errors.paternal_last_name?.message}</FieldError>
        </Field>
        <Field data-invalid={errors.maternal_last_name ? true : undefined}>
          <FieldLabel htmlFor="subscriber-maternal-last-name">
            Apellido materno (opcional)
          </FieldLabel>
          <Input
            aria-invalid={errors.maternal_last_name ? true : undefined}
            id="subscriber-maternal-last-name"
            type="text"
            {...form.register('maternal_last_name')}
          />
          <FieldError>{errors.maternal_last_name?.message}</FieldError>
        </Field>
        <Field data-invalid={errors.gender ? true : undefined}>
          <FieldLabel htmlFor="subscriber-gender">Género</FieldLabel>
          <Select id="subscriber-gender" {...form.register('gender')}>
            {subscriberGenders.map((gender) => (
              <option key={gender} value={gender}>
                {genderLabels[gender]}
              </option>
            ))}
          </Select>
          <FieldError>{errors.gender?.message}</FieldError>
        </Field>
        <Field data-invalid={errors.phone_number ? true : undefined}>
          <FieldLabel htmlFor="subscriber-phone">Teléfono (opcional)</FieldLabel>
          <Input
            aria-invalid={errors.phone_number ? true : undefined}
            autoComplete="tel"
            id="subscriber-phone"
            inputMode="tel"
            type="tel"
            {...form.register('phone_number')}
          />
          <FieldError>{errors.phone_number?.message}</FieldError>
        </Field>

        <Field className="rounded-lg border p-4">
          <label
            className="flex items-start gap-3 text-sm font-medium"
            htmlFor="initial-subscription"
          >
            <input
              className="mt-0.5 size-4 accent-primary"
              disabled={isLoadingPlans || plans.length === 0}
              id="initial-subscription"
              type="checkbox"
              {...form.register('add_initial_subscription')}
            />
            <span>
              Agregar suscripción inicial
              <span className="mt-1 block font-normal text-muted-foreground">
                Guarda al miembro y su primera membresía con una sola confirmación.
              </span>
            </span>
          </label>
          {isLoadingPlans ? (
            <p className="mt-3 text-sm text-muted-foreground">Cargando planes...</p>
          ) : null}
          {!isLoadingPlans && plans.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No hay planes activos. Puedes guardar al suscriptor sin una suscripción.
            </p>
          ) : null}
        </Field>

        {addInitialSubscription ? (
          <PlanSubscriptionFields
            errors={{
              paid_until_date: errors.paid_until_date?.message,
              plan_id: errors.plan_id?.message,
              start_date: errors.start_date?.message,
            }}
            idPrefix="initial-subscription"
            onChange={handleSubscriptionChange}
            plans={plans}
            values={subscriptionValues}
          />
        ) : null}

        <FieldError>{submitError}</FieldError>
        <Field orientation="horizontal">
          <Button asChild variant="outline">
            <Link to="/subscribers">Cancelar</Link>
          </Button>
          <Button disabled={isSubmitting} type="submit">
            Guardar
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}
