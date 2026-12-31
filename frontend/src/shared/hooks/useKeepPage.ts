import { useEffect } from 'react';

const LOCK = 'trajectory:keep-page';

/** While active, no tab of this browser reloads itself to switch to a new version. */
export function useKeepPage(active = true) {
  useEffect(() => {
    if (!active || !navigator.locks) return;
    const done = new AbortController();
    const { signal } = done;
    const untilDone = () =>
      new Promise<void>((resolve) => {
        if (signal.aborted) resolve();
        else signal.addEventListener('abort', () => resolve());
      });
    navigator.locks.request(LOCK, { mode: 'shared', signal }, untilDone).catch(() => undefined);
    return () => done.abort();
  }, [active]);
}

/** Runs `reload` unless a tab has something open. An old browser that can't tell never does. */
export async function reloadIfFree(reload: () => Promise<void>) {
  await navigator.locks?.request(LOCK, { ifAvailable: true }, (lock) => (lock ? reload() : undefined));
}
