import { Lock } from 'lucide-react';
import { Link } from 'wouter';

/** Shown where the member's plan stops. The decision itself is made on the server; this only explains it. */
export function LockedHint({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
      <span>
        {children}{' '}
        <Link href="/dashboard/billing" className="font-medium underline underline-offset-4 hover:text-primary">
          See plans
        </Link>
      </span>
    </p>
  );
}
