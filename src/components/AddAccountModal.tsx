import { useActionState, useState } from 'react';
import { Form, InlineNotification, Modal, TextInput } from '@carbon/react';
import { initiateMastodonLogin } from '../utils/auth';
import { errorMessage } from '../utils/apiErrors';
import styles from './Header.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Starts OAuth for a second instance while the current account stays signed in. */
export default function AddAccountModal({ open, onClose }: Props) {
  const [newInstance, setNewInstance] = useState('');

  // Each opening starts with an empty instance field.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setNewInstance('');
  }

  // React 19 form action: pending + error state come from useActionState instead
  // of hand-tracked `adding`/`addError` flags. On success the browser redirects
  // to the instance, so the resolved value is just the next error string ('').
  const [addError, submitAddAccount, adding] = useActionState<string, string>(
    async (_prev, instance) => {
      try {
        await initiateMastodonLogin(instance);
        return '';
      } catch (err) {
        return errorMessage(err, 'Failed to connect to instance');
      }
    },
    '',
  );

  return (
    <Modal
      // The primary action is disabled until an instance is typed, so give
      // focus to the field the user must fill in first.
      selectorPrimaryFocus="#add-account-instance"
      open={open}
      onRequestClose={onClose}
      modalHeading="Add another account"
      primaryButtonText={adding ? 'Connecting…' : 'Continue'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={!newInstance.trim() || adding}
      onRequestSubmit={() => submitAddAccount(newInstance)}
      onSecondarySubmit={onClose}
    >
      <Form action={() => submitAddAccount(newInstance)}>
        <p className={styles.addHint}>
          You'll be redirected to authorise the new instance, then returned here. Your
          current account stays signed in.
        </p>
        <TextInput
          id="add-account-instance"
          name="instance"
          labelText="Instance URL"
          placeholder="mastodon.social"
          value={newInstance}
          onChange={(e) => setNewInstance(e.target.value)}
        />
        {addError && (
          <InlineNotification
            kind="error"
            title="Couldn't connect"
            subtitle={addError}
            lowContrast
            hideCloseButton
          />
        )}
      </Form>
    </Modal>
  );
}
