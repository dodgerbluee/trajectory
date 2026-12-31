import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { PersonAvatar } from '@features/people/components';
import { ViewOnly } from '@shared/components/EditorRoute';
import ErrorMessage from '@shared/components/ErrorMessage';
import NotFoundMessage from '@shared/components/NotFoundMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import { useLeaveForm, useNotify } from '@shared/hooks';
import { errorMessage, illnessesApi } from '@lib/api';
import { illnessTitle, lowerFirst } from '@lib/health';
import IllnessForm, { type IllnessPayload } from '../components/IllnessForm';
import ui from '@shared/styles/ui.module.css';

function EditIllnessPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const leave = useLeaveForm(`/illnesses/${id}`);
  const { people, illnesses, loading, error, reload } = useHealthData();
  const { canEditRecords } = useFamilyPermissions();
  const [notify, notice] = useNotify();
  const [saving, setSaving] = useState(false);

  if (loading) return <PageSkeleton cards={2} />;
  const illness = illnesses.find((i) => i.id === id);
  const person = people.find((p) => p.id === illness?.person_id);
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (!illness || !person) return <NotFoundMessage>We couldn’t find this illness.</NotFoundMessage>;
  if (!canEditRecords(person)) return <ViewOnly />;

  const save = async (payload: IllnessPayload) => {
    setSaving(true);
    try {
      await illnessesApi.update(id, payload);
      await reload();
      navigate(`/illnesses/${id}`, { replace: true });
    } catch (err) {
      notify(errorMessage(err, 'Could not save the illness'), 'error');
      setSaving(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader
        title={`Edit ${lowerFirst(illnessTitle(illness.illness_types))}`}
        subtitle={person.name}
        media={<PersonAvatar avatar={person.avatar} gender={person.gender} alt="" className={ui.avatarLg} />}
      />
      <IllnessForm
        key={id}
        personId={person.id}
        illness={illness}
        saveLabel="Save changes"
        saving={saving}
        onSave={(payload) => void save(payload)}
        onCancel={leave}
      />
      {notice}
    </div>
  );
}

export default EditIllnessPage;
