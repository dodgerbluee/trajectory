import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { LuCheck, LuCircle } from 'react-icons/lu';
import { useAuth } from '@/contexts/AuthContext';
import Button, { LinkButton } from '@shared/components/Button';
import FormField from '@shared/components/FormField';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import PasswordField from '@shared/components/PasswordField';
import { authApi, errorMessage, hasStatus } from '@lib/api';
import AuthLayout from './AuthLayout';
import styles from './AuthLayout.module.css';

const PASSWORD_RULES: [string, (p: string) => boolean][] = [
  ['8 characters', (p) => p.length >= 8],
  ['A lowercase letter', (p) => /[a-z]/.test(p)],
  ['An uppercase letter', (p) => /[A-Z]/.test(p)],
  ['A number', (p) => /[0-9]/.test(p)],
  ['A symbol', (p) => /[^a-zA-Z0-9]/.test(p)],
];

/**
 * Creates an account. The very first one on a new server needs a code from the
 * server's logs. With `?invite=` the new account joins that family.
 */
function SignupPage() {
  const { isAuthenticated } = useAuth();
  const [step, setStep] = useState<'checking' | 'code' | 'form' | 'closed'>('checking');
  const [code, setCode] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [codeProblem, setCodeProblem] = useState<string | null>(null);
  const invite = useSearchParams()[0].get('invite');

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const { data } = await authApi.getRegistrationStatus();
        if (!active) return;
        if (!data.requiresCode) return setStep(data.registrationOpen || invite ? 'form' : 'closed');
        setStep('code');
        try {
          await authApi.announceRegistrationCode();
        } catch (err) {
          if (active) setCodeProblem(errorMessage(err, 'The server could not make a code. Check its logs.'));
        }
      } catch {
        // Can't tell. The server still refuses if it is closed or a code was needed.
        if (active) setStep('form');
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, [invite]);

  // While creating, the form decides where to go once the account exists
  if (isAuthenticated && !creating) {
    return <Navigate to={invite ? `/invite?token=${encodeURIComponent(invite)}` : '/'} replace />;
  }

  const signIn = (
    <p className={styles.foot}>
      Already have an account?{' '}
      <Link
        to="/login"
        state={invite ? { from: `/invite?token=${encodeURIComponent(invite)}` } : undefined}
      >
        Sign in
      </Link>
    </p>
  );

  if (step === 'checking') {
    return (
      <AuthLayout title="Create your account">
        <LoadingSpinner />
      </AuthLayout>
    );
  }
  if (step === 'closed') {
    return (
      <AuthLayout
        title="Ask for an invite"
        subtitle="New accounts are closed on this server. Someone in the family can send you an invite link from Settings, under Family."
      >
        <LinkButton to="/invite" size="lg" fullWidth>
          I have an invite link
        </LinkButton>
        {signIn}
      </AuthLayout>
    );
  }
  if (step === 'code') {
    return (
      <AuthLayout
        title="Set up Trajectory"
        subtitle={
          <>
            This is the first account, so it needs the code from the server’s log. With Docker, run{' '}
            <code>docker compose logs</code> and look for XXXX-XXXX-XXXX.
          </>
        }
      >
        <CodeForm
          initialProblem={codeProblem}
          onVerified={(verified) => {
            setCode(verified);
            setStep('form');
          }}
        />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      title="Create your account"
      subtitle={invite ? 'Then you’ll join the family that invited you.' : undefined}
    >
      <AccountForm code={code} invite={invite} creating={creating} setCreating={setCreating} />
      {signIn}
    </AuthLayout>
  );
}

/** Characters the server uses in codes: none that look alike. */
const CODE_CHARS = /[^2-9A-HJ-NP-Za-km-z]/g;

function CodeForm({
  initialProblem,
  onVerified,
}: {
  initialProblem: string | null;
  onVerified: (code: string) => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await authApi.verifyRegistrationCode(code);
      onVerified(code);
    } catch (err) {
      setProblem(errorMessage(err, 'That code didn’t work.'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className={styles.form} noValidate>
      <FormField
        label="Code"
        type="text"
        value={code}
        placeholder="XXXX-XXXX-XXXX"
        onChange={(e) =>
          setCode((e.target.value.replace(CODE_CHARS, '').slice(0, 12).match(/.{1,4}/g) ?? []).join('-'))
        }
        autoComplete="one-time-code"
        autoCapitalize="none"
        autoFocus
        disabled={busy}
      />
      {(problem ?? initialProblem) && (
        <p role="alert" className={styles.alert}>
          {problem ?? initialProblem}
        </p>
      )}
      <Button type="submit" size="lg" fullWidth disabled={busy || !code}>
        {busy ? 'Checking…' : 'Continue'}
      </Button>
    </form>
  );
}

interface AccountFormProps {
  code?: string;
  invite: string | null;
  creating: boolean;
  setCreating: (creating: boolean) => void;
}

function AccountForm({ code, invite, creating, setCreating }: AccountFormProps) {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const validate = () => {
    const found: Record<string, string> = {};
    if (username.trim().length < 2) found.username = 'Use at least 2 characters.';
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      found.email = 'That doesn’t look like an email address.';
    }
    if (!PASSWORD_RULES.every(([, met]) => met(password))) found.password = 'Your password needs everything below.';
    else if (password !== again) found.again = 'The passwords don’t match.';
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    if (!validate()) return;
    setCreating(true);
    let joined: string | null;
    try {
      joined = await register({
        username: username.trim(),
        email: email.trim(),
        password,
        registrationCode: code,
        inviteToken: invite ?? undefined,
      });
    } catch (err) {
      setProblem(
        hasStatus(err, 409)
          ? 'Someone already uses that username or email.'
          : errorMessage(err, 'Could not create the account. Please try again.')
      );
      setCreating(false);
      return;
    }
    if (invite && !joined) {
      // The account exists now, so the invite page can explain what is wrong with the link
      navigate(`/invite?token=${encodeURIComponent(invite)}`, { replace: true });
      return;
    }
    navigate('/', { replace: true, state: joined ? { message: `You joined ${joined}.` } : undefined });
  };

  return (
    <form onSubmit={(e) => void submit(e)} className={styles.form} noValidate>
      <FormField
        label="Username"
        type="text"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        error={errors.username}
        autoComplete="username"
        autoCapitalize="none"
        autoFocus
        disabled={creating}
      />
      <FormField
        label="Email (optional)"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
        autoComplete="email"
        disabled={creating}
      />
      <PasswordField
        label="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
        autoComplete="new-password"
        disabled={creating}
      />
      <ul className={styles.checks} aria-label="Password needs">
        {PASSWORD_RULES.map(([label, met]) => (
          <li key={label} data-met={met(password) || undefined}>
            {met(password) ? <LuCheck aria-label="Done:" /> : <LuCircle aria-label="Missing:" />}
            {label}
          </li>
        ))}
      </ul>
      <PasswordField
        label="Password again"
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        error={errors.again}
        autoComplete="new-password"
        disabled={creating}
      />
      {problem && (
        <p role="alert" className={styles.alert}>
          {problem}
        </p>
      )}
      <Button type="submit" size="lg" fullWidth disabled={creating}>
        {creating ? 'Creating…' : 'Create account'}
      </Button>
    </form>
  );
}

export default SignupPage;
