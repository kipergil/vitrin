import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LinksEditor } from '@/components/LinksEditor';

/** The editor always sits inside a page form (Your page, the project editor). */
function renderInsidePageForm() {
  const pageSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
  const posted: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/links' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      posted.push(body);
      return new Response(JSON.stringify({ id: 'l1', label: null, sortOrder: 0, ...body }), { status: 201, headers: { 'content-type': 'application/json' } });
    }
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <form onSubmit={pageSubmit}>
        <LinksEditor links={[]} projectId={null} max={5} />
        <button type="submit">Save page</button>
      </form>
    </QueryClientProvider>,
  );
  return { pageSubmit, posted };
}

afterEach(() => vi.unstubAllGlobals());

describe('adding a social link inside a page form', () => {
  it('the Add button posts the link alone and never submits the page', async () => {
    const { pageSubmit, posted } = renderInsidePageForm();
    await userEvent.type(screen.getByLabelText('Link or handle'), 'https://github.com/ada');
    await userEvent.click(screen.getByRole('button', { name: /add/i }));
    await vi.waitFor(() => expect(posted).toEqual([{ platform: 'github', url: 'https://github.com/ada', projectId: null }]));
    expect(pageSubmit).not.toHaveBeenCalled();
  });

  it('Enter in the URL field adds the link instead of saving the page', async () => {
    const { pageSubmit, posted } = renderInsidePageForm();
    await userEvent.type(screen.getByLabelText('Link or handle'), 'https://x.com/ada{Enter}');
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    expect(pageSubmit).not.toHaveBeenCalled();
  });

  it('renders no nested <form>, which browsers would silently drop', () => {
    renderInsidePageForm();
    expect(document.querySelectorAll('form form')).toHaveLength(0);
  });

  it('accepts a handle, shows the address it will open, and sends it', async () => {
    const { posted } = renderInsidePageForm();
    await userEvent.type(screen.getByLabelText('Link or handle'), '@ada');
    expect(screen.getByText('Links to https://github.com/ada')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /add/i }));
    await vi.waitFor(() => expect(posted).toEqual([{ platform: 'github', url: '@ada', projectId: null }]));
  });

  it('says what is wrong, and will not add, when the text is not a link or handle for that platform', async () => {
    const { posted } = renderInsidePageForm();
    await userEvent.selectOptions(screen.getByLabelText('Platform'), 'website');
    await userEvent.type(screen.getByLabelText('Link or handle'), '@ada');
    expect(screen.getByText('Enter a web address, like example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
    expect(posted).toHaveLength(0);
  });
});
