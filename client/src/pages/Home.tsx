import { ArrowRight, Check, LayoutGrid, MessageSquareText, MonitorPlay, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { ProjectKind } from '@shared/enums';
import { PRICING } from '@shared/pricing';
import { DirectorySort } from '@shared/schemas';
import type { DirectoryMaker, DirectoryProject } from '@shared/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ThemeToggle, Wordmark } from '@/components/AppShell';
import { NativeSelect } from '@/components/Field';
import { Avatar } from '@/components/PublicBits';
import { AccountButton, useSession } from '@/lib/auth';
import { useDirectory, useMe, type DirectoryTab } from '@/lib/hooks';
import { cn, imageUrl } from '@/lib/utils';

const SORT_LABELS: Record<DirectorySort, string> = { newest: 'Newest', updated: 'Recently updated', name: 'A–Z' };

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
    title: 'Found by the people you build for',
    body: 'List your page and your projects join this directory. Visitors leave ratings and notes; no account needed on their side.',
  },
];

/** Carried with a link out of the directory, so the page it opens can offer the way back to this exact search. */
const cameFromHere = () => ({ fromDirectory: window.location.pathname + window.location.search });

/** Directory state lives in the address bar, so a search can be shared and the back button works. */
function useDirectoryParams() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const tab: DirectoryTab = params.get('tab') === 'makers' ? 'makers' : 'projects';
  const sortParam = params.get('sort') as DirectorySort | null;
  const sort: DirectorySort = sortParam && DirectorySort.includes(sortParam) ? sortParam : 'newest';
  const kindParam = params.get('kind');
  const kind = kindParam && (ProjectKind.values as readonly string[]).includes(kindParam) ? kindParam : undefined;
  const q = params.get('q') ?? '';
  const set = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const qs = next.toString();
    navigate(qs ? `/?${qs}` : '/', { replace: true });
  };
  return { tab, sort, kind, q, set };
}

export default function Home() {
  const { isLoaded, isSignedIn } = useSession();
  const { tab, sort, kind, q, set } = useDirectoryParams();
  const [text, setText] = useState(q);

  // Typing updates the address bar (and so the search) after a short pause.
  useEffect(() => {
    const value = text.trim();
    if (value === q) return;
    const t = setTimeout(() => set({ q: value || undefined }), 300);
    return () => clearTimeout(t);
  }, [text]);

  return (
    <div className="min-h-dvh">
      <header className="container flex h-16 items-center justify-between gap-3">
        <Wordmark />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          {isLoaded && isSignedIn ? (
            <>
              <Button asChild size="sm" variant="outline" className="mr-1">
                <Link href="/dashboard">Dashboard</Link>
              </Button>
              <AccountButton />
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/sign-in">Sign in</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/sign-up">Get your page</Link>
              </Button>
            </>
          )}
        </div>
      </header>

      <main>
        <section className="container pb-6 pt-8 sm:pt-14">
          <p className="eyebrow">The window for app builders</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-[1.05] sm:text-6xl">
            Find what people are <em className="bg-accent px-2 not-italic text-accent-foreground">building</em>.
          </h1>
          <p className="mt-4 max-w-xl text-muted-foreground sm:text-lg">
            Apps, scripts, widgets and dashboards from independent makers. Search them, try them, tell them what you think.
          </p>

          <form role="search" className="relative mt-7 max-w-2xl" onSubmit={(e) => (e.preventDefault(), set({ q: text.trim() || undefined }))}>
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label={tab === 'projects' ? 'Search projects' : 'Search makers'}
              placeholder={tab === 'projects' ? 'Search projects' : 'Search makers'}
              className="h-12 rounded-lg pl-11 pr-11 text-base"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {text && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => (setText(''), set({ q: undefined }))}
                className="pressable absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>
        </section>

        <section className="container pb-16">
          <ListNudge />
          <div className="sticky top-0 z-sticky -mx-4 mb-6 bg-background/90 px-4 backdrop-blur sm:mx-0 sm:px-0">
            <div className="flex items-center justify-between gap-3 border-b py-1.5">
              <div role="tablist" aria-label="Browse" className="-my-1.5 flex self-stretch">
                {(['projects', 'makers'] as const).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    type="button"
                    aria-selected={tab === t}
                    onClick={() => set({ tab: t === 'projects' ? undefined : t, kind: undefined })}
                    className={cn(
                      'pressable -mb-px border-b-2 px-3 py-3 text-sm',
                      tab === t ? 'border-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t === 'projects' ? 'Projects' : 'Makers'}
                  </button>
                ))}
              </div>
              <div className="w-36 shrink-0 sm:w-44">
                <NativeSelect aria-label="Sort" className="h-9 text-sm" value={sort} onChange={(e) => set({ sort: e.target.value === 'newest' ? undefined : e.target.value })}>
                  {DirectorySort.filter((s) => tab === 'projects' || s !== 'updated').map((s) => (
                    <option key={s} value={s}>
                      {SORT_LABELS[s]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            {tab === 'projects' && (
              <div className="-mx-4 flex gap-1.5 overflow-x-auto border-b px-4 py-3 sm:mx-0 sm:flex-wrap sm:px-0">
                {[undefined, ...ProjectKind.values].map((k) => (
                  <button
                    key={k ?? 'all'}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => set({ kind: k })}
                    className={cn(
                      'pressable shrink-0 rounded-full border px-3 py-1 text-sm',
                      kind === k ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {k ? ProjectKind.labels[k] : 'All'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {tab === 'projects' ? <ProjectResults q={q} kind={kind} sort={sort} /> : <MakerResults q={q} sort={sort} />}
        </section>

        {!(isLoaded && isSignedIn) && <ForMakers />}
      </main>

      <footer className="border-t">
        <div className="container flex items-center justify-between py-6 text-sm text-muted-foreground">
          <Wordmark className="text-base text-foreground" />
          <div className="flex items-center gap-5">
            <a href="/terms.html" className="hover:text-foreground">Terms &amp; refunds</a>
            <span>Built for makers.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Signed in but not listed: say so where the member would look for themselves. */
function ListNudge() {
  const me = useMe();
  if (!me.data || (me.data.profile.isPublic && me.data.profile.listed)) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
      <span>Your page isn&rsquo;t in the directory yet, so people browsing here won&rsquo;t find it.</span>
      <Button asChild size="sm" variant="outline">
        <Link href="/dashboard/page">List my page</Link>
      </Button>
    </div>
  );
}

function ProjectResults({ q, kind, sort }: { q: string; kind?: string; sort: string }) {
  const query = useDirectory('projects', { q: q || undefined, kind, sort });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  if (query.isPending) return <GridSkeleton label="Loading projects" />;
  if (query.isError) return <Empty title="The directory could not be loaded." body="Try again in a moment." />;
  if (!items.length) return q || kind ? <Empty title="Nothing matches." body="Try fewer words, or another kind." /> : <OpeningSoon />;
  return (
    <>
      <ul className={cn('grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3', query.isPlaceholderData && 'opacity-60')}>
        {items.map((p) => (
          <li key={p.id}>
            <ProjectTile project={p} />
          </li>
        ))}
      </ul>
      <MoreButton query={query} />
    </>
  );
}

function MakerResults({ q, sort }: { q: string; sort: string }) {
  const query = useDirectory('makers', { q: q || undefined, sort: sort === 'updated' ? 'newest' : sort });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  if (query.isPending) return <GridSkeleton label="Loading makers" />;
  if (query.isError) return <Empty title="The directory could not be loaded." body="Try again in a moment." />;
  if (!items.length) return q ? <Empty title="No maker matches." body="Try a name, a username or a word from what they do." /> : <OpeningSoon />;
  return (
    <>
      <ul className={cn('grid gap-4 sm:grid-cols-2 lg:grid-cols-3', query.isPlaceholderData && 'opacity-60')}>
        {items.map((m) => (
          <li key={m.username}>
            <MakerTile maker={m} />
          </li>
        ))}
      </ul>
      <MoreButton query={query} />
    </>
  );
}

function ProjectTile({ project }: { project: DirectoryProject }) {
  return (
    <div className="group relative space-y-3">
      <div className="aspect-[16/10] overflow-hidden rounded-md border bg-muted">
        {project.image ? (
          <img src={imageUrl(project.image, 'thumb')} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        ) : (
          <div aria-hidden className="grid h-full w-full place-items-center bg-primary/10 font-display text-5xl font-semibold text-primary/50">
            {project.title.slice(0, 1).toUpperCase()}
          </div>
        )}
      </div>
      <div className="space-y-2">
        <h3 className="text-xl font-semibold group-hover:text-primary">
          {/* The whole tile is the link to the project; the maker line below links to their page. */}
          <Link href={`/u/${project.maker.username}/${project.slug}`} state={cameFromHere()} className="after:absolute after:inset-0 after:content-['']">
            {project.title}
          </Link>
        </h3>
        {project.summary && <p className="line-clamp-2 text-sm text-muted-foreground">{project.summary}</p>}
        <div className="flex items-center justify-between gap-3">
          <Link href={`/u/${project.maker.username}`} state={cameFromHere()} className="pressable relative z-raised flex min-w-0 items-center gap-2 text-sm hover:text-primary">
            <Avatar profile={project.maker} size="sm" />
            <span className="truncate">{project.maker.displayName}</span>
          </Link>
          <Badge variant="secondary" className="shrink-0">
            {ProjectKind.labels[project.kind]}
          </Badge>
        </div>
      </div>
    </div>
  );
}

function MakerTile({ maker }: { maker: DirectoryMaker }) {
  return (
    <Link href={`/u/${maker.username}`} state={cameFromHere()} className="pressable group flex h-full flex-col rounded-lg border bg-card p-4 hover:border-foreground/40">
      <div className="flex items-center gap-3">
        <Avatar profile={maker} size="sm" />
        <div className="min-w-0">
          <h3 className="truncate font-semibold group-hover:text-primary">{maker.displayName}</h3>
          <p className="truncate font-mono text-xs text-muted-foreground">/u/{maker.username}</p>
        </div>
      </div>
      {maker.headline && <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{maker.headline}</p>}
      <div className="mt-auto pt-4">
        {maker.previews.length > 0 && (
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {maker.previews.map((id) => (
              <img key={id} src={imageUrl(id, 'thumb')} alt="" loading="lazy" className="aspect-[16/10] w-full rounded border object-cover" />
            ))}
          </div>
        )}
        <p className="tabular text-sm text-muted-foreground">
          {maker.projectCount} {maker.projectCount === 1 ? 'project' : 'projects'}
        </p>
      </div>
    </Link>
  );
}

function MoreButton({ query }: { query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  if (!query.hasNextPage) return null;
  return (
    <div className="mt-10 flex justify-center">
      <Button variant="outline" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
        {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
      </Button>
    </div>
  );
}

function GridSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="aspect-[16/10] w-full" />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-dashed px-6 py-14 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function OpeningSoon() {
  const { isSignedIn } = useSession();
  return (
    <div className="rounded-lg border border-dashed px-6 py-14 text-center">
      <p className="font-semibold">The directory is just opening.</p>
      <p className="mt-1 text-sm text-muted-foreground">Makers appear here once they list their page. Be one of the first.</p>
      <Button asChild className="mt-5">
        <Link href={isSignedIn ? '/dashboard/page' : '/sign-up'}>{isSignedIn ? 'List my page' : 'Get your page'}</Link>
      </Button>
    </div>
  );
}

/** For signed-out visitors: what a page of their own would give them. */
function ForMakers() {
  return (
    <>
      <section className="border-y bg-card">
        <div className="container py-16">
          <p className="eyebrow">Show your own work</p>
          <div className="mt-8 grid gap-10 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <f.icon className="h-6 w-6 text-primary" aria-hidden />
                <h2 className="mt-4 text-2xl font-semibold">{f.title}</h2>
                <p className="mt-2 text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
          <Button asChild size="lg" className="mt-10">
            <Link href="/sign-up">
              Start free <ArrowRight />
            </Link>
          </Button>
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
                <span className="tabular font-display text-5xl font-semibold">{plan.price}</span> <span className="text-muted-foreground">{plan.cadence}</span>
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
    </>
  );
}
