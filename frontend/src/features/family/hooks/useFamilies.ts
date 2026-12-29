import { useCallback, useEffect, useState } from 'react';
import { familiesApi } from '@lib/api-client';
import type { Family, FamilyInvite, FamilyMember } from '@shared/types/api';

export interface FamilyDetails extends Family {
  members: FamilyMember[];
  invites: FamilyInvite[];
}

export const canManage = (family: Family) => family.role === 'owner' || family.role === 'parent';

/** The user's families with their members and open invites, oldest family first. */
export function useFamilies() {
  const [families, setFamilies] = useState<FamilyDetails[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const { data } = await familiesApi.getAll();
      const details = await Promise.all(
        data.map(async (family) => {
          const [members, invites] = await Promise.all([
            familiesApi.getMembers(family.id),
            canManage(family) ? familiesApi.getInvites(family.id) : null,
          ]);
          return { ...family, members: members.data, invites: invites?.data ?? [] };
        })
      );
      setFamilies(details.sort((a, b) => a.id - b.id));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { families, failed, reload };
}
