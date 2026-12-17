import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DirectoryBack, MAKER_QUOTES, PublicFrame, quoteFor } from '@/components/PublicBits';
import { ShareButton } from '@/components/ShareButton';

const mount = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

afterEach(() => window.history.replaceState(null, '', '/'));

describe('back to the directory', () => {
  it('shows only when the page was opened from the directory, and goes back to that search', async () => {
    const user = userEvent.setup();
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const { unmount } = render(<DirectoryBack />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    unmount();

    window.history.pushState({ fromDirectory: '/?tab=makers&q=ada' }, '', '/u/ada');
    render(<DirectoryBack />);
    const link = screen.getByRole('link', { name: 'Back to makers' });
    expect(link).toHaveAttribute('href', '/?tab=makers&q=ada');
    await user.click(link);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('ignores a state that does not point inside the site', () => {
    window.history.pushState({ fromDirectory: 'https://evil.example/' }, '', '/u/ada');
    render(<DirectoryBack />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('the invitation under a page', () => {
  it('Free pages carry a quote and a way to build your own; Pro pages carry neither', () => {
    const { unmount } = mount(<PublicFrame accent="ink" showBranding seed="ada">content</PublicFrame>);
    expect(screen.getByText(`“${quoteFor('ada')}”`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Build your own page/ })).toHaveAttribute('href', '/sign-up');
    unmount();
    mount(<PublicFrame accent="ink" showBranding={false} seed="ada">content</PublicFrame>);
    expect(screen.queryByRole('link', { name: /Build your own page/ })).not.toBeInTheDocument();
  });

  it('a page keeps its line; the lines vary across pages', () => {
    expect(quoteFor('ada')).toBe(quoteFor('ada'));
    expect(new Set(['ada', 'bob', 'grace', 'linus', 'mustafa', 'deniz'].map(quoteFor)).size).toBeGreaterThan(1);
    expect(MAKER_QUOTES).toContain(quoteFor(''));
  });
});

describe('share button', () => {
  it('shows the message that will be sent and links each service to it', async () => {
    const user = userEvent.setup();
    render(<ShareButton subject={{ kind: 'project', title: 'Sales Board', description: 'Weekly numbers', maker: 'Ada', url: 'https://vitrin.test/u/ada/sales-board' }} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByText(/I wanted to share “Sales Board” by Ada with you/)).toBeInTheDocument();
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp' });
    expect(decodeURIComponent(whatsapp.getAttribute('href')!)).toContain('Weekly numbers\n\nhttps://vitrin.test/u/ada/sales-board');
    expect(whatsapp).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Email' }).getAttribute('href')).toMatch(/^mailto:/);
  });

  it('copies the page address', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    render(<ShareButton subject={{ kind: 'profile', title: 'Ada', description: null, url: 'https://vitrin.test/u/ada' }} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith('https://vitrin.test/u/ada');
  });
});
