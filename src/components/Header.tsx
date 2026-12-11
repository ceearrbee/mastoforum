import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useMatch } from 'react-router-dom';
import { Button } from '@carbon/react';
// Not exported from the package index.
import BadgeIndicator from '@carbon/react/es/components/BadgeIndicator';
import EmojiText from './EmojiText';
import { Add, Email, EmailNew, Menu, Notification, NotificationNew, Settings } from '@carbon/icons-react';
import { useAuth } from '../context/AuthContext';
import { APP_CONFIG } from '../config';
import { hostOf } from '../utils/handles';
import { unreadLabel } from '../utils/unreadLabel';
import { useCurrentUser } from '../utils/queries';
import { useNotificationCount, useUnreadConversationCount } from '../hooks/api';
import SettingsModal from './SettingsModal';
import NewTopicModal from './NewTopicModal';
import HeaderSearch from './HeaderSearch';
import AccountMenu from './AccountMenu';
import AddAccountModal from './AddAccountModal';
import styles from './Header.module.css';

interface Props {
  onMenuToggle?: () => void;
  menuExpanded?: boolean;
  /**
   * classic (default): renders the app's own <header> chrome.
   * uishell: renders only the content for Carbon's Header; the menu toggle
   * and brand come from HeaderMenuButton and HeaderName.
   */
  variant?: 'classic' | 'uishell';
}

export default function Header({ onMenuToggle, menuExpanded = false, variant = 'classic' }: Props) {
  const { credentials } = useAuth();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  // On a board page the global "New topic" offers that board first.
  const boardMatch = useMatch('/board/:tag');
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  // Focus lands here when the settings panel closes (see SettingsModal launcherRef).
  const settingsButtonRef = useRef<HTMLElement>(null);

  const { data: currentUser } = useCurrentUser();
  const { data: unread } = useNotificationCount();
  const { data: unreadMessages } = useUnreadConversationCount();

  const chrome = (
    <>
      {variant === 'classic' && (
        <div className={styles.leadGroup}>
          {credentials && (
            <button
              type="button"
              className={styles.menuButton}
              onClick={onMenuToggle}
              aria-expanded={menuExpanded}
              aria-controls="primary-nav"
              aria-label={menuExpanded ? 'Close navigation' : 'Open navigation'}
            >
              <Menu size={20} />
            </button>
          )}
          {/* The persistent brand is site chrome, not a page heading; each
              routed page owns the single <h1>. Kept as a styled link with an
              explicit label rather than a heading element. */}
          <Link to="/" className={styles.brand} aria-label={`${APP_CONFIG.appName} home`}>
            {APP_CONFIG.appName}
          </Link>
        </div>
      )}
      {credentials ? <HeaderSearch /> : variant === 'classic' ? <span /> : null}

      <div className={variant === 'classic' ? styles.right : `${styles.right} ${styles.rightInCarbonHeader}`}>
        {credentials && (
          <Button
            size="sm"
            kind="ghost"
            renderIcon={Add}
            className={styles.newTopic}
            onClick={() => setNewTopicOpen(true)}
          >
            New topic
          </Button>
        )}
        {credentials && (
          <Link
            to="/messages"
            className={styles.notifyButton}
            aria-label={unreadLabel('Messages', unreadMessages)}
          >
            {unreadMessages && unreadMessages > 0 ? <EmailNew size={20} /> : <Email size={20} />}
            {unreadMessages && unreadMessages > 0 ? (
              <BadgeIndicator className={styles.badge} count={unreadMessages} aria-hidden="true" />
            ) : null}
          </Link>
        )}
        {credentials && (
          <Link
            to="/notifications"
            className={styles.notifyButton}
            aria-label={unreadLabel('Notifications', unread)}
          >
            {unread && unread > 0 ? <NotificationNew size={20} /> : <Notification size={20} />}
            {unread && unread > 0 ? (
              <BadgeIndicator className={styles.badge} count={unread} aria-hidden="true" />
            ) : null}
          </Link>
        )}

        {credentials && currentUser && (
          <div className={styles.identity}>
            <div className={styles.displayName}>
              <EmojiText
                text={currentUser.displayName || currentUser.username}
                emojis={currentUser.emojis}
              />
            </div>
            <div className={styles.acct}>
              @{currentUser.username}@{hostOf(credentials.url)}
            </div>
          </div>
        )}
        {credentials && (
          <AccountMenu
            onOpenSettings={() => setIsSettingsOpen(true)}
            onAddAccount={() => setAddAccountOpen(true)}
            triggerRef={settingsButtonRef}
          />
        )}
        {!credentials && (
          <button
            type="button"
            ref={settingsButtonRef as React.RefObject<HTMLButtonElement>}
            className={styles.menuButton}
            onClick={() => setIsSettingsOpen(true)}
            aria-label="Settings"
          >
            <Settings size={20} />
          </button>
        )}
      </div>
    </>
  );

  const dialogs = (
    <>
      <SettingsModal
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        launcherRef={settingsButtonRef}
      />
      {newTopicOpen && (
        <NewTopicModal
          open
          onClose={() => setNewTopicOpen(false)}
          suggestedTag={boardMatch?.params.tag ?? ''}
        />
      )}

      <AddAccountModal open={addAccountOpen} onClose={() => setAddAccountOpen(false)} />
    </>
  );

  return (
    <>
      {variant === 'classic' ? (
        <header className={styles.header}>{chrome}</header>
      ) : (
        chrome
      )}
      {/* Carbon's header is a fixed z-index 8000 stacking context that the side
          rail paints over; dialogs must live outside it to stay on top. */}
      {variant === 'classic' ? dialogs : createPortal(dialogs, document.body)}
    </>
  );
}
