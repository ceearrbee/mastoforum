import { useMemo, type ComponentType, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { OverflowMenu, OverflowMenuItem } from '@carbon/react';
import { UserAvatar } from '@carbon/icons-react';
import { useAuth } from '../context/AuthContext';
import { hostOf } from '../utils/handles';
import { useCurrentUser } from '../utils/queries';
import { useFollowRequestCount } from '../hooks/api';
import styles from './Header.module.css';

interface Props {
  onOpenSettings: () => void;
  onAddAccount: () => void;
  /** Receives the menu's trigger button, so a panel opened from the menu can return focus to it. */
  triggerRef?: RefObject<HTMLElement | null>;
}

/** The header's avatar overflow menu: profile pages, settings, account switching, log out. */
export default function AccountMenu({ onOpenSettings, onAddAccount, triggerRef }: Props) {
  const { credentials, accounts, logout, switchAccount } = useAuth();
  const navigate = useNavigate();
  const { data: currentUser } = useCurrentUser();
  const { data: followRequestCount = 0 } = useFollowRequestCount();

  const otherAccounts = accounts.filter((a) => a.url !== credentials?.url);

  // Stable icon identity for Carbon's `renderIcon`: returning a fresh function on
  // every render would remount the avatar node, destroying focus and thrashing
  // layout. Memoised so it only changes when the avatar URL or the dot does.
  const hasRequests = followRequestCount > 0;
  const accountIcon = useMemo<ComponentType>(
    () => (currentUser?.avatar ? makeAvatarIcon(currentUser.avatar, hasRequests) : UserAvatar),
    [currentUser, hasRequests],
  );

  return (
    <OverflowMenu
      // Carbon types this ref as a div; at runtime it is the trigger button.
      ref={triggerRef as RefObject<HTMLDivElement>}
      size="md"
      menuOptionsClass={styles.accountMenu}
      renderIcon={accountIcon}
      iconDescription={
        hasRequests ? `Account menu, ${followRequestCount} follow requests` : 'Account menu'
      }
      flipped
    >
      <OverflowMenuItem
        itemText="My profile"
        onClick={() => navigate(`/@${encodeURIComponent(currentUser?.acct ?? '')}`)}
        disabled={!currentUser}
      />
      <OverflowMenuItem
        itemText={hasRequests ? `Follow requests (${followRequestCount})` : 'Follow requests'}
        onClick={() => navigate('/follow-requests')}
      />
      <OverflowMenuItem
        itemText="Edit profile"
        onClick={() => navigate(`/@${encodeURIComponent(currentUser?.acct ?? '')}?edit=1`)}
        disabled={!currentUser}
      />
      <OverflowMenuItem itemText="Scheduled posts" onClick={() => navigate('/scheduled')} />
      <OverflowMenuItem itemText="Blocked accounts" onClick={() => navigate('/blocks')} />
      <OverflowMenuItem itemText="Followed tags" onClick={() => navigate('/tags')} />
      <OverflowMenuItem itemText="Settings" onClick={onOpenSettings} />
      {otherAccounts.map((account, i) => (
        <OverflowMenuItem
          key={account.url}
          hasDivider={i === 0}
          itemText={`Switch to ${hostOf(account.url)}`}
          onClick={() => {
            switchAccount(account.url);
            navigate('/');
          }}
        />
      ))}
      <OverflowMenuItem
        hasDivider={otherAccounts.length === 0}
        itemText="Add account"
        onClick={onAddAccount}
      />
      <OverflowMenuItem
        itemText="Log out"
        hasDivider
        isDelete
        onClick={() => {
          void logout().then(() => navigate('/'));
        }}
      />
    </OverflowMenu>
  );
}

/**
 * Build a stable avatar icon component for Carbon's `renderIcon`. Defined at
 * module scope (not inside render) so each call returns a component whose
 * identity the caller can memoise.
 */
function makeAvatarIcon(src: string, hasDot: boolean): ComponentType {
  return function RenderAvatar() {
    return (
      <span className={styles.avatarWrap}>
        <img src={src} alt="" className={styles.avatar} />
        {hasDot && <span className={styles.dot} aria-hidden="true" />}
      </span>
    );
  };
}
