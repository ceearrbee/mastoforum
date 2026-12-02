import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import ReplyEditor from './ReplyEditor';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('./ComposerEditor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const api = vi.hoisted(() => ({
  statusCreate: vi.fn(),
  prefsFetch: vi.fn(),
  verifyCredentials: vi.fn(),
}));
vi.mock('../context/AuthContext', () => {
  const client = {
    v1: {
      statuses: { create: api.statusCreate },
      preferences: { fetch: api.prefsFetch },
      accounts: { verifyCredentials: api.verifyCredentials },
    },
  };
  return { useAuth: () => ({ client, credentials: { url: 'https://h.example', token: 't' } }) };
});

const quotedPost = (currentUser: string, visibility = 'public') =>
  ({
    id: 'Q1',
    content: '<p>Original words.</p>',
    visibility,
    quoteApproval: { automatic: [], manual: [], currentUser },
    account: { id: 'author', acct: 'ada', username: 'ada', displayName: 'Ada' },
  }) as unknown as mastodon.v1.Status;

function renderTopic(quoted?: mastodon.v1.Status) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <ReplyEditor kind="new-topic" tag="dnd" quoted={quoted} onPosted={vi.fn()} onCancel={vi.fn()} />
      </SettingsProvider>
    </QueryClientProvider>,
  );
}

const setVersion = (version: string) =>
  localStorage.setItem('masto_instance_config', JSON.stringify({ version }));
const policySelect = () => screen.getByLabelText('Who can quote this post') as HTMLSelectElement;
const visibilitySelect = () => screen.getByLabelText('Visibility') as HTMLSelectElement;

async function post(text = 'my take') {
  fireEvent.change(screen.getByLabelText('editor'), { target: { value: `#dnd ${text}` } });
  fireEvent.click(screen.getByRole('button', { name: 'Post topic' }));
  await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
  return api.statusCreate.mock.calls[0][0] as Record<string, unknown>;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('masto_settings', JSON.stringify({ defaultVisibility: 'public' }));
  setVersion('4.5.0');
  vi.clearAllMocks();
  api.statusCreate.mockResolvedValue({ id: 'S1', content: '<p>x</p>' });
  api.prefsFetch.mockRejectedValue(new Error('no preferences'));
  api.verifyCredentials.mockResolvedValue({ id: 'me', source: {} });
});

describe('quote post composer', () => {
  it('shows the quoted post without a jump link', () => {
    renderTopic(quotedPost('automatic'));
    expect(screen.getByText(/Quoting/)).toBeInTheDocument();
    expect(screen.getAllByText(/Original words/).length).toBeGreaterThan(0);
    expect(screen.queryByText('Jump to post')).toBeNull();
  });

  it('sends quotedStatusId and no policy while the default is kept', async () => {
    renderTopic(quotedPost('automatic'));
    const params = await post();
    expect(params).toMatchObject({ quotedStatusId: 'Q1', visibility: 'public' });
    expect(params).not.toHaveProperty('quoteApprovalPolicy');
    expect(params).not.toHaveProperty('inReplyToId');
  });

  it('sends the policy the author picked', async () => {
    renderTopic(quotedPost('automatic'));
    fireEvent.change(policySelect(), { target: { value: 'followers' } });
    const params = await post();
    expect(params).toMatchObject({ quotedStatusId: 'Q1', quoteApprovalPolicy: 'followers' });
  });

  it('tells the reader a manual-approval quote stays pending', () => {
    renderTopic(quotedPost('manual'));
    expect(screen.getByText(/stays pending until they approve it/i)).toBeInTheDocument();
  });

  it('warns when the server could not confirm quoting is allowed', () => {
    renderTopic(quotedPost('unknown'));
    expect(screen.getByText(/could not confirm that quoting is allowed/i)).toBeInTheDocument();
  });

  it('keeps a quote of a followers-only post to followers', () => {
    renderTopic(quotedPost('automatic', 'private'));
    expect(visibilitySelect().value).toBe('private');
  });

  it('refuses to post a quote on a server without quote support', async () => {
    setVersion('4.4.3');
    renderTopic(quotedPost('automatic'));
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: '#dnd text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post topic' }));
    expect(await screen.findByText(/does not support quote posts/i)).toBeInTheDocument();
    expect(api.statusCreate).not.toHaveBeenCalled();
  });
});

describe('quote approval policy choice', () => {
  it('is offered on Mastodon 4.5 for an ordinary topic and sent when picked', async () => {
    renderTopic();
    fireEvent.change(policySelect(), { target: { value: 'nobody' } });
    const params = await post();
    expect(params).toMatchObject({ quoteApprovalPolicy: 'nobody' });
    expect(params).not.toHaveProperty('quotedStatusId');
  });

  it('is not offered, and nothing is sent, before Mastodon 4.5', async () => {
    setVersion('4.4.3');
    renderTopic();
    expect(screen.queryByLabelText('Who can quote this post')).toBeNull();
    const params = await post();
    expect(params).not.toHaveProperty('quoteApprovalPolicy');
  });

  it("labels the default with the account's own policy", async () => {
    api.verifyCredentials.mockResolvedValue({ id: 'me', source: { quotePolicy: 'followers' } });
    renderTopic();
    expect(await screen.findByRole('option', { name: 'Server default (Followers only)' })).toBeInTheDocument();
  });

  it('prefers the posting:default:quote_policy preference when the server sends it', async () => {
    api.prefsFetch.mockResolvedValue({ 'posting:default:quote_policy': 'nobody' });
    api.verifyCredentials.mockResolvedValue({ id: 'me', source: { quotePolicy: 'public' } });
    renderTopic();
    expect(await screen.findByRole('option', { name: 'Server default (Nobody)' })).toBeInTheDocument();
  });

  it('labels the default plainly when the server reports none', () => {
    renderTopic();
    expect(screen.getByRole('option', { name: 'Server default' })).toBeInTheDocument();
  });

  it('is disabled and not sent for followers-only posts', async () => {
    renderTopic();
    fireEvent.change(policySelect(), { target: { value: 'public' } });
    fireEvent.change(visibilitySelect(), { target: { value: 'private' } });
    expect(policySelect()).toBeDisabled();
    expect(screen.getByText(/only you can quote followers-only and direct posts/i)).toBeInTheDocument();
    const params = await post();
    expect(params).not.toHaveProperty('quoteApprovalPolicy');
  });

  it('is offered on replies too and sent with inReplyToId', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsProvider>
          <ReplyEditor threadId="T" />
        </SettingsProvider>
      </QueryClientProvider>,
    );
    fireEvent.change(policySelect(), { target: { value: 'followers' } });
    fireEvent.change(screen.getByLabelText('editor'), { target: { value: 'a reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
    await waitFor(() => expect(api.statusCreate).toHaveBeenCalled());
    expect(api.statusCreate.mock.calls[0][0]).toMatchObject({
      inReplyToId: 'T',
      quoteApprovalPolicy: 'followers',
    });
  });
});
