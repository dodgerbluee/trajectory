import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { familiesApi } from '@lib/api';
import type { Family, Person } from '@shared/types/api';
import { useAuth } from './AuthContext';

interface FamilyPermissionsContextType {
  /** False for people who can only look: no owner or parent role in any family. */
  canEdit: boolean;
  /** Whether they can add to and change this person's visits, illnesses and files. */
  canEditRecords: (person: Pick<Person, 'family_id'>) => boolean;
  /** Whether they can change the person's name, birthday and photo. An adult's own record is theirs alone. */
  canEditDetails: (person: Pick<Person, 'family_id' | 'user_id'>) => boolean;
  /** Families where they are an owner or parent. */
  editableFamilies: Family[];
  /** Asks the server again, for example after a role changed. */
  refreshPermissions: () => Promise<void>;
}

const isEditor = (family: Family) => family.role === 'owner' || family.role === 'parent';

const FamilyPermissionsContext = createContext<FamilyPermissionsContextType>({
  canEdit: true,
  canEditRecords: () => true,
  canEditDetails: () => true,
  editableFamilies: [],
  refreshPermissions: () => Promise.resolve(),
});

export function FamilyPermissionsProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id;
  const [families, setFamilies] = useState<Family[]>([]);
  const latestRequest = useRef(0);

  const refreshPermissions = useCallback(async () => {
    const request = ++latestRequest.current;
    let found: Family[] = [];
    if (userId !== undefined) {
      try {
        found = (await familiesApi.getAll()).data;
      } catch {
        return;
      }
    }
    if (request === latestRequest.current) setFamilies(found);
  }, [userId]);

  useEffect(() => {
    void refreshPermissions();
    window.addEventListener('focus', refreshPermissions);
    return () => window.removeEventListener('focus', refreshPermissions);
  }, [refreshPermissions]);

  const value = useMemo(() => {
    const editableFamilies = families.filter(isEditor);
    // A family that isn't known yet counts as editable: the server refuses what isn't allowed
    const canEditRecords = (person: Pick<Person, 'family_id'>) => {
      const family = families.find((f) => f.id === person.family_id);
      return !family || isEditor(family);
    };
    return {
      // Someone without a family is about to create one
      canEdit: families.length === 0 || editableFamilies.length > 0,
      canEditRecords,
      canEditDetails: (person: Pick<Person, 'family_id' | 'user_id'>) =>
        canEditRecords(person) && (person.user_id == null || person.user_id === userId),
      editableFamilies,
      refreshPermissions,
    };
  }, [families, userId, refreshPermissions]);

  return <FamilyPermissionsContext.Provider value={value}>{children}</FamilyPermissionsContext.Provider>;
}

export const useFamilyPermissions = () => useContext(FamilyPermissionsContext);
