import { useState, type FormEvent } from 'react';
import { accountApi, errorMessage, peopleApi } from '@lib/api';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import { usePersonFormState } from '../hooks/usePersonFormState';
import PersonFields from './PersonFields';

interface SelfRecordResult {
  added: boolean;
  /** They were added, but their photo was not. */
  photoProblem?: string;
}

interface SelfRecordPromptModalProps {
  onResolved: (result: SelfRecordResult) => void;
}

/** Offers the user a record of their own. Shown once after signing up, and from the family settings. */
function SelfRecordPromptModal({ onResolved }: SelfRecordPromptModalProps) {
  const form = usePersonFormState();
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.validate()) return;
    setBusy(true);
    setError(null);
    try {
      const { name, date_of_birth, gender } = form.toPayload();
      const { data } = await accountApi.createSelfRecord({ name, date_of_birth, gender });
      const photoProblem =
        photo === null
          ? undefined
          : await peopleApi.uploadAvatar(data.personId, photo).then(
              () => undefined,
              (err) => errorMessage(err, 'Upload failed')
            );
      onResolved({ added: true, photoProblem });
    } catch (err) {
      setError(errorMessage(err, 'Could not add you. Please try again.'));
      setBusy(false);
    }
  };

  const skip = () => {
    // If this fails they are only asked again next time
    void accountApi.dismissSelfRecordPrompt().catch(() => undefined);
    onResolved({ added: false });
  };

  return (
    <Dialog
      title="Track your own health too?"
      width="560px"
      busy={busy}
      onClose={skip}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={skip} disabled={busy}>
            Not now
          </Button>
          <Button type="submit" form="self-record" disabled={busy}>
            {busy ? 'Adding…' : 'Add me'}
          </Button>
        </>
      }
    >
      <p>Your visits and illnesses sit next to the rest of the family’s. You can add yourself later in Settings.</p>
      <form id="self-record" onSubmit={(e) => void add(e)} noValidate>
        <PersonFields form={form} photo={photo} onPhoto={setPhoto} disabled={busy} />
      </form>
      {error && (
        <p role="alert" style={{ color: 'var(--color-danger)' }}>
          {error}
        </p>
      )}
    </Dialog>
  );
}

export default SelfRecordPromptModal;
