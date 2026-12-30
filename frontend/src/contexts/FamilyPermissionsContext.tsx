import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { familiesApi } from '@lib/api';
import { useAuth } from './AuthContext';

interface FamilyPermissionsContextType {
  /** False for people who can only look: no owner or parent role in any family. */
  canEdit: boolean;
  /** Asks the server again, for example after a role changed. */
  refreshPermissions: () => Promise<void>;
}

const FamilyPermissionsContext = createContext<FamilyPermissionsContextType>({
  canEdit: true,
  refreshPermissions: () => Promise.resolve(),
});

export function FamilyPermissionsProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id;
  const [canEdit, setCanEdit] = useState(true);
  const latestRequest = useRef(0);

  const refreshPermissions = useCallback(async () => {
    const request = ++latestRequest.current;
    // Until the server answers, and when it can't: it refuses what isn't allowed
    let allowed = true;
    if (userId !== undefined) {
      try {
        const { data } = await familiesApi.getAll();
        // Someone without a family is about to create one
        allowed = data.length === 0 || data.some((f) => f.role === 'owner' || f.role === 'parent');
      } catch {
        return;
      }
    }
    if (request === latestRequest.current) setCanEdit(allowed);
  }, [userId]);

  useEffect(() => {
    void refreshPermissions();
    window.addEventListener('focus', refreshPermissions);
    return () => window.removeEventListener('focus', refreshPermissions);
  }, [refreshPermissions]);

  const value = useMemo(() => ({ canEdit, refreshPermissions }), [canEdit, refreshPermissions]);

  return <FamilyPermissionsContext.Provider value={value}>{children}</FamilyPermissionsContext.Provider>;
}

export const useFamilyPermissions = () => useContext(FamilyPermissionsContext);
