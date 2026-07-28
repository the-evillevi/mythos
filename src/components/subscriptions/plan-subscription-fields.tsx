import { DatePicker } from '@/components/ui/date-picker';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { planFacilityLabels } from '@/lib/domain/plan-facilities';
import type { PlanDocument } from '@/lib/local-db/monsterly-db';

export type PlanSubscriptionFieldValues = {
  paid_until_date: string;
  plan_id: string;
  start_date: string;
};

type PlanSubscriptionFieldsProps = {
  errors?: Partial<Record<keyof PlanSubscriptionFieldValues, string>>;
  idPrefix?: string;
  onChange: (field: keyof PlanSubscriptionFieldValues, value: string) => void;
  plans: PlanDocument[];
  values: PlanSubscriptionFieldValues;
};

function describePlanAccess(plan: PlanDocument) {
  const access = plan.facility_access.map((facility) => planFacilityLabels[facility]).join(' + ');
  const limit = plan.weekly_visit_limit ? ` · ${plan.weekly_visit_limit} visitas por semana` : '';

  return `Acceso: ${access}${limit}`;
}

export function PlanSubscriptionFields({
  errors = {},
  idPrefix = 'subscription',
  onChange,
  plans,
  values,
}: PlanSubscriptionFieldsProps) {
  const selectedPlan = plans.find((plan) => plan.id === values.plan_id);

  return (
    <>
      <Field data-invalid={errors.plan_id ? true : undefined}>
        <FieldLabel htmlFor={`${idPrefix}-plan`}>Plan</FieldLabel>
        <Select
          id={`${idPrefix}-plan`}
          onChange={(event) => onChange('plan_id', event.target.value)}
          value={values.plan_id}
        >
          <option value="">Selecciona un plan</option>
          {plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name} — ${plan.price}
            </option>
          ))}
        </Select>
        {selectedPlan ? (
          <p className="text-sm text-muted-foreground">{describePlanAccess(selectedPlan)}</p>
        ) : null}
        <FieldError>{errors.plan_id}</FieldError>
      </Field>
      <Field data-invalid={errors.start_date ? true : undefined}>
        <FieldLabel htmlFor={`${idPrefix}-start-date`}>Inicio</FieldLabel>
        <DatePicker
          aria-invalid={errors.start_date ? true : undefined}
          id={`${idPrefix}-start-date`}
          onChange={(value) => onChange('start_date', value)}
          value={values.start_date}
        />
        <FieldError>{errors.start_date}</FieldError>
      </Field>
      <Field data-invalid={errors.paid_until_date ? true : undefined}>
        <FieldLabel htmlFor={`${idPrefix}-paid-until-date`}>Pagado hasta</FieldLabel>
        <DatePicker
          aria-invalid={errors.paid_until_date ? true : undefined}
          id={`${idPrefix}-paid-until-date`}
          onChange={(value) => onChange('paid_until_date', value)}
          value={values.paid_until_date}
        />
        <FieldError>{errors.paid_until_date}</FieldError>
      </Field>
    </>
  );
}
