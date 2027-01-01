import { useState } from 'react';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { accountApi, errorMessage, peopleApi } from '@lib/api';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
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
  const { canEdit, editableFamilies } = useFamilyPermissions();
  const [familyId, setFamilyId] = useState<number>();
  const family =
    editableFamilies.find((f) => f.id === familyId) ??
    editableFamilies.find((f) => f.role === 'owner') ??
    editableFamilies[0];
  const [photo, setPhoto] = useState<File | null>(null);
  const [initial] = useState(form.formData);

  const add = async () => {
    const { name, date_of_birth, gender } = form.toPayload();
    const { data } = await accountApi.createSelfRecord({ name, date_of_birth, gender, family_id: family?.id });
    const photoProblem =
      photo === null
        ? undefined
        : await peopleApi.uploadAvatar(data.personId, photo).then(
            () => undefined,
            (err) => errorMessage(err, 'Upload failed')
          );
    onResolved({ added: true, photoProblem });
  };

  const skip = () => {
    // If this fails they are only asked again next time
    void accountApi.dismissSelfRecordPrompt().catch(() => undefined);
    onResolved({ added: false });
  };

  return (
    <FormDialog
      title="Track your own health too?"
      description="You can add yourself later in Settings."
      size="regular"
      cancelLabel="Not now"
      submitLabel="Add me"
      busyLabel="Adding…"
      failed="Could not add you. Please try again."
      dirty={photo !== null || familyId !== undefined || JSON.stringify(form.formData) !== JSON.stringify(initial)}
      onSubmit={() => form.validate() && add()}
      onClose={skip}
    >
      <p>
        {canEdit
          ? 'Your visits and illnesses sit next to the rest of the family’s, and everyone in it can see them.'
          : 'You can only view the family you are in, so this starts a family of your own. Only you can see it.'}
      </p>
        {editableFamilies.length > 1 && (
          <FormField
            label="Family"
            type="select"
            value={family.id}
            onChange={(e) => setFamilyId(Number(e.target.value))}
            options={editableFamilies.map((f) => ({ value: String(f.id), label: f.name }))}
          />
        )}
        <PersonFields form={form} photo={photo} onPhoto={setPhoto} />
    </FormDialog>
  );
}

export default SelfRecordPromptModal;
