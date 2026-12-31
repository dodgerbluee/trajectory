import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@radix-ui/themes';
import { expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fakeServer, ok } from '@/test/server';
import LoginPage from '../LoginPage';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ login: vi.fn(), isAuthenticated: false }) }));

it('keeps a way in with a password for administrators when only single sign-on is on', async () => {
  const user = userEvent.setup();
  fakeServer({
    'GET /api/auth/oauth/providers': () => ok({ providers: [{ name: 'home', displayName: 'Home login' }], allowLocalLogin: false }),
    'GET /api/auth/registration-code-required': () => ok({ requiresCode: false, registrationOpen: false }),
  });
  openFormPage('/login', '/login', <Theme><LoginPage /></Theme>);
  await user.click(await screen.findByRole('button', { name: 'Administrator password' }));
  expect(screen.getByLabelText('Password')).toBeInTheDocument();
  expect(screen.getByText(/Only administrators can use a password here/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Continue with Home login' })).toBeInTheDocument();
});
