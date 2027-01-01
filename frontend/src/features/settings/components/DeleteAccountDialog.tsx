import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@shared/components/Button';
import DeletionPlan from '@shared/components/DeletionPlan';
import EditorNotice, { EditorState } from '@shared/components/EditorNotice';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import type { Notify } from '@shared/hooks';
import { accountApi, authApi, errorMessage } from '@lib/api';
import { fieldProblem } from '@lib/problems';
import type { Deletion, User } from '@shared/types/api';
import { useExport } from '../hooks/useExport';

const TITLE = 'Delete your account?';

interface DeleteAccountDialogProps {
  user: User;
  /** They have just signed in again, which stands in for a password. */
  confirmed: boolean;
  notify: Notify;
  onClose: () => void;
}

function DeleteAccountDialog({ user, confirmed, notify, onClose }: DeleteAccountDialogProps) {
  const { logout } = useAuth();
  const [plan, setPlan] = useState<Deletion | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [proven, setProven] = useState(confirmed);
  const { canExport, exporting, exportRecords } = useExport(notify);
  const hasPassword = user.hasPassword !== false;
  const usable = (user.ssoConnections ?? []).filter((connection) => connection.enabled);
  const [provider, setProvider] = useState(usable[0]?.provider);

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

  const losesRecords = plan.families.length > 0 || plan.ownRecord;
  const exportFirst = losesRecords && canExport && (
    <div>
      <Button type="button" variant="secondary" onClick={() => void exportRecords()} disabled={exporting}>
        {exporting ? 'Preparing…' : 'Export records first'}
      </Button>
    </div>
  );

  if (!hasPassword && !proven) {
    return (
      <FormDialog
        title={TITLE}
        description="First sign in again, to show that it is you. Nothing is deleted yet."
        submitLabel="Sign in again"
        busyLabel="Going there…"
        failed="Could not start signing in"
        onSubmit={async () => window.location.assign((await authApi.confirmSso(provider)).data.url)}
        onClose={onClose}
      >
        <DeletionPlan plan={plan} own />
        {exportFirst}
        {usable.length > 1 && (
          <FormField
            label="Sign in with"
            type="select"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            options={usable.map((connection) => ({ value: connection.provider, label: connection.displayName }))}
          />
        )}
      </FormDialog>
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
      // The proof lasts a few minutes
      if (fieldProblem(err, 'confirmation')) {
        setProven(false);
        return false;
      }
      const problem = fieldProblem(err, 'currentPassword');
      if (!problem) throw err;
      setError(problem);
      return false;
    }
    await logout();
  };

  return (
    <FormDialog
      title={TITLE}
      description="This can’t be undone."
      submitLabel="Delete account"
      busyLabel="Deleting…"
      danger
      canSubmit={!losesRecords || typed.trim() === user.username}
      failed="Could not delete your account"
      dirty={!!(typed || password)}
      onSubmit={remove}
      onClose={onClose}
    >
      <DeletionPlan plan={plan} own />
      {exportFirst}
      {losesRecords && (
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
