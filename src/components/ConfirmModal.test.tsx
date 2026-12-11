import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ConfirmModal from './ConfirmModal';
import { expectModalFooterActions } from '../test/modalActions';

function setup(props: { danger?: boolean } = {}) {
  render(
    <ConfirmModal
      open
      heading="Delete topic?"
      danger={props.danger}
      primaryText="Delete"
      onConfirm={vi.fn()}
      onClose={vi.fn()}
    >
      This cannot be undone.
    </ConfirmModal>,
  );
}

describe('ConfirmModal footer contract', () => {
  it('focuses the primary action on open and shows Cancel leftmost', async () => {
    setup();
    expect(screen.getByText('Delete topic?')).toBeInTheDocument();
    await expectModalFooterActions({ primary: 'Delete', secondary: 'Cancel' });
  });

  it('danger variant focuses the safe action (Cancel), per Carbon', async () => {
    setup({ danger: true });
    await expectModalFooterActions({
      primary: 'Delete',
      secondary: 'Cancel',
      focus: 'secondary',
    });
  });
});
