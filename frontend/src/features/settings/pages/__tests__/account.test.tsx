import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@radix-ui/themes';
import { beforeEach, expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fail, fakeServer, ok, sentTo } from '@/test/server';
import AccountTab from '../tabs/AccountTab';
import DataTab from '../tabs/DataTab';

const { user, checkAuth, logout } = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  checkAuth: vi.fn(async () => {}),
  logout: vi.fn(async () => {}),
}));
vi.mock('@/contexts/FamilyPermissionsContext', () => ({ useFamilyPermissions: () => ({ canEdit: false }) }));
vi.mock('@/contexts/PreferencesContext', () => ({ usePreferences: () => ({ contributor: false }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user, checkAuth, logout, updatePassword: vi.fn() }),
}));

const providers = { providers: [{ name: 'home', displayName: 'Home login' }], allowLocalLogin: true };
const server = (routes: Parameters<typeof fakeServer>[0] = {}) =>
  fakeServer({
    'GET /api/auth/session': () => ok({ expiresAt: '2030-01-02T10:00:00.000Z' }),
    'GET /api/auth/oauth/providers': () => ok(providers),
    ...routes,
  });
const open = (url = '/settings/account') =>
  openFormPage(
    '/settings/account',
    url,
    <Theme>
      <AccountTab />
    </Theme>
  );

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(user, {
    id: 1,
    username: 'jordan',
    email: 'jordan@example.com',
    displayName: null,
    avatar: null,
    hasPassword: true,
    hasSelfRecord: false,
    sso: null,
  });
});

it('asks for the password only when the username or email changes', async () => {
  const actor = userEvent.setup();
  const calls = server({
    'PUT /api/auth/profile': () => fail(409, 'Username is already taken', 'username'),
  });
  open();
  await actor.click(screen.getByRole('button', { name: 'Edit profile' }));
  await actor.type(screen.getByLabelText('Name'), 'Jordan Lee');
  expect(screen.queryByLabelText('Current password')).toBeNull();
  await actor.type(screen.getByLabelText('Username'), 'x');
  await actor.click(screen.getByRole('button', { name: 'Save profile' }));
  expect(screen.getByText('Enter your current password')).toBeInTheDocument();
  await actor.type(screen.getByLabelText('Current password'), 'secret');
  await actor.click(screen.getByRole('button', { name: 'Save profile' }));
  expect(await screen.findByText('Username is already taken')).toBeInTheDocument();
  expect(sentTo(calls, 'PUT /api/auth/profile')).toEqual([
    { displayName: 'Jordan Lee', username: 'jordanx', email: 'jordan@example.com', currentPassword: 'secret' },
  ]);
});

it('explains why there is no password or Disconnect for someone who only uses single sign-on', async () => {
  Object.assign(user, { hasPassword: false, sso: { name: 'home', displayName: 'Home login' } });
  server();
  open();
  expect(await screen.findByText(/It is the only way into your account/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Change password' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
});

it('says how connecting ended, once, in its own words', async () => {
  server();
  const router = open('/settings/account?sso=used');
  expect(await screen.findByRole('alert')).toHaveTextContent('already belongs to another account');
  await waitFor(() => expect(router.state.location.search).toBe(''));
});

it('shows what deleting the account takes along, and wants the username typed', async () => {
  const actor = userEvent.setup();
  const calls = server({
    'GET /api/me/deletion': () =>
      ok({
        families: [{ id: 1, name: 'Lee family', people: 2 }],
        handedOver: [{ id: 2, name: 'Grandparents', owner: 'robin' }],
        stuck: [],
        ownRecord: false,
      }),
    'DELETE /api/me': () => new Response(null, { status: 204 }),
  });
  openFormPage(
    '/settings/data',
    '/settings/data',
    <Theme>
      <DataTab />
    </Theme>
  );
  await actor.click(screen.getByRole('button', { name: 'Delete account' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' });
  await within(dialog).findByText(/Lee family \(2 people\)/);
  expect(within(dialog).getByText(/Grandparents stays, and robin becomes its owner/)).toBeInTheDocument();
  const button = within(dialog).getByRole('button', { name: 'Delete account' });
  expect(button).toBeDisabled();
  await actor.type(within(dialog).getByLabelText(/to confirm/), 'jordan');
  await actor.type(within(dialog).getByLabelText('Current password'), 'secret');
  await actor.click(button);
  await waitFor(() => expect(logout).toHaveBeenCalled());
  expect(sentTo(calls, 'DELETE /api/me')).toEqual([{ currentPassword: 'secret' }]);
});

const openData = (url = '/settings/data') =>
  openFormPage(
    '/settings/data',
    url,
    <Theme>
      <DataTab />
    </Theme>
  );
const nothing = { families: [], handedOver: [], stuck: [], ownRecord: false };

it('offers an export and wants the username typed when only their own record goes', async () => {
  Object.assign(user, { hasSelfRecord: true });
  const actor = userEvent.setup();
  server({ 'GET /api/me/deletion': () => ok({ ...nothing, ownRecord: true }) });
  openData();
  await actor.click(screen.getByRole('button', { name: 'Delete account' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' });
  expect(await within(dialog).findByRole('button', { name: 'Export records first' })).toBeEnabled();
  expect(within(dialog).getByRole('button', { name: 'Delete account' })).toBeDisabled();
  await actor.type(within(dialog).getByLabelText(/to confirm/), 'jordan');
  expect(within(dialog).getByRole('button', { name: 'Delete account' })).toBeEnabled();
});

it('has someone without a password sign in again before deleting', async () => {
  Object.assign(user, { hasPassword: false, sso: { name: 'home', displayName: 'Home login' } });
  const actor = userEvent.setup();
  const calls = server({
    'GET /api/me/deletion': () => ok(nothing),
    'POST /api/auth/oauth/confirm': () => fail(502, 'The sign-in service cannot be reached. Try again later.'),
    'DELETE /api/me': () => new Response(null, { status: 204 }),
  });
  openData();
  await actor.click(screen.getByRole('button', { name: 'Delete account' }));
  await actor.click(await screen.findByRole('button', { name: 'Sign in again' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('cannot be reached');
  expect(sentTo(calls, 'DELETE /api/me')).toEqual([]);
});

it('goes on with deleting after that, and says when it was someone else', async () => {
  Object.assign(user, { hasPassword: false });
  const actor = userEvent.setup();
  server({ 'GET /api/me/deletion': () => ok(nothing), 'DELETE /api/me': () => new Response(null, { status: 204 }) });
  const router = openData('/settings/data?sso=confirmed');
  await screen.findByRole('dialog', { name: 'Delete your account?' });
  await actor.click(await screen.findByRole('button', { name: 'Delete account' }));
  await waitFor(() => expect(logout).toHaveBeenCalled());
  await router.navigate('/settings/data?sso=untimed');
  expect(await screen.findByText(/doesn’t say when you signed in/)).toBeInTheDocument();
  await router.navigate('/settings/data?sso=used');
  expect(await screen.findByText(/not the login this account belongs to/)).toBeInTheDocument();
});

it.each([
  ['Connect', null],
  ['Disconnect', { name: 'home', displayName: 'Home login' }],
])('asks before losing what was typed: %s', async (button, sso) => {
  Object.assign(user, { sso });
  const actor = userEvent.setup();
  server();
  open();
  await actor.click(await screen.findByRole('button', { name: button }));
  await actor.type(screen.getByLabelText('Current password'), 'secret');
  await actor.click(screen.getByRole('button', { name: 'Cancel' }));
  await actor.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByLabelText('Current password')).toHaveValue('secret');
});
