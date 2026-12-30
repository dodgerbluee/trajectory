import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import SettingRow from '@shared/components/SettingRow';
import { useNotify, type Notify } from '@shared/hooks';
import { ApiClientError, errorMessage, hasStatus } from '@lib/api';
import { formatDate } from '@lib/date-utils';
import ui from '@shared/styles/ui.module.css';

function AccountTab() {
  const { user, checkAuth } = useAuth();
  const [notify, notice] = useNotify();
  const [editing, setEditing] = useState<'username' | 'password' | null>(null);
  const close = () => setEditing(null);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  return (
    <>
      <SettingRow title="Username" detail={user?.username}>
        <Button variant="secondary" onClick={() => setEditing('username')}>
          Change
        </Button>
      </SettingRow>
      <SettingRow title="Password" detail="Changing it signs out your other devices">
        <Button variant="secondary" onClick={() => setEditing('password')}>
          Change
        </Button>
      </SettingRow>
      <SettingRow title="Email" detail={user?.email ?? 'None'} />
      {user?.createdAt && <SettingRow title="Member since" detail={formatDate(user.createdAt)} />}
      {user?.isInstanceAdmin && (
        <SettingRow title="Administrator" detail="Can manage users, sign-in and logs" />
      )}
      {editing === 'username' && <UsernameDialog notify={notify} onClose={close} />}
      {editing === 'password' && <PasswordDialog notify={notify} onClose={close} />}
      {notice}
    </>
  );
}

const isWrongPassword = (err: unknown) => err instanceof ApiClientError && err.field === 'currentPassword';

interface EditDialogProps {
  notify: Notify;
  onClose: () => void;
}

function UsernameDialog({ notify, onClose }: EditDialogProps) {
  const { updateUsername } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ username?: string; password?: string }>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = username.trim();
    if (name.length < 2) return setErrors({ username: 'Use at least 2 characters' });
    if (!password) return setErrors({ password: 'Enter your current password' });
    setErrors({});
    setSaving(true);
    try {
      await updateUsername(name, password);
      notify('Username changed');
      onClose();
    } catch (err) {
      setSaving(false);
      if (isWrongPassword(err)) setErrors({ password: 'That password is not right' });
      else if (hasStatus(err, 409)) setErrors({ username: 'That username is taken' });
      else notify(errorMessage(err, 'Could not change it'), 'error');
    }
  };

  return (
    <Dialog
      title="Change username"
      onClose={onClose}
      busy={saving}
      actions={<FormActions form="username-form" label="Change username" saving={saving} onClose={onClose} />}
    >
      <form id="username-form" onSubmit={submit} className={ui.page} noValidate>
        <FormField
          label="New username"
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          error={errors.username}
          autoComplete="username"
          autoFocus
          disabled={saving}
        />
        <PasswordField
          label="Current password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          autoComplete="current-password"
          disabled={saving}
        />
      </form>
    </Dialog>
  );
}

const STRONG = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/];

function PasswordDialog({ notify, onClose }: EditDialogProps) {
  const { updatePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; repeat?: string }>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!current) return setErrors({ current: 'Enter your current password' });
    if (next.length < 8) return setErrors({ next: 'Use at least 8 characters' });
    if (!STRONG.every((r) => r.test(next))) {
      return setErrors({ next: 'Use an uppercase and a lowercase letter, a number and a symbol' });
    }
    if (next !== repeat) return setErrors({ repeat: 'The passwords do not match' });
    setErrors({});
    setSaving(true);
    try {
      await updatePassword(current, next);
      notify('Password changed. Other devices were signed out.');
      onClose();
    } catch (err) {
      setSaving(false);
      const message = errorMessage(err, 'Could not change it');
      if (isWrongPassword(err)) setErrors({ current: 'That password is not right' });
      else if (hasStatus(err, 400)) setErrors({ next: message });
      else notify(message, 'error');
    }
  };

  return (
    <Dialog
      title="Change password"
      onClose={onClose}
      busy={saving}
      actions={<FormActions form="password-form" label="Change password" saving={saving} onClose={onClose} />}
    >
      <form id="password-form" onSubmit={submit} className={ui.page} noValidate>
        <PasswordField
          label="Current password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          error={errors.current}
          autoComplete="current-password"
          autoFocus
          disabled={saving}
        />
        <PasswordField
          label="New password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={errors.next}
          hint="At least 8 characters with uppercase, lowercase, a number and a symbol"
          autoComplete="new-password"
          disabled={saving}
        />
        <PasswordField
          label="New password again"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          error={errors.repeat}
          autoComplete="new-password"
          disabled={saving}
        />
      </form>
    </Dialog>
  );
}

function FormActions({
  form,
  label,
  saving,
  onClose,
}: {
  form: string;
  label: string;
  saving: boolean;
  onClose: () => void;
}) {
  return (
    <>
      <Button variant="secondary" onClick={onClose} disabled={saving}>
        Cancel
      </Button>
      <Button type="submit" form={form} disabled={saving}>
        {saving ? 'Saving…' : label}
      </Button>
    </>
  );
}

export default AccountTab;
