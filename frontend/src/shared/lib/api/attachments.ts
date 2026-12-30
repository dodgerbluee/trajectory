import { json, request, requestFile } from './http';

/** Files on visits and on people share these endpoints. */
export const attachmentsApi = {
  download: async (id: number) => (await requestFile(`/api/attachments/${id}`)).blob,
  rename: (id: number, original_filename: string) =>
    request<void>(`/api/attachments/${id}`, json('PUT', { original_filename })),
  delete: (id: number) => request<void>(`/api/attachments/${id}`, { method: 'DELETE' }),
};
