import { clipText } from './logic';

/**
 * What a visitor sends a friend when sharing a page. The message says why it
 * is being shared, then the page's own title and description, then the link.
 */
export interface ShareSubject {
  kind: 'profile' | 'project';
  /** Profile: the maker's name. Project: the project's title. */
  title: string;
  /** Profile headline or project summary. */
  description: string | null;
  url: string;
  /** Project only: who made it. */
  maker?: string;
}

export interface ShareMessage {
  subject: string;
  /** Intention and description, without the link (most services take the link separately). */
  text: string;
  /** Short enough for X with the link appended (X counts any link as 23 characters). */
  shortText: string;
}

export function shareMessage(s: ShareSubject): ShareMessage {
  const intention =
    s.kind === 'project'
      ? `I wanted to share “${s.title}”${s.maker ? ` by ${s.maker}` : ''} with you. I think you’ll find it useful.`
      : `I wanted to share ${s.title}’s portfolio on Vitrin with you. Their apps and tools are worth a look.`;
  const description = s.description?.trim() ? clipText(s.description.trim(), 280) : null;
  const text = description ? `${intention}\n\n${description}` : intention;
  const lead = s.kind === 'project' ? `Worth a look: “${s.title}”` : `Worth a look: ${s.title}’s portfolio on Vitrin`;
  const shortText = description ? clipText(`${lead} — ${description}`, 230) : clipText(lead, 230);
  const subject = s.kind === 'project' ? `${s.title}: worth a look` : `${s.title} on Vitrin`;
  return { subject, text, shortText };
}

export type ShareChannel = 'x' | 'linkedin' | 'facebook' | 'whatsapp' | 'telegram' | 'email';

export const SHARE_CHANNELS: { id: ShareChannel; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'x', label: 'X' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'email', label: 'Email' },
];

/** The address each service's own share screen opens with, message and link filled in. */
export function shareHref(channel: ShareChannel, s: ShareSubject): string {
  const m = shareMessage(s);
  const e = encodeURIComponent;
  switch (channel) {
    case 'x':
      return `https://x.com/intent/tweet?text=${e(m.shortText)}&url=${e(s.url)}`;
    case 'linkedin':
      // LinkedIn reads the title and description from the page's own Open Graph tags.
      return `https://www.linkedin.com/sharing/share-offsite/?url=${e(s.url)}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${e(s.url)}`;
    case 'whatsapp':
      return `https://wa.me/?text=${e(`${m.text}\n\n${s.url}`)}`;
    case 'telegram':
      return `https://t.me/share/url?url=${e(s.url)}&text=${e(m.text)}`;
    case 'email':
      return `mailto:?subject=${e(m.subject)}&body=${e(`${m.text}\n\n${s.url}`)}`;
  }
}
