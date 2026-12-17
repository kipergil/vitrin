import { ArrowUpRight, MonitorPlay } from 'lucide-react';
import { displayImage } from '@shared/logic';
import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { LinkPlatform, ProjectKind } from '@shared/enums';
import type { Category, Profile, Project, SocialLink } from '@shared/types';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { PlatformIcon } from '@/components/PlatformIcon';
import { ThemeToggle, Wordmark } from '@/components/AppShell';
import { cn, imageUrl } from '@/lib/utils';

/** Frame for a member's public pages: applies their accent and the optional Vitrin badge. */
export function PublicFrame({ accent, showBranding, children }: { accent: string; showBranding: boolean; children: ReactNode }) {
  return (
    <div data-accent={accent} className="flex min-h-dvh flex-col">
      <div className="container flex h-14 items-center justify-end">
        <ThemeToggle />
      </div>
      <main className="container flex-1 pb-16">{children}</main>
      {showBranding && (
        <footer className="border-t">
          <div className="container flex items-center justify-between py-5 text-sm text-muted-foreground">
            <Wordmark className="text-base" />
            <Link href="/" className="hover:text-foreground">
              Make your own page
            </Link>
          </div>
        </footer>
      )}
    </div>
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
