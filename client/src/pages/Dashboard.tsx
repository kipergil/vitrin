import { ChevronDown, ChevronUp, ExternalLink, GripVertical, ListPlus, Plus, Sparkles } from 'lucide-react';
import { displayImage, IMPORT_MAX_LINKS, moveItem, parseImportLinks } from '@shared/logic';
import { useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';
import { ProjectKind } from '@shared/enums';
import type { ImportResult, Project } from '@shared/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader, UsageMeter } from '@/components/AppShell';
import { DisclosureSection } from '@/components/DisclosureSection';
import { Field, NativeSelect } from '@/components/Field';
import { LockedHint } from '@/components/LockedHint';
import { useCreateProject, useImportLinks, useMe, useProjects, useReorderProjects, useUpdateProject, useUrlPreview } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';
import { imageUrl } from '@/lib/utils';

/**
 * Creation asks for the link first: one GET of that page suggests a title and
 * description, which the member can keep or overwrite. Then a title and what
 * it is. Everything else waits in the editor or behind "More details".
 */
function NewProjectDialog({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ProjectKind>('app');
  const [projectUrl, setProjectUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [description, setDescription] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [, navigate] = useLocation();
  const create = useCreateProject();
  const preview = useUrlPreview();

  function reset() {
    setTitle('');
    setKind('app');
    setProjectUrl('');
    setSummary('');
    setRepoUrl('');
    setDescription('');
    setDetailsOpen(false);
    preview.reset();
  }

  function fetchDetails() {
    const url = projectUrl.trim();
    if (!url) return;
    preview.mutate(url, {
      onSuccess: (found) => {
        if (found.error) {
          toast.message(found.error, { description: 'Fill the details in yourself.' });
          return;
        }
        // Fill what the member has not typed yet; never overwrite their own words.
        if (found.title && !title.trim()) setTitle(found.title);
        if (found.description) {
          if (!summary.trim()) setSummary(found.description.length > 240 ? `${found.description.slice(0, 239).trimEnd()}…` : found.description);
          if (!description.trim() && found.description.length > 240) setDescription(found.description);
          setDetailsOpen(true);
        }
        toast.success('Filled in from the page — check and edit before creating.');
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    create.mutate(
      {
        title,
        kind,
        ...(projectUrl.trim() && { projectUrl: projectUrl.trim() }),
        ...(summary.trim() && { summary }),
        ...(description.trim() && { description }),
        ...(repoUrl.trim() && { repoUrl }),
      },
      {
        onSuccess: (project) => {
          setOpen(false);
          reset();
          navigate(`/dashboard/projects/${project.id}`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button disabled={disabled} className="h-9 px-3 sm:h-10 sm:px-4">
          <Plus />
          <span className="sm:hidden">New</span>
          <span className="hidden sm:inline">New project</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Start with its link and we will fill in the title and description from the page. It starts as a draft.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Link" htmlFor="np-url" hint="Where people can use it. Optional — or skip it and type the details.">
            <div className="flex gap-2">
              <Input
                id="np-url"
                type="url"
                inputMode="url"
                placeholder="https://"
                autoFocus
                value={projectUrl}
                onChange={(e) => setProjectUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !projectUrl.trim()) return;
                  e.preventDefault(); // Enter here fetches; it does not create the project
                  fetchDetails();
                }}
              />
              <Button type="button" variant="outline" onClick={fetchDetails} disabled={!projectUrl.trim() || preview.isPending} className="shrink-0">
                <Sparkles /> {preview.isPending ? 'Fetching…' : 'Fetch details'}
              </Button>
            </div>
          </Field>
          <Field label="Title" htmlFor="np-title">
            <Input id="np-title" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sales dashboard" />
          </Field>
          <Field label="What is it?" htmlFor="np-kind">
            <NativeSelect id="np-kind" value={kind} onChange={(e) => setKind(e.target.value as ProjectKind)}>
              {ProjectKind.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <DisclosureSection key={detailsOpen ? 'open' : 'closed'} defaultOpen={detailsOpen} title="More details" hint="One-line summary, repository">
            <Field label="Summary" htmlFor="np-summary">
              <Textarea id="np-summary" maxLength={240} value={summary} onChange={(e) => setSummary(e.target.value)} className="min-h-[72px]" />
            </Field>
            <Field label="Repository" htmlFor="np-repo">
              <Input id="np-repo" type="url" inputMode="url" placeholder="https://github.com/you/project" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} />
            </Field>
          </DisclosureSection>
          <DialogFooter>
            <Button type="submit" disabled={create.isPending || !title.trim()}>
              {create.isPending ? 'Creating…' : 'Create draft'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Paste a list of links; each becomes a draft titled and described from its page.
 * The count under the box comes from the same parser the server uses, so what it
 * promises is what gets imported.
 */
function ImportLinksDialog({ disabled, room }: { disabled: boolean; room: number }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const importLinks = useImportLinks();
  const parsed = parseImportLinks(text);
  const found = parsed.urls.length;

  function close(next: boolean) {
    setOpen(next);
    if (!next) {
      setText('');
      setResult(null);
      importLinks.reset();
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    importLinks.mutate(text, {
      onSuccess: (r) => setResult(r),
      onError: (error) => toast.error(errorMessage(error)),
    });
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={disabled} className="h-9 px-3 sm:h-10 sm:px-4">
          <ListPlus />
          <span className="sm:hidden">Import</span>
          <span className="hidden sm:inline">Import links</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import links</DialogTitle>
          <DialogDescription>
            Paste up to {IMPORT_MAX_LINKS} links, one per line. Each becomes a draft with its page&rsquo;s title and description, and a
            screenshot is taken in the background.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-4">
            <p className="font-medium">
              <span className="tabular-nums">{result.created.length}</span> {result.created.length === 1 ? 'draft' : 'drafts'} created
              {result.created.length > 0 && <span className="font-normal text-muted-foreground"> — screenshots are on their way.</span>}
            </p>
            {result.created.length > 0 && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                {result.created.map((p) => (
                  <li key={p.id} className="truncate">
                    <Link href={`/dashboard/projects/${p.id}`} className="hover:underline">
                      {p.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {(result.skipped.length > 0 || result.invalid.length > 0 || result.overflow > 0) && (
              <div className="space-y-1 rounded-md border bg-muted/50 p-3 text-sm">
                <p className="font-medium">Not imported</p>
                <ul className="max-h-40 space-y-1 overflow-y-auto text-muted-foreground">
                  {result.skipped.map((s) => (
                    <li key={s.url} className="break-all">
                      {s.url} — {s.reason}
                    </li>
                  ))}
                  {result.invalid.map((t) => (
                    <li key={t} className="break-all">
                      {t} — not a usable link
                    </li>
                  ))}
                  {result.overflow > 0 && <li>{`${result.overflow} more beyond the ${IMPORT_MAX_LINKS}-link limit — import them in a second batch`}</li>}
                </ul>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setResult(null); setText(''); }}>
                Import more
              </Button>
              <Button type="button" onClick={() => close(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Links" htmlFor="import-links">
              <Textarea
                id="import-links"
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'https://my-app.vercel.app\nhttps://github.com/me/script\nexample.com/widget'}
                className="min-h-[180px] font-mono text-sm"
                maxLength={20000}
              />
            </Field>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              <span className="tabular-nums">{found}</span> {found === 1 ? 'link' : 'links'} found
              {parsed.overflow > 0 && `, ${parsed.overflow} over the limit`}
              {parsed.invalid.length > 0 && `, ${parsed.invalid.length} not usable`}
              {found > room && ` — your plan has room for ${room} more`}
            </p>
            <DialogFooter>
              <Button type="submit" disabled={!found || importLinks.isPending}>
                {importLinks.isPending ? 'Reading pages…' : `Import ${found || ''} as drafts`.replace('  ', ' ')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface Reorder {
  index: number;
  total: number;
  move: (from: number, to: number) => void;
  dragging: number | null;
  setDragging: (index: number | null) => void;
}

/**
 * The member's order, which is also the default order on their public page.
 * Drag a row by its handle, or use the up/down buttons (keyboard and touch,
 * where native drag-and-drop does not work).
 */
function ProjectList({ projects, username }: { projects: Project[]; username: string }) {
  const reorder = useReorderProjects();
  const [dragging, setDragging] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const move = (from: number, to: number) => {
    const next = moveItem(projects, from, to);
    if (next === projects || from === to || to < 0 || to >= projects.length) return;
    setAnnouncement(`${projects[from].title} moved to position ${to + 1} of ${projects.length}`);
    reorder.mutate(
      next.map((p) => p.id),
      { onError: (error) => toast.error(errorMessage(error)) },
    );
  };
  return (
    <>
      <p className="mb-2 text-sm text-muted-foreground">Drag to reorder. Your page shows projects in this order by default.</p>
      <ul className="divide-y border-y">
        {projects.map((p, index) => (
          <ProjectRow key={p.id} project={p} username={username} order={{ index, total: projects.length, move, dragging, setDragging }} />
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </>
  );
}

function ProjectRow({ project, username, order }: { project: Project; username: string; order: Reorder }) {
  const update = useUpdateProject(project.id);
  const published = project.status === 'published';
  const { index, total, move, dragging, setDragging } = order;
  const [over, setOver] = useState(false);
  return (
    <li
      className={`flex items-center gap-3 py-4 transition-colors sm:gap-4 ${dragging === index ? 'opacity-50' : ''} ${over && dragging !== null && dragging !== index ? 'bg-primary/5' : ''}`}
      draggable
      onDragStart={(e) => {
        setDragging(index);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(index));
      }}
      onDragEnd={() => {
        setDragging(null);
        setOver(false);
      }}
      onDragOver={(e) => {
        if (dragging === null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!over) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (dragging !== null) move(dragging, index);
        setDragging(null);
      }}
    >
      <div className="flex shrink-0 items-center gap-0.5">
        <GripVertical aria-hidden className="hidden h-5 w-5 cursor-grab text-muted-foreground/60 sm:block" />
        <div className="flex flex-col">
          <Button type="button" variant="ghost" size="icon" className="h-6 w-6" aria-label={`Move ${project.title} up`} disabled={index === 0} onClick={() => move(index, index - 1)}>
            <ChevronUp />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-6 w-6" aria-label={`Move ${project.title} down`} disabled={index === total - 1} onClick={() => move(index, index + 1)}>
            <ChevronDown />
          </Button>
        </div>
      </div>
      <Link href={`/dashboard/projects/${project.id}`} className="pressable block aspect-[16/10] w-24 shrink-0 overflow-hidden rounded-md border bg-muted sm:w-32" aria-label={`Edit ${project.title}`}>
        {displayImage(project) ? (
          <img src={imageUrl(displayImage(project)!, 'thumb')} alt="" className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden className="grid h-full w-full place-items-center font-display text-2xl font-semibold text-muted-foreground/60">
            {project.title.slice(0, 1).toUpperCase()}
          </span>
        )}
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/dashboard/projects/${project.id}`} className="line-clamp-2 break-words font-display text-lg font-semibold leading-snug hover:underline">
          {project.title}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary">{ProjectKind.labels[project.kind]}</Badge>
          {project.embedEnabled && <Badge variant="outline">Live embed</Badge>}
          {project.featured && <Badge variant="outline">Featured</Badge>}
        </div>
      </div>
      <label className="flex shrink-0 items-center gap-2 text-sm">
        <span className={`hidden sm:inline ${published ? 'text-success' : 'text-muted-foreground'}`}>{published ? 'Published' : 'Draft'}</span>
        <Switch
          checked={published}
          disabled={update.isPending}
          aria-label={`${project.title} is ${published ? 'published' : 'a draft'}`}
          onCheckedChange={(on) => update.mutate({ status: on ? 'published' : 'draft' }, { onError: (error) => toast.error(errorMessage(error)) })}
        />
      </label>
      {published && (
        <Button asChild variant="ghost" size="icon" className="hidden sm:inline-flex">
          <a href={`/u/${username}/${project.slug}`} target="_blank" rel="noreferrer" aria-label={`View ${project.title} on your page`}>
            <ExternalLink />
          </a>
        </Button>
      )}
    </li>
  );
}

function RowsSkeleton() {
  return (
    <ul className="divide-y border-y" aria-busy="true" aria-label="Loading projects">
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className="flex items-center gap-4 py-4">
          <Skeleton className="aspect-[16/10] w-24 sm:w-32" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-5 w-24" />
          </div>
          <Skeleton className="h-6 w-28" />
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const me = useMe();
  const projects = useProjects();
  const atLimit = Boolean(me.data && me.data.usage.projects >= me.data.limits.maxProjects);

  return (
    <>
      <PageHeader
        title="Projects"
        description="Everything in your window. Drafts stay private until you publish them."
        action={
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            {me.data && <UsageMeter label="Projects" used={me.data.usage.projects} max={me.data.limits.maxProjects} />}
            <div className="flex flex-wrap gap-2">
              <ImportLinksDialog disabled={atLimit || !me.data} room={me.data ? Math.max(0, me.data.limits.maxProjects - me.data.usage.projects) : 0} />
              <NewProjectDialog disabled={atLimit || !me.data} />
            </div>
          </div>
        }
      />
      {atLimit && me.data && (
        <div className="mb-6">
          <LockedHint>{`Your plan includes ${me.data.limits.maxProjects} projects.`}</LockedHint>
        </div>
      )}
      {projects.isLoading || !me.data ? (
        <RowsSkeleton />
      ) : projects.isError ? (
        <p role="alert" className="text-destructive">
          {errorMessage(projects.error)}
        </p>
      ) : projects.data!.length === 0 ? (
        <div className="rounded-lg border border-dashed px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold">The window is empty</h2>
          <p className="mx-auto mt-2 max-w-sm text-muted-foreground">Add the first thing you have built — an app, a script, a dashboard. It takes a title to start.</p>
        </div>
      ) : (
        <ProjectList projects={projects.data!} username={me.data!.profile.username} />
      )}
    </>
  );
}
