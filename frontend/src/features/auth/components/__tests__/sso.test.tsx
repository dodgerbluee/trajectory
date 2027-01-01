import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@radix-ui/themes';
import { expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fail, fakeServer, ok } from '@/test/server';
import ConnectAccountPage from '../ConnectAccountPage';
import OAuthCallbackPage from '../OAuthCallbackPage';

const setSession = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ setSession }) }));

const session = { user: { id: 1, username: 'greta' }, accessToken: 'a', refreshToken: 'r' };
const PENDING = 'GET /api/auth/oauth/pending';
const LINK = 'POST /api/auth/oauth/link';
const openConnect = () =>
  openFormPage('/auth/oauth/connect', '/auth/oauth/connect', <Theme><ConnectAccountPage /></Theme>);

it('connects the account this browser is waiting for, with its password', async () => {
  const user = userEvent.setup();
  const link = vi.fn().mockReturnValueOnce(fail(401, 'Incorrect password')).mockReturnValue(ok(session));
  fakeServer({ [PENDING]: () => ok({ username: 'greta', provider: 'Home login' }), [LINK]: link });
  openConnect();

  expect(await screen.findByRole('heading', { name: 'Connect your account' })).toBeInTheDocument();
  await user.type(await screen.findByLabelText('Password'), 'wrong');
  await user.click(screen.getByRole('button', { name: 'Connect account' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect password');
  await user.click(screen.getByRole('button', { name: 'Connect account' }));
  await vi.waitFor(() => expect(setSession).toHaveBeenCalledWith(session.user, 'a', 'r'));
});

it('says so when nothing is waiting, and asks for no password', async () => {
  fakeServer({ [PENDING]: () => fail(400, 'This has expired or was already used.') });
  openConnect();
  expect(await screen.findByText('This has expired or was already used.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
});

it('picks up the session after signing in at the provider', async () => {
  setSession.mockClear();
  fakeServer({ 'POST /api/auth/oauth/complete': () => ok(session) });
  openFormPage('/auth/oauth/complete', '/auth/oauth/complete', <Theme><OAuthCallbackPage /></Theme>);
  await vi.waitFor(() => expect(setSession).toHaveBeenCalledWith(session.user, 'a', 'r'));
});
