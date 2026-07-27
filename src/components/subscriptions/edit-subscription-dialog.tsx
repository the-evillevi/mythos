import { useState } from 'react';
import type { ReactNode } from 'react';

import { ArchiveConfirmButton } from '@/components/archive-confirm-button';
import {
  SubscriptionForm,
  type SubscriptionFormValues,
} from '@/components/subscriptions/subscription-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useArchiveSubscription, useSaveSubscription } from '@/lib/data/use-subscription-commands';
import type { SubscriptionDocument } from '@/lib/local-db/monsterly-db';

type EditSubscriptionDialogProps = {
  // The FK binds to the immutable subscriber id, never to a slug route param.
  subscriberId: string;
  subscription: SubscriptionDocument;
  trigger?: ReactNode;
};

export function EditSubscriptionDialog({
  subscriberId,
  subscription,
  trigger,
}: EditSubscriptionDialogProps) {
  const save = useSaveSubscription();
  const archive = useArchiveSubscription();
  const [open, setOpen] = useState(false);

  async function handleSubmit(values: SubscriptionFormValues) {
    await save({ id: subscription.id, subscriber_id: subscriberId, ...values });
    setOpen(false);
  }

  async function handleArchive() {
    await archive(subscription.id);
    setOpen(false);
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" type="button" variant="secondary">
            Editar
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar suscripción</DialogTitle>
          <DialogDescription>Actualiza el plan y las fechas de pago.</DialogDescription>
        </DialogHeader>
        {/* Remounting on each open drops edits abandoned by a previous close. */}
        <SubscriptionForm
          defaultValues={{
            billing_period: subscription.billing_period,
            custom_days: subscription.custom_days ?? undefined,
            kind: subscription.kind,
            paid_until_date: subscription.paid_until_date,
            start_date: subscription.start_date,
          }}
          footer={
            <ArchiveConfirmButton
              confirmPrompt="¿Archivar esta suscripción?"
              label="Archivar suscripción"
              onArchive={handleArchive}
            />
          }
          key={open ? 'open' : 'closed'}
          onSubmit={handleSubmit}
          // A plan-based subscription derives its kind from the plan's
          // facilities; editing it here would contradict the catalog.
          showKind={!subscription.plan_id}
          submitLabel="Guardar"
        />
      </DialogContent>
    </Dialog>
  );
}
