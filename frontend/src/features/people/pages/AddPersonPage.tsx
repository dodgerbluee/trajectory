import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useOnboarding } from '@/contexts/OnboardingContext';
import PageHeader from '@shared/components/PageHeader';
import { useLeaveForm, useNotify } from '@shared/hooks';
import { ApiClientError, peopleApi } from '@lib/api-client';
import PersonForm from '../components/PersonForm';
import { emptyChildFormData, usePersonFormState } from '../hooks/usePersonFormState';
import ui from '@shared/styles/ui.module.css';

function AddPersonPage() {
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const state = useLocation().state as { familyId?: number } | null;
  const familyId = state?.familyId ?? Number(query.get('family_id'));
  const onboarding = useOnboarding();
  const leave = useLeaveForm('/settings/family');
  const [notify, notice] = useNotify();
  const [saving, setSaving] = useState(false);
  const form = usePersonFormState({ initial: { ...emptyChildFormData(), date_of_birth: '' } });

  const save = async (photo: File | null) => {
    setSaving(true);
    try {
      const { data } = await peopleApi.create(
        form.toCreatePayload({ family_id: familyId > 0 ? familyId : undefined })
      );
      const photoFailed = photo
        ? await peopleApi.uploadAvatar(data.id, photo).then(
            () => false,
            () => true
          )
        : false;
      if (onboarding?.isActive) {
        onboarding.reportPersonAdded(data.id);
        return;
      }
      navigate(`/people/${data.id}`, {
        replace: true,
        state: photoFailed ? { problem: 'The photo didn’t upload. Press it to try again.' } : null,
      });
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Could not add this person', 'error');
      setSaving(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader title="Add a person" />
      <PersonForm
        form={form}
        saveLabel="Add person"
        saving={saving}
        onSave={(photo) => void save(photo)}
        onCancel={leave}
      />
      {notice}
    </div>
  );
}

export default AddPersonPage;
