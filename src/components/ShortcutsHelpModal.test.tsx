import { describe, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import ShortcutsHelpModal from './ShortcutsHelpModal';
import { expectModalFooterActions } from '../test/modalActions';

describe('ShortcutsHelpModal footer contract', () => {
  it('focuses the Close action on open', async () => {
    render(<ShortcutsHelpModal open onClose={vi.fn()} />);
    await expectModalFooterActions({ primary: 'Close' });
  });
});
