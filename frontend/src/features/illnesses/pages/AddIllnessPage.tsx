import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { PersonAvatar } from '@features/people/components';
import { LinkButton } from '@shared/components/Button';
import EditorNotice, { EditorState } from '@shared/components/EditorNotice';
import PickCards from '@shared/components/PickCards';
import { useLeaveForm } from '@shared/hooks';
import { illnessesApi } from '@lib/api';
import IllnessForm, { type IllnessPayload } from '../components/IllnessForm';
import ui from '@shared/styles/ui.module.css';
import form from '@shared/styles/form.module.css';

function AddIllnessPage() {
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const fromState = (useLocation().state as { personId?: number } | null)?.personId;
  const { people: everyone, loading, error, reload } = useHealthData();
  const people = everyone.filter(useFamilyPermissions().canEditRecords);
  const [pickedId, setPickedId] = useState<number | null>(fromState ?? (Number(query.get('person_id')) || null));
  const leave = useLeaveForm('/illnesses');

  if (loading || error) {
    return <EditorState title="Log an illness" onClose={leave} loading={loading} error={error} onRetry={reload} />;
  }
  if (people.length === 0) {
    return (
      <EditorNotice title="Log an illness" onClose={leave}>
        <p>Add someone to your family first.</p>
        <div>
          <LinkButton to="/people/new">Add person</LinkButton>
        </div>
      </EditorNotice>
    );
  }
  const personId = people.length === 1 ? people[0].id : (people.find((p) => p.id === pickedId)?.id ?? null);

  const save = async (payload: IllnessPayload) => {
    if (!personId) return;
    const { data } = await illnessesApi.create({ ...payload, person_id: personId });
    await reload();
    navigate(`/illnesses/${data.id}`, { replace: true });
  };

  return (
      <IllnessForm
        title="Log an illness"
        personId={personId}
        saveLabel="Save illness"
        onSave={save}
        onCancel={leave}
        intro={
          <section className={form.section}>
            <h2>Who is sick?</h2>
            <PickCards
              label="Person"
              value={personId}
              onChange={setPickedId}
              options={people.map((p) => ({
                value: p.id,
                label: p.name,
                media: <PersonAvatar avatar={p.avatar} gender={p.gender} alt="" className={ui.avatarSm} />,
              }))}
            />
          </section>
        }
      />
  );
}

export default AddIllnessPage;
