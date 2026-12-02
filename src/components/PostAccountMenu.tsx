import { useRef, useState } from 'react';
import { OverflowMenu, OverflowMenuItem } from '@carbon/react';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useAccountRelationshipActions } from '../hooks/api/useAccountRelationshipActions';
import { useCurrentUser } from '../utils/queries';
import { pushToast } from '../utils/toast';
import MuteAccountModal from './MuteAccountModal';
import ReportModal from './ReportModal';

interface Props {
  account: Pick<mastodon.v1.Account, 'id' | 'acct'>;
  /** The post this menu belongs to; enables "Report post" with it preselected. */
  post?: mastodon.v1.Status;
}

/**
 * Post-header overflow menu with "Mute @acct" and "Report post". Hidden for your own
 * posts and until your account has loaded, so it never flashes on them. The dialogs
 * mount only when opened: a thread can hold hundreds of cards.
 */
export default function PostAccountMenu({ account, post }: Props) {
  const { client } = useAuth();
  const { data: currentUser } = useCurrentUser();
  const [muteOpen, setMuteOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // Carbon types this ref as a div; at runtime it is the trigger button.
  const triggerRef = useRef<HTMLDivElement>(null);
  const actions = useAccountRelationshipActions(account, {
    onError: (message) =>
      pushToast({ kind: 'error', title: `Failed to mute @${account.acct}`, subtitle: message }),
  });

  if (!client || !currentUser || currentUser.id === account.id) return null;

  const label = `Actions for @${account.acct}`;
  // The dialogs unmount on close, so hand focus back to the menu button ourselves.
  const closeDialog = () => {
    setMuteOpen(false);
    setReportOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <OverflowMenu ref={triggerRef} size="sm" aria-label={label} iconDescription={label} flipped>
        <OverflowMenuItem itemText={`Mute @${account.acct}`} onClick={() => setMuteOpen(true)} />
        {post && (
          <OverflowMenuItem
            hasDivider
            isDelete
            itemText="Report post"
            onClick={() => setReportOpen(true)}
          />
        )}
      </OverflowMenu>
      {muteOpen && (
        <MuteAccountModal
          open
          acct={account.acct}
          onConfirm={actions.mute}
          onClose={closeDialog}
        />
      )}
      {reportOpen && <ReportModal account={account} status={post} onClose={closeDialog} />}
    </>
  );
}
