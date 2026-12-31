import { useRef } from 'react';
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
  const lastPage = useRef<Location>();
  const direct = useRef<Location>();

  for (const [path, behind] of EDITORS) {
    const match = matchPath(path, location.pathname);
    if (!match) continue;
    const pathname = behind.replace(':id', match.params.id ?? '');
    // The same object each time, so the page behind does not start over
    if (direct.current?.pathname !== pathname) {
      direct.current = { pathname, search: '', hash: '', state: null, key: `behind ${pathname}` };
    }
    return { page: lastPage.current ?? direct.current, editor: location };
  }
  lastPage.current = isSignedOutPage(location.pathname) ? undefined : location;
  return { page: location, editor: null };
}

const isSignedOutPage = (pathname: string) => /^\/(login|register|invite|auth)(\/|$)/.test(pathname);
