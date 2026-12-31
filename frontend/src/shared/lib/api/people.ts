import type { AuditHistoryEvent, CreatePersonInput, Person, PersonAttachment, UpdatePersonInput } from '../../types/api';
import { json, request, requestFile, upload } from './http';

export const peopleApi = {
  getAll: () => request<Person[]>('/api/people'),
  getById: (id: number) => request<Person>(`/api/people/${id}`),
  create: (input: CreatePersonInput) => request<Person>('/api/people', json('POST', input)),
  update: (id: number, input: UpdatePersonInput) => request<Person>(`/api/people/${id}`, json('PUT', input)),
  delete: (id: number) => request<void>(`/api/people/${id}`, { method: 'DELETE' }),

  /** Moves between families, newest first. */
  getHistory: (id: number) => request<AuditHistoryEvent[]>(`/api/people/${id}/history`),

  uploadAvatar: (id: number, file: File) =>
    upload<{ avatar: string }>(`/api/people/${id}/avatar`, { avatar: file }),

  downloadAvatar: async (avatar: string) => (await requestFile(`/api/avatars/${avatar}`)).blob,

  getAttachments: (id: number) => request<PersonAttachment[]>(`/api/people/${id}/attachments`),
  uploadVaccineRecord: (id: number, file: File) =>
    upload<PersonAttachment>(`/api/people/${id}/attachments`, { file, document_type: 'vaccine_report' }),
};
