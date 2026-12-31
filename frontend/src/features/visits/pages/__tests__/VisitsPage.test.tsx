import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Theme } from '@radix-ui/themes';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VisitsPage from '../VisitsPage';

const state = vi.hoisted(() => ({ canEdit: true, isMobile: false }));
vi.mock('@/contexts/FamilyPermissionsContext', () => ({
  useFamilyPermissions: () => ({ canEdit: state.canEdit, canEditRecords: () => state.canEdit }),
}));
vi.mock('@shared/hooks', () => ({ useIsMobile: () => state.isMobile }));
vi.mock('@/contexts/HealthDataContext', () => ({
  useHealthData: () => ({
    people: [{ id: 2, name: 'Ella', date_of_birth: '2017-02-02', gender: 'female', avatar: null }],
    visits: [],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

const open = (url = '/visits') =>
  render(
    <Theme>
      <MemoryRouter initialEntries={[url]}>
        <VisitsPage />
      </MemoryRouter>
    </Theme>
  );
const logVisit = () => screen.queryByRole('link', { name: 'Log a visit' });

describe('Log a visit on the Visits page', () => {
  beforeEach(() => Object.assign(state, { canEdit: true, isMobile: false }));

  it('starts a visit, for the filtered person when there is one', () => {
    const { unmount } = open();
    expect(logVisit()).toHaveAttribute('href', '/visits/new');
    unmount();
    open('/visits?person=2');
    expect(logVisit()).toHaveAttribute('href', '/people/2/visits/new');
  });

  it('is hidden from view-only members, and on phones, which have the + button', () => {
    state.canEdit = false;
    const { unmount } = open();
    expect(logVisit()).toBeNull();
    unmount();
    Object.assign(state, { canEdit: true, isMobile: true });
    open();
    expect(logVisit()).toBeNull();
  });
});
