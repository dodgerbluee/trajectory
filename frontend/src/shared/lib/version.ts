import { useEffect, useState } from 'react';
import { request } from './api/http';

export const REPO_URL = 'https://github.com/trajectoryapp/trajectory';

let known: string | null = null;

/** The release the server runs, such as "1.4.2", or "dev". Null until it answers. */
export function useVersion(): string | null {
  const [version, setVersion] = useState(known);
  useEffect(() => {
    let current = true;
    request<{ version: string }>('/api/version').then(
      ({ data }) => {
        known = data.version;
        if (current) setVersion(known);
      },
      () => undefined
    );
    return () => {
      current = false;
    };
  }, []);
  return version;
}
