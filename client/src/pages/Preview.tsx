import { Monitor, RotateCw, Smartphone, Tablet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { PageHeader } from '@/components/AppShell';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useMe, useProjects } from '@/lib/hooks';
import { cn } from '@/lib/utils';

export const DEVICES = [
  { id: 'desktop', label: 'Desktop', icon: Monitor, width: null },
  { id: 'tablet', label: 'Tablet', icon: Tablet, width: 768 },
  { id: 'phone', label: 'Phone', icon: Smartphone, width: 390 },
] as const;
type DeviceId = (typeof DEVICES)[number]['id'];

/**
 * The public page exactly as a visitor sees it, in a same-origin frame. It is
 * read fresh each time this tab opens, when the browser tab regains focus
 * (after editing in another tab) and on Reload.
 */
export default function Preview() {
  const me = useMe();
  const projects = useProjects();
  const [device, setDevice] = useState<DeviceId>('desktop');
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  function reload() {
    setLoading(true);
    setVersion((v) => v + 1);
  }

  const username = me.data?.profile.username;
  const drafts = projects.data?.filter((p) => p.status !== 'published').length ?? 0;
  const width = DEVICES.find((d) => d.id === device)!.width;

  return (
    <>
      <PageHeader
        title="Preview"
        description={
          <>
            Your public page as visitors see it. Changes you save show up here when you return to this tab.
            {drafts > 0 && (
              <>
                {' '}
                <span className="tabular">{drafts}</span> {drafts === 1 ? 'draft is' : 'drafts are'} hidden until published —{' '}
                <Link href="/dashboard" className="underline underline-offset-4">
                  manage projects
                </Link>
                .
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Preview width" className="inline-flex rounded-md border bg-card p-0.5">
          {DEVICES.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={device === d.id}
              aria-label={d.label}
              onClick={() => setDevice(d.id)}
              className={cn(
                'pressable inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-sm',
                device === d.id ? 'bg-secondary font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <d.icon className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline" aria-hidden>
                {d.label}
              </span>
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={reload} disabled={!username}>
          <RotateCw /> Reload
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-muted/40 p-2 sm:p-3">
        <div className="relative mx-auto transition-[max-width]" style={{ maxWidth: width ? `${width}px` : '100%' }}>
          {(loading || !username) && <Skeleton className="absolute inset-0 rounded-md" aria-hidden />}
          {username && (
            <iframe
              key={version}
              src={`/u/${encodeURIComponent(username)}`}
              title="Preview of your public page"
              onLoad={() => setLoading(false)}
              className="block h-[75dvh] w-full rounded-md border bg-background"
            />
          )}
        </div>
      </div>
    </>
  );
}
