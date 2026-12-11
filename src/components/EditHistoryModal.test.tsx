import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import EditHistoryModal from './EditHistoryModal';
import { expectPassiveModal } from '../test/modalActions';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ client: undefined, credentials: null }),
}));

describe('EditHistoryModal', () => {
  it('renders under document.body, outside a clipping ancestor', () => {
    const qc = new QueryClient();
    const { container } = render(
      <QueryClientProvider client={qc}>
        <div style={{ overflow: 'hidden', containerType: 'inline-size' }}>
          <EditHistoryModal statusId="s1" open onClose={vi.fn()} />
        </div>
      </QueryClientProvider>,
    );
    expect(container.querySelector('.cds--modal')).toBeNull();
    expect(document.body.querySelector(':scope > .cds--modal')).not.toBeNull();
  });
});

describe('EditHistoryModal footer contract', () => {
  it('is passive: no footer, focus lands on the close button', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <EditHistoryModal statusId="s1" open onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    // A passive modal renders only Carbon's X button.
    await expectPassiveModal();
  });
});
