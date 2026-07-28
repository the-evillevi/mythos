import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { PageFrame } from '@/components/page-frame';
import {
  NewSubscriberForm,
  type NewSubscriberFormValues,
} from '@/components/subscribers/new-subscriber-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useActivePlans } from '@/lib/data/use-plans';
import { useSaveSubscriber } from '@/lib/data/use-subscriber-commands';
import { useSaveSubscription } from '@/lib/data/use-subscription-commands';
import type { SaveSubscriptionInput } from '@/lib/data/subscriptions.commands';
import { newEntityId, subscriberUrlSegment } from '@/lib/domain/subscriber-identity';
import type { SubscriberDocument } from '@/lib/local-db/monsterly-db';

type PendingInitialSubscription = {
  input: SaveSubscriptionInput;
  subscriber: SubscriberDocument;
};

export function NewSubscriberPage() {
  const navigate = useNavigate();
  const saveSubscriber = useSaveSubscriber();
  const saveSubscription = useSaveSubscription();
  const { isLoading: isLoadingPlans, plans } = useActivePlans();
  // Minted once per page visit so a retried save upserts the same rows instead
  // of creating duplicates. Lazily, so re-renders do not burn fresh ids.
  const idsRef = useRef<{ subscriber: string; subscription: string } | null>(null);
  idsRef.current ??= { subscriber: newEntityId(), subscription: newEntityId() };
  const ids = idsRef.current;
  const [pendingInitialSubscription, setPendingInitialSubscription] =
    useState<PendingInitialSubscription | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  async function handleSubmit(values: NewSubscriberFormValues) {
    const { initial_subscription: initialSubscription, ...subscriberValues } = values;
    const subscriber = await saveSubscriber({ id: ids.subscriber, ...subscriberValues });

    if (!initialSubscription) {
      navigate(`/subscribers/${subscriberUrlSegment(subscriber)}/edit`);
      return;
    }

    const subscriptionInput: SaveSubscriptionInput = {
      billing_period: 'monthly',
      id: ids.subscription,
      paid_until_date: initialSubscription.paid_until_date,
      plan_id: initialSubscription.plan_id,
      start_date: initialSubscription.start_date,
      subscriber_id: subscriber.id,
    };

    try {
      await saveSubscription(subscriptionInput);
      navigate(`/subscribers/${subscriberUrlSegment(subscriber)}/edit`);
    } catch (error) {
      console.error('Subscriber saved but the initial subscription failed.', error);
      setPendingInitialSubscription({ input: subscriptionInput, subscriber });
    }
  }

  async function handleRetry() {
    if (!pendingInitialSubscription || isRetrying) {
      return;
    }

    setIsRetrying(true);
    setRetryError(null);

    try {
      await saveSubscription(pendingInitialSubscription.input);
      navigate(`/subscribers/${subscriberUrlSegment(pendingInitialSubscription.subscriber)}/edit`);
    } catch (error) {
      console.error('Failed to retry the initial subscription.', error);
      setRetryError('La suscripción sigue pendiente. Intenta de nuevo.');
    } finally {
      setIsRetrying(false);
    }
  }

  return (
    <PageFrame title="Nuevo suscriptor" subtitle="Agrega un miembro a tu gimnasio o box.">
      {pendingInitialSubscription ? (
        <Card className="grid max-w-lg gap-4 border-warning/50 bg-warning/10 p-5" role="alert">
          <div className="grid gap-1">
            <h2 className="font-bold">Suscriptor guardado; suscripción pendiente</h2>
            <p className="text-sm text-muted-foreground">
              {pendingInitialSubscription.subscriber.name} ya fue guardado. Reintenta únicamente la
              suscripción para evitar registros duplicados.
            </p>
          </div>
          {retryError ? <p className="text-sm text-destructive">{retryError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button disabled={isRetrying} onClick={handleRetry} type="button">
              Reintentar suscripción
            </Button>
            <Button asChild variant="outline">
              <Link
                to={`/subscribers/${subscriberUrlSegment(pendingInitialSubscription.subscriber)}/edit`}
              >
                Ver perfil sin suscripción
              </Link>
            </Button>
          </div>
        </Card>
      ) : (
        <NewSubscriberForm isLoadingPlans={isLoadingPlans} onSubmit={handleSubmit} plans={plans} />
      )}
    </PageFrame>
  );
}
