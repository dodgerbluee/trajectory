import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@radix-ui/themes';
import { afterEach, expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fail, fakeServer, ok, sentTo } from '@/test/server';
import AdminLogs from '../AdminLogs';
import AdminSignIn from '../AdminSignIn';
import AdminUsers from '../AdminUsers';

const me = vi.hoisted(() => ({ id: 1, hasPassword: true }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: me, checkAuth: vi.fn() }) }));
afterEach(() => {
  me.hasPassword = true;
});

const open = (page: ReactNode) => openFormPage('/admin', '/admin', <Theme>{page}</Theme>);
const account = {
  email: null,
  display_name: null,
  avatar: null,
  is_instance_admin: false,
  disabled: false,
  has_password: true,
  sso_connections: [],
  created_at: '2024-01-01T00:00:00.000Z',
  last_login_at: null,
};
const users = [
  { ...account, id: 1, username: 'demo', is_instance_admin: true },
  { ...account, id: 2, username: 'robin', display_name: 'Robin', disabled: true },
];

it('edits a user from their row, and can delete them but not yourself', async () => {
  const user = userEvent.setup();
  const calls = fakeServer({
    'GET /api/users': () => ok(users),
    'PUT /api/users/2': () => ok(users[1]),
    'GET /api/users/2/deletion': () => ok({ families: [], handedOver: [], stuck: [], ownRecord: false }),
    'DELETE /api/users/2': () => fail(400, 'Not now'),
  });
  open(<AdminUsers />);
  await user.click(await screen.findByRole('button', { name: /demo/ }));
  expect(screen.queryByRole('button', { name: 'Delete user' })).toBeNull();
  expect(screen.queryByRole('switch', { name: 'Disabled' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));

  await user.click(screen.getByRole('button', { name: /Robin.*Disabled/ }));
  await user.click(screen.getByRole('switch', { name: 'Disabled' }));
  await user.click(screen.getByRole('button', { name: 'Save user' }));
  await waitFor(() => expect(sentTo(calls, 'PUT /api/users/2')).toHaveLength(1));
  expect(sentTo(calls, 'PUT /api/users/2')[0]).toEqual({
    username: 'robin',
    display_name: 'Robin',
    email: '',
    is_instance_admin: false,
    disabled: false,
  });

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await user.click(screen.getByRole('button', { name: /Robin/ }));
  await user.click(screen.getByRole('button', { name: 'Delete user' }));
  const question = await screen.findByRole('dialog', { name: 'Delete Robin?' });
  await user.click(await within(question).findByRole('button', { name: 'Delete user' }));
  expect(await within(question).findByRole('alert')).toHaveTextContent('Not now');
});

it('tests a provider and asks before letting anyone join', async () => {
  const user = userEvent.setup();
  const provider = {
    id: 5,
    name: 'home',
    displayName: 'Home login',
    providerType: 'generic_oidc',
    clientId: 'trajectory',
    issuerUrl: 'https://auth.example.com',
    scopes: 'openid',
    autoRegister: false,
    enabled: true,
    hasClientSecret: true,
  };
  const config = { log_level: 'info', registration_open: false, sso_callback_url: 'http://localhost:3000/cb' };
  const calls = fakeServer({
    'GET /api/auth/oauth/providers': () => ok({ providers: [], allowLocalLogin: true }),
    'GET /api/admin/oauth-providers': () => ok([provider]),
    'GET /api/admin/config': () => ok(config),
    'PUT /api/admin/config': () => ok({ ...config, registration_open: true }),
    'POST /api/admin/oauth-providers/test': () => ok({ works: false, reason: 'No such client' }),
  });
  open(<AdminSignIn />);
  await user.click(await screen.findByRole('button', { name: 'Test Home login' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Home login: No such client');

  await user.click(screen.getByRole('button', { name: 'Edit Home login' }));
  expect(screen.getByText('Saved. Leave blank to keep it.')).toBeInTheDocument();
  await user.clear(screen.getByLabelText(/^Client ID/));
  await user.type(screen.getByLabelText(/^Client ID/), 'other');
  await user.click(screen.getByRole('button', { name: 'Test' }));
  await screen.findByText('No such client');
  expect(sentTo(calls, 'POST /api/admin/oauth-providers/test').at(-1)).toMatchObject({ id: 5, clientId: 'other' });
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Discard changes' }));

  await user.click(screen.getByRole('radio', { name: 'Anyone' }));
  expect(sentTo(calls, 'PUT /api/admin/config')).toEqual([]);
  await user.click(screen.getByRole('button', { name: 'Let anyone join' }));
  await waitFor(() => expect(sentTo(calls, 'PUT /api/admin/config')).toEqual([{ registration_open: true }]));
});

it('opens a log entry with its details', async () => {
  const user = userEvent.setup();
  const entry = {
    timestamp: '2024-01-01T10:00:00.000Z',
    level: 'ERROR',
    message: 'demo: POST /api/visits (500): Disk full',
    user: 'demo',
    error: { name: 'Error', message: 'Disk full', stack: 'at save' },
    request: { method: 'POST', path: '/api/visits' },
  };
  const calls = fakeServer({ 'GET /api/admin/logs': () => ok({ entries: [entry], total: 1, limit: 500, offset: 0 }) });
  open(<AdminLogs />);
  await user.click(await screen.findByRole('button', { name: /Disk full/ }));
  expect(within(screen.getByRole('dialog')).getByText('POST /api/visits')).toBeInTheDocument();
  expect(within(screen.getByRole('dialog')).getByText('demo')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('radio', { name: 'Warnings' }));
  await waitFor(() => expect(calls.at(-1)!.path).toMatch(/level=warn.*level=error/));
});

it('names the filter when there is nothing to show', async () => {
  const user = userEvent.setup();
  fakeServer({ 'GET /api/admin/logs': () => ok({ entries: [], total: 0, limit: 500, offset: 0 }) });
  open(<AdminLogs />);
  expect(await screen.findByText('Nothing has been logged since the app started')).toBeInTheDocument();
  await user.click(screen.getByRole('radio', { name: 'Errors' }));
  expect(screen.getByText('No errors since the app started')).toBeInTheDocument();
});

it('asks for your own password before changing your own sign-in', async () => {
  const user = userEvent.setup();
  const calls = fakeServer({
    'GET /api/users': () => ok(users),
    'PUT /api/users/1': () => fail(400, 'Current password is incorrect', 'currentPassword'),
  });
  open(<AdminUsers />);
  await user.click(await screen.findByRole('button', { name: /demo/ }));
  expect(screen.queryByLabelText('Your current password')).toBeNull();
  await user.type(screen.getByLabelText('New password'), 'plain long words');
  await user.click(screen.getByRole('button', { name: 'Save user' }));
  expect(screen.getByText('Enter your current password')).toBeInTheDocument();
  expect(sentTo(calls, 'PUT /api/users/1')).toEqual([]);
  await user.type(screen.getByLabelText('Your current password'), 'nope');
  await user.click(screen.getByRole('button', { name: 'Save user' }));
  expect(await screen.findByText('Current password is incorrect')).toBeInTheDocument();
  expect(sentTo(calls, 'PUT /api/users/1')[0]).toMatchObject({ password: 'plain long words', currentPassword: 'nope' });
});

it('wants the username typed when deleting someone takes their health record along', async () => {
  const user = userEvent.setup();
  fakeServer({
    'GET /api/users': () => ok(users),
    'GET /api/users/2/deletion': () => ok({ families: [], handedOver: [], stuck: [], ownRecord: true }),
  });
  open(<AdminUsers />);
  await user.click(await screen.findByRole('button', { name: /Robin/ }));
  await user.click(screen.getByRole('button', { name: 'Delete user' }));
  const question = await screen.findByRole('dialog', { name: 'Delete Robin?' });
  expect(await within(question).findByText(/Ask them to do it first/)).toBeInTheDocument();
  expect(within(question).getByRole('button', { name: 'Delete user' })).toBeDisabled();
  await user.type(within(question).getByLabelText(/to confirm/), 'robin');
  expect(within(question).getByRole('button', { name: 'Delete user' })).toBeEnabled();
});

it('says that a client could not be checked, and what a new address means for people', async () => {
  const user = userEvent.setup();
  const provider = {
    id: 5, name: 'home', displayName: 'Home login', providerType: 'generic_oidc', clientId: 'trajectory',
    issuerUrl: 'https://auth.example.com', scopes: 'openid', autoRegister: false, enabled: true, hasClientSecret: true,
  };
  let answer: object = { works: null, reason: 'Not checked' };
  fakeServer({
    'GET /api/auth/oauth/providers': () => ok({ providers: [], allowLocalLogin: false }),
    'GET /api/admin/oauth-providers': () => ok([provider]),
    'GET /api/admin/config': () => ok({ log_level: 'info', registration_open: false, sso_callback_url: 'http://localhost:3000/cb' }),
    'POST /api/admin/oauth-providers/test': () => ok(answer),
  });
  open(<AdminSignIn />);
  expect(await screen.findByText(/Only administrators can use one/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Edit Home login' }));
  expect(screen.getByText(/everyone connects again with their password/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Test' }));
  expect(await screen.findByText('Not checked')).toBeInTheDocument();
  expect(screen.queryByText('It works')).toBeNull();
  answer = { works: true };
  await user.click(screen.getByRole('button', { name: 'Test' }));
  expect((await screen.findByText('It works')).className).toMatch(/badgeGood/);
});

it('asks for your own password before adding an administrator, and not for anyone else', async () => {
  const user = userEvent.setup();
  const calls = fakeServer({ 'GET /api/users': () => ok(users), 'POST /api/users': () => ok(users[1]) });
  open(<AdminUsers />);
  await user.click(await screen.findByRole('button', { name: 'Add user' }));
  await user.type(screen.getByLabelText('Username'), 'nora');
  await user.type(screen.getByLabelText('Password'), 'plain long words');
  expect(screen.queryByLabelText('Your current password')).toBeNull();
  await user.click(screen.getByRole('switch', { name: 'Instance admin' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add user' }));
  expect(screen.getByText('Enter your current password')).toBeInTheDocument();
  expect(sentTo(calls, 'POST /api/users')).toEqual([]);
  await user.type(screen.getByLabelText('Your current password'), 'my own words');
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add user' }));
  await waitFor(() => expect(sentTo(calls, 'POST /api/users')).toHaveLength(1));
  expect(sentTo(calls, 'POST /api/users')[0]).toMatchObject({ is_instance_admin: true, currentPassword: 'my own words' });
});

it('asks for your own password to set someone else’s, and says when it is wrong', async () => {
  const user = userEvent.setup();
  fakeServer({
    'GET /api/users': () => ok(users),
    'PUT /api/users/2': () => fail(400, 'Current password is incorrect', 'currentPassword'),
  });
  open(<AdminUsers />);
  await user.click(await screen.findByRole('button', { name: /Robin/ }));
  await user.type(screen.getByLabelText('New password'), 'plain long words');
  expect(screen.getByText('Needed to set someone’s password')).toBeInTheDocument();
  await user.type(screen.getByLabelText('Your current password'), 'nope');
  await user.click(screen.getByRole('button', { name: 'Save user' }));
  expect(await screen.findByText('Current password is incorrect')).toBeInTheDocument();
});

it('tells an administrator without a password what to do first', async () => {
  me.hasPassword = false;
  const user = userEvent.setup();
  fakeServer({ 'GET /api/users': () => ok(users) });
  open(<AdminUsers />);
  await user.click(await screen.findByRole('button', { name: /Robin/ }));
  await user.click(screen.getByRole('switch', { name: 'Instance admin' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/you have none.*reset-password/);
  expect(screen.queryByLabelText('Your current password')).toBeNull();
  expect(screen.getByRole('button', { name: 'Save user' })).toBeDisabled();
  await user.click(screen.getByRole('switch', { name: 'Instance admin' }));
  expect(screen.getByRole('button', { name: 'Save user' })).toBeEnabled();
});

it('asks for your own password to change a provider’s client or turn it on, but not to rename it', async () => {
  const user = userEvent.setup();
  const provider = {
    id: 5, name: 'home', displayName: 'Home login', providerType: 'generic_oidc', clientId: 'trajectory',
    issuerUrl: 'https://auth.example.com', scopes: 'openid', autoRegister: false, enabled: false, hasClientSecret: true,
  };
  let refuse = true;
  const calls = fakeServer({
    'GET /api/auth/oauth/providers': () => ok({ providers: [], allowLocalLogin: true }),
    'GET /api/admin/oauth-providers': () => ok([provider]),
    'GET /api/admin/config': () => ok({ log_level: 'info', registration_open: false, sso_callback_url: 'http://localhost:3000/cb' }),
    'PUT /api/admin/oauth-providers/5': () => (refuse ? fail(400, 'Current password is incorrect', 'currentPassword') : ok(provider)),
  });
  const sent = () => sentTo(calls, 'PUT /api/admin/oauth-providers/5') as Record<string, unknown>[];
  open(<AdminSignIn />);
  await user.click(await screen.findByRole('button', { name: 'Edit Home login' }));
  await user.type(screen.getByLabelText(/^Name on the button/), ' two');
  expect(screen.queryByLabelText('Your current password')).toBeNull();
  await user.type(screen.getByLabelText(/^Client ID/), 'x');
  expect(screen.getByText('Needed to change where people sign in')).toBeInTheDocument();
  await user.type(screen.getByLabelText(/^Client ID/), '{Backspace}');
  await user.click(screen.getByRole('switch', { name: 'On' }));
  await user.click(screen.getByRole('button', { name: 'Save provider' }));
  expect(screen.getByText('Enter your current password')).toBeInTheDocument();
  expect(sent()).toEqual([]);
  await user.type(screen.getByLabelText('Your current password'), 'nope');
  await user.click(screen.getByRole('button', { name: 'Save provider' }));
  expect(await screen.findByText('Current password is incorrect')).toBeInTheDocument();
  refuse = false;
  await user.click(screen.getByRole('button', { name: 'Save provider' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent().at(-1)).toMatchObject({ enabled: true, displayName: 'Home login two', currentPassword: 'nope' });

  me.hasPassword = false;
  await user.click(screen.getByRole('button', { name: 'Add provider' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/to add a provider, and you have none/);
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add provider' })).toBeDisabled();
});

it('shows the callback address in the provider form, and says so when it can’t be copied', async () => {
  const user = userEvent.setup();
  const address = `${window.location.origin}/api/auth/oauth/callback`;
  fakeServer({
    'GET /api/auth/oauth/providers': () => ok({ providers: [], allowLocalLogin: true }),
    'GET /api/admin/oauth-providers': () => ok([]),
    'GET /api/admin/config': () => ok({ log_level: 'info', registration_open: false, sso_callback_url: address }),
  });
  open(<AdminSignIn />);
  await user.click(await screen.findByRole('button', { name: 'Add provider' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText(address)).toBeInTheDocument();
  await user.click(dialog.getByRole('button', { name: 'Copy callback address' }));
  expect(await dialog.findByText('Callback address copied')).toBeInTheDocument();
  expect(await navigator.clipboard.readText()).toBe(address);

  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Not allowed'));
  await user.click(dialog.getByRole('button', { name: 'Copy callback address' }));
  expect(await dialog.findByText(/Could not copy/)).toBeInTheDocument();
});

const connection = (id: number, displayName: string) => ({
  id, provider: displayName.toLowerCase(), displayName, enabled: true, connectedAt: null, lastUsedAt: null,
});

it('disconnects one of someone’s providers, but not your own or without a password', async () => {
  const user = userEvent.setup();
  const calls = fakeServer({
    'GET /api/users': () =>
      ok([
        { ...account, id: 1, username: 'demo', sso_connections: [connection(1, 'Home')] },
        { ...account, id: 2, username: 'robin', sso_connections: [connection(2, 'Home'), connection(3, 'Work')] },
        { ...account, id: 3, username: 'sam', sso_connections: [connection(4, 'Home')], has_password: false },
      ]),
    'DELETE /api/users/2/sso/3': () => new Response(null, { status: 204 }),
  });
  open(<AdminUsers />);
  await user.click(await screen.findByRole('button', { name: /demo/ }));
  expect(screen.queryByRole('button', { name: /Disconnect/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));

  await user.click(screen.getByRole('button', { name: /sam/ }));
  expect(screen.getByRole('button', { name: 'Disconnect Home' })).toBeDisabled();
  expect(screen.getByText(/Set a password first/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));

  await user.click(screen.getByRole('button', { name: /robin/ }));
  await user.click(screen.getByRole('button', { name: 'Disconnect Work' }));
  const question = await screen.findByRole('dialog', { name: 'Disconnect Work for robin?' });
  await user.click(within(question).getByRole('button', { name: 'Disconnect' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Disconnect Work' })).toBeNull());
  expect(screen.getByRole('button', { name: 'Disconnect Home' })).toBeEnabled();
  expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual(['/api/users/2/sso/3']);
});

it.each([
  [0, 0, 'Nobody is connected to it. To pause it, turn it off in Edit.'],
  [1, 0, '1 person is connected. Their connection is deleted, and they sign in with their password or another provider. Their accounts stay. To pause it, turn it off in Edit.'],
  [4, 1, '4 people are connected. Their connections are deleted, and they sign in with their password or another provider. Their accounts stay. To pause it, turn it off in Edit. 1 of them has no other way to sign in. Set a password for them in Users first.'],
  [4, 2, '4 people are connected. Their connections are deleted, and they sign in with their password or another provider. Their accounts stay. To pause it, turn it off in Edit. 2 of them have no other way to sign in. Set a password for them in Users first.'],
])('says what removing a provider means with %i connected and %i locked out', async (connected, stranded, text) => {
  const user = userEvent.setup();
  const calls = fakeServer({
    'GET /api/auth/oauth/providers': () => ok({ providers: [], allowLocalLogin: true }),
    'GET /api/admin/oauth-providers': () =>
      ok([{ id: 5, name: 'home', displayName: 'Home login', issuerUrl: 'https://auth.example.com', enabled: true, hasClientSecret: true }]),
    'GET /api/admin/config': () => ok({ log_level: 'info', registration_open: false, sso_callback_url: 'http://localhost:3000/cb' }),
    'GET /api/admin/oauth-providers/5/removal': () => ok({ connected, stranded }),
    'DELETE /api/admin/oauth-providers/5': () => new Response(null, { status: 204 }),
  });
  open(<AdminSignIn />);
  await user.click(await screen.findByRole('button', { name: 'Remove Home login' }));
  expect(await screen.findByText(text)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Remove provider' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
});

it('says beside the name that another provider has it', async () => {
  const user = userEvent.setup();
  fakeServer({
    'GET /api/auth/oauth/providers': () => ok({ providers: [], allowLocalLogin: true }),
    'GET /api/admin/oauth-providers': () => ok([]),
    'GET /api/admin/config': () => ok({ log_level: 'info', registration_open: false, sso_callback_url: 'http://localhost:3000/cb' }),
    'POST /api/admin/oauth-providers': () => fail(409, 'Another provider already has that name', 'displayName'),
  });
  open(<AdminSignIn />);
  await user.click(await screen.findByRole('button', { name: 'Add provider' }));
  await user.type(screen.getByLabelText(/^Name on the button/), 'Home');
  await user.type(screen.getByLabelText('Your current password'), 'secret');
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add provider' }));
  expect(await screen.findByText('Another provider already has that name')).toBeInTheDocument();
  expect(screen.getByLabelText(/^Name on the button/)).toHaveAttribute('aria-invalid', 'true');
});
