import { useEffect, type RefObject } from 'react';
import { useBlocker } from 'react-router-dom';
import DiscardChanges from './DiscardChanges';

/** While on the page, asks before going to another one and before closing the tab, unless `unless` is set. */
function UnsavedChanges({ unless }: { unless: RefObject<boolean> }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => !unless.current && currentLocation.pathname !== nextLocation.pathname
  );

  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  if (blocker.state !== 'blocked') return null;
  return <DiscardChanges onKeep={() => blocker.reset()} onDiscard={() => blocker.proceed()} />;
}

export default UnsavedChanges;
