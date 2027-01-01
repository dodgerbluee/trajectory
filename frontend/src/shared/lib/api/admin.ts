import type {
  AdminConfig,
  AdminLogsResponse,
  AdminUser,
  AdminUserDetail,
  AdminUserInput,
  Deletion,
  OAuthProviderConfig,
  OAuthProviderInput,
  OAuthProviderRemoval,
} from '../../types/api';
import { json, queryString, request } from './http';

/** For instance administrators only. */
export const adminApi = {
  getConfig: () => request<AdminConfig>('/api/admin/config'),
  updateConfig: (changes: Partial<AdminConfig>) =>
    request<AdminConfig>('/api/admin/config', json('PUT', changes)),
  getLogs: (params: { level: string[]; limit: number }) =>
    request<AdminLogsResponse>(`/api/admin/logs${queryString(params)}`),
};

export const adminUsersApi = {
  getAll: () => request<AdminUser[]>('/api/users'),
  getById: (id: number) => request<AdminUserDetail>(`/api/users/${id}`),
  create: (input: AdminUserInput) => request<AdminUser>('/api/users', json('POST', input)),
  update: (id: number, input: AdminUserInput) => request<AdminUser>(`/api/users/${id}`, json('PUT', input)),
  getDeletion: (id: number) => request<Deletion>(`/api/users/${id}/deletion`),
  disconnectSso: (id: number, connectionId: number) =>
    request<void>(`/api/users/${id}/sso/${connectionId}`, { method: 'DELETE' }),
  remove: (id: number) => request<void>(`/api/users/${id}`, { method: 'DELETE' }),
};

export const oauthProvidersApi = {
  list: () => request<OAuthProviderConfig[]>('/api/admin/oauth-providers'),
  create: (input: OAuthProviderInput) =>
    request<OAuthProviderConfig>('/api/admin/oauth-providers', json('POST', input)),
  update: (id: number, input: OAuthProviderInput) =>
    request<OAuthProviderConfig>(`/api/admin/oauth-providers/${id}`, json('PUT', input)),
  /** Tries settings before they are saved. `works` is null when the client ID and secret could not be checked. With an `id`, a blank secret means the saved one. */
  test: (input: Pick<OAuthProviderInput, 'issuerUrl' | 'clientId' | 'clientSecret'> & { id?: number }) =>
    request<{ works: boolean | null; reason: string | null }>('/api/admin/oauth-providers/test', json('POST', input)),
  getRemoval: (id: number) => request<OAuthProviderRemoval>(`/api/admin/oauth-providers/${id}/removal`),
  remove: (id: number) => request<void>(`/api/admin/oauth-providers/${id}`, { method: 'DELETE' }),
};
