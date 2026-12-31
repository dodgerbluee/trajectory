import { useEffect, useState } from 'react';
import { Switch } from '@radix-ui/themes';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@shared/components/Button';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import DeletionPlan from '@shared/components/DeletionPlan';
import { EditorState } from '@shared/components/EditorNotice';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import SettingRow from '@shared/components/SettingRow';
import type { Notify } from '@shared/hooks';
import { adminUsersApi, errorMessage } from '@lib/api';
import { formatDateTime } from '@lib/date-utils';
import { fieldProblem } from '@lib/problems';
import { PASSWORD_HINT, passwordProblem } from '@lib/validation';
import type { AdminUser, Deletion } from '@shared/types/api';

interface AdminUserDialogProps {
  /** null adds a new one. */
  user: AdminUser | null;
  notify: Notify;
  onChanged: () => void;
  onClose: () => void;
}

const FIELDS = ['username', 'display_name', 'email', 'password'] as const;

function AdminUserDialog({ user, notify, onChanged, onClose }: AdminUserDialogProps) {
  const { user: me, checkAuth } = useAuth();
  const isMe = user !== null && user.id === me?.id;
  const [initial] = useState(() => ({
    display_name: user?.display_name ?? '',
    username: user?.username ?? '',
    email: user?.email ?? '',
    password: '',
    is_instance_admin: user?.is_instance_admin ?? false,
    disabled: user?.disabled ?? false,
  }));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<(typeof FIELDS)[number], string>>>({});
  const [deleting, setDeleting] = useState(false);

  const text = (key: (typeof FIELDS)[number]) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
    error: errors[key],
    autoComplete: 'off',
  });

  const save = async () => {
    const problems = {
      username: form.username.trim().length < 2 ? 'Use at least 2 characters' : undefined,
      password: form.password || !user ? passwordProblem(form.password) : undefined,
    };
    setErrors(problems);
    if (problems.username || problems.password) return false;
    const { password, disabled, ...shared } = form;
    try {
      if (user) await adminUsersApi.update(user.id, { ...shared, disabled, password: password || undefined });
      else await adminUsersApi.create({ ...shared, password });
    } catch (err) {
      const found = Object.fromEntries(FIELDS.map((field) => [field, fieldProblem(err, field)]));
      setErrors(found);
      if (Object.values(found).some(Boolean)) return false;
      throw err;
    }
    notify(user ? `${form.username.trim()} was saved` : `${form.username.trim()} can sign in now`);
    onChanged();
    if (isMe) void checkAuth();
    onClose();
  };

  return (
    <>
      <FormDialog
        title={user ? `Edit ${user.display_name || user.username}` : 'Add user'}
        description={
          user
            ? `Joined ${formatDateTime(user.created_at)}. ${user.last_login_at ? `Last signed in ${formatDateTime(user.last_login_at)}.` : 'Never signed in.'}`
            : 'Tell them the username and password. They can change both in Settings.'
        }
        size="regular"
        submitLabel={user ? 'Save user' : 'Add user'}
        dirty={JSON.stringify(form) !== JSON.stringify(initial)}
        failed="Could not save the user"
        onSubmit={save}
        onClose={onClose}
        extraAction={
          user &&
          !isMe && (
            <Button type="button" variant="ghost" onClick={() => setDeleting(true)}>
              Delete user
            </Button>
          )
        }
      >
        <FormField label="Name" type="text" {...text('display_name')} />
        <FormField label="Username" type="text" autoCapitalize="off" hint="They sign in with it" {...text('username')} />
        <FormField label="Email (optional)" type="email" {...text('email')} />
        <PasswordField
          label={user ? 'New password' : 'Password'}
          hint={
            !user
              ? PASSWORD_HINT
              : user.has_password
                ? `Leave blank to keep the one they have. ${PASSWORD_HINT}.`
                : `They only use single sign-on now. ${PASSWORD_HINT}.`
          }
          {...text('password')}
          autoComplete="new-password"
        />
        <div>
          <SettingRow title="Instance admin" detail="Can manage users, sign-in and logs">
            <Switch
              checked={form.is_instance_admin}
              onCheckedChange={(is_instance_admin) => setForm((f) => ({ ...f, is_instance_admin }))}
              aria-label="Instance admin"
            />
          </SettingRow>
          {user && !isMe && (
            <SettingRow title="Disabled" detail="They are signed out and can’t sign in. Everything they have stays.">
              <Switch
                checked={form.disabled}
                onCheckedChange={(disabled) => setForm((f) => ({ ...f, disabled }))}
                aria-label="Disabled"
              />
            </SettingRow>
          )}
        </div>
      </FormDialog>
      {deleting && user && (
        <DeleteUser
          user={user}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            notify(`${user.username} was deleted`);
            onChanged();
            onClose();
          }}
        />
      )}
    </>
  );
}

function DeleteUser({ user, onClose, onDeleted }: { user: AdminUser; onClose: () => void; onDeleted: () => void }) {
  const [plan, setPlan] = useState<Deletion | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const title = `Delete ${user.display_name || user.username}?`;

  useEffect(() => {
    let active = true;
    setFailed(null);
    adminUsersApi.getDeletion(user.id).then(
      ({ data }) => active && setPlan(data),
      (err) => active && setFailed(errorMessage(err, 'Could not check what would be deleted'))
    );
    return () => {
      active = false;
    };
  }, [user.id, attempt]);

  if (!plan) {
    return (
      <EditorState title={title} onClose={onClose} loading={!failed} error={failed} onRetry={() => setAttempt((n) => n + 1)} />
    );
  }
  return (
    <ConfirmDialog
      title={title}
      confirmLabel="Delete user"
      busyLabel="Deleting…"
      danger
      failed="Could not delete them"
      phrase={plan.families.length > 0 ? user.username : undefined}
      onCancel={onClose}
      onConfirm={async () => {
        await adminUsersApi.remove(user.id);
        onDeleted();
      }}
    >
      <DeletionPlan plan={plan} own={false} />
      <p>
        This can’t be undone. {!user.disabled && 'To only keep them out, turn on Disabled instead: that keeps everything.'}
      </p>
    </ConfirmDialog>
  );
}

export default AdminUserDialog;
