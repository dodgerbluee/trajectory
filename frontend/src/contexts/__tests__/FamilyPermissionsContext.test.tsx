import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FamilyPermissionsProvider, useFamilyPermissions } from '../FamilyPermissionsContext';

const getAll = vi.hoisted(() => vi.fn());
vi.mock('@lib/api', () => ({ familiesApi: { getAll } }));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ user: { id: 7 } }) }));

const [OWN, SHARED] = [1, 2];
const load = async () => {
  const { result } = renderHook(useFamilyPermissions, { wrapper: FamilyPermissionsProvider });
  await waitFor(() => expect(getAll).toHaveBeenCalled());
  await waitFor(() => expect(result.current.canEditRecords({ family_id: SHARED })).toBe(false));
  return result.current;
};

describe('someone who owns one family and can only view another', () => {
  beforeEach(() => {
    getAll.mockResolvedValue({
      data: [
        { id: OWN, name: 'Ours', role: 'owner' },
        { id: SHARED, name: 'Theirs', role: 'read_only' },
      ],
    });
  });

  it('can edit only in the family they own', async () => {
    const can = await load();
    expect(can.canEdit).toBe(true);
    expect(can.canEditRecords({ family_id: OWN })).toBe(true);
    expect(can.canEditDetails({ family_id: SHARED, user_id: null })).toBe(false);
    expect(can.editableFamilies.map((f) => f.id)).toEqual([OWN]);
  });

  it('leaves the details of another adult’s own record to them', async () => {
    const can = await load();
    expect(can.canEditDetails({ family_id: OWN, user_id: null })).toBe(true);
    expect(can.canEditDetails({ family_id: OWN, user_id: 7 })).toBe(true);
    expect(can.canEditDetails({ family_id: OWN, user_id: 8 })).toBe(false);
    expect(can.canEditRecords({ family_id: OWN })).toBe(true);
  });
});
