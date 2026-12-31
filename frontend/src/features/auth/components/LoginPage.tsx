import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@shared/components/Button';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import { ApiClientError, authApi } from '@lib/api';
import { API_BASE_URL } from '@lib/env';
import { useSSOProviders } from '../hooks/useSSOProviders';
import AuthLayout from './AuthLayout';
import styles from './AuthLayout.module.css';

function messageFor(err: unknown): string {
  if (!(err instanceof ApiClientError)) return 'Something went wrong. Please try again.';
  if (err.statusCode === 401) return 'That username and password don’t match.';
  if (err.statusCode === 429) return 'Too many tries. Wait a few minutes, then try again.';
  return err.message || 'Could not sign in. Please try again.';
}

function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const { providers, allowLocalLogin } = useSSOProviders();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [canRegister, setCanRegister] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asAdmin, setAsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    authApi.getRegistrationStatus().then(
      ({ data }) => {
        if (!active) return;
        setCanRegister(data.registrationOpen);
        setIsNew(data.requiresCode);
      },
      () => undefined
    );
    return () => {
      active = false;
    };
  }, []);

  if (isAuthenticated) return <Navigate to={from} replace />;

  // Nobody has an account yet, so there is nothing to sign in to
  if (isNew && allowLocalLogin) return <Navigate to="/register" replace />;

  const withPassword = allowLocalLogin || providers.length === 0 || asAdmin;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(messageFor(err));
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome back">
      {withPassword && (
        <form onSubmit={(e) => void submit(e)} className={styles.form} noValidate>
          <FormField
            label="Username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
            enterKeyHint="next"
            disabled={busy}
          />
          <PasswordField
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            enterKeyHint="go"
            disabled={busy}
          />
          {error && (
            <p role="alert" className={styles.alert}>
              {error}
            </p>
          )}
          {asAdmin && (
            <p className={styles.foot}>Only administrators can use a password here. Everyone else uses single sign-on.</p>
          )}
          <Button type="submit" size="lg" fullWidth disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      )}
      {withPassword && providers.length > 0 && <div className={styles.or}>or</div>}
      {providers.map((p) => (
        <Button
          key={p.name}
          type="button"
          variant="secondary"
          size="lg"
          fullWidth
          onClick={() => {
            window.location.href = `${API_BASE_URL}/api/auth/oauth/login?provider=${encodeURIComponent(p.name)}`;
          }}
        >
          Continue with {p.displayName}
        </Button>
      ))}
      {!withPassword && (
        <Button type="button" variant="secondary" size="lg" fullWidth onClick={() => setAsAdmin(true)}>
          Administrator password
        </Button>
      )}
      {canRegister && (
        <p className={styles.foot}>
          New here? <Link to="/register">Create an account</Link>
        </p>
      )}
    </AuthLayout>
  );
}

export default LoginPage;
