import { Archive, MailOpen, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FeedbackStatus } from '@shared/enums';
import type { Feedback } from '@shared/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, UsageMeter } from '@/components/AppShell';
import { StarRating } from '@/components/FeedbackForm';
import { useDeleteFeedback, useFeedback, useMe, useSetFeedbackStatus } from '@/lib/hooks';
import { cn, formatDate } from '@/lib/utils';

type Tab = FeedbackStatus | 'all';
const TABS: { value: Tab; label: string }[] = [{ value: 'new', label: 'New' }, { value: 'read', label: 'Read' }, { value: 'archived', label: 'Archived' }, { value: 'all', label: 'All' }];

function Item({ item }: { item: Feedback }) {
  const setStatus = useSetFeedbackStatus();
  const remove = useDeleteFeedback();
  return (
    <li className="space-y-3 py-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold">{item.projectTitle ?? 'Deleted project'}</span>
        {item.status === 'new' && <Badge>New</Badge>}
        {item.rating !== null && <StarRating value={item.rating} />}
        <span className="tabular ml-auto text-muted-foreground">{formatDate(item.dateCreated)}</span>
      </div>
      <p className="max-w-prose whitespace-pre-line">{item.message}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>
          {item.authorName || 'Anonymous'}
          {item.authorEmail && (
            <>
              {' · '}
              <a href={`mailto:${item.authorEmail}`} className="underline underline-offset-4 hover:text-foreground">
                {item.authorEmail}
              </a>
            </>
          )}
        </span>
        <span className="ml-auto flex gap-1">
          {item.status === 'new' && (
            <Button variant="ghost" size="sm" onClick={() => setStatus.mutate({ id: item.id, status: 'read' })}>
              <MailOpen /> Mark read
            </Button>
          )}
          {item.status !== 'archived' && (
            <Button variant="ghost" size="sm" onClick={() => setStatus.mutate({ id: item.id, status: 'archived' })}>
              <Archive /> Archive
            </Button>
          )}
          <Button variant="ghost" size="icon" aria-label="Delete feedback" onClick={() => remove.mutate(item.id)}>
            <Trash2 />
          </Button>
        </span>
      </div>
    </li>
  );
}

export default function FeedbackInbox() {
  const me = useMe();
  const feedback = useFeedback();
  const [tab, setTab] = useState<Tab>('new');
  const items = feedback.data?.filter((f) => tab === 'all' || f.status === tab) ?? [];
  const count = (t: Tab) => feedback.data?.filter((f) => t === 'all' || f.status === t).length ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Feedback"
        description="What visitors told you, across every project."
        action={me.data && <UsageMeter label="This month" used={me.data.usage.feedbackThisMonth} max={me.data.limits.feedbackPerMonth} />}
      />
      <div className="flex gap-1 border-b" role="tablist" aria-label="Feedback status">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={cn('pressable -mb-px border-b-2 px-3 py-2 text-sm', tab === t.value ? 'border-foreground font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground')}
          >
            {t.label} <span className="tabular text-muted-foreground">{count(t.value)}</span>
          </button>
        ))}
      </div>
      {feedback.isLoading ? (
        <ul className="divide-y" aria-busy="true" aria-label="Loading feedback">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i} className="space-y-3 py-5">
              <Skeleton className="h-4 w-56 max-w-full" />
              <Skeleton className="h-12 w-full max-w-prose" />
              <Skeleton className="h-4 w-32" />
            </li>
          ))}
        </ul>
      ) : items.length ? (
        <ul className="divide-y">
          {items.map((f) => (
            <Item key={f.id} item={f} />
          ))}
        </ul>
      ) : (
        <p className="py-16 text-center text-muted-foreground">
          {tab === 'new' ? 'Nothing new. Published projects with feedback switched on show a form to every visitor.' : `No ${tab === 'all' ? '' : FeedbackStatus.labels[tab].toLowerCase() + ' '}feedback.`}
        </p>
      )}
    </div>
  );
}
