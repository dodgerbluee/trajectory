import { todayKey } from '../health';
import { requestFile } from './http';

/** Everything the user can see, as a ZIP with the name the server gives it. */
export async function downloadExport(): Promise<{ blob: Blob; filename: string }> {
  const { blob, headers } = await requestFile('/api/export');
  const named = /filename="?([^";]+)"?/.exec(headers.get('Content-Disposition') ?? '');
  return { blob, filename: named?.[1] ?? `trajectory-export-${todayKey()}.zip` };
}
