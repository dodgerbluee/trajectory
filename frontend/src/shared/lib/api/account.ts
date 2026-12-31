import type { Gender, UserPreferences } from '../../types/api';
import { json, request } from './http';

/** What the server remembers about the signed-in user. */
export const accountApi = {
  getPreferences: () => request<UserPreferences>('/api/users/me/preferences'),
  updatePreferences: (changes: Partial<Omit<UserPreferences, 'contributor'>>) =>
    request<UserPreferences>('/api/users/me/preferences', json('PATCH', changes)),

  /** Turns on the contributor badge, given the code from the thank-you message. */
  addContributorBadge: (code: string) => request<void>('/api/users/me/contributor', json('POST', { code })),
  removeContributorBadge: () => request<void>('/api/users/me/contributor', { method: 'DELETE' }),

  completeOnboarding: () =>
    request<void>('/api/users/me/onboarding', json('PATCH', { onboarding_completed: true })),

  /** Adds the user as a person of their own. */
  createSelfRecord: (input: { name: string; date_of_birth: string; gender: Gender; family_id?: number }) =>
    request<{ personId: number }>('/api/me/self-record', json('POST', input)),
  dismissSelfRecordPrompt: () => request<void>('/api/me/self-record/dismiss', { method: 'POST' }),
};
