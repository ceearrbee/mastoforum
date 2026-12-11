import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import AddAccountModal from './AddAccountModal';
import { expectModalFooterActions } from '../test/modalActions';

describe('AddAccountModal footer contract', () => {
  it('focuses the instance field on open and shows Cancel leftmost', async () => {
    render(<AddAccountModal open onClose={vi.fn()} />);
    await expectModalFooterActions({ primary: 'Continue', secondary: 'Cancel', focus: 'none' });
    // Primary is disabled until an instance is typed, so focus goes to the field.
    await waitFor(() => expect(document.activeElement?.id).toBe('add-account-instance'));
  });
});
