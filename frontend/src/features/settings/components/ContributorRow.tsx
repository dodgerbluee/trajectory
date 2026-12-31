import { useState, type FormEvent } from 'react';
import { usePreferences } from '@/contexts/PreferencesContext';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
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
            ? 'Thank you! It shows by your name, and only you see it.'
            : 'The thank-you message for a coffee has a code that adds a badge by your name.'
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
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setError('Enter the code from the thank-you message');
    setError(undefined);
    setSaving(true);
    try {
      await addContributorBadge(code);
      notify('Badge added. Thank you!');
      onClose();
    } catch (err) {
      setSaving(false);
      setError(hasStatus(err, 400) ? 'That code is not right' : errorMessage(err, 'Could not add the badge'));
    }
  };

  return (
    <Dialog
      title="Add contributor badge"
      onClose={onClose}
      busy={saving}
      width="420px"
      actions={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="contributor-form" disabled={saving}>
            {saving ? 'Saving…' : 'Add badge'}
          </Button>
        </>
      }
    >
      <form id="contributor-form" onSubmit={submit} noValidate>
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
          autoFocus
          disabled={saving}
        />
      </form>
    </Dialog>
  );
}

export default ContributorRow;
