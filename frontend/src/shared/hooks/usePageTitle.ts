import { useEffect } from 'react';

const APP = 'Trajectory';

/** Names the browser tab, so tabs, history and screen readers can tell pages apart. */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    document.title = title ? `${title} - ${APP}` : APP;
  }, [title]);
}
