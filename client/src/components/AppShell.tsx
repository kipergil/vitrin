import { Moon, Sun } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { ProfileLink } from '@/components/ProfileLink';
import { AccountButton } from '@/lib/auth';
import { useFeedback, useMe } from '@/lib/hooks';
import { toggleTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('pressable inline-flex items-center gap-2 font-display text-xl font-semibold', className)}>
      <span aria-hidden className="grid h-6 w-6 place-items-center rounded-[5px] bg-foreground">
        <span className="h-3 w-3 rounded-[2px] bg-accent" />
      </span>
      Vitrin
    </Link>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  return (
    <Button variant="ghost" size="icon" aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setDark(toggleTheme())}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

const NAV = [
  { href: '/dashboard', label: 'Projects' },
  { href: '/dashboard/categories', label: 'Categories' },
  { href: '/dashboard/page', label: 'Your page' },
  { href: '/dashboard/preview', label: 'Preview' },
  { href: '/dashboard/feedback', label: 'Feedback' },
  { href: '/dashboard/billing', label: 'Plan' },
];

/** The member area frame: wordmark, section nav, and the always-visible public link. */
export function AppShell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const me = useMe();
  const feedback = useFeedback();
  const unread = feedback.data?.filter((f) => f.status === 'new').length ?? 0;
  const isActive = (href: string) => (href === '/dashboard' ? location === href || location.startsWith('/dashboard/projects') : location.startsWith(href));

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-sticky border-b bg-background/85 backdrop-blur">
        <div className="container flex h-14 items-center justify-between gap-4">
          <Wordmark className="shrink-0" />
          <div className="flex min-w-0 items-center gap-1">
            {me.data && <ProfileLink username={me.data.profile.username} />}
            <ThemeToggle />
            <AccountButton />
          </div>
        </div>
        <nav aria-label="Sections" className="container -mb-px flex gap-1 overflow-x-auto">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className={cn(
                'pressable flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm',
                isActive(item.href) ? 'border-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
              {item.href === '/dashboard/feedback' && unread > 0 && (
                <span className="tabular rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-foreground">{unread}</span>
              )}
            </Link>
          ))}
        </nav>
      </header>
      <main className="container py-8 sm:py-10">{children}</main>
      <footer className="container border-t py-6 text-center text-xs text-muted-foreground">
        <a href="/terms.html" className="hover:text-foreground">Terms &amp; refunds</a>
      </footer>
    </div>
  );
}

export function PageHeader({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-prose text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** "3 / 6" with a bar. Reads the same limits the server enforces. */
export function UsageMeter({ label, used, max }: { label: string; used: number; max: number }) {
  const ratio = Math.min(1, max ? used / max : 0);
  return (
    <div className="min-w-[9rem]">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular font-medium">
          {used.toLocaleString()} / {max.toLocaleString()}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={max}>
        <div className={cn('h-full rounded-full', ratio >= 1 ? 'bg-warning' : 'bg-primary')} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}
