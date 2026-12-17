import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PublicPortfolio as Portfolio, PublicProject as ProjectPage } from '@shared/types';
import PublicPortfolio from '@/pages/PublicPortfolio';
import PublicProject from '@/pages/PublicProject';

const project = (over: Partial<Portfolio['projects'][number]>): Portfolio['projects'][number] => ({
  id: crypto.randomUUID(), title: 'Untitled', slug: 'untitled', summary: null, description: null, kind: 'app', status: 'published',
  projectUrl: null, repoUrl: null, embedUrl: null, embedEnabled: false, embedHeight: 600, coverImage: null, autoScreenshot: null, screenshotStatus: null, featured: false,
  listed: true, feedbackEnabled: true, sortOrder: 0, categoryIds: [], dateCreated: '2026-01-01T00:00:00Z', dateUpdated: null, ...over,
});

const portfolio: Portfolio = {
  profile: { id: 'p1', username: 'ada', displayName: 'Ada Lovelace', headline: 'Engines, analytical', bio: null, avatar: null, accent: 'cobalt', layout: 'grid' },
  links: [{ id: 'l1', platform: 'github', url: 'https://github.com/ada', label: null, projectId: null, sortOrder: 0 }],
  categories: [{ id: 'c-dash', name: 'Dashboards', slug: 'dashboards', sortOrder: 0 }, { id: 'c-tools', name: 'Tools', slug: 'tools', sortOrder: 1 }],
  projects: [
    project({ title: 'Zebra Counter', slug: 'zebra', summary: 'Counts zebras', categoryIds: ['c-tools'], sortOrder: 1, dateCreated: '2026-03-01T00:00:00Z' }),
    project({ title: 'Sales Board', slug: 'sales', summary: 'Power BI report', kind: 'dashboard', categoryIds: ['c-dash'], featured: true, sortOrder: 2, dateCreated: '2026-01-01T00:00:00Z' }),
    project({ title: 'Mailer', slug: 'mailer', summary: 'Sends mail', kind: 'script', sortOrder: 0, dateCreated: '2026-02-01T00:00:00Z' }),
  ],
  showBranding: true,
};

function serve(routes: Record<string, unknown>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const body = routes[url];
    return new Response(JSON.stringify(body ?? { error: 'Not found' }), { status: body ? (init?.method === 'POST' ? 201 : 200) : 404, headers: { 'content-type': 'application/json' } });
  });
  return calls;
}

const mount = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const titles = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('public portfolio', () => {
  it('shows a content-shaped skeleton, then the page with the member accent', async () => {
    serve({ '/api/public/u/ada': portfolio });
    const { container } = mount(<PublicPortfolio username="ada" />);
    expect(screen.getByLabelText('Loading page')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeInTheDocument();
    expect(container.querySelector('[data-accent="cobalt"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: /github/i })).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('cards show the automatic screenshot when a project has no cover, and the cover when it has one', async () => {
    const page = {
      ...portfolio,
      projects: [
        project({ title: 'Shot only', slug: 'shot', autoScreenshot: 'auto-1' }),
        project({ title: 'Covered', slug: 'covered', coverImage: 'cover-1', autoScreenshot: 'auto-2' }),
      ],
    };
    serve({ '/api/public/u/ada': page });
    const { container } = mount(<PublicPortfolio username="ada" />);
    await screen.findByRole('heading', { level: 1 });
    const sources = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(sources).toEqual(expect.arrayContaining([expect.stringContaining('/api/files/auto-1'), expect.stringContaining('/api/files/cover-1')]));
    expect(sources.some((src) => src?.includes('auto-2'))).toBe(false);
  });

  it('visitors can search, filter by category and sort', async () => {
    serve({ '/api/public/u/ada': portfolio });
    const user = userEvent.setup();
    mount(<PublicPortfolio username="ada" />);
    await screen.findByRole('heading', { level: 1 });
    expect(titles()).toEqual(['Mailer', 'Zebra Counter', 'Sales Board']); // the member's own order by default
    await user.selectOptions(screen.getByLabelText('Sort projects'), 'featured');
    expect(titles()).toEqual(['Sales Board', 'Mailer', 'Zebra Counter'])
    await user.selectOptions(screen.getByLabelText('Sort projects'), 'newest');
    expect(titles()).toEqual(['Zebra Counter', 'Mailer', 'Sales Board']);

    await user.selectOptions(screen.getByLabelText('Sort projects'), 'title');
    expect(titles()).toEqual(['Mailer', 'Sales Board', 'Zebra Counter']);

    await user.type(screen.getByLabelText('Search projects'), 'power bi');
    expect(titles()).toEqual(['Sales Board']);
    await user.clear(screen.getByLabelText('Search projects'));

    await user.click(within(screen.getByRole('group', { name: 'Filter by category' })).getByRole('button', { name: 'Tools' }));
    expect(titles()).toEqual(['Zebra Counter']);

    await user.type(screen.getByLabelText('Search projects'), 'nothing matches this');
    expect(screen.getByText('No projects match that search.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(titles()).toHaveLength(3);
  });

  it('a missing or private page shows a not-found screen, not an error', async () => {
    serve({});
    mount(<PublicPortfolio username="ghost" />);
    expect(await screen.findByText('Nothing in this window')).toBeInTheDocument();
  });

  it('hides the Vitrin badge on pro pages', async () => {
    serve({ '/api/public/u/ada': { ...portfolio, showBranding: false } });
    mount(<PublicPortfolio username="ada" />);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByText('Make your own page')).not.toBeInTheDocument();
  });
});

describe('public project', () => {
  const page: ProjectPage = {
    profile: portfolio.profile,
    project: { ...project({ title: 'Sales Board', slug: 'sales', embedUrl: 'https://app.powerbi.com/view?r=abc', embedEnabled: true, embedHeight: 700 }), screenshots: [], links: [] },
    categories: [],
    showBranding: true,
  };

  it('frames the embed sandboxed and without top-navigation rights', async () => {
    serve({ '/api/public/u/ada/sales': page });
    mount(<PublicProject username="ada" slug="sales" />);
    const frame = await screen.findByTitle('Sales Board — live preview');
    expect(frame).toHaveAttribute('src', 'https://app.powerbi.com/view?r=abc');
    const sandbox = frame.getAttribute('sandbox')!;
    expect(sandbox).toContain('allow-scripts');
    expect(sandbox).not.toContain('allow-top-navigation');
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it('sends feedback to our own API and confirms it', async () => {
    const calls = serve({ '/api/public/u/ada/sales': page, [`/api/public/projects/${page.project.id}/feedback`]: { ok: true } });
    const user = userEvent.setup();
    mount(<PublicProject username="ada" slug="sales" />);
    await user.type(await screen.findByLabelText('Your feedback'), 'Great dashboard');
    await user.click(screen.getByRole('radio', { name: '4 stars' }));
    await user.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByText(/Sent — thank you/)).toBeInTheDocument();
    const post = calls.find((c) => c.init?.method === 'POST')!;
    expect(JSON.parse(String(post.init!.body))).toMatchObject({ message: 'Great dashboard', rating: 4, website: '' });
    expect(calls.every((c) => c.url.startsWith('/api/'))).toBe(true);
  });

  it('shows no feedback form when the owner switched it off', async () => {
    serve({ '/api/public/u/ada/sales': { ...page, project: { ...page.project, feedbackEnabled: false } } });
    mount(<PublicProject username="ada" slug="sales" />);
    await screen.findByRole('heading', { level: 1, name: 'Sales Board' });
    expect(screen.queryByLabelText('Your feedback')).not.toBeInTheDocument();
  });
});
