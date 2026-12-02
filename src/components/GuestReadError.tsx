import { InlineNotification } from '@carbon/react';
import { useAuth } from '../context/AuthContext';
import { hostOf } from '../utils/handles';
import SignInButton from './SignInButton';
import styles from './GuestNotice.module.css';

/** Shown when a server refuses an unauthenticated read (401, 403 or 422). */
export default function GuestReadError() {
  const { guestInstance } = useAuth();
  const host = guestInstance ? hostOf(guestInstance) : 'This server';
  return (
    <div className={styles.notice}>
      <InlineNotification
        kind="warning"
        title="Sign-in required"
        subtitle={`${host} only shows this to signed-in users.`}
        lowContrast
        hideCloseButton
      />
      <SignInButton label="Sign in" kind="primary" size="md" />
    </div>
  );
}
