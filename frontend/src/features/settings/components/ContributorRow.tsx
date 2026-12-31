import { useState } from 'react';
import { usePreferences } from '@/contexts/PreferencesContext';
import Button from '@shared/components/Button';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import SettingRow from '@shared/components/SettingRow';
import type { Notify } from '@shared/hooks';
import { errorMessage, hasStatus } from '@lib/api';

/** Where supporters turn on their badge with the code from the thank-you message. */
function ContributorRow({ notify }: { notify: Notify }) {
  const { contributor, removeContributorBadge } = usePreferences();
  const [entering, setEntering] = useState(false);
  const [removing, setRemoving] = useState(false);

  const remove = async () => {
    setRemoving(true);
    try {
      await removeContributorBadge();
      notify('Badge removed');
    } catch (err) {
      notify(errorMessage(err, 'Could not remove it'), 'error');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <>
      <SettingRow
        title="Contributor badge"
        detail={
          contributor
            ? 'Thank you! It shows on your photo, and only you see it.'
            : 'The thank-you message for a coffee has a code that adds a badge to your photo.'
        }
      >
        {contributor ? (
          <Button variant="secondary" onClick={() => void remove()} disabled={removing}>
            {removing ? 'Removing…' : 'Remove badge'}
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setEntering(true)}>
            Enter code
          </Button>
        )}
      </SettingRow>
      {entering && <CodeDialog notify={notify} onClose={() => setEntering(false)} />}
    </>
  );
}

function CodeDialog({ notify, onClose }: { notify: Notify; onClose: () => void }) {
  const { addContributorBadge } = usePreferences();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();

  const submit = async () => {
    setError(undefined);
    if (!code.trim()) {
      setError('Enter the code from the thank-you message');
      return false;
    }
    try {
      await addContributorBadge(code);
    } catch (err) {
      if (!hasStatus(err, 400)) throw err;
      setError('That code is not right');
      return false;
    }
    notify('Badge added. Thank you!');
    onClose();
  };

  return (
    <FormDialog
      title="Add contributor badge"
      submitLabel="Add badge"
      dirty={code !== ''}
      failed="Could not add the badge"
      onSubmit={submit}
      onClose={onClose}
    >
      <FormField
        label="Code"
        type="text"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={error}
        hint="Your own server checks it. Nothing is sent anywhere else."
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={60}
      />
    </FormDialog>
  );
}

export default ContributorRow;
