import SignInButton from './SignInButton';
import { signInTo } from '../utils/access';
import styles from './GuestNotice.module.css';

/** Stands in for a form that needs an account, such as the reply editor. */
export default function GuestSignInCard({ action }: { action: string }) {
  return (
    <div className={styles.signInCard}>
      <p className={styles.signInText}>Guests can read this instance but not post.</p>
      <SignInButton label={signInTo(action)} kind="primary" size="md" />
    </div>
  );
}
