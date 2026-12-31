import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@shared/components/Button';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import UserAvatar from '@shared/components/UserAvatar';
import type { Notify } from '@shared/hooks';
import { usePhotoCrop } from '@shared/hooks/usePhotoCrop';
import { accountApi, ApiClientError, authApi } from '@lib/api';
import { fieldProblem } from '@lib/problems';
import { PASSWORD_HINT, passwordProblem } from '@lib/validation';
import type { SsoProvider, User } from '@shared/types/api';
import styles from './AccountDialogs.module.css';

interface DialogProps {
  notify: Notify;
  onClose: () => void;
}

const isWrongPassword = (err: unknown) => err instanceof ApiClientError && err.field === 'currentPassword';
const WRONG_PASSWORD = 'That password is not right';

export function PhotoDialog({ user, notify, onClose }: DialogProps & { user: User }) {
  const { checkAuth } = useAuth();
  const photo = usePhotoCrop();
  const [removing, setRemoving] = useState(false);

  const finish = async (done: string) => {
    await checkAuth();
    notify(done);
    onClose();
  };

  return (
    <>
      <FormDialog
        title="Your photo"
        description="People in your family can see it."
        submitLabel="Save photo"
        canSubmit={photo.ready}
        dirty={photo.ready}
        failed="Could not save the photo"
        onSubmit={async () => {
          await accountApi.uploadPhoto(await photo.getFile());
          await finish('Photo saved');
        }}
        onClose={onClose}
        extraAction={
          user.avatar && (
            <Button type="button" variant="ghost" onClick={() => setRemoving(true)}>
              Remove photo
            </Button>
          )
        }
      >
        {photo.picked ? (
          photo.editor
        ) : (
          <div className={styles.photo}>
            <UserAvatar name={user.displayName || user.username} avatar={user.avatar} size={120} />
          </div>
        )}
        {photo.error && (
          <p role="alert" className={styles.error}>
            {photo.error}
          </p>
        )}
        {photo.input}
        <div className={styles.photo}>
          <Button type="button" variant="secondary" onClick={photo.choose}>
            {photo.picked ? 'Choose another' : 'Choose a photo'}
          </Button>
        </div>
      </FormDialog>
      {removing && (
        <ConfirmDialog
          title="Remove your photo?"
          confirmLabel="Remove photo"
          busyLabel="Removing…"
          danger
          failed="Could not remove the photo"
          onCancel={() => setRemoving(false)}
          onConfirm={async () => {
            await accountApi.removePhoto();
            await finish('Photo removed');
          }}
        >
          Your account shows its first letter instead. You can add a photo again at any time.
        </ConfirmDialog>
      )}
    </>
  );
}

export function ProfileDialog({ user, notify, onClose }: DialogProps & { user: User }) {
  const { checkAuth } = useAuth();
  const saved = { displayName: user.displayName ?? '', username: user.username, email: user.email ?? '' };
  const [form, setForm] = useState(saved);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ username?: string; email?: string; password?: string }>({});
  const newSignIn = form.username.trim() !== saved.username || form.email.trim() !== saved.email;
  const needsPassword = newSignIn && user.hasPassword !== false;

  const save = async () => {
    const problems = {
      username: form.username.trim().length < 2 ? 'Use at least 2 characters' : undefined,
      password: needsPassword && !password ? 'Enter your current password' : undefined,
    };
    setErrors(problems);
    if (problems.username || problems.password) return false;
    try {
      await authApi.updateProfile({ ...form, currentPassword: needsPassword ? password : undefined });
    } catch (err) {
      const found = {
        username: fieldProblem(err, 'username'),
        email: fieldProblem(err, 'email'),
        password: isWrongPassword(err) ? WRONG_PASSWORD : undefined,
      };
      setErrors(found);
      if (Object.values(found).some(Boolean)) return false;
      throw err;
    }
    await checkAuth();
    notify('Profile saved');
    onClose();
  };

  const text = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  return (
    <FormDialog
      title="Edit profile"
      submitLabel="Save profile"
      dirty={JSON.stringify(form) !== JSON.stringify(saved)}
      failed="Could not save your profile"
      onSubmit={save}
      onClose={onClose}
    >
      <FormField label="Name" type="text" autoComplete="name" hint="Shown instead of your username" {...text('displayName')} />
      <FormField
        label="Username"
        type="text"
        autoComplete="username"
        autoCapitalize="off"
        hint="You sign in with it"
        error={errors.username}
        {...text('username')}
      />
      <FormField label="Email (optional)" type="email" autoComplete="email" error={errors.email} {...text('email')} />
      {needsPassword && (
        <PasswordField
          label="Current password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint="Needed to change your username or email"
          autoComplete="current-password"
        />
      )}
    </FormDialog>
  );
}

export function PasswordDialog({ notify, onClose }: DialogProps) {
  const { updatePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; repeat?: string }>({});

  const save = async () => {
    const problems = {
      current: current ? undefined : 'Enter your current password',
      next: passwordProblem(next),
      repeat: next === repeat ? undefined : 'The passwords do not match',
    };
    setErrors(problems);
    if (Object.values(problems).some(Boolean)) return false;
    try {
      await updatePassword(current, next);
    } catch (err) {
      if (!isWrongPassword(err)) throw err;
      setErrors({ current: WRONG_PASSWORD });
      return false;
    }
    notify('Password changed. Other devices were signed out.');
    onClose();
  };

  return (
    <FormDialog
      title="Change password"
      description="Your other devices are signed out."
      submitLabel="Change password"
      dirty={!!(current || next || repeat)}
      failed="Could not change it"
      onSubmit={save}
      onClose={onClose}
    >
      <PasswordField
        label="Current password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        error={errors.current}
        autoComplete="current-password"
      />
      <PasswordField
        label="New password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        error={errors.next}
        hint={PASSWORD_HINT}
        autoComplete="new-password"
      />
      <PasswordField
        label="New password again"
        value={repeat}
        onChange={(e) => setRepeat(e.target.value)}
        error={errors.repeat}
        autoComplete="new-password"
      />
    </FormDialog>
  );
}

export function ConnectDialog({
  providers,
  hasPassword,
  onClose,
}: {
  providers: SsoProvider[];
  hasPassword: boolean;
  onClose: () => void;
}) {
  const [provider, setProvider] = useState(providers[0].name);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();

  const connect = async () => {
    setError(undefined);
    if (hasPassword && !password) {
      setError('Enter your current password');
      return false;
    }
    try {
      const { data } = await authApi.connectSso(provider, hasPassword ? password : undefined);
      window.location.assign(data.url);
    } catch (err) {
      if (!isWrongPassword(err)) throw err;
      setError(WRONG_PASSWORD);
      return false;
    }
  };

  return (
    <FormDialog
      title="Connect single sign-on"
      description="You sign in there once, and come back here."
      submitLabel="Connect"
      busyLabel="Connecting…"
      failed="Could not connect it"
      onSubmit={connect}
      onClose={onClose}
    >
      {providers.length > 1 && (
        <FormField
          label="Sign-in service"
          type="select"
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          options={providers.map((p) => ({ value: p.name, label: p.displayName }))}
        />
      )}
      {hasPassword ? (
        <PasswordField
          label="Current password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={error}
          autoComplete="current-password"
        />
      ) : (
        <p>Press Connect to go on.</p>
      )}
    </FormDialog>
  );
}

export function DisconnectDialog({ provider, notify, onClose }: DialogProps & { provider: string }) {
  const { checkAuth } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();

  const disconnect = async () => {
    setError(undefined);
    if (!password) {
      setError('Enter your current password');
      return false;
    }
    try {
      await authApi.disconnectSso(password);
    } catch (err) {
      if (!isWrongPassword(err)) throw err;
      setError(WRONG_PASSWORD);
      return false;
    }
    await checkAuth();
    notify('Single sign-on is disconnected');
    onClose();
  };

  return (
    <FormDialog
      title={`Disconnect ${provider}?`}
      description="You then sign in with your username and password. You can connect it again."
      submitLabel="Disconnect"
      busyLabel="Disconnecting…"
      failed="Could not disconnect it"
      onSubmit={disconnect}
      onClose={onClose}
    >
      <PasswordField
        label="Current password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={error}
        autoComplete="current-password"
      />
    </FormDialog>
  );
}
