import { Check, Star } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { DisclosureSection } from '@/components/DisclosureSection';
import { Field } from '@/components/Field';
import { useSendFeedback } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';
import { cn } from '@/lib/utils';

export function StarRating({ value, onChange }: { value: number | null; onChange?: (v: number | null) => void }) {
  return (
    <div className="flex gap-1" role={onChange ? 'radiogroup' : 'img'} aria-label={onChange ? 'Rating' : `${value ?? 0} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = value !== null && n <= value;
        const star = <Star className={cn('h-5 w-5', filled ? 'fill-accent text-accent' : 'text-input')} aria-hidden />;
        if (!onChange) return <span key={n}>{star}</span>;
        return (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} className="pressable rounded-sm p-0.5" onClick={() => onChange(value === n ? null : n)}>
            {star}
          </button>
        );
      })}
    </div>
  );
}

/** The visitor's side of feedback: a message is all that is needed; the rest is optional. */
export function FeedbackForm({ projectId, ownerName }: { projectId: string; ownerName: string }) {
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [authorName, setAuthorName] = useState('');
  const [authorEmail, setAuthorEmail] = useState('');
  const [website, setWebsite] = useState('');
  const send = useSendFeedback(projectId);

  if (send.isSuccess) {
    return (
      <p className="flex items-center gap-2 rounded-md border border-success/30 bg-success/10 px-4 py-3 text-sm" role="status">
        <Check className="h-4 w-4 text-success" aria-hidden /> Sent — thank you. {ownerName} will see it.
      </p>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate({ message, rating, authorName: authorName || null, authorEmail: authorEmail || null, website });
      }}
    >
      <Field label="Your feedback" htmlFor="fb-message">
        <Textarea id="fb-message" required minLength={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What worked, what did not, what you would love to see" />
      </Field>
      <div className="space-y-2">
        <span className="text-sm font-medium">Rating (optional)</span>
        <StarRating value={rating} onChange={setRating} />
      </div>
      <DisclosureSection title="Add your name or email" hint="Optional — only the owner sees these">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="fb-name">
            <Input id="fb-name" maxLength={80} autoComplete="name" value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
          </Field>
          <Field label="Email" htmlFor="fb-email">
            <Input id="fb-email" type="email" maxLength={200} autoComplete="email" value={authorEmail} onChange={(e) => setAuthorEmail(e.target.value)} />
          </Field>
        </div>
      </DisclosureSection>
      {/* Honeypot: hidden from people and assistive tech, irresistible to bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>
      {send.isError && (
        <p className="text-sm text-destructive" role="alert">
          {errorMessage(send.error)}
        </p>
      )}
      <Button type="submit" disabled={send.isPending || message.trim().length < 3}>
        {send.isPending ? 'Sending…' : 'Send feedback'}
      </Button>
    </form>
  );
}
