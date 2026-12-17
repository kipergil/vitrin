import { Check, Copy, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

/** The member's public address, absolute, as a visitor would type it. */
export const profileUrl = (username: string, origin = window.location.origin) => `${origin}/u/${username}`;

/**
 * Always-visible public address in the top bar: the path (truncated on
 * phones), a copy button and an open-in-new-tab button.
 */
export function ProfileLink({ username }: { username: string }) {
  const url = profileUrl(username);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Link copied');
    } catch {
      toast.error(`Could not copy. Your link is ${url}`);
    }
  }

  return (
    <div className="flex min-w-0 items-center rounded-md border bg-card">
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        title={url}
        className="pressable min-w-0 truncate px-2.5 py-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        /u/{username}
      </a>
      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-none border-l" onClick={copy} aria-label="Copy link to your page">
        {copied ? <Check /> : <Copy />}
      </Button>
      <Button asChild variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-l-none border-l">
        <a href={url} target="_blank" rel="noreferrer" aria-label="Open your page in a new tab">
          <ExternalLink />
        </a>
      </Button>
    </div>
  );
}
