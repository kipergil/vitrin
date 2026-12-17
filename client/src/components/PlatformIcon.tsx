import { AtSign, Cloud, Github, Gitlab, Globe, Instagram, Link2, Linkedin, Mail, MessageCircle, Twitter, Youtube, type LucideIcon } from 'lucide-react';
import type { LinkPlatform } from '@shared/enums';

const ICONS: Record<LinkPlatform, LucideIcon> = {
  website: Globe,
  github: Github,
  gitlab: Gitlab,
  x: Twitter,
  linkedin: Linkedin,
  youtube: Youtube,
  instagram: Instagram,
  mastodon: AtSign,
  bluesky: Cloud,
  discord: MessageCircle,
  email: Mail,
  other: Link2,
};

export function PlatformIcon({ platform, className }: { platform: LinkPlatform; className?: string }) {
  const Icon = ICONS[platform] ?? Link2;
  return <Icon className={className} aria-hidden />;
}
