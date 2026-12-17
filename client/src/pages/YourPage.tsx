import { Copy, ExternalLink, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PageAccent, PageLayout } from '@shared/enums';
import type { Profile } from '@shared/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/AppShell';
import { DisclosureSection } from '@/components/DisclosureSection';
import { Field, ToggleRow } from '@/components/Field';
import { ImagePicker } from '@/components/ImagePicker';
import { LinksEditor } from '@/components/LinksEditor';
import { LockedHint } from '@/components/LockedHint';
import { useMe, useProfileLinks, useUpdateProfile } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';
import { cn } from '@/lib/utils';

type Draft = Omit<Profile, 'id'>;
const KEYS: (keyof Draft)[] = ['username', 'displayName', 'headline', 'bio', 'avatar', 'accent', 'layout', 'isPublic', 'listed'];

function changed(saved: Draft, draft: Draft): Partial<Draft> {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) {
    const next = typeof draft[k] === 'string' && (draft[k] as string).trim() === '' && (k === 'headline' || k === 'bio') ? null : draft[k];
    if (saved[k] !== next) out[k] = next;
  }
  return out as Partial<Draft>;
}

export default function YourPage() {
  const me = useMe();
  const links = useProfileLinks();
  const update = useUpdateProfile();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);

  useEffect(() => {
    if (me.data && !saved) {
      const { id: _id, ...rest } = me.data.profile;
      setDraft(rest);
      setSaved(rest);
    }
  }, [me.data, saved]);

  if (!me.data || !draft || !saved) {
    return (
      <div className="mx-auto max-w-2xl space-y-6" aria-busy="true" aria-label="Loading your page settings">
        <Skeleton className="h-10 w-48" />
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }

  const limits = me.data.limits;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const changes = changed(saved, draft);
  const dirty = Object.keys(changes).length > 0;
  const address = `${window.location.origin}/u/${saved.username}`;

  return (
    <form
      className="mx-auto max-w-2xl"
      onSubmit={(e) => {
        e.preventDefault();
        update.mutate(changes, {
          onSuccess: (profile) => {
            const { id: _id, ...rest } = profile;
            setDraft(rest);
            setSaved(rest);
            toast.success('Saved');
          },
          onError: (error) => toast.error(errorMessage(error)),
        });
      }}
    >
      <PageHeader title="Your page" description="How your window looks and where it lives." />

      <div className="mb-8 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
        <code className="min-w-0 flex-1 truncate px-1 font-mono text-sm">{address}</code>
        <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(address).then(() => toast.success('Address copied'))}>
          <Copy /> Copy
        </Button>
        <Button asChild variant="outline" size="sm">
          <a href={`/u/${saved.username}`} target="_blank" rel="noreferrer">
            <ExternalLink /> Open
          </a>
        </Button>
      </div>

      <div className="space-y-5 pb-6">
        <Field label="Name" htmlFor="yp-name">
          <Input id="yp-name" required maxLength={80} value={draft.displayName} onChange={(e) => set('displayName', e.target.value)} />
        </Field>
        <Field label="Headline" htmlFor="yp-headline" hint="A line under your name. “I build small tools for big spreadsheets.”">
          <Input id="yp-headline" maxLength={140} value={draft.headline ?? ''} onChange={(e) => set('headline', e.target.value)} />
        </Field>
        <Field label="Username" htmlFor="yp-username" hint="Lowercase letters, numbers and dashes. Changing it changes your address.">
          <div className="flex items-center rounded-md border border-input bg-card focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
            <span className="pl-3 font-mono text-sm text-muted-foreground">/u/</span>
            <Input
              id="yp-username"
              required
              minLength={3}
              maxLength={30}
              pattern="[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?"
              autoCapitalize="none"
              spellCheck={false}
              className="border-0 bg-transparent pl-0 font-mono focus-visible:outline-none"
              value={draft.username}
              onChange={(e) => set('username', e.target.value.toLowerCase())}
            />
          </div>
        </Field>
        <ToggleRow id="yp-public" label="Page is public" hint="Turn off to hide your page and every project on it.">
          <Switch id="yp-public" checked={draft.isPublic} onCheckedChange={(on) => set('isPublic', on)} />
        </ToggleRow>
        <ToggleRow
          id="yp-listed"
          label="List in the Vitrin directory"
          hint={
            draft.isPublic
              ? 'Your page and its published projects appear on the Vitrin home page and in search engines. Off: reachable only by its link.'
              : 'Make the page public first.'
          }
        >
          <Switch id="yp-listed" checked={draft.isPublic && draft.listed} disabled={!draft.isPublic} onCheckedChange={(on) => set('listed', on)} />
        </ToggleRow>
      </div>

      <DisclosureSection title="Photo and bio" hint="A face and a few sentences">
        <Field label="Photo" htmlFor="yp-avatar">
          <ImagePicker label="photo" shape="round" value={draft.avatar} onChange={(v) => set('avatar', v)} />
        </Field>
        <Field label="Bio" htmlFor="yp-bio">
          <Textarea id="yp-bio" maxLength={2000} className="min-h-[120px]" value={draft.bio ?? ''} onChange={(e) => set('bio', e.target.value)} />
        </Field>
      </DisclosureSection>

      <DisclosureSection title="Social links" hint={`${links.data?.length ?? 0} links on your page`}>
        <LinksEditor links={links.data ?? []} projectId={null} max={limits.maxLinksPerOwner} />
      </DisclosureSection>

      <DisclosureSection title="Appearance" hint="Layout and accent colour">
        <div className="space-y-2">
          <span className="text-sm font-medium">Layout</span>
          <div className="flex gap-2" role="radiogroup" aria-label="Layout">
            {PageLayout.options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={draft.layout === o.value}
                onClick={() => set('layout', o.value)}
                className={cn('pressable rounded-md border px-4 py-2 text-sm', draft.layout === o.value ? 'border-foreground bg-secondary font-semibold' : 'bg-card text-muted-foreground')}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <span className="flex items-center gap-2 text-sm font-medium">
            Accent {!limits.customAccent && <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="Pro feature" />}
          </span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Accent colour">
            {PageAccent.options.map((o) => {
              const locked = !limits.customAccent && o.value !== 'ink';
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={draft.accent === o.value}
                  disabled={locked}
                  data-accent={o.value}
                  onClick={() => set('accent', o.value)}
                  className={cn(
                    'pressable flex items-center gap-2 rounded-md border px-3 py-2 text-sm disabled:opacity-50',
                    draft.accent === o.value ? 'border-foreground bg-secondary font-semibold' : 'bg-card text-muted-foreground',
                  )}
                >
                  <span aria-hidden className="h-4 w-4 rounded-full bg-primary" />
                  {o.label}
                </button>
              );
            })}
          </div>
          {!limits.customAccent && <LockedHint>Accent themes are part of Pro.</LockedHint>}
        </div>
      </DisclosureSection>

      <div className="mt-6 flex items-center justify-end gap-2 border-t pt-6">
        {dirty && (
          <Button type="button" variant="ghost" onClick={() => setDraft(saved)}>
            Discard
          </Button>
        )}
        <Button type="submit" disabled={!dirty || update.isPending}>
          {update.isPending ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
