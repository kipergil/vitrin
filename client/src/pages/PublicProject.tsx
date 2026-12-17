import { ArrowLeft, ArrowUpRight, Code2, ExternalLink } from 'lucide-react';
import { displayImage } from '@shared/logic';
import { useState } from 'react';
import { Link } from 'wouter';
import { ProjectKind } from '@shared/enums';
import type { Screenshot } from '@shared/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { FeedbackForm } from '@/components/FeedbackForm';
import { ShareButton } from '@/components/ShareButton';
import { Avatar, MissingPage, PublicFrame, SocialLinks } from '@/components/PublicBits';
import { usePublicProject } from '@/lib/hooks';
import { hostOf, imageUrl } from '@/lib/utils';

/**
 * A member's own site or dashboard, shown live. Always sandboxed: the frame
 * may run its scripts and keep its own origin, but cannot navigate this page.
 */
export function EmbedFrame({ url, title, height }: { url: string; title: string; height: number }) {
  return (
    <section aria-label="Live preview" className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <h2 className="eyebrow">Live</h2>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary">
          Open in a new tab <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <iframe
          src={url}
          title={`${title} — live preview`}
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          allow="fullscreen"
          className="block w-full"
          style={{ height: `min(${height}px, 85dvh)` }}
        />
      </div>
    </section>
  );
}

function Gallery({ screenshots, title }: { screenshots: Screenshot[]; title: string }) {
  const [open, setOpen] = useState<Screenshot | null>(null);
  if (!screenshots.length) return null;
  return (
    <section aria-label="Screenshots" className="space-y-3">
      <h2 className="eyebrow">Screenshots</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {screenshots.map((shot, i) => (
          <li key={shot.id}>
            <button type="button" onClick={() => setOpen(shot)} className="pressable block w-full overflow-hidden rounded-md border bg-muted" aria-label={`Open screenshot ${i + 1}${shot.caption ? `: ${shot.caption}` : ''}`}>
              <img src={imageUrl(shot.file, 'thumb')} alt={shot.caption ?? `${title} screenshot ${i + 1}`} loading="lazy" className="aspect-[16/10] w-full object-cover" />
            </button>
            {shot.caption && <p className="mt-1.5 text-sm text-muted-foreground">{shot.caption}</p>}
          </li>
        ))}
      </ul>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-5xl p-3">
          <DialogTitle className="sr-only">{title} screenshot</DialogTitle>
          <DialogDescription className="sr-only">{open?.caption ?? 'Full-size screenshot'}</DialogDescription>
          {open && <img src={imageUrl(open.file, 'full')} alt={open.caption ?? `${title} screenshot`} className="max-h-[80dvh] w-full rounded-sm object-contain" />}
          {open?.caption && <p className="px-1 text-sm text-muted-foreground">{open.caption}</p>}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ProjectSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading project" className="space-y-6 pt-4">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-12 w-2/3" />
      <Skeleton className="h-5 w-full max-w-xl" />
      <Skeleton className="aspect-[16/9] w-full" />
      <Skeleton className="h-24 w-full max-w-prose" />
    </div>
  );
}

export default function PublicProject({ username, slug }: { username: string; slug: string }) {
  const { data, isLoading, isError } = usePublicProject(username, slug);
  if (isLoading) {
    return (
      <PublicFrame accent="ink" showBranding={false}>
        <ProjectSkeleton />
      </PublicFrame>
    );
  }
  if (isError || !data) return <MissingPage title="No such project" body="It may have been unpublished or moved." />;

  const { profile, project, categories } = data;
  return (
    <PublicFrame accent={profile.accent} showBranding={data.showBranding} seed={profile.username}>
      <article className="space-y-10 pt-4">
        <header className="space-y-5">
          <Link href={`/u/${profile.username}`} className="pressable inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <Avatar profile={profile} size="sm" />
            {profile.displayName}
          </Link>
          {project.status === 'draft' && <Badge variant="warning">Draft — only you can see this</Badge>}
          <h1 className="text-4xl font-semibold sm:text-6xl">{project.title}</h1>
          {project.summary && <p className="max-w-2xl text-xl text-muted-foreground">{project.summary}</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">{ProjectKind.labels[project.kind]}</Badge>
            {categories.map((c) => (
              <Badge key={c.id} variant="outline" className="font-normal text-muted-foreground">
                {c.name}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            {project.projectUrl && (
              <Button asChild size="lg">
                <a href={project.projectUrl} target="_blank" rel="noopener noreferrer">
                  Visit {hostOf(project.projectUrl)} <ArrowUpRight />
                </a>
              </Button>
            )}
            {project.repoUrl && (
              <Button asChild size="lg" variant="outline">
                <a href={project.repoUrl} target="_blank" rel="noopener noreferrer">
                  <Code2 /> Source code
                </a>
              </Button>
            )}
            <ShareButton
              className="h-12 px-6 text-base"
              subject={{
                kind: 'project',
                title: project.title,
                description: project.summary,
                maker: profile.displayName,
                url: `${window.location.origin}/u/${profile.username}/${project.slug}`,
              }}
            />
          </div>
        </header>

        {project.embedUrl ? (
          <EmbedFrame url={project.embedUrl} title={project.title} height={project.embedHeight} />
        ) : (
          displayImage(project) && <img src={imageUrl(displayImage(project)!, 'cover')} alt="" className="w-full rounded-lg border object-cover" />
        )}

        {project.description && (
          <section aria-label="About" className="max-w-prose space-y-3">
            <h2 className="eyebrow">About</h2>
            <p className="whitespace-pre-line text-lg leading-relaxed">{project.description}</p>
          </section>
        )}

        <Gallery screenshots={project.screenshots} title={project.title} />

        {project.links.length > 0 && (
          <section aria-label="Links" className="space-y-3">
            <h2 className="eyebrow">Elsewhere</h2>
            <SocialLinks links={project.links} />
          </section>
        )}

        {project.feedbackEnabled && project.status === 'published' && (
          <section aria-label="Feedback" className="max-w-xl space-y-4 border-t pt-10">
            <h2 className="text-2xl font-semibold">Tell {profile.displayName} what you think</h2>
            <FeedbackForm projectId={project.id} ownerName={profile.displayName} />
          </section>
        )}
      </article>
    </PublicFrame>
  );
}
