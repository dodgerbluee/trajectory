import type {
  AdminConfig,
  AdminLogsResponse,
  AdminUser,
  AdminUserDetail,
  OAuthProviderConfig,
  OAuthProviderInput,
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
  setInstanceAdmin: (id: number, is_instance_admin: boolean) =>
    request<{ is_instance_admin: boolean }>(
      `/api/users/${id}/instance-admin`,
      json('PUT', { is_instance_admin })
    ),
  changePassword: (id: number, newPassword: string) =>
    request<void>(`/api/users/${id}/change-password`, json('POST', { newPassword })),
};

export const oauthProvidersApi = {
  list: () => request<OAuthProviderConfig[]>('/api/admin/oauth-providers'),
  create: (input: OAuthProviderInput & { name: string }) =>
    request<OAuthProviderConfig>('/api/admin/oauth-providers', json('POST', input)),
  update: (id: number, input: OAuthProviderInput) =>
    request<OAuthProviderConfig>(`/api/admin/oauth-providers/${id}`, json('PUT', input)),
  remove: (id: number) => request<void>(`/api/admin/oauth-providers/${id}`, { method: 'DELETE' }),
};
