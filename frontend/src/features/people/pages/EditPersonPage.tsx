import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { ViewOnly } from '@shared/components/EditorRoute';
import ErrorMessage from '@shared/components/ErrorMessage';
import NotFoundMessage from '@shared/components/NotFoundMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import { useLeaveForm, useNotify } from '@shared/hooks';
import { errorMessage, peopleApi } from '@lib/api';
import type { Person } from '@shared/types/api';
import PersonForm from '../components/PersonForm';
import { usePersonFormState } from '../hooks/usePersonFormState';
import ui from '@shared/styles/ui.module.css';

function EditPersonPage() {
  const id = Number(useParams().id);
  const { people, loading, error, reload } = useHealthData();
  const { canEditRecords } = useFamilyPermissions();
  if (loading) return <PageSkeleton cards={2} />;
  const person = people.find((p) => p.id === id);
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (!person) return <NotFoundMessage>We couldn’t find this person.</NotFoundMessage>;
  if (!canEditRecords(person)) return <ViewOnly />;
  return <EditPerson key={id} person={person} />;
}

function EditPerson({ person }: { person: Person }) {
  const navigate = useNavigate();
  const { reload } = useHealthData();
  const leave = useLeaveForm(`/people/${person.id}`);
  const [notify, notice] = useNotify();
  const [saving, setSaving] = useState(false);
  const form = usePersonFormState(person);

  const save = async (photo: File | null) => {
    setSaving(true);
    try {
      await peopleApi.update(person.id, form.toPayload());
      if (photo) await peopleApi.uploadAvatar(person.id, photo);
      await reload();
      navigate(`/people/${person.id}`, { replace: true });
    } catch (err) {
      notify(errorMessage(err, 'Could not save the changes'), 'error');
      setSaving(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader title={`Edit ${person.name}`} />
      <PersonForm
        form={form}
        avatar={person.avatar}
        saveLabel="Save changes"
        saving={saving}
        onSave={(photo) => void save(photo)}
        onCancel={leave}
      />
      {notice}
    </div>
  );
}

export default EditPersonPage;
