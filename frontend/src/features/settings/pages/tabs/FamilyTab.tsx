import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import FamilySection from '@features/family/components/FamilySection';
import { canManage, useFamilies } from '@features/family/hooks/useFamilies';
import { SelfRecordPromptModal } from '@features/people/components';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import ErrorMessage from '@shared/components/ErrorMessage';
import FormField from '@shared/components/FormField';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import { useNotify } from '@shared/hooks';
import { ApiClientError, familiesApi } from '@lib/api-client';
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
  const [saving, setSaving] = useState(false);
  const [addingSelf, setAddingSelf] = useState(false);

  const step = onboarding?.isActive ? onboarding.step : null;
  const reportHere = onboarding?.reportOnSettingsFamilyTab;
  useEffect(() => {
    if (step === 'go_settings_family') reportHere?.();
  }, [step, reportHere]);

  const refresh = () => Promise.all([reload(), reloadPeople(), refreshPermissions()]);

  const create = async () => {
    setSaving(true);
    try {
      await familiesApi.create(name.trim());
      setCreating(false);
      setName('');
      notify('Family created');
      await refresh();
      onboarding?.reportFamilyCreated();
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Could not create the family', 'error');
    } finally {
      setSaving(false);
    }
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
          people={people.filter((p) => (p.family_id ?? families[0].id) === family.id)}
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
        <Dialog
          title="Create a family"
          onClose={() => setCreating(false)}
          busy={saving}
          data-onboarding="create-family-modal"
          actions={
            <>
              <Button variant="secondary" onClick={() => setCreating(false)} disabled={saving}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="create-family"
                disabled={saving || !name.trim()}
                data-onboarding="create-family-submit"
              >
                {saving ? 'Creating…' : 'Create'}
              </Button>
            </>
          }
        >
          <form
            id="create-family"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) void create();
            }}
          >
            <FormField
              label="Family name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Smith family"
              autoFocus
              disabled={saving}
            />
          </form>
        </Dialog>
      )}

      {addingSelf && (
        <SelfRecordPromptModal
          onResolved={(result) => {
            setAddingSelf(false);
            if (result.kind === 'created-avatar-failed') {
              notify(`You were added, but the photo failed: ${result.avatarError}`, 'error');
            } else if (result.kind === 'created') {
              notify('You were added');
            }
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
