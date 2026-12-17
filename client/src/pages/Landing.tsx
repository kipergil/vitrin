import { ArrowRight, Check, LayoutGrid, MessageSquareText, MonitorPlay } from 'lucide-react';
import { Link, Redirect } from 'wouter';
import { PRICING } from '@shared/pricing';
import { Button } from '@/components/ui/button';
import { ThemeToggle, Wordmark } from '@/components/AppShell';
import { useSession } from '@/lib/auth';

const FEATURES = [
  {
    icon: LayoutGrid,
    title: 'Everything you have built, on one page',
    body: 'Apps, scripts, widgets, dashboards. Add a link, a repo, a cover and screenshots; sort them into categories you name yourself.',
  },
  {
    icon: MonitorPlay,
    title: 'Shown live, not just described',
    body: 'Paste a URL or the embed snippet from Power BI and visitors see the real thing running inside your page.',
  },
  {
    icon: MessageSquareText,
    title: 'Feedback lands in your inbox',
    body: 'Every project can take ratings and notes from the people who try it. No account needed on their side.',
  },
];

export default function Landing() {
  const { isLoaded, isSignedIn } = useSession();
  if (isLoaded && isSignedIn) return <Redirect to="/dashboard" />;

  return (
    <div className="min-h-dvh">
      <header className="container flex h-16 items-center justify-between">
        <Wordmark />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button asChild variant="ghost">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild>
            <Link href="/sign-up">Get your page</Link>
          </Button>
        </div>
      </header>

      <main>
        <section className="container grid items-center gap-12 pb-20 pt-12 lg:grid-cols-[1.1fr_1fr] lg:pt-24">
          <div>
            <p className="eyebrow">A portfolio for people who ship</p>
            <h1 className="mt-4 text-5xl font-semibold leading-[1.02] sm:text-7xl">
              Put your work
              <br />
              in the <em className="bg-accent px-2 not-italic text-accent-foreground">window</em>.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              Vitrin gives every app, script and dashboard you have made a place to be seen: one public page at your own address, searchable,
              sortable, and open to feedback.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/sign-up">
                  Start free <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#pricing">See plans</a>
              </Button>
            </div>
          </div>

          {/* A shop window: the product, drawn with the product's own tokens. */}
          <div aria-hidden className="relative rounded-xl border-[10px] border-foreground bg-card p-5 shadow-2xl">
            <div className="flex items-center gap-3 border-b pb-4">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-primary font-display text-lg font-semibold text-primary-foreground">A</span>
              <div className="space-y-1.5">
                <div className="h-3 w-28 rounded-full bg-foreground/80" />
                <div className="h-2 w-40 rounded-full bg-muted-foreground/40" />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {['bg-accent/70', 'bg-primary/15', 'bg-success/25', 'bg-warning/25'].map((tone, i) => (
                <div key={i} className="space-y-2">
                  <div className={`aspect-[16/10] rounded-md border ${tone}`} />
                  <div className="h-2.5 w-3/4 rounded-full bg-foreground/70" />
                  <div className="h-2 w-full rounded-full bg-muted-foreground/30" />
                </div>
              ))}
            </div>
            <span className="tabular absolute -bottom-4 -right-3 rotate-2 rounded-md bg-accent px-3 py-1.5 font-mono text-xs font-semibold text-accent-foreground shadow-md">
              /u/your-name
            </span>
          </div>
        </section>

        <section className="border-y bg-card">
          <div className="container grid gap-10 py-16 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <f.icon className="h-6 w-6 text-primary" aria-hidden />
                <h2 className="mt-4 text-2xl font-semibold">{f.title}</h2>
                <p className="mt-2 text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="container scroll-mt-8 py-20">
          <h2 className="text-4xl font-semibold">Two plans. No surprises.</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {PRICING.map((plan) => (
              <div key={plan.tier} className={`rounded-lg border bg-card p-8 ${plan.tier === 'pro' ? 'border-foreground shadow-lg' : ''}`}>
                <h3 className="text-2xl font-semibold">{plan.name}</h3>
                <p className="mt-1 text-muted-foreground">{plan.tagline}</p>
                <p className="mt-6">
                  <span className="tabular font-display text-5xl font-semibold">{plan.price}</span>{' '}
                  <span className="text-muted-foreground">{plan.cadence}</span>
                </p>
                <ul className="mt-6 space-y-2.5">
                  {plan.features.map((f) => (
                    <li key={f.text} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                      {f.text}
                    </li>
                  ))}
                </ul>
                <Button asChild className="mt-8 w-full" variant={plan.tier === 'pro' ? 'default' : 'outline'}>
                  <Link href="/sign-up">{plan.tier === 'pro' ? 'Start free, upgrade any time' : 'Start free'}</Link>
                </Button>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="container flex items-center justify-between py-6 text-sm text-muted-foreground">
          <Wordmark className="text-base text-foreground" />
          <span>Built for makers.</span>
        </div>
      </footer>
    </div>
  );
}
