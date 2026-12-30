import type { CreateIllnessInput, Illness, UpdateIllnessInput } from '../../types/api';
import { json, queryString, request } from './http';

export const illnessesApi = {
  getAll: (params: { limit: number }) => request<Illness[]>(`/api/illnesses${queryString(params)}`),
  create: (input: CreateIllnessInput) => request<Illness>('/api/illnesses', json('POST', input)),
  update: (id: number, input: UpdateIllnessInput) =>
    request<Illness>(`/api/illnesses/${id}`, json('PUT', input)),
  delete: (id: number) => request<void>(`/api/illnesses/${id}`, { method: 'DELETE' }),
};
