import type { Deletion, Gender, UserPreferences } from '../../types/api';
import { json, request } from './http';

/** What the server remembers about the signed-in user. */
export const accountApi = {
  getPreferences: () => request<UserPreferences>('/api/users/me/preferences'),
  updatePreferences: (changes: Partial<UserPreferences>) =>
    request<UserPreferences>('/api/users/me/preferences', json('PATCH', changes)),

  uploadPhoto: (file: File) => {
    const body = new FormData();
    body.append('avatar', file);
    return request<{ avatar: string }>('/api/me/avatar', { method: 'POST', body });
  },
  removePhoto: () => request<void>('/api/me/avatar', { method: 'DELETE' }),

  getDeletion: () => request<Deletion>('/api/me/deletion'),
  /** An account without a password leaves it out, and signs in again first. */
  deleteAccount: (currentPassword?: string) => request<void>('/api/me', json('DELETE', { currentPassword })),

  completeOnboarding: () =>
    request<void>('/api/users/me/onboarding', json('PATCH', { onboarding_completed: true })),

  /** Adds the user as a person of their own. */
  createSelfRecord: (input: { name: string; date_of_birth: string; gender: Gender; family_id?: number }) =>
    request<{ personId: number }>('/api/me/self-record', json('POST', input)),
  dismissSelfRecordPrompt: () => request<void>('/api/me/self-record/dismiss', { method: 'POST' }),
};
