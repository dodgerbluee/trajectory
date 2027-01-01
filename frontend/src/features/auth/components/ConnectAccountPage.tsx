import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '@shared/components/Button';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import PasswordField from '@shared/components/PasswordField';
import { useAuth } from '../../../contexts/AuthContext';
import { authApi, errorMessage, hasStatus } from '@lib/api';
import AuthLayout from './AuthLayout';
import styles from './AuthLayout.module.css';

/**
 * Someone signed in with single sign-on, and an account here has their username. Which one is kept on the
 * server for this browser only, so the address of this page is no use to anyone else.
 */
function ConnectAccountPage() {
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const [account, setAccount] = useState<{ username: string; provider: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let left = false;
    authApi.getPendingSso().then(
      ({ data }) => !left && setAccount(data),
      (err: unknown) => !left && setOver(errorMessage(err, 'This could not be loaded. Please sign in again.'))
    );
    return () => {
      left = true;
    };
  }, []);

  const toSignIn = () => navigate('/login', { replace: true });

  const cancel = async () => {
    setBusy(true);
    // It runs out by itself when the server can't be reached
    await authApi.cancelPendingSso().catch(() => undefined);
    void toSignIn();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setError('Enter the password');
    setBusy(true);
    setError(null);
    try {
      const { data } = await authApi.connectPendingSso(password);
      await setSession(data.user, data.accessToken, data.refreshToken);
      void navigate('/', { replace: true });
    } catch (err) {
      const message = errorMessage(err, 'Could not connect it. Please try again.');
      // Another password would not help with these
      if (hasStatus(err, 400) || hasStatus(err, 403)) setOver(message);
      else setError(message);
      setBusy(false);
    }
  };

  if (over) {
    return (
      <AuthLayout title="Not connected" subtitle={over}>
        <Button size="lg" fullWidth onClick={toSignIn}>
          Back to sign in
        </Button>
      </AuthLayout>
    );
  }
  if (!account) {
    return (
      <AuthLayout title="Connect your account">
        <LoadingSpinner />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      title="Connect your account"
      subtitle={
        <>
          An account named <strong>{account.username}</strong> already exists. Enter its password to connect it to{' '}
          {account.provider}.
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} className={styles.form} noValidate>
        <PasswordField
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          disabled={busy}
        />
        {error && (
          <p role="alert" className={styles.alert}>
            {error}
          </p>
        )}
        <Button type="submit" size="lg" fullWidth disabled={busy}>
          {busy ? 'Connecting…' : 'Connect account'}
        </Button>
        <Button type="button" variant="secondary" size="lg" fullWidth disabled={busy} onClick={() => void cancel()}>
          Cancel
        </Button>
      </form>
    </AuthLayout>
  );
}

export default ConnectAccountPage;
