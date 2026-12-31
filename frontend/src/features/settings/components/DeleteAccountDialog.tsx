import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import DeletionPlan from '@shared/components/DeletionPlan';
import EditorNotice, { EditorState } from '@shared/components/EditorNotice';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import { accountApi, errorMessage } from '@lib/api';
import { fieldProblem } from '@lib/problems';
import type { Deletion, User } from '@shared/types/api';

const TITLE = 'Delete your account?';

function DeleteAccountDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const { logout } = useAuth();
  const [plan, setPlan] = useState<Deletion | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const hasPassword = user.hasPassword !== false;

  const load = useCallback(() => {
    setFailed(null);
    accountApi.getDeletion().then(
      ({ data }) => setPlan(data),
      (err) => setFailed(errorMessage(err, 'Could not check what would be deleted'))
    );
  }, []);
  useEffect(load, [load]);

  if (!plan) {
    return <EditorState title={TITLE} onClose={onClose} loading={!failed} error={failed} onRetry={load} />;
  }
  if (plan.stuck.length > 0) {
    return (
      <EditorNotice title="Your account can’t be deleted yet" onClose={onClose}>
        <DeletionPlan plan={{ ...plan, families: [], handedOver: [], ownRecord: false }} own />
      </EditorNotice>
    );
  }

  const remove = async () => {
    setError(undefined);
    if (hasPassword && !password) {
      setError('Enter your current password');
      return false;
    }
    try {
      await accountApi.deleteAccount(hasPassword ? password : undefined);
    } catch (err) {
      if (!fieldProblem(err, 'currentPassword')) throw err;
      setError('That password is not right');
      return false;
    }
    await logout();
  };

  return (
    <FormDialog
      title={TITLE}
      description="This can’t be undone. Export your records first if you want to keep them."
      submitLabel="Delete account"
      busyLabel="Deleting…"
      danger
      canSubmit={plan.families.length === 0 || typed.trim() === user.username}
      failed="Could not delete your account"
      onSubmit={remove}
      onClose={onClose}
    >
      <DeletionPlan plan={plan} own />
      {plan.families.length > 0 && (
        <FormField
          label={`Type “${user.username}” to confirm`}
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
        />
      )}
      {hasPassword && (
        <PasswordField
          label="Current password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={error}
          autoComplete="current-password"
        />
      )}
    </FormDialog>
  );
}

export default DeleteAccountDialog;
