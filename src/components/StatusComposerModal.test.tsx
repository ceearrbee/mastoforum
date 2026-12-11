import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import StatusComposerModal from './StatusComposerModal';
import {
  expectEscapeCloses,
  expectFocusInsidePanel,
  expectSidePanelActions,
  stubReducedMotion,
} from '../test/sidePanel';
import { SettingsProvider } from '../context/SettingsContext';
import { qk } from '../hooks/api/queryKeys';

// The real editor lazy-loads EasyMDE; a textarea is enough to read the seeded value.
vi.mock('./ComposerEditor', () => ({
  default: ({ value }: { value: string }) => (
    <textarea aria-label="editor" value={value} readOnly />
  ),
}));

const sourceFetch = vi.fn();
const updateStatus = vi.fn();
const selectStatus = vi.fn((id: string) => {
  void id;
  return { source: { fetch: sourceFetch }, update: updateStatus };
});
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    client: { v1: { statuses: { $select: selectStatus } } },
    credentials: { url: 'https://home.example', token: 't' },
  }),
}));

function status(overrides: Partial<mastodon.v1.Status> = {}): mastodon.v1.Status {
  return {
    id: '42',
    content: '<p>Tom &amp; Jerry</p><p>second</p>',
    text: null,
    spoilerText: '',
    visibility: 'public',
    createdAt: '2026-01-01T00:00:00.000Z',
    editedAt: null,
    ...overrides,
  } as unknown as mastodon.v1.Status;
}

function renderModal(s: mastodon.v1.Status) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <StatusComposerModal open onClose={() => {}} mode={{ kind: 'edit', status: s }} />
      </SettingsProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  sourceFetch.mockReset();
  updateStatus.mockReset().mockResolvedValue({});
  selectStatus.mockClear();
  // The SidePanel gates focus on its entry animation, which reduced motion skips.
  stubReducedMotion();
});

describe('StatusComposerModal edit mode', () => {
  it('seeds the editor from the fetched source, not the null Status.text', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Tom & *Jerry*', spoilerText: 'cw' });
    renderModal(status());
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Tom & *Jerry*'));
    expect(selectStatus).toHaveBeenCalledWith('42');
    expect(screen.getByLabelText(/Subject/i)).toHaveValue('cw');
  });

  it('shows a loading state, hides the editor and blocks saving until the source arrives', async () => {
    let resolve!: (v: unknown) => void;
    sourceFetch.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderModal(status());
    expect(screen.getByText(/Loading post/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('editor')).toBeNull();
    expect(screen.getByRole('button', { name: /Save changes/i })).toBeDisabled();
    resolve({ id: '42', text: 'loaded', spoilerText: '' });
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('loaded'));
    expect(screen.getByRole('button', { name: /Save changes/i })).toBeEnabled();
  });

  it('falls back to the stripped post content when the source fetch fails', async () => {
    sourceFetch.mockRejectedValue(new Error('boom'));
    renderModal(status({ spoilerText: 'warn' }));
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Tom & Jerry\n\nsecond'));
    expect(screen.getByLabelText(/Subject/i)).toHaveValue('warn');
  });
});

describe('StatusComposerModal language', () => {
  const save = async () => {
    await waitFor(() => expect(screen.getByRole('button', { name: /Save changes/i })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));
    await waitFor(() => expect(updateStatus).toHaveBeenCalled());
    return updateStatus.mock.calls[0][0] as Record<string, unknown>;
  };

  it("keeps the post's own language on save", async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    renderModal(status({ language: 'de' }));
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Hallo'));
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveValue('German');
    expect(await save()).toMatchObject({ language: 'de' });
  });

  it('sends the language the author picks', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    renderModal(status({ language: 'de' }));
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Hallo'));
    const input = screen.getByRole('combobox', { name: 'Language' });
    fireEvent.change(input, { target: { value: 'Dutch' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Dutch' }));
    expect(await save()).toMatchObject({ language: 'nl' });
  });
});

describe('StatusComposerModal footer contract', () => {
  it('shows Cancel before Save changes in the panel action set', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    renderModal(status());
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Hallo'));
    // The primary is disabled while the source loads, so the focus target at
    // open is not deterministic in jsdom; pin the actions and the panel role.
    await expectSidePanelActions({ primary: 'Save changes', secondary: 'Cancel' });
    expect(document.body.querySelector('.cds--modal.is-visible')).toBeNull();
  });
});

describe('StatusComposerModal side panel', () => {
  it('focuses a panel control, not Save changes, on open', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    const s = status();
    const client = new QueryClient();
    // A cached source enables Save on first render, so it would be focusable.
    client.setQueryData(qk.statusSource(s.id, `edit:${s.id}:${s.createdAt}`), {
      id: '42',
      text: 'Hallo',
      spoilerText: '',
    });
    render(
      <QueryClientProvider client={client}>
        <SettingsProvider>
          <StatusComposerModal open onClose={() => {}} mode={{ kind: 'edit', status: s }} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    const focused = await expectFocusInsidePanel();
    expect(focused).not.toBe(screen.getByRole('button', { name: 'Save changes' }));
  });

  it('keeps the draft when closed and reopened', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    const onClose = vi.fn();
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <StatusComposerModal open onClose={onClose} mode={{ kind: 'edit', status: status() }} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Hallo'));
    fireEvent.change(screen.getByLabelText('Subject / content warning (optional)'), {
      target: { value: 'chapter 2 spoilers' },
    });

    // Closing unmounts the panel DOM but must not lose the in-progress draft.
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <StatusComposerModal open={false} onClose={onClose} mode={{ kind: 'edit', status: status() }} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <StatusComposerModal open onClose={onClose} mode={{ kind: 'edit', status: status() }} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Subject / content warning (optional)')).toHaveValue(
        'chapter 2 spoilers',
      ),
    );
  });

  describe('discarding the draft', () => {
    // A parent that tracks open state, so close and reopen go through real props.
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <QueryClientProvider client={new QueryClient()}>
          <SettingsProvider>
            <button type="button" onClick={() => setOpen(true)}>
              reopen
            </button>
            <StatusComposerModal
              open={open}
              onClose={() => setOpen(false)}
              mode={{ kind: 'edit', status: status() }}
            />
          </SettingsProvider>
        </QueryClientProvider>
      );
    }
    const subjectLabel = 'Subject / content warning (optional)';

    async function editThenClose(close: () => void) {
      sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: 'original' });
      render(<Harness />);
      const subject = await screen.findByLabelText(subjectLabel);
      await waitFor(() => expect(subject).toHaveValue('original'));
      fireEvent.change(subject, { target: { value: 'my draft' } });
      close();
      await waitFor(() => expect(document.body.querySelector('.cds--side-panel--open')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'reopen' }));
    }

    it('drops the draft when Cancel is pressed', async () => {
      await editThenClose(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));
      await waitFor(() => expect(screen.getByLabelText(subjectLabel)).toHaveValue('original'));
    });

    it('keeps the draft when closed with Escape', async () => {
      await editThenClose(() => fireEvent.keyDown(window, { key: 'Escape' }));
      await waitFor(() => expect(screen.getByLabelText(subjectLabel)).toHaveValue('my draft'));
    });

    it('keeps the draft when closed with the X button', async () => {
      await editThenClose(() => fireEvent.click(screen.getByRole('button', { name: /^close/i })));
      await waitFor(() => expect(screen.getByLabelText(subjectLabel)).toHaveValue('my draft'));
    });
  });

  it('renders as a side panel with Save changes and Cancel, not a dialog', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    renderModal(status());
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Hallo'));
    await expectSidePanelActions({ primary: 'Save changes', secondary: 'Cancel' });
    expect(document.body.querySelector('.cds--modal.is-visible')).toBeNull();
  });

  it('closes on Escape', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <StatusComposerModal open onClose={onClose} mode={{ kind: 'edit', status: status() }} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Hallo'));
    expectEscapeCloses(onClose);
  });

  it('yields Escape to a visible Carbon modal', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: '' });
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <StatusComposerModal open onClose={onClose} mode={{ kind: 'edit', status: status() }} />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue('Hallo'));
    // The shortcuts help modal can stack over the panel, and Carbon's SidePanel
    // Escape listener is unguarded, so the panel must refuse to close then.
    const modal = document.createElement('div');
    modal.className = 'cds--modal is-visible';
    document.body.appendChild(modal);
    try {
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      modal.remove();
    }
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('never shows post X\'s draft when switching to post Y', async () => {
    sourceFetch.mockResolvedValue({ id: '42', text: 'Hallo', spoilerText: 'a-spoiler' });
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (mode: { kind: 'edit'; status: mastodon.v1.Status }) => (
      <QueryClientProvider client={qc}>
        <SettingsProvider>
          <StatusComposerModal open onClose={onClose} mode={mode} />
        </SettingsProvider>
      </QueryClientProvider>
    );
    const view = render(tree({ kind: 'edit', status: status() }));
    const spoiler = await screen.findByLabelText('Subject / content warning (optional)');
    await waitFor(() => expect(spoiler).toHaveValue('a-spoiler'));
    fireEvent.change(spoiler, { target: { value: 'draft for X' } });

    const other = { ...status(), id: '99', spoilerText: 'b-spoiler' };
    sourceFetch.mockResolvedValue({ id: '99', text: 'Anders', spoilerText: 'b-spoiler' });
    view.rerender(tree({ kind: 'edit', status: other }));
    await waitFor(() =>
      expect(screen.getByLabelText('Subject / content warning (optional)')).toHaveValue('b-spoiler'),
    );
    expect(screen.getByLabelText('Subject / content warning (optional)')).not.toHaveValue(
      'draft for X',
    );
  });
});
