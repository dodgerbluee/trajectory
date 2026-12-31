import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { PersonAvatar } from '@features/people/components';
import { LinkButton } from '@shared/components/Button';
import ErrorMessage from '@shared/components/ErrorMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import PickCards from '@shared/components/PickCards';
import { useLeaveForm, useNotify } from '@shared/hooks';
import { errorMessage, illnessesApi } from '@lib/api';
import IllnessForm, { type IllnessPayload } from '../components/IllnessForm';
import ui from '@shared/styles/ui.module.css';
import form from '@shared/styles/form.module.css';

function AddIllnessPage() {
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const fromState = (useLocation().state as { personId?: number } | null)?.personId;
  const { people: everyone, loading, error, reload } = useHealthData();
  const people = everyone.filter(useFamilyPermissions().canEditRecords);
  const [notify, notice] = useNotify();
  const [pickedId, setPickedId] = useState<number | null>(fromState ?? (Number(query.get('person_id')) || null));
  const [saving, setSaving] = useState(false);
  const leave = useLeaveForm('/illnesses');

  if (loading) return <PageSkeleton cards={2} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (people.length === 0) {
    return (
      <div className={ui.page}>
        <PageHeader title="Log an illness" />
        <p className={ui.empty}>Add someone to your family first.</p>
        <div>
          <LinkButton to="/people/new">Add person</LinkButton>
        </div>
      </div>
    );
  }
  const personId = people.length === 1 ? people[0].id : (people.find((p) => p.id === pickedId)?.id ?? null);

  const save = async (payload: IllnessPayload) => {
    if (!personId) return;
    setSaving(true);
    try {
      const { data } = await illnessesApi.create({ ...payload, person_id: personId });
      await reload();
      navigate(`/illnesses/${data.id}`, { replace: true });
    } catch (err) {
      notify(errorMessage(err, 'Could not save the illness'), 'error');
      setSaving(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader title="Log an illness" />
      <IllnessForm
        personId={personId}
        saveLabel="Save illness"
        saving={saving}
        onSave={(payload) => void save(payload)}
        onCancel={leave}
        intro={
          <section className={form.section}>
            <h2>Who is sick?</h2>
            <PickCards
              label="Person"
              value={personId}
              onChange={setPickedId}
              disabled={saving}
              options={people.map((p) => ({
                value: p.id,
                label: p.name,
                media: <PersonAvatar avatar={p.avatar} gender={p.gender} alt="" className={ui.avatarSm} />,
              }))}
            />
          </section>
        }
      />
      {notice}
    </div>
  );
}

export default AddIllnessPage;
