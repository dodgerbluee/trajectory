import type {
  AuditHistoryEvent,
  CreateVisitInput,
  UpdateVisitInput,
  Visit,
  VisitAttachment,
} from '../../types/api';
import { json, queryString, request, upload } from './http';

export const visitsApi = {
  getAll: (params: { limit: number }) => request<Visit[]>(`/api/visits${queryString(params)}`),
  getById: (id: number) => request<Visit>(`/api/visits/${id}`),
  getHistory: (id: number) => request<AuditHistoryEvent[]>(`/api/visits/${id}/history`),
  create: (input: CreateVisitInput) => request<Visit>('/api/visits', json('POST', input)),
  update: (id: number, input: UpdateVisitInput) => request<Visit>(`/api/visits/${id}`, json('PUT', input)),
  delete: (id: number) => request<void>(`/api/visits/${id}`, { method: 'DELETE' }),

  getAttachments: (id: number) => request<VisitAttachment[]>(`/api/visits/${id}/attachments`),
  uploadAttachment: (id: number, file: File) =>
    upload<VisitAttachment>(`/api/visits/${id}/attachments`, { file }),
};
