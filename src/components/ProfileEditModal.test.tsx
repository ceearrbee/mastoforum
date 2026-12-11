import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import ProfileEditModal from './ProfileEditModal';
import { expectModalFooterActions } from '../test/modalActions';

const credentials = { url: 'https://home.example', token: 't' };

const api = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock('../context/AuthContext', () => {
  const client = { v1: { accounts: { updateCredentials: api.update } } };
  return { useAuth: () => ({ client, credentials }) };
});

function account(overrides: Partial<mastodon.v1.AccountCredentials> = {}) {
  return {
    id: 'me',
    acct: 'ada',
    username: 'ada',
    displayName: 'Ada Lovelace',
    avatar: 'https://home.example/avatar.png',
    header: 'https://home.example/header.png',
    note: '<p>Hello &amp; welcome</p>',
    locked: false,
    bot: false,
    discoverable: true,
    emojis: [],
    fields: [],
    source: {
      note: 'Hello & welcome',
      fields: [{ name: 'Site', value: 'https://example.com' }],
    },
    ...overrides,
  } as unknown as mastodon.v1.AccountCredentials;
}

function setup(acc = account()) {
  const onClose = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ProfileEditModal account={acc} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, qc };
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
const lastParams = () => api.update.mock.calls[0][0] as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  api.update.mockResolvedValue(account({ displayName: 'Saved' }));
});

describe('ProfileEditModal', () => {
  it('starts from the current profile, with the bio as plain text', () => {
    setup();
    expect(screen.getByLabelText('Display name')).toHaveValue('Ada Lovelace');
    expect(screen.getByLabelText('Bio')).toHaveValue('Hello & welcome');
    expect(screen.getByLabelText('Field 1 label')).toHaveValue('Site');
    expect(screen.getByLabelText('Field 1 content')).toHaveValue('https://example.com');
    expect(screen.getByLabelText('Require approval for new followers')).not.toBeChecked();
    expect(screen.getByLabelText('This is an automated account')).not.toBeChecked();
    expect(
      screen.getByLabelText('Suggest my account to others and list it in the directory'),
    ).toBeChecked();
  });

  it('offers exactly four field rows', () => {
    setup();
    expect(screen.getAllByLabelText(/^Field \d label$/)).toHaveLength(4);
    expect(screen.queryByLabelText('Field 5 label')).toBeNull();
  });

  it('saves unchanged values and sends no images', async () => {
    setup();
    save();

    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(lastParams()).toEqual({
      displayName: 'Ada Lovelace',
      note: 'Hello & welcome',
      locked: false,
      bot: false,
      discoverable: true,
      fieldsAttributes: [
        { name: 'Site', value: 'https://example.com' },
        { name: '', value: '' },
        { name: '', value: '' },
        { name: '', value: '' },
      ],
    });
    expect(lastParams()).not.toHaveProperty('avatar');
    expect(lastParams()).not.toHaveProperty('header');
  });

  it('sends edited text, new fields and flipped flags', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Ada L.' } });
    fireEvent.change(screen.getByLabelText('Bio'), { target: { value: 'New bio' } });
    fireEvent.change(screen.getByLabelText('Field 2 label'), { target: { value: ' Pronouns ' } });
    fireEvent.change(screen.getByLabelText('Field 2 content'), { target: { value: 'she/her' } });
    fireEvent.click(screen.getByLabelText('Require approval for new followers'));
    fireEvent.click(screen.getByLabelText('This is an automated account'));
    fireEvent.click(screen.getByLabelText('Suggest my account to others and list it in the directory'));
    save();

    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(lastParams()).toMatchObject({
      displayName: 'Ada L.',
      note: 'New bio',
      locked: true,
      bot: true,
      discoverable: false,
    });
    expect(lastParams().fieldsAttributes).toEqual([
      { name: 'Site', value: 'https://example.com' },
      { name: 'Pronouns', value: 'she/her' },
      { name: '', value: '' },
      { name: '', value: '' },
    ]);
  });

  it('sends a blank pair for a field that was cleared', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('Field 1 label'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Field 1 content'), { target: { value: '' } });
    save();

    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(lastParams().fieldsAttributes).toEqual([
      { name: '', value: '' },
      { name: '', value: '' },
      { name: '', value: '' },
      { name: '', value: '' },
    ]);
  });

  it('sends a new avatar and header only when chosen, and names the files', async () => {
    setup();
    const avatar = new File(['a'], 'me.png', { type: 'image/png' });
    const header = new File(['h'], 'banner.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Avatar image'), { target: { files: [avatar] } });
    fireEvent.change(screen.getByLabelText('Header image'), { target: { files: [header] } });

    expect(screen.getByText('me.png')).toBeInTheDocument();
    expect(screen.getByText('banner.jpg')).toBeInTheDocument();
    save();

    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(lastParams().avatar).toBe(avatar);
    expect(lastParams().header).toBe(header);
  });

  it('limits the display name to 30 characters and the bio to 500', () => {
    setup();
    expect(screen.getByLabelText('Display name')).toHaveAttribute('maxlength', '30');
    fireEvent.change(screen.getByLabelText('Bio'), { target: { value: 'x'.repeat(520) } });
    expect(screen.getByLabelText('Bio')).toHaveValue('x'.repeat(500));
  });

  it('stores the saved account for the header and refreshes profile pages, then closes', async () => {
    const { qc, onClose } = setup();
    qc.setQueryData(['account', 'ada'], { id: 'me' });
    save();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(qc.getQueryData<mastodon.v1.AccountCredentials>(['verifyCredentials', credentials.url])?.displayName).toBe(
      'Saved',
    );
    expect(qc.getQueryState(['account', 'ada'])?.isInvalidated).toBe(true);
  });

  it('stays open and shows the server error when saving fails', async () => {
    api.update.mockRejectedValue(new Error('Display name is too long'));
    const { onClose } = setup();
    save();

    expect(await screen.findByText('Display name is too long')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cancels without saving', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
  });

  it('copes with an account that has no source block', () => {
    setup(account({ source: undefined, discoverable: null }));
    expect(screen.getByLabelText('Bio')).toHaveValue('');
    expect(screen.getByLabelText('Field 1 label')).toHaveValue('');
    expect(
      screen.getByLabelText('Suggest my account to others and list it in the directory'),
    ).not.toBeChecked();
  });
});

describe('ProfileEditModal footer contract', () => {
  it('focuses the primary action on open and shows Cancel leftmost', async () => {
    setup();
    await expectModalFooterActions({ primary: 'Save', secondary: 'Cancel' });
  });
});
