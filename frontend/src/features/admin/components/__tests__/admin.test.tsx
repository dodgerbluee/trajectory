import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@radix-ui/themes';
import { expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fail, fakeServer, ok, sentTo } from '@/test/server';
import AdminLogs from '../AdminLogs';
import AdminSignIn from '../AdminSignIn';
import AdminUsers from '../AdminUsers';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 }, checkAuth: vi.fn() }) }));

const open = (page: ReactNode) => openFormPage('/admin', '/admin', <Theme>{page}</Theme>);
const account = {
  email: null,
  display_name: null,
  avatar: null,
  is_instance_admin: false,
  disabled: false,
  has_password: true,
  sso: null,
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
    message: 'Request failed',
    error: { name: 'Error', message: 'Disk full', stack: 'at save' },
    request: { method: 'POST', path: '/api/visits' },
  };
  const calls = fakeServer({ 'GET /api/admin/logs': () => ok({ entries: [entry], total: 1, limit: 500, offset: 0 }) });
  open(<AdminLogs />);
  await user.click(await screen.findByRole('button', { name: /Disk full/ }));
  expect(within(screen.getByRole('dialog')).getByText('POST /api/visits')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('radio', { name: 'Warnings' }));
  await waitFor(() => expect(calls.at(-1)!.path).toMatch(/level=warn.*level=error/));
});
