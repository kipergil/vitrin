import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

/**
 * THE progressive-disclosure primitive. Every form shows the few fields a
 * first-time member needs and tucks the rest into these, so no form hand-rolls
 * its own collapsing.
 */
export function DisclosureSection({
  title,
  hint,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string;
  hint?: string;
  badge?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-t">
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-4 py-4 text-left active:opacity-70">
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold">
            {title}
            {badge}
          </span>
          {hint && <span className="mt-0.5 block truncate text-sm text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 pb-6">{children}</CollapsibleContent>
    </Collapsible>
  );
}
