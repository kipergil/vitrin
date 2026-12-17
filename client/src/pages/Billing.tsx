import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { useSearch } from 'wouter';
import { PRICING } from '@shared/pricing';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, UsageMeter } from '@/components/AppShell';
import { useBillingRedirect, useMe } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';

export default function Billing() {
  const me = useMe();
  const search = useSearch();
  const checkout = useBillingRedirect('checkout');
  const portal = useBillingRedirect('portal');
  const fail = (error: unknown) => toast.error(errorMessage(error));
  const outcome = new URLSearchParams(search).get('checkout');

  if (!me.data) {
    return (
      <div aria-busy="true" aria-label="Loading your plan">
        <Skeleton className="mb-8 h-10 w-40" />
        <Skeleton className="mb-8 h-24 w-full" />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }
  const { tier, usage, limits, billingEnabled } = me.data;

  return (
    <>
      <PageHeader title="Plan" description="What your page includes, and how much of it you are using." />
      {outcome === 'success' && (
        <p role="status" className="mb-6 rounded-md border border-success/30 bg-success/10 px-4 py-3 text-sm">
          Payment received — thank you. Pro switches on as soon as Stripe confirms it, usually within a few seconds.
        </p>
      )}
      <div className="mb-10 grid gap-6 rounded-lg border bg-card p-6 sm:grid-cols-2 lg:grid-cols-4">
        <UsageMeter label="Projects" used={usage.projects} max={limits.maxProjects} />
        <UsageMeter label="Categories" used={usage.categories} max={limits.maxCategories} />
        <UsageMeter label="Live embeds" used={usage.embeds} max={limits.maxEmbeds} />
        <UsageMeter label="Feedback this month" used={usage.feedbackThisMonth} max={limits.feedbackPerMonth} />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {PRICING.map((plan) => {
          const current = plan.tier === tier;
          return (
            <section key={plan.tier} aria-label={`${plan.name} plan`} className={`flex flex-col rounded-lg border bg-card p-8 ${current ? 'border-foreground' : ''}`}>
              <div className="flex items-center gap-3">
                <h2 className="text-2xl font-semibold">{plan.name}</h2>
                {current && <Badge>Your plan</Badge>}
              </div>
              <p className="mt-1 text-muted-foreground">{plan.tagline}</p>
              <p className="mt-6">
                <span className="tabular font-display text-5xl font-semibold">{plan.price}</span> <span className="text-muted-foreground">{plan.cadence}</span>
              </p>
              <ul className="mt-6 flex-1 space-y-2.5">
                {plan.features.map((f) => (
                  <li key={f.text} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                    {f.text}
                  </li>
                ))}
              </ul>
              {plan.tier === 'pro' && tier === 'free' && (
                <Button className="mt-8" disabled={!billingEnabled || checkout.isPending} onClick={() => checkout.mutate(undefined, { onError: fail })}>
                  {checkout.isPending ? 'Opening Stripe…' : 'Upgrade to Pro'}
                </Button>
              )}
              {plan.tier === 'pro' && tier === 'pro' && (
                <Button className="mt-8" variant="outline" disabled={!billingEnabled || portal.isPending} onClick={() => portal.mutate(undefined, { onError: fail })}>
                  {portal.isPending ? 'Opening Stripe…' : 'Manage subscription'}
                </Button>
              )}
            </section>
          );
        })}
      </div>
      {!billingEnabled && <p className="mt-6 text-sm text-muted-foreground">Payments are not switched on for this installation yet.</p>}
    </>
  );
}
