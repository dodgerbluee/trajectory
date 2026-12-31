import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import FamilySection from '@features/family/components/FamilySection';
import { canManage, useFamilies } from '@features/family/hooks/useFamilies';
import { SelfRecordPromptModal } from '@features/people/components';
import Button from '@shared/components/Button';
import ErrorMessage from '@shared/components/ErrorMessage';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import { useNotify } from '@shared/hooks';
import { familiesApi } from '@lib/api';
import styles from './FamilyTab.module.css';

function FamilyTab() {
  const { user, checkAuth } = useAuth();
  const { refreshPermissions } = useFamilyPermissions();
  const { people, reload: reloadPeople } = useHealthData();
  const { families, failed, reload } = useFamilies();
  const onboarding = useOnboarding();
  const [notify, notice] = useNotify();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [addingSelf, setAddingSelf] = useState(false);

  const refresh = () => Promise.all([reload(), reloadPeople(), refreshPermissions()]);

  const create = async () => {
    await familiesApi.create(name.trim());
    setCreating(false);
    setName('');
    notify('Family created');
    await refresh();
    onboarding?.advance('add_child');
  };

  if (!families) {
    return failed ? (
      <ErrorMessage message="Could not load your family" onRetry={() => void reload()} />
    ) : (
      <LoadingSpinner message="Loading your family…" />
    );
  }

  return (
    <>
      {families.map((family, i) => (
        <FamilySection
          key={family.id}
          family={family}
          people={people.filter((p) => p.family_id === family.id)}
          moveTargets={families.filter((f) => f.id !== family.id && canManage(f))}
          isFirst={i === 0}
          notify={notify}
          onChanged={refresh}
        />
      ))}

      <div className={styles.more}>
        {families.length === 0 && <p>Create a family to start adding people.</p>}
        <Button
          variant={families.length === 0 ? 'primary' : 'secondary'}
          onClick={() => setCreating(true)}
          data-onboarding="add-family"
        >
          {families.length === 0 ? 'Create a family' : 'Create another family'}
        </Button>
        {user?.hasSelfRecord === false && (
          <Button variant="secondary" onClick={() => setAddingSelf(true)}>
            Add yourself
          </Button>
        )}
      </div>

      {creating && (
        <FormDialog
          title="Create a family"
          submitLabel="Create family"
          busyLabel="Creating…"
          canSubmit={!!name.trim()}
          dirty={name !== ''}
          failed="Could not create the family"
          onSubmit={create}
          onClose={() => {
            setCreating(false);
            setName('');
          }}
          data-onboarding="create-family-modal"
        >
          <FormField
            label="Family name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Smith family"
          />
        </FormDialog>
      )}

      {addingSelf && (
        <SelfRecordPromptModal
          onResolved={({ added, photoProblem }) => {
            setAddingSelf(false);
            if (photoProblem) notify(`You were added, but the photo failed: ${photoProblem}`, 'error');
            else if (added) notify('You were added');
            void checkAuth();
            void refresh();
          }}
        />
      )}
      {notice}
    </>
  );
}

export default FamilyTab;
