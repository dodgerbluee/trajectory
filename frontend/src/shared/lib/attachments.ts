import { attachmentsApi } from './api';
import { loadObjectUrl } from './object-urls';
import { saveFile } from './save-file';

/** What the server accepts. */
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];

/** For a file input's `accept`. */
export const ATTACHMENT_ACCEPT = TYPES.join(',');

/** Why the server would refuse this file, or null when it is fine. */
export function attachmentProblem(file: File): string | null {
  if (!TYPES.includes(file.type)) return `${file.name} is not a JPEG, PNG, GIF, WebP or PDF.`;
  if (file.size > MAX_BYTES) return `${file.name} is over 10 MB.`;
  return null;
}

interface StoredAttachment {
  id: number;
  original_filename: string;
}

export async function downloadAttachment(file: StoredAttachment): Promise<void> {
  saveFile(await attachmentsApi.download(file.id), file.original_filename);
}

/** Shows the file in a new tab, or saves it when the browser won't open one. */
export async function openAttachment(file: StoredAttachment): Promise<void> {
  // Before anything is awaited, or the browser takes it for a pop-up
  const tab = window.open('', '_blank');
  if (!tab) return downloadAttachment(file);
  try {
    // Kept until signing out, because the tab may be reloaded
    tab.location.href = await loadObjectUrl(`attachment-${file.id}`, () => attachmentsApi.download(file.id));
  } catch (err) {
    tab.close();
    throw err;
  }
}
