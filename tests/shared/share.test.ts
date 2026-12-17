import { SHARE_CHANNELS, shareHref, shareMessage, type ShareSubject } from '../../shared/share';

const project: ShareSubject = {
  kind: 'project', title: 'Sales Board', description: 'Weekly numbers & trends, in one view', maker: 'Ada Lovelace', url: 'https://vitrin.test/u/ada/sales-board',
};
const profile: ShareSubject = { kind: 'profile', title: 'Ada Lovelace', description: 'Engines and dashboards', url: 'https://vitrin.test/u/ada' };

describe('the shared message', () => {
  it('says why it is shared, then the title and description', () => {
    const m = shareMessage(project);
    expect(m.text).toBe('I wanted to share “Sales Board” by Ada Lovelace with you. I think you’ll find it useful.\n\nWeekly numbers & trends, in one view');
    expect(m.subject).toBe('Sales Board: worth a look');
    expect(shareMessage(profile).text).toBe('I wanted to share Ada Lovelace’s portfolio on Vitrin with you. Their apps and tools are worth a look.\n\nEngines and dashboards');
  });

  it('leaves the description out when there is none', () => {
    expect(shareMessage({ ...project, description: '  ' }).text).toBe('I wanted to share “Sales Board” by Ada Lovelace with you. I think you’ll find it useful.');
  });

  it('keeps the X text within the limit even with a long description', () => {
    const m = shareMessage({ ...project, description: 'x'.repeat(2000) });
    expect(m.shortText.length + 1 + 23).toBeLessThanOrEqual(280);
  });
});

describe('share links', () => {
  const decoded = (href: string) => decodeURIComponent(href);

  it('every service gets the page address', () => {
    for (const c of SHARE_CHANNELS) expect(decoded(shareHref(c.id, project))).toContain(project.url);
  });

  it('messaging and email carry the whole message; special characters survive encoding', () => {
    for (const id of ['whatsapp', 'telegram', 'email'] as const) {
      expect(decoded(shareHref(id, project))).toContain('Weekly numbers & trends, in one view');
      expect(shareHref(id, project)).not.toContain('& trends');
    }
    expect(shareHref('email', project)).toMatch(/^mailto:\?subject=Sales%20Board/);
  });

  it('only goes to the services named, over https (email aside)', () => {
    const hosts = SHARE_CHANNELS.filter((c) => c.id !== 'email').map((c) => new URL(shareHref(c.id, project)));
    expect(hosts.every((u) => u.protocol === 'https:')).toBe(true);
    expect(hosts.map((u) => u.hostname)).toEqual(['wa.me', 'x.com', 'www.linkedin.com', 'www.facebook.com', 't.me']);
  });
});
