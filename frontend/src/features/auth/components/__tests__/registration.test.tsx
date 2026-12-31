import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { fakeServer, ok, sentTo } from '@/test/server';
import LoginPage from '../LoginPage';
import SignupPage from '../SignupPage';

const providers = () => ok({ providers: [], allowLocalLogin: true });
const status = (requiresCode: boolean, registrationOpen: boolean) => () => ok({ requiresCode, registrationOpen });

const open = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<SignupPage />} />
          <Route path="/" element={<p>Home</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );

beforeEach(() => localStorage.clear());

describe('when registration is closed', () => {
  it('signing in offers no way to sign up', async () => {
    const calls = fakeServer({
      'GET /api/auth/oauth/providers': providers,
      'GET /api/auth/registration-code-required': status(false, false),
    });
    open('/login');
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull();
  });

  it('signing up says to ask for an invite', async () => {
    fakeServer({ 'GET /api/auth/registration-code-required': status(false, false) });
    open('/register');
    expect(await screen.findByRole('heading', { name: 'Ask for an invite' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Username')).toBeNull();
  });

  it('an invite lets someone create an account and join the family', async () => {
    const user = userEvent.setup();
    const sam = { id: 3, email: null, username: 'sam' };
    const calls = fakeServer({
      'GET /api/auth/registration-code-required': status(false, false),
      'POST /api/auth/register': () => ok({ user: sam, family: { family_name: 'Smith' }, accessToken: 'a', refreshToken: 'r' }),
      'GET /api/auth/me': () => ok(sam),
    });
    open('/register?invite=secret-invite');
    await user.type(await screen.findByLabelText('Username'), 'sam');
    await user.type(screen.getByLabelText('Password'), 'Str0ng!pass');
    await user.type(screen.getByLabelText('Password again'), 'Str0ng!pass');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Home')).toBeInTheDocument();
    expect(sentTo(calls, 'POST /api/auth/register')[0]).toMatchObject({ inviteToken: 'secret-invite' });
  });
});

describe('when registration is open', () => {
  it('signing in links to signing up', async () => {
    fakeServer({
      'GET /api/auth/oauth/providers': providers,
      'GET /api/auth/registration-code-required': status(false, true),
    });
    open('/login');
    expect(await screen.findByRole('link', { name: 'Create an account' })).toBeInTheDocument();
  });

  it('a new server opens on setup, not on signing in', async () => {
    fakeServer({
      'GET /api/auth/oauth/providers': providers,
      'GET /api/auth/registration-code-required': status(true, true),
      'POST /api/auth/generate-registration-code': () => ok({ message: 'See the log' }),
    });
    open('/login');
    expect(await screen.findByRole('heading', { name: 'Set up Trajectory' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Set up Trajectory - Trajectory'));
  });

  it('a new server that only takes single sign-on stays on signing in', async () => {
    const calls = fakeServer({
      'GET /api/auth/oauth/providers': () => ok({ providers: [{ name: 'sso', displayName: 'Home login' }], allowLocalLogin: false }),
      'GET /api/auth/registration-code-required': status(true, true),
    });
    open('/login');
    expect(await screen.findByRole('button', { name: 'Continue with Home login' })).toBeInTheDocument();
    expect(calls).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('the first account needs the code from the server log', async () => {
    fakeServer({
      'GET /api/auth/registration-code-required': status(true, true),
      'POST /api/auth/generate-registration-code': () => ok({ message: 'See the log' }),
    });
    open('/register');
    expect(await screen.findByText('docker compose logs')).toBeInTheDocument();
    expect(screen.getByLabelText('Code')).toHaveValue('');
  });
});
