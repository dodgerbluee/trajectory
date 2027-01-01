import type { SsoProvider, User } from '../../types/api';
import { getRefreshToken } from '../session';
import { json, request, requestPublic } from './http';

export interface Session {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
  /** For the first account on a new server. */
  registrationCode?: string;
  /** Lets someone in while registration is closed. */
  inviteToken?: string;
}

/** Signing in and up, and the account's own details. */
export const authApi = {
  login: (username: string, password: string) =>
    requestPublic<Session>('/api/auth/login', json('POST', { username, password })),
  register: (input: RegisterInput) => requestPublic<Session & { family: { family_name: string } | null }>('/api/auth/register', json('POST', input)),
  logout: (refreshToken: string) => requestPublic<void>('/api/auth/logout', json('POST', { refreshToken })),

  getRegistrationStatus: () =>
    requestPublic<{ requiresCode: boolean; registrationOpen: boolean }>(
      '/api/auth/registration-code-required'
    ),
  /** Prints the setup code in the server log again. */
  announceRegistrationCode: () =>
    requestPublic<void>('/api/auth/generate-registration-code', { method: 'POST' }),
  verifyRegistrationCode: (registrationCode: string) =>
    requestPublic<void>('/api/auth/verify-registration-code', json('POST', { registrationCode })),

  getSsoProviders: () =>
    requestPublic<{ providers: SsoProvider[]; allowLocalLogin: boolean }>('/api/auth/oauth/providers'),
  /** The session the provider's page brought back. Works once. */
  completeSso: () => requestPublic<Session>('/api/auth/oauth/complete', { method: 'POST' }),
  /** The account that a login, just used in this browser, waits to be connected to. */
  getPendingSso: () => requestPublic<{ username: string; provider: string }>('/api/auth/oauth/pending'),
  connectPendingSso: (password: string) => requestPublic<Session>('/api/auth/oauth/link', json('POST', { password })),
  cancelPendingSso: () => requestPublic<void>('/api/auth/oauth/pending', { method: 'DELETE' }),

  getMe: () => request<User>('/api/auth/me'),
  /** The password is only needed to change the username or email. */
  updateProfile: (input: { username: string; displayName: string; email: string; currentPassword?: string }) =>
    request<User>('/api/auth/profile', json('PUT', input)),
  /** When this device is signed out if nobody uses it. */
  getSession: () => request<{ expiresAt: string | null }>('/api/auth/session'),

  /** Gives the provider's page to go to. It comes back to Settings. */
  connectSso: (provider: string, currentPassword: string) =>
    request<{ url: string }>('/api/auth/oauth/connect', json('POST', { provider, currentPassword })),
  /** For an account without a password: the page to sign in on again, of a provider they connected. It comes back to Your data. */
  confirmSso: (provider?: string) => request<{ url: string }>('/api/auth/oauth/confirm', json('POST', { provider })),
  disconnectSso: (connectionId: number, currentPassword: string) =>
    request<void>(`/api/auth/oauth/connections/${connectionId}`, json('DELETE', { currentPassword })),

  /** Signs out every other session. The refresh token says which one this is. */
  updatePassword: (currentPassword: string, newPassword: string) =>
    request<void>('/api/auth/update-password', () =>
      json('PUT', { currentPassword, newPassword, refreshToken: getRefreshToken() })
    ),
};
