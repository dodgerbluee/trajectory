import { useMemo, useState } from 'react';
import { matchPath, useLocation, type Location } from 'react-router-dom';

/** Forms with an address of their own, and the page to show behind each when it is opened directly. */
const EDITORS: [path: string, behind: string][] = [
  ['/people/new', '/settings/family'],
  ['/people/:id/edit', '/people/:id'],
  ['/people/:id/visits/new', '/people/:id'],
  ['/visits/new', '/visits'],
  ['/visits/:id/edit', '/visits/:id'],
  ['/illnesses/new', '/illnesses'],
  ['/illnesses/:id/edit', '/illnesses/:id'],
];

/** Which page to show, and the form open over it, if any. Opening a form keeps the page it was opened from. */
export function useEditorLocation(): { page: Location; editor: Location | null } {
  const location = useLocation();
  const behind = pageBehind(location.pathname);
  // The same object each time, so the page behind does not start over
  const direct = useMemo<Location | null>(
    () => (behind === null ? null : { pathname: behind, search: '', hash: '', state: null, key: `behind ${behind}` }),
    [behind]
  );

  const [lastPage, setLastPage] = useState<Location>();
  if (direct) return { page: lastPage ?? direct, editor: location };

  const latest = isSignedOutPage(location.pathname) ? undefined : location;
  if (latest !== lastPage) setLastPage(latest);
  return { page: location, editor: null };
}

/** The page behind the form at this address, or null if there is no form there. */
function pageBehind(pathname: string): string | null {
  for (const [path, behind] of EDITORS) {
    const match = matchPath(path, pathname);
    if (match) return behind.replace(':id', match.params.id ?? '');
  }
  return null;
}

const isSignedOutPage = (pathname: string) => /^\/(login|register|invite|auth)(\/|$)/.test(pathname);
