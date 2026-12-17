import { Check, Copy, Facebook, Linkedin, Mail, MessageCircle, Send, Share2, Twitter, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SHARE_CHANNELS, shareHref, shareMessage, type ShareChannel, type ShareSubject } from '@shared/share';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const ICONS: Record<ShareChannel, LucideIcon> = {
  whatsapp: MessageCircle,
  x: Twitter,
  linkedin: Linkedin,
  facebook: Facebook,
  telegram: Send,
  email: Mail,
};

/** "Share" → a dialog with the message that will be sent and one button per service. */
export function ShareButton({ subject, className }: { subject: ShareSubject; className?: string }) {
  const [copied, setCopied] = useState(false);
  const message = shareMessage(subject);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    try {
      await navigator.clipboard.writeText(subject.url);
      setCopied(true);
      toast.success('Link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(`Could not copy. The link is ${subject.url}`);
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className={className}>
          <Share2 /> Share
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share {subject.kind === 'project' ? 'this project' : 'this page'}</DialogTitle>
          <DialogDescription>Send it to a friend. This is the message that goes with the link:</DialogDescription>
        </DialogHeader>
        <blockquote className="whitespace-pre-line rounded-md border bg-muted/50 p-3 text-sm">
          {message.text}
          {'\n\n'}
          <span className="break-all text-muted-foreground">{subject.url}</span>
        </blockquote>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SHARE_CHANNELS.map((c) => {
            const Icon = ICONS[c.id];
            const href = shareHref(c.id, subject);
            return (
              <Button key={c.id} asChild variant="outline" className="justify-start">
                <a href={href} target={c.id === 'email' ? undefined : '_blank'} rel="noopener noreferrer">
                  <Icon /> {c.label}
                </a>
              </Button>
            );
          })}
          <Button variant="outline" className="justify-start" onClick={copy}>
            {copied ? <Check /> : <Copy />} Copy link
          </Button>
          {canNativeShare && (
            <Button
              variant="outline"
              className="justify-start"
              onClick={() => navigator.share({ title: message.subject, text: message.text, url: subject.url }).catch(() => undefined)}
            >
              <Share2 /> More…
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
