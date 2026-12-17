import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LinkPlatform } from '@shared/enums';
import { resolveSocialLink, SOCIAL_PLACEHOLDER, socialLinkError } from '@shared/social';
import type { SocialLink } from '@shared/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/Field';
import { PlatformIcon } from '@/components/PlatformIcon';
import { useCreateLink, useDeleteLink } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';
import { shortLink } from '@/lib/utils';

/**
 * Social links for the profile (projectId null) or for one project. Same
 * component, same rules.
 *
 * Deliberately NOT a <form>: it sits inside the page's own form, and browsers
 * drop a nested <form>, so its submit button would post the whole page.
 * The Add button is type="button" and Enter in the URL field is handled here.
 *
 * The field takes a full URL or just a handle ("@ada"); the line under it shows
 * the address it will open, from the same resolver the server uses.
 */
export function LinksEditor({ links, projectId, max }: { links: SocialLink[]; projectId: string | null; max: number }) {
  const [platform, setPlatform] = useState<LinkPlatform>('github');
  const [url, setUrl] = useState('');
  const create = useCreateLink(projectId);
  const remove = useDeleteLink(projectId);
  const full = links.length >= max;
  const resolved = url.trim() ? resolveSocialLink(platform, url) : null;

  function add() {
    if (full || create.isPending || !url.trim()) return;
    if (!resolved) {
      toast.error(socialLinkError(platform));
      return;
    }
    create.mutate({ platform, url }, { onSuccess: () => setUrl(''), onError: (error) => toast.error(errorMessage(error)) });
  }

  return (
    <div className="space-y-3">
      {links.length > 0 && (
        <ul className="divide-y rounded-md border bg-card">
          {links.map((link) => (
            <li key={link.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <PlatformIcon platform={link.platform} className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="w-20 shrink-0 font-medium">{LinkPlatform.labels[link.platform]}</span>
              <a href={link.url} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate text-muted-foreground hover:text-foreground">
                {shortLink(link.url)}
              </a>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${LinkPlatform.labels[link.platform]} link`} onClick={() => remove.mutate(link.id)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div role="group" aria-label="Add a link" className="flex flex-col gap-2 sm:flex-row">
        <div className="sm:w-40">
          <NativeSelect aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value as LinkPlatform)}>
            {LinkPlatform.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Input
          aria-label="Link or handle"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={SOCIAL_PLACEHOLDER[platform]}
          aria-describedby="link-resolved"
          aria-invalid={Boolean(url.trim()) && !resolved}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault(); // keep Enter from submitting the surrounding page form
            add();
          }}
          disabled={full}
        />
        <Button type="button" variant="outline" onClick={add} disabled={full || create.isPending || !resolved}>
          <Plus /> {create.isPending ? 'Adding…' : 'Add'}
        </Button>
      </div>
      {url.trim() && (
        <p id="link-resolved" className={`break-all text-xs ${resolved ? 'text-muted-foreground' : 'text-destructive'}`}>
          {resolved ? `Links to ${resolved.replace(/^mailto:/, '')}` : socialLinkError(platform)}
        </p>
      )}
      <p className="tabular text-xs text-muted-foreground">
        {links.length} of {max} links used
      </p>
    </div>
  );
}
