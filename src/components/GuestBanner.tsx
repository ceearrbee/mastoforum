import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@carbon/react';
import { useAuth } from '../context/AuthContext';
import { hostOf } from '../utils/handles';
import SignInButton from './SignInButton';
import styles from './GuestNotice.module.css';

/** Read-only notice above the page while a visitor browses without an account. */
export default function GuestBanner() {
  const { isGuest, guestInstance, stopGuest } = useAuth();
  const navigate = useNavigate();
  if (!isGuest || !guestInstance) return null;

  return (
    <section className={styles.banner} aria-label="Guest browsing">
      <p className={styles.bannerText}>
        Reading {hostOf(guestInstance)} without signing in. Posting, reactions and following need an
        account.
      </p>
      <div className={styles.bannerActions}>
        <Link to="/feed">Local timeline</Link>
        <SignInButton label="Sign in" />
        <Button
          kind="ghost"
          size="sm"
          onClick={() => {
            stopGuest();
            navigate('/');
          }}
        >
          Change instance
        </Button>
      </div>
    </section>
  );
}
