import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LinkPlatform } from '@shared/enums';
import type { SocialLink } from '@shared/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/Field';
import { PlatformIcon } from '@/components/PlatformIcon';
import { useCreateLink, useDeleteLink } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';
import { hostOf } from '@/lib/utils';

/** Social links for the profile (projectId null) or for one project. Same component, same rules. */
export function LinksEditor({ links, projectId, max }: { links: SocialLink[]; projectId: string | null; max: number }) {
  const [platform, setPlatform] = useState<LinkPlatform>('github');
  const [url, setUrl] = useState('');
  const create = useCreateLink(projectId);
  const remove = useDeleteLink(projectId);
  const full = links.length >= max;

  function add(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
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
                {hostOf(link.url)}
              </a>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${LinkPlatform.labels[link.platform]} link`} onClick={() => remove.mutate(link.id)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
        <div className="sm:w-40">
          <NativeSelect aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value as LinkPlatform)}>
            {LinkPlatform.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Input aria-label="Link URL" type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} required disabled={full} />
        <Button type="submit" variant="outline" disabled={full || create.isPending || !url}>
          <Plus /> Add
        </Button>
      </form>
      <p className="tabular text-xs text-muted-foreground">
        {links.length} of {max} links used
      </p>
    </div>
  );
}
