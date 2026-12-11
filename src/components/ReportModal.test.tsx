import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import ReportModal from './ReportModal';
import { expectModalFooterActions } from '../test/modalActions';

const api = vi.hoisted(() => ({
  create: vi.fn(),
  recent: vi.fn(),
  instance: vi.fn(),
}));

vi.mock('../context/AuthContext', () => {
  const client = {
    v1: {
      accounts: { $select: () => ({ statuses: { list: api.recent } }) },
      reports: { create: api.create },
    },
    v2: { instance: { fetch: api.instance } },
  };
  return { useAuth: () => ({ client, credentials: { url: 'https://home.example', token: 't' } }) };
});

const post = (id: string, text: string) =>
  ({ id, content: `<p>${text}</p>`, account: { id: 'acc1' }, reblog: null }) as unknown as mastodon.v1.Status;

const rule = (id: string, text: string) => ({ id, text, hint: '', translations: {} });

const remote = { id: 'acc1', acct: 'bob@elsewhere.social' };
const local = { id: 'acc2', acct: 'carol' };

function setup(
  props: { account?: { id: string; acct: string }; status?: mastodon.v1.Status } = {},
) {
  const onClose = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ReportModal account={props.account ?? remote} status={props.status} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send report' }));

beforeEach(() => {
  vi.clearAllMocks();
  api.create.mockResolvedValue({ id: 'r1' });
  api.recent.mockResolvedValue([]);
  api.instance.mockResolvedValue({ rules: [rule('1', 'No harassment'), rule('2', 'No spam')] });
});

describe('ReportModal', () => {
  it('names the account and offers the four categories with "Something else" selected', () => {
    setup();
    expect(screen.getByText('Report @bob@elsewhere.social')).toBeInTheDocument();
    expect(screen.getByLabelText('Spam')).not.toBeChecked();
    expect(screen.getByLabelText('Illegal content')).not.toBeChecked();
    expect(screen.getByLabelText('Breaks server rules')).not.toBeChecked();
    expect(screen.getByLabelText('Something else')).toBeChecked();
  });

  it('preselects the post it was opened from and lists recent posts unchecked', async () => {
    api.recent.mockResolvedValue([post('s1', 'Opened from here'), post('s2', 'Older post')]);
    setup({ status: post('s1', 'Opened from here') });

    expect(await screen.findByLabelText('Older post')).not.toBeChecked();
    expect(screen.getByLabelText('Opened from here')).toBeChecked();
    // The opened post appears once even though the recent list also holds it.
    expect(screen.getAllByLabelText('Opened from here')).toHaveLength(1);
  });

  it('files a remote-account report with the post, comment and forwarding on by default', async () => {
    setup({ status: post('s1', 'Opened from here') });
    fireEvent.click(screen.getByLabelText('Spam'));
    fireEvent.change(screen.getByLabelText('Comment'), { target: { value: '  Posts links daily  ' } });
    send();

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create).toHaveBeenCalledWith({
      accountId: 'acc1',
      category: 'spam',
      ruleIds: undefined,
      statusIds: ['s1'],
      comment: 'Posts links daily',
      forward: true,
    });
  });

  it('sends the post ids the user ticked and drops the ones unticked', async () => {
    api.recent.mockResolvedValue([post('s2', 'Older post')]);
    setup({ status: post('s1', 'Opened from here') });

    fireEvent.click(await screen.findByLabelText('Older post'));
    fireEvent.click(screen.getByLabelText('Opened from here'));
    send();

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ statusIds: ['s2'] })),
    );
  });

  it('lets forwarding to the remote server be turned off', async () => {
    setup();
    fireEvent.click(screen.getByLabelText('Also send the report to elsewhere.social'));
    send();
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ forward: false })),
    );
  });

  it('omits forwarding for a local account', async () => {
    setup({ account: local });
    expect(screen.queryByLabelText(/Also send the report to/)).toBeNull();
    send();
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith({
        accountId: 'acc2',
        category: 'other',
        ruleIds: undefined,
        statusIds: [],
        comment: undefined,
        forward: undefined,
      }),
    );
  });

  it('loads the instance rules only when "Breaks server rules" is chosen', async () => {
    setup();
    expect(api.instance).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Breaks server rules'));

    expect(await screen.findByLabelText('No harassment')).not.toBeChecked();
    expect(screen.getByLabelText('No spam')).toBeInTheDocument();
    expect(api.instance).toHaveBeenCalledTimes(1);
  });

  it('blocks a rule-violation report until a rule is ticked, then sends the rule ids', async () => {
    setup();
    fireEvent.click(screen.getByLabelText('Breaks server rules'));
    await screen.findByLabelText('No harassment');
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();

    fireEvent.click(screen.getByLabelText('No spam'));
    expect(screen.getByRole('button', { name: 'Send report' })).toBeEnabled();
    send();

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'violation', ruleIds: ['2'] }),
      ),
    );
  });

  it('drops ticked rules when the category changes away from a violation', async () => {
    setup();
    fireEvent.click(screen.getByLabelText('Breaks server rules'));
    fireEvent.click(await screen.findByLabelText('No harassment'));
    fireEvent.click(screen.getByLabelText('Spam'));
    send();

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'spam', ruleIds: undefined }),
      ),
    );
  });

  it('still allows a violation report when the rules cannot be loaded', async () => {
    api.instance.mockRejectedValue(new Error('rules down'));
    setup();
    fireEvent.click(screen.getByLabelText('Breaks server rules'));

    expect(await screen.findByText(/Could not load the server rules: rules down/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send report' })).toBeEnabled();
  });

  it('closes after a successful report', async () => {
    const { onClose } = setup();
    send();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('stays open and shows the server error when the report fails', async () => {
    api.create.mockRejectedValue(new Error('Validation failed'));
    const { onClose } = setup();
    send();

    expect(await screen.findByText('Validation failed')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cancels without filing a report', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });

  it('renders under document.body, outside a clipping ancestor', () => {
    setup();
    expect(document.body.querySelector(':scope > .cds--modal')).not.toBeNull();
  });
});

describe('ReportModal footer contract', () => {
  it('focuses the primary action on open and shows Cancel leftmost', async () => {
    setup();
    await expectModalFooterActions({ primary: 'Send report', secondary: 'Cancel' });
  });
});
