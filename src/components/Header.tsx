import { useState } from 'react';
import { Link, useMatch } from 'react-router-dom';
import { Button } from '@carbon/react';
import EmojiText from './EmojiText';
import { Add, Email, EmailNew, Menu, Notification, NotificationNew, Settings } from '@carbon/icons-react';
import { useAuth } from '../context/AuthContext';
import { APP_CONFIG } from '../config';
import { hostOf } from '../utils/handles';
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
}

export default function Header({ onMenuToggle, menuExpanded = false }: Props) {
  const { credentials } = useAuth();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  // On a board page the global "New topic" offers that board first.
  const boardMatch = useMatch('/board/:tag');
  const [addAccountOpen, setAddAccountOpen] = useState(false);

  const { data: currentUser } = useCurrentUser();
  const { data: unread } = useNotificationCount();
  const { data: unreadMessages } = useUnreadConversationCount();

  return (
    <>
      <header className={styles.header} >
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
          {/* The persistent brand is site chrome, not a page heading — each
              routed page owns the single <h1>. Kept as a styled link with an
              explicit label rather than a heading element. */}
          <Link to="/" className={styles.brand} aria-label={`${APP_CONFIG.appName} home`}>
            {APP_CONFIG.appName}
          </Link>
        </div>

        {credentials ? <HeaderSearch /> : <span />}

        <div className={styles.right}>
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
              aria-label={
                unreadMessages && unreadMessages > 0
                  ? `Messages — ${unreadMessages} unread`
                  : 'Messages'
              }
            >
              {unreadMessages && unreadMessages > 0 ? <EmailNew size={20} /> : <Email size={20} />}
              {unreadMessages && unreadMessages > 0 ? (
                <span className={styles.badge} aria-hidden="true">
                  {unreadMessages > 99 ? '99+' : unreadMessages}
                </span>
              ) : null}
            </Link>
          )}
          {credentials && (
            <Link
              to="/notifications"
              className={styles.notifyButton}
              aria-label={
                unread && unread > 0
                  ? `Notifications — ${unread} unread`
                  : 'Notifications'
              }
            >
              {unread && unread > 0 ? <NotificationNew size={20} /> : <Notification size={20} />}
              {unread && unread > 0 ? (
                <span className={styles.badge} aria-hidden="true">
                  {unread > 99 ? '99+' : unread}
                </span>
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
            />
          )}
          {!credentials && (
            <button
              type="button"
              className={styles.menuButton}
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Settings"
            >
              <Settings size={20} />
            </button>
          )}
        </div>
      </header>
      <SettingsModal open={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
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
}
