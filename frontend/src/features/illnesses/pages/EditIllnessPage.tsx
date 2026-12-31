import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { EditorState } from '@shared/components/EditorNotice';
import { useLeaveForm } from '@shared/hooks';
import { illnessesApi } from '@lib/api';
import { illnessTitle, lowerFirst } from '@lib/health';
import type { Illness, Person } from '@shared/types/api';
import IllnessForm, { type IllnessPayload } from '../components/IllnessForm';

function EditIllnessPage() {
  const id = Number(useParams().id);
  const { people, illnesses, loading, error, reload } = useHealthData();
  const { canEditRecords } = useFamilyPermissions();
  const leave = useLeaveForm(`/illnesses/${id}`);
  const illness = illnesses.find((i) => i.id === id);
  const person = people.find((p) => p.id === illness?.person_id);
  if (!illness || !person || !canEditRecords(person)) {
    return (
      <EditorState
        title="Edit illness"
        onClose={leave}
        loading={loading}
        error={error}
        onRetry={reload}
        missing={illness && person ? undefined : 'We couldn’t find this illness.'}
      />
    );
  }
  return <EditIllness key={id} illness={illness} person={person} leave={leave} />;
}

function EditIllness({ illness, person, leave }: { illness: Illness; person: Person; leave: () => void }) {
  const { id } = illness;
  const navigate = useNavigate();
  const { reload } = useHealthData();
  // The list refreshes in the background, but the form keeps what it opened with
  const [openedVersion] = useState(illness.updated_at);

  const save = async (payload: IllnessPayload) => {
    await illnessesApi.update(id, { ...payload, updated_at: openedVersion });
    await reload();
    navigate(`/illnesses/${id}`, { replace: true });
  };

  return (
    <IllnessForm
      title={`Edit ${lowerFirst(illnessTitle(illness.illness_types))}`}
      description={person.name}
      personId={person.id}
      illness={illness}
      saveLabel="Save changes"
      onSave={save}
      onCancel={leave}
    />
  );
}

export default EditIllnessPage;
