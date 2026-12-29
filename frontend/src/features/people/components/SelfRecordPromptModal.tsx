/**
 * SelfRecordPromptModal — first-login prompt that asks the user whether they
 * want to track their own health alongside the people/family members they
 * track. Shown on HomePage when:
 *   - user is authenticated
 *   - user.hasSelfRecord === false
 *   - user.selfRecordPromptDismissed === false
 *
 * Either action ("Add me" or "Not now") sets users.self_record_prompt_dismissed
 * = TRUE on the server so the prompt never re-fires for this account. Users
 * who skip can still self-record later via the "Add yourself" button on the
 * Family page.
 *
 * The `onResolved` callback receives a result describing what happened so
 * the parent can surface a follow-up notification (e.g. for a non-fatal
 * avatar-upload failure).
 */

import { FormEvent, useState } from 'react';
import { meApi, peopleApi, ApiClientError } from '@lib/api-client';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import PersonFields from './PersonFields';
import {
  emptyChildFormData,
  usePersonFormState,
} from '@features/people/hooks/usePersonFormState';

export type SelfRecordPromptResult =
  | { kind: 'created'; personId: number }
  | { kind: 'created-avatar-failed'; personId: number; avatarError: string }
  | { kind: 'dismissed' };

interface Props {
  /** Called after a successful create or skip; parent should refresh auth user. */
  onResolved: (result: SelfRecordPromptResult) => void;
}

function SelfRecordPromptModal({ onResolved }: Props) {
  // Adults: clear DOB rather than defaulting to today (which is the
  // newborn-friendly default in emptyChildFormData).
  const form = usePersonFormState({
    initial: { ...emptyChildFormData(), date_of_birth: '' },
  });

  const { formData, validate } = form;
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = submitting || skipping;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);

    try {
      const response = await meApi.createSelfRecord({
        name: formData.name.trim(),
        date_of_birth: formData.date_of_birth,
        gender: formData.gender,
      });

      const personId = response.data.personId;

      if (avatarFile) {
        try {
          await peopleApi.uploadAvatar(personId, avatarFile);
        } catch (avatarError) {
          // Non-fatal: profile is created; let the parent surface a toast.
          const message =
            avatarError instanceof ApiClientError
              ? avatarError.message
              : 'Photo upload failed';
          onResolved({ kind: 'created-avatar-failed', personId, avatarError: message });
          return;
        }
      }

      onResolved({ kind: 'created', personId });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not add you. Please try again.');
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    setSkipping(true);
    try {
      await meApi.dismissSelfRecordPrompt();
    } catch (error) {
      // If the dismiss call fails we still resolve locally so the user isn't
      // trapped in the modal; the server flag stays unset and they'll see the
      // prompt again next session, which is acceptable.
      console.error('Failed to dismiss self-record prompt:', error);
    }
    onResolved({ kind: 'dismissed' });
  };

  return (
    <Dialog
      title="Track your own health too?"
      width="560px"
      busy={busy}
      onClose={() => void handleSkip()}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={() => void handleSkip()} disabled={busy}>
            Not now
          </Button>
          <Button type="submit" form="self-record" disabled={busy}>
            {submitting ? 'Adding…' : 'Add me'}
          </Button>
        </>
      }
    >
      <p>Your visits and illnesses sit next to the rest of the family’s. You can add yourself later in Settings.</p>
      <form id="self-record" onSubmit={(e) => void handleSubmit(e)} noValidate>
        <PersonFields form={form} photo={avatarFile} onPhoto={setAvatarFile} disabled={busy} />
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
