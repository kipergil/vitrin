import { ArrowLeft, Camera, CircleAlert, CircleCheck, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';
import { ProjectKind, ProjectStatus, ScreenshotStatus } from '@shared/enums';
import type { ProjectDetail } from '@shared/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { DisclosureSection } from '@/components/DisclosureSection';
import { Field, NativeSelect, ToggleRow } from '@/components/Field';
import { IMAGE_ACCEPT, ImagePicker } from '@/components/ImagePicker';
import { LinksEditor } from '@/components/LinksEditor';
import { LockedHint } from '@/components/LockedHint';
import { useAddScreenshot, useCategories, useDeleteProject, useDeleteScreenshot, useEmbedCheck, useMe, useProject, useRetakeScreenshot, useUpdateProject } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';
import { imageUrl } from '@/lib/utils';

/**
 * The screenshot the job takes of the project's link. It is not the cover and
 * not in the gallery: it fills in for the cover when there is none.
 */
function AutoScreenshot({ project, usedAsCover, linkChanged }: { project: ProjectDetail; usedAsCover: boolean; linkChanged: boolean }) {
  const retake = useRetakeScreenshot(project.id);
  const status = project.screenshotStatus;
  const busy = status === 'pending' || retake.isPending;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">Automatic screenshot</span>
        <span className="text-xs text-muted-foreground">{usedAsCover ? 'Shown as the cover while none is set' : 'Your cover is shown instead'}</span>
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="aspect-[16/10] w-48 overflow-hidden rounded-md border bg-muted">
          {project.autoScreenshot ? (
            <img src={imageUrl(project.autoScreenshot, 'thumb')} alt="Automatic screenshot of the project page" className={busy ? 'h-full w-full object-cover opacity-50' : 'h-full w-full object-cover'} />
          ) : busy ? (
            <Skeleton className="h-full w-full rounded-none" />
          ) : (
            <span className="grid h-full w-full place-items-center px-3 text-center text-xs text-muted-foreground">
              {project.projectUrl ? 'Not taken yet' : 'Add the project link to get one'}
            </span>
          )}
        </div>
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-1.5 text-muted-foreground" role="status">
            {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
            {busy ? 'Taking a screenshot…' : status ? ScreenshotStatus.labels[status] : 'Not taken yet'}
            {status === 'failed' && !busy && ' — retried automatically within a day'}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!project.projectUrl || busy || linkChanged}
            onClick={() => retake.mutate(undefined, { onError: (error) => toast.error(errorMessage(error)) })}
          >
            <Camera /> {project.autoScreenshot ? 'Take a new one' : 'Take it now'}
          </Button>
          {linkChanged && <p className="text-xs text-muted-foreground">Save the new link first.</p>}
        </div>
      </div>
    </div>
  );
}

type Draft = Pick<
  ProjectDetail,
  'title' | 'summary' | 'description' | 'kind' | 'status' | 'projectUrl' | 'repoUrl' | 'embedUrl' | 'embedEnabled' | 'embedHeight' | 'coverImage' | 'featured' | 'listed' | 'feedbackEnabled' | 'sortOrder' | 'categoryIds'
>;

const EDITABLE: (keyof Draft)[] = [
  'title', 'summary', 'description', 'kind', 'status', 'projectUrl', 'repoUrl', 'embedUrl', 'embedEnabled', 'embedHeight', 'coverImage', 'featured', 'listed', 'feedbackEnabled', 'sortOrder', 'categoryIds',
];

const pick = (p: ProjectDetail): Draft => Object.fromEntries(EDITABLE.map((k) => [k, p[k]])) as Draft;

/** Only the fields that actually changed are sent: an untouched field must stay absent from the request. */
export function changedFields(saved: Draft, draft: Draft): Partial<Draft> {
  const out: Record<string, unknown> = {};
  for (const key of EDITABLE) {
    const a = saved[key];
    const b = typeof draft[key] === 'string' && (draft[key] as string).trim() === '' && key !== 'title' ? null : draft[key];
    if (JSON.stringify(a) !== JSON.stringify(b)) out[key] = b;
  }
  return out as Partial<Draft>;
}

function Screenshots({ project, max }: { project: ProjectDetail; max: number }) {
  const input = useRef<HTMLInputElement>(null);
  const add = useAddScreenshot(project.id);
  const remove = useDeleteScreenshot(project.id);
  const full = project.screenshots.length >= max;
  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {project.screenshots.map((shot, i) => (
          <li key={shot.id} className="group relative overflow-hidden rounded-md border bg-muted">
            <img src={imageUrl(shot.file, 'thumb')} alt={`Screenshot ${i + 1}`} className="aspect-[16/10] w-full object-cover" />
            <Button type="button" variant="secondary" size="icon" className="absolute right-1.5 top-1.5 h-7 w-7" aria-label={`Remove screenshot ${i + 1}`} onClick={() => remove.mutate(shot.id)}>
              <Trash2 />
            </Button>
          </li>
        ))}
        {!full && (
          <li>
            <button
              type="button"
              disabled={add.isPending}
              onClick={() => input.current?.click()}
              className="pressable grid aspect-[16/10] w-full place-items-center rounded-md border border-dashed border-input text-muted-foreground hover:border-foreground/40 hover:text-foreground"
            >
              <span className="flex flex-col items-center gap-1 text-xs">
                {add.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ImagePlus className="h-5 w-5" aria-hidden />}
                Add screenshot
              </span>
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) add.mutate(file, { onError: (error) => toast.error(errorMessage(error)) });
          e.target.value = '';
        }}
      />
      <p className="tabular text-xs text-muted-foreground">
        {project.screenshots.length} of {max} screenshots used
      </p>
      {full && <LockedHint>{`Your plan includes ${max} screenshots per project.`}</LockedHint>}
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-6" aria-busy="true" aria-label="Loading project">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-10 w-2/3" />
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  );
}

export default function ProjectEditor({ id }: { id: string }) {
  const project = useProject(id);
  const me = useMe();
  const categories = useCategories();
  const update = useUpdateProject(id);
  const del = useDeleteProject();
  const check = useEmbedCheck();
  const [, navigate] = useLocation();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);

  useEffect(() => {
    if (project.data && !saved) {
      setDraft(pick(project.data));
      setSaved(pick(project.data));
    }
  }, [project.data, saved]);

  const changes = useMemo(() => (draft && saved ? changedFields(saved, draft) : {}), [draft, saved]);
  const dirty = Object.keys(changes).length > 0;

  if (project.isError) {
    return (
      <p role="alert" className="text-destructive">
        {errorMessage(project.error)}
      </p>
    );
  }
  if (!project.data || !draft || !me.data) return <EditorSkeleton />;

  const limits = me.data.limits;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const embedLocked = !saved?.embedEnabled && me.data.usage.embeds >= limits.maxEmbeds;

  function save(e: React.FormEvent) {
    e.preventDefault();
    update.mutate(changes, {
      onSuccess: (next) => {
        setDraft(pick(next));
        setSaved(pick(next));
        toast.success('Saved');
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-2xl pb-24">
      <Link href="/dashboard" className="pressable inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All projects
      </Link>
      <div className="mb-8 mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold sm:text-4xl">{saved?.title}</h1>
        <Badge variant={saved?.status === 'published' ? 'success' : 'secondary'}>{ProjectStatus.labels[saved?.status ?? 'draft']}</Badge>
      </div>

      <div className="space-y-5 pb-6">
        <Field label="Title" htmlFor="pe-title">
          <Input id="pe-title" required maxLength={120} value={draft.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <Field label="Summary" htmlFor="pe-summary" hint="One or two lines shown on your page and in link previews.">
          <Textarea id="pe-summary" maxLength={240} className="min-h-[72px]" value={draft.summary ?? ''} onChange={(e) => set('summary', e.target.value)} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="What is it?" htmlFor="pe-kind">
            <NativeSelect id="pe-kind" value={draft.kind} onChange={(e) => set('kind', e.target.value as ProjectKind)}>
              {ProjectKind.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Link" htmlFor="pe-url">
            <Input id="pe-url" type="url" inputMode="url" placeholder="https://" value={draft.projectUrl ?? ''} onChange={(e) => set('projectUrl', e.target.value)} />
          </Field>
        </div>
        <ToggleRow id="pe-status" label="Published" hint="Drafts are visible only to you.">
          <Switch id="pe-status" checked={draft.status === 'published'} onCheckedChange={(on) => set('status', on ? 'published' : 'draft')} />
        </ToggleRow>
        <ToggleRow
          id="pe-listed"
          label="Show in the directory"
          hint={
            me.data?.profile.listed
              ? 'While published, it appears on the Vitrin home page for anyone browsing.'
              : 'Takes effect once you list your page under “Your page”.'
          }
        >
          <Switch id="pe-listed" checked={draft.listed} onCheckedChange={(on) => set('listed', on)} />
        </ToggleRow>
      </div>

      <DisclosureSection title="Cover and screenshots" hint={`${project.data.screenshots.length} screenshots${draft.coverImage ? ', cover set' : ''}`}>
        <Field label="Cover image" htmlFor="pe-cover">
          <ImagePicker label="cover image" value={draft.coverImage} onChange={(v) => set('coverImage', v)} />
        </Field>
        <AutoScreenshot project={project.data} usedAsCover={!draft.coverImage} linkChanged={(draft.projectUrl ?? '') !== (project.data.projectUrl ?? '')} />
        <div className="space-y-2">
          <span className="text-sm font-medium">Screenshots</span>
          <Screenshots project={project.data} max={limits.maxScreenshotsPerProject} />
        </div>
      </DisclosureSection>

      <DisclosureSection title="Live embed" hint="Show the running site or a Power BI dashboard inside your page" badge={draft.embedEnabled ? <Badge variant="success">On</Badge> : undefined}>
        <Field label="URL or embed code" htmlFor="pe-embed" hint="Paste an https:// address, or the whole <iframe> snippet from Power BI, Looker Studio, Figma…">
          <Textarea
            id="pe-embed"
            className="min-h-[72px] font-mono text-xs"
            spellCheck={false}
            placeholder={'https://app.powerbi.com/view?r=…'}
            value={draft.embedUrl ?? ''}
            onChange={(e) => set('embedUrl', e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" disabled={!draft.embedUrl || check.isPending} onClick={() => check.mutate(draft.embedUrl ?? '')}>
            {check.isPending ? 'Checking…' : 'Check it can be embedded'}
          </Button>
          {check.data && (
            <span className="flex items-start gap-1.5 text-sm" role="status">
              {check.data.embeddable ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />}
              {check.data.reason ?? 'Looks good — the site allows embedding.'}
            </span>
          )}
        </div>
        <ToggleRow id="pe-embed-on" label="Show the embed on the project page">
          <Switch id="pe-embed-on" checked={draft.embedEnabled} disabled={embedLocked || !draft.embedUrl} onCheckedChange={(on) => set('embedEnabled', on)} />
        </ToggleRow>
        {embedLocked && <LockedHint>{`Your plan includes ${limits.maxEmbeds} live embed${limits.maxEmbeds === 1 ? '' : 's'}, and it is in use on another project.`}</LockedHint>}
        <Field label="Frame height (px)" htmlFor="pe-embed-h" className="max-w-[12rem]">
          <Input id="pe-embed-h" type="number" min={200} max={2000} step={10} className="tabular" value={draft.embedHeight} onChange={(e) => set('embedHeight', Number(e.target.value) || 600)} />
        </Field>
      </DisclosureSection>

      <DisclosureSection title="Description" hint="The longer story: what it does, how it was made">
        <Field label="Description" htmlFor="pe-desc">
          <Textarea id="pe-desc" maxLength={10000} className="min-h-[200px]" value={draft.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </DisclosureSection>

      <DisclosureSection title="Categories" hint={`${draft.categoryIds.length} selected`}>
        {categories.data?.length ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Categories">
            {categories.data.map((c) => {
              const on = draft.categoryIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('categoryIds', on ? draft.categoryIds.filter((x) => x !== c.id) : [...draft.categoryIds, c.id])}
                  className={`pressable rounded-full border px-3 py-1 text-sm ${on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground'}`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            You have no categories yet.{' '}
            <Link href="/dashboard/categories" className="font-medium text-foreground underline underline-offset-4">
              Create one
            </Link>
          </p>
        )}
      </DisclosureSection>

      <DisclosureSection title="Repository and links" hint="Source code, and where this project lives on social media">
        <Field label="Repository" htmlFor="pe-repo">
          <Input id="pe-repo" type="url" inputMode="url" placeholder="https://github.com/you/project" value={draft.repoUrl ?? ''} onChange={(e) => set('repoUrl', e.target.value)} />
        </Field>
        <div className="space-y-2">
          <span className="text-sm font-medium">Project links</span>
          <LinksEditor links={project.data.links} projectId={id} max={limits.maxLinksPerOwner} />
        </div>
      </DisclosureSection>

      <DisclosureSection title="Feedback and ordering" hint="Who can leave feedback, and where this sits on your page">
        <ToggleRow id="pe-fb" label="Accept feedback" hint="Visitors can leave a rating and a note.">
          <Switch id="pe-fb" checked={draft.feedbackEnabled} onCheckedChange={(on) => set('feedbackEnabled', on)} />
        </ToggleRow>
        <ToggleRow id="pe-feat" label="Featured" hint="Featured projects come first.">
          <Switch id="pe-feat" checked={draft.featured} onCheckedChange={(on) => set('featured', on)} />
        </ToggleRow>
        <Field label="Position" htmlFor="pe-sort" hint="Lower numbers come earlier." className="max-w-[12rem]">
          <Input id="pe-sort" type="number" min={0} max={100000} className="tabular" value={draft.sortOrder} onChange={(e) => set('sortOrder', Number(e.target.value) || 0)} />
        </Field>
      </DisclosureSection>

      <DisclosureSection title="Delete project" hint="Removes it, its screenshots and its feedback">
        <Dialog>
          <DialogTrigger asChild>
            <Button type="button" variant="destructive">
              <Trash2 /> Delete this project
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete “{saved?.title}”?</DialogTitle>
              <DialogDescription>Its screenshots, links and feedback go with it. This cannot be undone.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Keep it
                </Button>
              </DialogClose>
              <Button
                type="button"
                variant="destructive"
                disabled={del.isPending}
                onClick={() => del.mutate(id, { onSuccess: () => navigate('/dashboard'), onError: (error) => toast.error(errorMessage(error)) })}
              >
                {del.isPending ? 'Deleting…' : 'Delete project'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DisclosureSection>

      <div className="fixed inset-x-0 bottom-0 z-sticky border-t bg-background/90 backdrop-blur">
        <div className="container flex max-w-2xl items-center justify-between gap-4 py-3">
          <span className="text-sm text-muted-foreground" role="status">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </span>
          <div className="flex gap-2">
            {dirty && (
              <Button type="button" variant="ghost" onClick={() => setDraft(saved)}>
                Discard
              </Button>
            )}
            <Button type="submit" disabled={!dirty || update.isPending}>
              {update.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
