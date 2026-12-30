import type { CreateInviteResponse, Family, FamilyInvite, FamilyMember } from '../../types/api';
import { json, request } from './http';

type InviteRole = 'parent' | 'read_only';

export const familiesApi = {
  getAll: () => request<Family[]>('/api/families'),
  create: (name: string) => request<Family>('/api/families', json('POST', { name })),
  rename: (id: number, name: string) => request<void>(`/api/families/${id}`, json('PATCH', { name })),
  delete: (id: number) => request<void>(`/api/families/${id}`, { method: 'DELETE' }),

  getMembers: (id: number) => request<FamilyMember[]>(`/api/families/${id}/members`),
  updateMemberRole: (id: number, userId: number, role: InviteRole) =>
    request<void>(`/api/families/${id}/members/${userId}`, json('PATCH', { role })),
  removeMember: (id: number, userId: number) =>
    request<void>(`/api/families/${id}/members/${userId}`, { method: 'DELETE' }),

  getInvites: (id: number) => request<FamilyInvite[]>(`/api/families/${id}/invites`),
  createInvite: (id: number, role: InviteRole) =>
    request<CreateInviteResponse>(`/api/families/${id}/invites`, json('POST', { role })),
  revokeInvite: (id: number, inviteId: number) =>
    request<void>(`/api/families/${id}/invites/${inviteId}`, { method: 'DELETE' }),

  acceptInvite: (token: string) =>
    request<{ family_id: number; family_name: string; role: string }>(
      '/api/invites/accept',
      json('POST', { token })
    ),
};
