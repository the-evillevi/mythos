import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  PlanSubscriptionForm,
  type PlanSubscriptionFormValues,
} from '@/components/subscriptions/plan-subscription-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useActivePlans } from '@/lib/data/use-plans';
import { useSaveSubscription } from '@/lib/data/use-subscription-commands';
import { newEntityId } from '@/lib/domain/subscriber-identity';

type NewSubscriptionDialogProps = {
  // The FK binds to the immutable subscriber id, never to a slug route param.
  subscriberId: string;
  trigger?: ReactNode;
};

export function NewSubscriptionDialog({ subscriberId, trigger }: NewSubscriptionDialogProps) {
  const save = useSaveSubscription();
  const { isLoading, plans } = useActivePlans();
  const [open, setOpen] = useState(false);

  async function handleSubmit(values: PlanSubscriptionFormValues) {
    // The alta only offers catalog mensualidades.
    await save({
      billing_period: 'monthly',
      id: newEntityId(),
      paid_until_date: values.paid_until_date,
      plan_id: values.plan_id,
      start_date: values.start_date,
      subscriber_id: subscriberId,
    });
    setOpen(false);
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" type="button">
            Agregar suscripción
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nueva suscripción</DialogTitle>
          <DialogDescription>Elige el plan y las fechas de pago.</DialogDescription>
        </DialogHeader>
        {isLoading ? <p className="text-muted-foreground">Cargando planes...</p> : null}
        {!isLoading && plans.length === 0 ? (
          <p className="text-muted-foreground">
            No hay planes configurados para esta organización.
          </p>
        ) : null}
        {!isLoading && plans.length > 0 ? (
          // Remounting on each open drops edits abandoned by a previous close.
          <PlanSubscriptionForm
            key={open ? 'open' : 'closed'}
            onSubmit={handleSubmit}
            plans={plans}
            submitLabel="Guardar"
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
