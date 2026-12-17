import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProfileLink } from '@/components/ProfileLink';
import Preview from '@/pages/Preview';

vi.mock('@/lib/auth', () => ({ useSession: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

function serveMember() {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/me') return json({ id: 'u1', profile: { username: 'ada' } });
    if (url === '/api/projects') return json([{ id: 'a', status: 'published' }, { id: 'b', status: 'draft' }, { id: 'c', status: 'draft' }]);
    return new Response('{}', { status: 404 });
  });
}

const mount = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

afterEach(() => vi.unstubAllGlobals());

describe('profile link in the top bar', () => {
  it('copies the full public address, not just the path', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    mount(<ProfileLink username="ada" />);
    await user.click(screen.getByRole('button', { name: 'Copy link to your page' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/u/ada`);
  });

  it('opens the public page in a new tab', () => {
    mount(<ProfileLink username="ada" />);
    const open = screen.getByRole('link', { name: 'Open your page in a new tab' });
    expect(open).toHaveAttribute('href', `${window.location.origin}/u/ada`);
    expect(open).toHaveAttribute('target', '_blank');
  });
});

describe('preview tab', () => {
  it('frames the member\'s own public page and says how many drafts it leaves out', async () => {
    serveMember();
    mount(<Preview />);
    const frame = await screen.findByTitle('Preview of your public page');
    expect(frame).toHaveAttribute('src', '/u/ada');
    expect(await screen.findByText(/drafts are hidden until published/)).toHaveTextContent('2 drafts are hidden');
  });

  it('switches to a phone width and back', async () => {
    serveMember();
    const user = userEvent.setup();
    mount(<Preview />);
    const frame = await screen.findByTitle('Preview of your public page');
    await user.click(screen.getByRole('radio', { name: 'Phone' }));
    expect(frame.parentElement).toHaveStyle({ maxWidth: '390px' });
    expect(screen.getByRole('radio', { name: 'Phone' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: 'Desktop' }));
    expect(frame.parentElement).toHaveStyle({ maxWidth: '100%' });
  });

  it('Reload loads the page afresh, and so does coming back to the browser tab', async () => {
    serveMember();
    const user = userEvent.setup();
    mount(<Preview />);
    const first = await screen.findByTitle('Preview of your public page');
    await user.click(screen.getByRole('button', { name: /Reload/ }));
    const second = screen.getByTitle('Preview of your public page');
    expect(second).not.toBe(first);
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(screen.getByTitle('Preview of your public page')).not.toBe(second));
  });
});
