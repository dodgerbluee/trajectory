import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Button from '@shared/components/Button';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import { useAuth } from '../../../contexts/AuthContext';
import { authApi, errorMessage } from '@lib/api';
import AuthLayout from './AuthLayout';

/** Where single sign-on comes back to, signed in or with the reason why not. */
function OAuthCallbackPage() {
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const refused = useSearchParams()[0].get('error');
  const [failed, setFailed] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // The session can be picked up once
    if (refused || started.current) return;
    started.current = true;
    authApi
      .completeSso()
      .then(({ data }) => setSession(data.user, data.accessToken, data.refreshToken))
      .then(() => navigate('/', { replace: true }))
      .catch((err: unknown) => setFailed(errorMessage(err, 'Sign-in did not complete. Please try again.')));
  }, [refused, navigate, setSession]);

  const error = refused ?? failed;
  if (error) {
    return (
      <AuthLayout title="Sign-in failed" subtitle={error}>
        <Button size="lg" fullWidth onClick={() => navigate('/login', { replace: true })}>
          Back to sign in
        </Button>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Signing you in…">
      <LoadingSpinner />
    </AuthLayout>
  );
}

export default OAuthCallbackPage;
