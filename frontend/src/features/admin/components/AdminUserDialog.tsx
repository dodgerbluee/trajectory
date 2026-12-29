import { useEffect, useState, type FormEvent } from 'react';
import { Switch } from '@radix-ui/themes';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import ErrorMessage from '@shared/components/ErrorMessage';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import PasswordField from '@shared/components/PasswordField';
import SettingRow from '@shared/components/SettingRow';
import type { Notify } from '@shared/hooks';
import { adminUsersApi } from '@lib/api-client';
import { formatDateTime } from '@lib/date-utils';
import type { AdminUserDetail } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';

interface AdminUserDialogProps {
  userId: number;
  notify: Notify;
  onChanged: () => void;
  onClose: () => void;
}

const messageOf = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

function AdminUserDialog({ userId, notify, onChanged, onClose }: AdminUserDialogProps) {
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [settingPassword, setSettingPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminUsersApi
      .getById(userId)
      .then((res) => setUser(res.data))
      .catch(() => setFailed(true));
  }, [userId]);

  if (!user) {
    return (
      <Dialog title="User" onClose={onClose}>
        {failed ? <ErrorMessage message="Could not load this user" /> : <LoadingSpinner message="Loading…" />}
      </Dialog>
    );
  }

  const name = user.username || user.email;

  const setAdmin = async (admin: boolean) => {
    setSaving(true);
    try {
      const { data } = await adminUsersApi.setInstanceAdmin(user.id, admin);
      setUser({ ...user, is_instance_admin: data.is_instance_admin });
      notify(data.is_instance_admin ? `${name} is now an administrator` : `${name} is no longer an administrator`);
      onChanged();
    } catch (err) {
      notify(messageOf(err, 'Could not change it'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog title={name} onClose={onClose} actions={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <dl className={ui.facts}>
        <dt>Email</dt>
        <dd>{user.email}</dd>
        <dt>Joined</dt>
        <dd>{formatDateTime(user.created_at)}</dd>
        <dt>Last signed in</dt>
        <dd>{user.last_login_at ? formatDateTime(user.last_login_at) : 'Never'}</dd>
        <dt>Can see</dt>
        <dd>
          {user.total_kids} people, {user.total_visits} visits, {user.total_illnesses} illnesses
        </dd>
      </dl>
      <div>
        <SettingRow title="Administrator" detail="Can manage users, sign-in and logs">
          <Switch
            checked={user.is_instance_admin}
            onCheckedChange={(v) => void setAdmin(v)}
            disabled={saving}
            aria-label="Administrator"
          />
        </SettingRow>
        {settingPassword ? (
          <PasswordForm
            onCancel={() => setSettingPassword(false)}
            onSave={async (password) => {
              await adminUsersApi.changePassword(user.id, password);
              notify(`${name} has a new password`);
              setSettingPassword(false);
            }}
          />
        ) : (
          <SettingRow title="Password" detail="Set a new one if they are locked out">
            <Button variant="secondary" onClick={() => setSettingPassword(true)}>
              Set password
            </Button>
          </SettingRow>
        )}
      </div>
    </Dialog>
  );
}

function PasswordForm({ onSave, onCancel }: { onSave: (password: string) => Promise<void>; onCancel: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError('Use at least 8 characters');
    setSaving(true);
    try {
      await onSave(password);
    } catch (err) {
      setError(messageOf(err, 'Could not set the password'));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={ui.page} style={{ paddingTop: 'var(--spacing-md)' }} noValidate>
      <PasswordField
        label="New password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={error}
        hint="At least 8 characters. Check it with the eye button, then pass it on to them."
        autoComplete="new-password"
        autoFocus
        disabled={saving}
      />
      <div style={{ display: 'flex', gap: 'var(--spacing-sm)' }}>
        <Button type="submit" disabled={saving || !password}>
          {saving ? 'Saving…' : 'Set password'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={saving} type="button">
          Cancel
        </Button>
      </div>
    </form>
  );
}

export default AdminUserDialog;
