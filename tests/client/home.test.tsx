import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DirectoryMaker, DirectoryProject } from '@shared/types';
import Home from '@/pages/Home';

vi.mock('@/lib/auth', () => ({ useSession: () => ({ isLoaded: true, isSignedIn: false }), AccountButton: () => null }));

const tile = (title: string, over: Partial<DirectoryProject> = {}): DirectoryProject => ({
  id: title, title, slug: title.toLowerCase(), summary: null, kind: 'app', image: null, dateCreated: null,
  maker: { username: 'ada', displayName: 'Ada Lovelace', avatar: null }, ...over,
});
const maker: DirectoryMaker = { username: 'bob', displayName: 'Bob Builder', headline: 'Power BI', avatar: null, projectCount: 3, previews: [] };

function serve(answer: (url: URL) => unknown) {
  const urls: URL[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input, 'http://localhost');
    urls.push(url);
    return new Response(JSON.stringify(answer(url)), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  return urls;
}
const directoryCalls = (urls: URL[], tab: string) => urls.filter((u) => u.pathname === `/api/directory/${tab}`);
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Home /></QueryClientProvider>);

beforeEach(() => window.history.replaceState(null, '', '/'));
afterEach(() => vi.unstubAllGlobals());

describe('home directory', () => {
  it('lists projects with who made them, linking to the project and to the maker', async () => {
    serve(() => ({ items: [tile('Sales Board', { slug: 'sales-board', summary: 'Weekly numbers', kind: 'dashboard' })], hasMore: false }));
    mount();
    const link = await screen.findByRole('link', { name: 'Sales Board' });
    expect(link).toHaveAttribute('href', '/u/ada/sales-board');
    expect(screen.getByRole('link', { name: /Ada Lovelace/ })).toHaveAttribute('href', '/u/ada');
    expect(screen.getByText('Weekly numbers')).toBeInTheDocument();
  });

  it('typing searches (after a pause) and puts the search in the address bar', async () => {
    const urls = serve((u) => ({ items: u.searchParams.get('q') === 'sales' ? [tile('Sales Board')] : [tile('Zebra')], hasMore: false }));
    const user = userEvent.setup();
    mount();
    await screen.findByRole('link', { name: 'Zebra' });
    await user.type(screen.getByRole('searchbox', { name: 'Search projects' }), 'sales');
    await screen.findByRole('link', { name: 'Sales Board' });
    expect(directoryCalls(urls, 'projects').at(-1)!.searchParams.get('q')).toBe('sales');
    expect(window.location.search).toBe('?q=sales');
    // One request for the finished word, not one per keystroke.
    expect(directoryCalls(urls, 'projects').filter((u) => u.searchParams.has('q'))).toHaveLength(1);
  });

  it('a kind chip narrows the projects', async () => {
    const urls = serve(() => ({ items: [tile('Any')], hasMore: false }));
    const user = userEvent.setup();
    mount();
    await screen.findByRole('link', { name: 'Any' });
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await waitFor(() => expect(directoryCalls(urls, 'projects').at(-1)!.searchParams.get('kind')).toBe('dashboard'));
    expect(screen.getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('the Makers tab browses people instead', async () => {
    const urls = serve((u) => (u.pathname.endsWith('/makers') ? { items: [maker], hasMore: false } : { items: [], hasMore: false }));
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('tab', { name: 'Makers' }));
    const link = await screen.findByRole('link', { name: /Bob Builder/ });
    expect(link).toHaveAttribute('href', '/u/bob');
    expect(link).toHaveTextContent('3 projects');
    expect(directoryCalls(urls, 'makers')).toHaveLength(1);
    expect(window.location.search).toBe('?tab=makers');
    // Opening a maker carries the way back, for the profile's "Back to makers".
    await user.click(link);
    expect(window.location.pathname).toBe('/u/bob');
    expect(window.history.state).toEqual({ fromDirectory: '/?tab=makers' });
  });

  it('loads more when there is more', async () => {
    const urls = serve((u) => (u.searchParams.get('page') === '2' ? { items: [tile('Second')], hasMore: false } : { items: [tile('First')], hasMore: true }));
    const user = userEvent.setup();
    mount();
    await screen.findByRole('link', { name: 'First' });
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByRole('link', { name: 'Second' });
    expect(screen.getByRole('link', { name: 'First' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(directoryCalls(urls, 'projects').map((u) => u.searchParams.get('page'))).toEqual(['1', '2']);
  });

  it('an empty directory invites visitors to be first', async () => {
    serve(() => ({ items: [], hasMore: false }));
    mount();
    expect(await screen.findByText('The directory is just opening.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Get your page' }).map((a) => a.getAttribute('href'))).toEqual(['/sign-up', '/sign-up']);
  });

  it('an empty search says nothing matched, and starts from the address bar', async () => {
    window.history.replaceState(null, '', '/?q=zzz');
    const urls = serve(() => ({ items: [], hasMore: false }));
    mount();
    expect(await screen.findByText('Nothing matches.')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search projects' })).toHaveValue('zzz');
    expect(directoryCalls(urls, 'projects')[0].searchParams.get('q')).toBe('zzz');
  });
});
