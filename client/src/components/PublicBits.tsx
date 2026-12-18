import { ArrowLeft, ArrowRight, ArrowUpRight, MonitorPlay } from 'lucide-react';
import { displayImage } from '@shared/logic';
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { LinkPlatform, ProjectKind } from '@shared/enums';
import type { Category, Profile, Project, SocialLink } from '@shared/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PlatformIcon } from '@/components/PlatformIcon';
import { ThemeToggle, Wordmark } from '@/components/AppShell';
import { useSession } from '@/lib/auth';
import { cn, imageUrl } from '@/lib/utils';

/** Lines for the invitation under a Free member's page. Ours, so no one is misquoted. */
export const MAKER_QUOTES = [
  'Somebody out there needs the thing you built last weekend. Give it a window.',
  'Every page here started with one small project. Yours can start today.',
  'Ship it, show it, and let people tell you what to build next.',
  'Small tools solve real problems. Put yours where people can find them.',
  'Your side projects are already a portfolio. They just need a front door.',
];

/** The same page always shows the same line. */
export function quoteFor(seed: string): string {
  let n = 0;
  for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return MAKER_QUOTES[n % MAKER_QUOTES.length];
}

/** Arrived here from the home directory: offer the way back to the same search. */
export function DirectoryBack() {
  const from = (typeof history !== 'undefined' ? (history.state as { fromDirectory?: unknown } | null)?.fromDirectory : null) as string | undefined;
  if (typeof from !== 'string' || !from.startsWith('/')) return null;
  return (
    <a
      href={from}
      onClick={(e) => (e.preventDefault(), history.back())}
      className="pressable inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {from.includes('tab=makers') ? 'Back to makers' : 'Back to the directory'}
    </a>
  );
}

/** Frame for a member's public pages: applies their accent; on Free pages, the Vitrin invitation. */
export function PublicFrame({ accent, invite = true, seed = '', children }: { accent: string; invite?: boolean; seed?: string; children: ReactNode }) {
  return (
    <div data-accent={accent} className="flex min-h-dvh flex-col">
      <div className="container flex h-14 items-center justify-between gap-3">
        <DirectoryBack />
        <ThemeToggle />
      </div>
      <main className="container flex-1 pb-16">{children}</main>
      {invite && <MakerInvite seed={seed} />}
    </div>
  );
}

/** Under every public page, Free and Pro: a nudge for visiting makers to build their own. */
function MakerInvite({ seed }: { seed: string }) {
  const { isSignedIn } = useSession();
  return (
    <footer className="border-t bg-card">
      <div className="container flex flex-col items-center gap-5 py-12 text-center">
        <Wordmark className="text-base" />
        <blockquote className="max-w-xl font-display text-2xl leading-snug sm:text-3xl">“{quoteFor(seed)}”</blockquote>
        <p className="max-w-md text-sm text-muted-foreground">Building apps, scripts or dashboards of your own? Make a page like this one. It is free.</p>
        <Button asChild>
          <Link href={isSignedIn ? '/dashboard' : '/sign-up'}>
            {isSignedIn ? 'Go to your page' : 'Build your own page'} <ArrowRight />
          </Link>
        </Button>
        <a href="/terms.html" className="text-xs text-muted-foreground hover:text-foreground">Terms &amp; refunds</a>
      </div>
    </footer>
  );
}

export function Avatar({ profile, size = 'lg' }: { profile: Pick<Profile, 'avatar' | 'displayName'>; size?: 'sm' | 'lg' }) {
  const box = size === 'lg' ? 'h-20 w-20 text-3xl' : 'h-8 w-8 text-sm';
  if (profile.avatar) return <img src={imageUrl(profile.avatar, 'thumb')} alt="" className={cn(box, 'rounded-full border object-cover')} />;
  return (
    <span aria-hidden className={cn(box, 'grid place-items-center rounded-full bg-primary font-display font-semibold text-primary-foreground')}>
      {profile.displayName.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function SocialLinks({ links, className }: { links: SocialLink[]; className?: string }) {
  if (!links.length) return null;
  return (
    <ul className={cn('flex flex-wrap gap-2', className)}>
      {links.map((link) => (
        <li key={link.id}>
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="pressable inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm hover:border-primary hover:text-primary"
          >
            <PlatformIcon platform={link.platform} className="h-4 w-4" />
            {link.label || LinkPlatform.labels[link.platform]}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Cover({ project, className }: { project: Project; className?: string }) {
  const image = displayImage(project);
  return (
    <div className={cn('overflow-hidden rounded-md border bg-muted', className)}>
      {image ? (
        <img src={imageUrl(image, 'thumb')} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
      ) : (
        <div aria-hidden className="grid h-full w-full place-items-center bg-primary/10 font-display text-5xl font-semibold text-primary/50">
          {project.title.slice(0, 1).toUpperCase()}
        </div>
      )}
    </div>
  );
}

function Meta({ project, categories }: { project: Project; categories: Category[] }) {
  const names = categories.filter((c) => project.categoryIds.includes(c.id));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant="secondary">{ProjectKind.labels[project.kind]}</Badge>
      {project.embedEnabled && (
        <Badge variant="outline" className="border-primary/40 text-primary">
          <MonitorPlay className="h-3 w-3" aria-hidden /> Live
        </Badge>
      )}
      {names.map((c) => (
        <Badge key={c.id} variant="outline" className="font-normal text-muted-foreground">
          {c.name}
        </Badge>
      ))}
    </div>
  );
}

export function ProjectCard({ project, categories, username, layout }: { project: Project; categories: Category[]; username: string; layout: 'grid' | 'list' }) {
  const href = `/u/${username}/${project.slug}`;
  if (layout === 'list') {
    return (
      <Link href={href} className="pressable group flex gap-4 border-b py-5 sm:gap-6">
        <Cover project={project} className="aspect-[16/10] w-28 shrink-0 sm:w-44" />
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="flex items-start gap-1 text-xl font-semibold group-hover:text-primary">
            {project.title}
            <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          </h3>
          {project.summary && <p className="line-clamp-2 text-sm text-muted-foreground">{project.summary}</p>}
          <Meta project={project} categories={categories} />
        </div>
      </Link>
    );
  }
  return (
    <Link href={href} className="pressable group block space-y-3">
      <Cover project={project} className="aspect-[16/10]" />
      <div className="space-y-2">
        <h3 className="text-xl font-semibold group-hover:text-primary">{project.title}</h3>
        {project.summary && <p className="line-clamp-2 text-sm text-muted-foreground">{project.summary}</p>}
        <Meta project={project} categories={categories} />
      </div>
    </Link>
  );
}

/** Skeleton in the shape of the portfolio: header block, toolbar, card grid. */
export function PortfolioSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading page">
      <div className="flex flex-col gap-5 pb-10 pt-4 sm:flex-row sm:items-center">
        <Skeleton className="h-20 w-20 rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-10 w-64 max-w-full" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
      </div>
      <Skeleton className="mb-8 h-10 w-full" />
      <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-3">
            <Skeleton className="aspect-[16/10] w-full" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function MissingPage({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <p className="eyebrow">404</p>
        <h1 className="mt-3 text-4xl font-semibold">{title}</h1>
        <p className="mt-3 text-muted-foreground">{body}</p>
        <Link href="/" className="mt-6 inline-block font-medium underline underline-offset-4 hover:text-primary">
          Back to Vitrin
        </Link>
      </div>
    </div>
  );
}
