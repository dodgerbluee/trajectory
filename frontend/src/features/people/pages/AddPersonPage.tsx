import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { useLeaveForm } from '@shared/hooks';
import { peopleApi } from '@lib/api';
import PersonForm from '../components/PersonForm';
import { usePersonFormState } from '../hooks/usePersonFormState';

function AddPersonPage() {
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const state = useLocation().state as { familyId?: number } | null;
  const familyId = state?.familyId ?? Number(query.get('family_id'));
  const onboarding = useOnboarding();
  const { reload } = useHealthData();
  const { refreshPermissions } = useFamilyPermissions();
  const leave = useLeaveForm('/settings/family');
  const form = usePersonFormState();

  const save = async (photo: File | null) => {
    const { data } = await peopleApi.create({
      ...form.toPayload(),
      family_id: familyId > 0 ? familyId : undefined,
    });
    const photoFailed = photo
      ? await peopleApi.uploadAvatar(data.id, photo).then(
          () => false,
          () => true
        )
      : false;
    await Promise.all([reload(), refreshPermissions()]);
    if (onboarding?.isActive) {
      onboarding.advance('return_home_click_child');
      navigate('/', { replace: true });
      return;
    }
    navigate(`/people/${data.id}`, {
      replace: true,
      state: photoFailed ? { problem: 'The photo didn’t upload. Press it to try again.' } : null,
    });
  };

  return <PersonForm title="Add a person" form={form} saveLabel="Add person" onSave={save} onCancel={leave} />;
}

export default AddPersonPage;
