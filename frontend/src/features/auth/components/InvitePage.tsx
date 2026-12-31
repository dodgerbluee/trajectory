import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import Button, { LinkButton } from '@shared/components/Button';
import FormField from '@shared/components/FormField';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import { accountApi, errorMessage, familiesApi } from '@lib/api';
import AuthLayout from './AuthLayout';
import styles from './AuthLayout.module.css';

/** People paste either the whole link or just the token in it. */
function tokenFrom(text: string): string {
  const trimmed = text.trim();
  try {
    return new URL(trimmed).searchParams.get('token') ?? trimmed;
  } catch {
    return trimmed;
  }
}

function InvitePage() {
  const [query, setQuery] = useSearchParams();
  const token = query.get('token')?.trim() ?? '';
  const { isAuthenticated, isLoading, checkAuth } = useAuth();
  const { refreshPermissions } = useFamilyPermissions();
  const navigate = useNavigate();
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const join = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const { data } = await familiesApi.acceptInvite(token);
      // They have a family now, so the tour that creates one would only confuse
      await accountApi.completeOnboarding().then(checkAuth).catch(() => undefined);
      await refreshPermissions();
      navigate('/', { replace: true, state: { message: `You joined ${data.family_name ?? 'the family'}.` } });
    } catch (err) {
      setProblem(errorMessage(err, 'Could not join. Please try again.'));
      setBusy(false);
    }
  };

  if (isLoading) {
    return (
      <AuthLayout title="Join a family">
        <LoadingSpinner />
      </AuthLayout>
    );
  }

  if (!token) {
    const submit = (e: FormEvent) => {
      e.preventDefault();
      const found = tokenFrom(pasted);
      if (found) setQuery({ token: found });
    };
    return (
      <AuthLayout title="Join a family" subtitle="Paste the invite link you were sent.">
        <form onSubmit={submit} className={styles.form} noValidate>
          <FormField
            label="Invite link"
            type="text"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            autoComplete="off"
            autoFocus
          />
          <Button type="submit" size="lg" fullWidth disabled={!pasted.trim()}>
            Continue
          </Button>
        </form>
      </AuthLayout>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthLayout title="You’re invited" subtitle="Create an account to join the family and see its records.">
        <LinkButton to={`/register?invite=${encodeURIComponent(token)}`} size="lg" fullWidth>
          Create an account
        </LinkButton>
        <p className={styles.foot}>
          Already have an account?{' '}
          <Link to="/login" state={{ from: `/invite?token=${encodeURIComponent(token)}` }}>
            Sign in
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="You’re invited" subtitle="Join the family to see and add to its records.">
      {problem && (
        <p role="alert" className={styles.alert}>
          {problem}
        </p>
      )}
      <Button size="lg" fullWidth onClick={() => void join()} disabled={busy}>
        {busy ? 'Joining…' : 'Join family'}
      </Button>
      <p className={styles.foot}>
        <Link to="/">Not now</Link>
      </p>
    </AuthLayout>
  );
}

export default InvitePage;
