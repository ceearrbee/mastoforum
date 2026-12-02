import { useNavigate } from 'react-router-dom';
import { Button } from '@carbon/react';
import { Login } from '@carbon/icons-react';
import { useAuth } from '../context/AuthContext';
import { initiateMastodonLogin } from '../utils/auth';
import { errorMessage } from '../utils/apiErrors';
import { pushToast } from '../utils/toast';

interface Props {
  /** Visible text, e.g. "Sign in to reply". */
  label: string;
  kind?: 'primary' | 'tertiary' | 'ghost';
  size?: 'sm' | 'md';
}

/** Signs in at the instance the visitor is reading, or returns to the instance picker. */
export default function SignInButton({ label, kind = 'tertiary', size = 'sm' }: Props) {
  const { guestInstance } = useAuth();
  const navigate = useNavigate();

  const signIn = () => {
    if (!guestInstance) {
      navigate('/');
      return;
    }
    initiateMastodonLogin(guestInstance).catch((err: unknown) =>
      pushToast({
        kind: 'error',
        title: 'Could not start sign-in',
        subtitle: errorMessage(err, 'Please try again.'),
      }),
    );
  };

  return (
    <Button kind={kind} size={size} renderIcon={Login} onClick={signIn}>
      {label}
    </Button>
  );
}
