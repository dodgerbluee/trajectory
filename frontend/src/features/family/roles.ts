import type { FamilyRole } from '@shared/types/api';

export const ROLES: Record<FamilyRole, { label: string; detail: string }> = {
  owner: { label: 'Owner', detail: 'Can see and edit everything, and manage the family' },
  parent: { label: 'Parent', detail: 'Can see and edit health records' },
  read_only: { label: 'Read only', detail: 'Can see records, can’t change them' },
};
