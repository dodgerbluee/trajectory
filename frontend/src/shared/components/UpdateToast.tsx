import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { reloadIfFree } from '@shared/hooks/useKeepPage';
import styles from './UpdateToast.module.css';

/** Someone who has just opened the app isn't in the middle of anything yet. */
const JUST_OPENED_MS = 10_000;
/** Shorter than this may be a trip to the camera, for a photo to attach. */
const AWAY_MS = 5 * 60_000;

/**
 * Switches to a new version when nothing is lost by it: just after opening the app or coming back
 * to it, and on the way to another page. Until then, and while a window is open in any tab, it
 * offers a Refresh button. "Later" keeps this version until the app is opened again.
 */
function UpdateToast() {
  const registration = useRef<ServiceWorkerRegistration>(undefined);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registered) => {
      registration.current = registered;
    },
  });
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);
  const [openedAt, setOpenedAt] = useState(() => Date.now());

  useEffect(() => {
    let leftAt = Date.now();
    const onChange = () => {
      if (document.hidden) {
        leftAt = Date.now();
      } else if (Date.now() - leftAt >= AWAY_MS) {
        setOpenedAt(Date.now());
        // The browser only looks when a page loads, and an installed app can stay open for weeks
        registration.current?.update().catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  useEffect(() => {
    const moved = lastPath.current !== pathname;
    lastPath.current = pathname;
    if (needRefresh && (moved || Date.now() - openedAt < JUST_OPENED_MS)) {
      void reloadIfFree(() => updateServiceWorker(true));
    }
  }, [needRefresh, pathname, openedAt, updateServiceWorker]);

  if (!needRefresh) return null;

  return (
    <div className={styles.toast} role="status" aria-live="polite">
      <span className={styles.message}>A new version of Trajectory is available.</span>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={() => setNeedRefresh(false)}
        >
          Later
        </button>
        <button
          type="button"
          className={styles.btnPrimary}
          onClick={() => updateServiceWorker(true)}
        >
          Refresh
        </button>
      </div>
    </div>
  );
}

export default UpdateToast;
