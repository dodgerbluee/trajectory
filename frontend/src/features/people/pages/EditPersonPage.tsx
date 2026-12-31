import { useNavigate, useParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { EditorState } from '@shared/components/EditorNotice';
import { useLeaveForm } from '@shared/hooks';
import { peopleApi } from '@lib/api';
import type { Person } from '@shared/types/api';
import PersonForm from '../components/PersonForm';
import { usePersonFormState } from '../hooks/usePersonFormState';

function EditPersonPage() {
  const id = Number(useParams().id);
  const { people, loading, error, reload } = useHealthData();
  const { canEditDetails, canEditRecords } = useFamilyPermissions();
  const leave = useLeaveForm(`/people/${id}`);
  const person = people.find((p) => p.id === id);
  if (!person || !canEditDetails(person)) {
    return (
      <EditorState
        title="Edit person"
        onClose={leave}
        loading={loading}
        error={error}
        onRetry={reload}
        missing={
          !person
            ? 'We couldn’t find this person.'
            : canEditRecords(person)
              ? 'Only they can change their own name, birthday and photo.'
              : undefined
        }
      />
    );
  }
  return <EditPerson key={id} person={person} leave={leave} />;
}

function EditPerson({ person, leave }: { person: Person; leave: () => void }) {
  const navigate = useNavigate();
  const { reload } = useHealthData();
  const form = usePersonFormState(person);

  const save = async (photo: File | null) => {
    await peopleApi.update(person.id, form.toPayload());
    if (photo) await peopleApi.uploadAvatar(person.id, photo);
    await reload();
    navigate(`/people/${person.id}`, { replace: true });
  };

  return (
    <PersonForm
      title={`Edit ${person.name}`}
      form={form}
      avatar={person.avatar}
      saveLabel="Save changes"
      onSave={save}
      onCancel={leave}
    />
  );
}

export default EditPersonPage;
