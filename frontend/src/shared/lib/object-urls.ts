/**
 * Pictures and files need the Authorization header, which <img> and links can't
 * send. They are fetched and shown from memory instead, each one only once.
 */

interface Entry {
  promise: Promise<string>;
  url?: string;
}

const entries = new Map<string, Entry>();

/** The object URL for `key`, calling `fetchFile` the first time only. */
export function loadObjectUrl(key: string, fetchFile: () => Promise<Blob>): Promise<string> {
  const known = entries.get(key);
  if (known) return known.promise;

  const entry: Entry = {
    promise: fetchFile().then((blob) => {
      if (entries.get(key) !== entry) throw new Error('Signed out while loading');
      return (entry.url = URL.createObjectURL(blob));
    }),
  };
  entries.set(key, entry);
  entry.promise.catch(() => {
    if (entries.get(key) === entry) entries.delete(key);
  });
  return entry.promise;
}

/** The object URL if it is already loaded, so a picture seen before appears at once. */
export const loadedObjectUrl = (key: string): string | undefined => entries.get(key)?.url;

export function releaseObjectUrls(): void {
  for (const { url } of entries.values()) if (url) URL.revokeObjectURL(url);
  entries.clear();
}
